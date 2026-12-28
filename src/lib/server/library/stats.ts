import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { PREVIEW_DIR } from './preview';
import { sanitizeProjectName, classify } from './paths';
import { readSidecar } from './xmp';
import { erSidecarFil } from './scan';
import { erEkskludert, hentEkskluderMatchere } from './settings';

const YEAR_RE = /^\d{4}$/;

export interface ProjectStats {
	name: string;
	rawCount: number;
	bildeCount: number;
	bytes: number;
	previewCount: number;
	previewBytes: number;
	/** Bilder som mangler preview. */
	missingPreviews: number;
}

export interface YearStats {
	year: number;
	projects: ProjectStats[];
}

export interface LibraryStats {
	years: YearStats[];
	totalRaw: number;
	totalBilde: number;
	totalBytes: number;
	totalPreviews: number;
	totalPreviewBytes: number;
	/** Gjennomsnittlig preview-størrelse i bytes (0 hvis ingen previews). */
	averagePreviewBytes: number;
	/** Største preview i bytes (0 hvis ingen). */
	largestPreviewBytes: number;
	/** Totalt antall bilder som mangler preview. */
	missingPreviews: number;
	/** Bilder i registeret uten SHA-256 (duplikatsikring ikke dekket). */
	bilderUtenHash: number;
	/** Totalt antall bilder i registeret (hash-dekning: total − utenHash). */
	bilderTotalt: number;
	/** Rating-fordeling på tvers av biblioteket. */
	ratings: Array<{ rating: number; count: number }>;
}

/**
 * Samler read-only statistikk fra biblioteket: filer per år/prosjekt, byte-størrelser,
 * preview-omfang og rating-fordeling. Skriver aldri noe.
 */
export async function libraryStats(root: string): Promise<LibraryStats> {
	const years: YearStats[] = [];
	const totals = { raw: 0, bilde: 0, bytes: 0, previews: 0, previewBytes: 0, largest: 0, missing: 0 };
	const ratingCounts = new Map<number, number>();

	const yearEntries = await readdir(root, { withFileTypes: true }).catch(() => []);
	const sortedYears = yearEntries
		.filter((entry) => entry.isDirectory() && YEAR_RE.test(entry.name))
		.map((entry) => Number(entry.name))
		.sort((a, b) => b - a);

	for (const year of sortedYears) {
		const yearDir = path.join(root, String(year));
		const projectEntries = await readdir(yearDir, { withFileTypes: true }).catch(() => []);
		const projects: ProjectStats[] = [];

		for (const entry of projectEntries.sort((a, b) => a.name.localeCompare(b.name, 'nb'))) {
			if (!entry.isDirectory() || entry.name !== sanitizeProjectName(entry.name)) continue;
			const projectDir = path.join(yearDir, entry.name);
			const project = await projectStats(projectDir, entry.name, ratingCounts);
			projects.push(project);
			totals.raw += project.rawCount;
			totals.bilde += project.bildeCount;
			totals.bytes += project.bytes;
			totals.previews += project.previewCount;
			totals.previewBytes += project.previewBytes;
			totals.missing += project.missingPreviews;
		}
		years.push({ year, projects });
	}

	totals.largest = await largestPreviewSize(root, sortedYears);

	// Hash-dekning (duplikatsikring) fra bilde-registeret — fyles av
	// inject ved import og bilde-hash-jobben ved backfill.
	const { dbInstans } = await import('./settings');
	const db = dbInstans();
	const antall = db
		.prepare('SELECT COUNT(*) AS totalt, SUM(CASE WHEN hash IS NULL THEN 1 ELSE 0 END) AS utenHash FROM bilde')
		.get() as { totalt: number; utenHash: number | null };

	return {
		bilderUtenHash: antall.utenHash ?? 0,
		bilderTotalt: antall.totalt,
		years,
		totalRaw: totals.raw,
		totalBilde: totals.bilde,
		totalBytes: totals.bytes,
		totalPreviews: totals.previews,
		totalPreviewBytes: totals.previewBytes,
		averagePreviewBytes: totals.previews > 0 ? Math.round(totals.previewBytes / totals.previews) : 0,
		largestPreviewBytes: totals.largest,
		missingPreviews: totals.missing,
		ratings: sortRatings([...ratingCounts.entries()].map(([rating, count]) => ({ rating, count })))
	};
}

async function projectStats(
	projectDir: string,
	name: string,
	ratingCounts: Map<number, number>
): Promise<ProjectStats> {
	const project: ProjectStats = {
		name,
		rawCount: 0,
		bildeCount: 0,
		bytes: 0,
		previewCount: 0,
		previewBytes: 0,
		missingPreviews: 0
	};

const ekskluder = await hentEkskluderMatchere();
await samleStat(projectDir, '', project, ratingCounts, ekskluder);
return project;
}

/** Går gjennom prosjektet rekursivt — samme regler som skanningen (scan.ts). */
async function samleStat(
	projectDir: string,
	relDir: string,
	project: ProjectStats,
	ratingCounts: Map<number, number>,
	ekskluder: Array<(navn: string) => boolean>
): Promise<void> {
	const absDir = relDir ? path.join(projectDir, relDir) : projectDir;
	const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
	for (const entry of entries) {
		if (entry.isDirectory()) {
			if (entry.name.startsWith('.') || entry.name === PREVIEW_DIR) continue;
			if (erEkskludert(entry.name, ekskluder)) continue;
			await samleStat(projectDir, relDir ? `${relDir}/${entry.name}` : entry.name, project, ratingCounts, ekskluder);
		} else if (!entry.isFile() || erSidecarFil(entry.name) || entry.name.startsWith('.')) continue;
		else if (erEkskludert(entry.name, ekskluder) || classify(entry.name) === 'other') continue;
		else {
			const filePath = path.join(absDir, entry.name);
			const info = await stat(filePath).catch(() => null);
			if (classify(entry.name) === 'raw') project.rawCount += 1;
			else project.bildeCount += 1;
			project.bytes += info?.size ?? 0;

			const meta = await readSidecar(filePath).catch(() => null);
			if (meta) ratingCounts.set(meta.rating, (ratingCounts.get(meta.rating) ?? 0) + 1);

			const previewFile = path.join(projectDir, PREVIEW_DIR, `${entry.name}.webp`);
			const previewInfo = await stat(previewFile).catch(() => null);
			if (previewInfo?.isFile()) {
				project.previewCount += 1;
				project.previewBytes += previewInfo.size;
			} else {
				project.missingPreviews += 1;
			}
		}
	}
}

async function largestPreviewSize(root: string, years: number[]): Promise<number> {
	let largest = 0;
	for (const year of years) {
		const yearDir = path.join(root, String(year));
		const projects = await readdir(yearDir, { withFileTypes: true }).catch(() => []);
		for (const project of projects) {
			if (!project.isDirectory()) continue;
			const previewDir = path.join(yearDir, project.name, PREVIEW_DIR);
			const files = await readdir(previewDir, { withFileTypes: true }).catch(() => []);
			for (const file of files) {
				if (!file.isFile()) continue;
				const info = await stat(path.join(previewDir, file.name)).catch(() => null);
				if (info && info.size > largest) largest = info.size;
			}
		}
	}
	return largest;
}

function sortRatings(ratings: Array<{ rating: number; count: number }>) {
	return ratings.sort((a, b) => a.rating - b.rating);
}
