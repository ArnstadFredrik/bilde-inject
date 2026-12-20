import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { sanitizeProjectName } from './paths';
import { readSidecar } from './xmp';
import { readRrdata } from './rrdata';
import { PREVIEW_DIR } from './preview';

export interface ProjectSummary {
	year: number;
	name: string;
	imageCount: number;
}

export interface LibraryImage {
	file: string;
	subfolder: 'raw' | 'bilde';
	preview: string | null;
	/** −1 = avvis, 0–5 = stjerner. */
	rating: number;
	/** Plukkflagg (xmpDM:pick=1) — uavhengig av rating. */
	flag: boolean;
	tags: string[];
}

export interface ProjectDetail {
	year: number;
	name: string;
	images: LibraryImage[];
}

const YEAR_RE = /^\d{4}$/;

export async function listYears(root: string): Promise<number[]> {
	const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
	return entries
		.filter((entry) => entry.isDirectory() && YEAR_RE.test(entry.name))
		.map((entry) => Number(entry.name))
		.sort((a, b) => b - a);
}

export async function listProjects(root: string, year: number): Promise<ProjectSummary[]> {
	const yearDir = path.join(root, String(year));
	const entries = await readdir(yearDir, { withFileTypes: true }).catch(() => []);
	const projects: ProjectSummary[] = [];
	for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'nb'))) {
		if (!entry.isDirectory()) continue;
		const imageCount = await countImages(path.join(yearDir, entry.name));
		projects.push({ year, name: entry.name, imageCount });
	}
	return projects;
}

/**
 * Sidecar-lignende filer som aldri er bilder: XMP-sidecars og RapidRAWs
 * ikke-destruktive redigeringsdata (.rrdata).
 */
export function erSidecarFil(navn: string): boolean {
	return navn.endsWith('.xmp') || navn.endsWith('.rrdata');
}

async function countImages(projectDir: string): Promise<number> {
	let count = 0;
	for (const subfolder of ['raw', 'bilde'] as const) {
		const entries = await readdir(path.join(projectDir, subfolder), { withFileTypes: true }).catch(() => []);
		count += entries.filter((entry) => entry.isFile() && !erSidecarFil(entry.name)).length;
	}
	return count;
}

export async function scanProject(root: string, year: number, name: string): Promise<ProjectDetail> {
	const images: LibraryImage[] = [];
	for await (const image of scanProjectIter(root, year, name)) {
		images.push(image);
	}
	return { year, name: sanitizeProjectName(name), images };
}

/**
 * Strømmer hvert bilde etter hvert det oppdages — brukes av NDJSON-endepunktet
 * slik at klienten kan tegne grid-et fortløpende under skanning/import.
 */
export async function* scanProjectIter(root: string, year: number, name: string): AsyncGenerator<LibraryImage> {
	if (!YEAR_RE.test(String(year))) throw new Error(`Ugyldig år: ${year}`);
	const safeName = sanitizeProjectName(name);
	if (!safeName || safeName !== name) throw new Error(`Ugyldig prosjektnavn: ${name}`);
	const projectDir = path.join(root, String(year), safeName);
	const info = await stat(projectDir).catch(() => null);
	if (!info?.isDirectory()) throw new Error(`Finner ikke prosjektet ${year}/${safeName}`);

	for (const subfolder of ['raw', 'bilde'] as const) {
		const sourceDir = path.join(projectDir, subfolder);
		const entries = await readdir(sourceDir, { withFileTypes: true }).catch(() => []);
		for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'nb'))) {
			if (!entry.isFile() || erSidecarFil(entry.name)) continue;
			const file = entry.name;
			const previewName = `${file}.webp`;
			const previewExists = await stat(path.join(projectDir, PREVIEW_DIR, previewName))
				.then((s) => s.isFile())
				.catch(() => false);
			// XMP-sidecar har forrang; .rrdata (RapidRAW JSON) er reservemeta
			// når bildet mangler XMP (prosjekt lagt direkte i biblioteket).
			const meta =
				(await readSidecar(path.join(sourceDir, file))) ?? (await readRrdata(path.join(sourceDir, file)));
			yield {
				file,
				subfolder,
				preview: previewExists ? previewName : null,
				rating: meta?.rating ?? 0,
				flag: meta?.flag ?? false,
				tags: meta?.tags ?? []
			};
		}
	}
}
