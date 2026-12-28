import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { sanitizeProjectName } from './paths';
import { readSidecar } from './xmp';
import { readRrdata } from './rrdata';
import { erEkskludert, hentEkskluderMatchere } from './settings';
import { classify } from './paths';
import { PREVIEW_DIR } from './preview';
export interface ProjectSummary {
	year: number;
	name: string;
	imageCount: number;
}

export interface LibraryImage {
	file: string;
	/** Relativ mappesti fra prosjektroten ('' = roten, 'raw', 'bilde/edited', …). */
	subfolder: string;
	/** Sant for RAW-filer (raf/nef/arw/cr3/…). */
	raw: boolean;
	preview: string | null;
	/** −1 = avvis, 0–5 = stjerner. */
	rating: number;
	/** Plukkflagg (xmpDM:pick=1) — uavhengig av rating. */
	flag: boolean;
	tags: string[];
	/** Visningsrotasjon i grader (db-indeks); 0/undefined når ikke indeksert. */
	rotasjon?: number;
	/** Hvor samme innhold også finnes i biblioteket (null = unikt/ukjent). */
	duplikatAv?: string | null;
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
	// Samme rekursive regler som skanningen (scan.ts): hele prosjektmappen,
	// ekskludert .preview/skjulte mapper, sidecarer og ekskluderingslisten.
	const ekskluder = await hentEkskluderMatchere();

	async function samle(dir: string, relDir: string): Promise<number> {
		let antall = 0;
		const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (entry.name.startsWith('.') || entry.name === PREVIEW_DIR) continue;
				if (erEkskludert(entry.name, ekskluder)) continue;
				antall += await samle(path.join(dir, entry.name), relDir ? `${relDir}/${entry.name}` : entry.name);
			} else if (
				entry.isFile() &&
				!entry.name.startsWith('.') &&
				!erSidecarFil(entry.name) &&
				!erEkskludert(entry.name, ekskluder) &&
				classify(entry.name) !== 'other'
			) {
				antall += 1;
			}
		}
		return antall;
	}

	return samle(projectDir, '');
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
 *
 * Går gjennom HELE prosjektmappen rekursivt (historiske prosjekter er ikke
 * alltid delt i raw/bilde): raw sorteres først, deretter bilde, så andre
 * mapper alfabetisk. Mapper/filer i ekskluderingslisten og skjulte mapper
 * (.preview m.fl.) hoppes over.
 */
export async function* scanProjectIter(
	root: string,
	year: number,
	name: string
): AsyncGenerator<LibraryImage> {
	if (!YEAR_RE.test(String(year))) throw new Error(`Ugyldig år: ${year}`);
	const safeName = sanitizeProjectName(name);
	if (!safeName || safeName !== name) throw new Error(`Ugyldig prosjektnavn: ${name}`);
	const projectDir = path.join(root, String(year), safeName);
	const info = await stat(projectDir).catch(() => null);
	if (!info?.isDirectory()) throw new Error(`Finner ikke prosjektet ${year}/${safeName}`);

	const ekskluder = await hentEkskluderMatchere();

	// Mapper på dette nivået: raw først (import-prosjekter), så bilde, så resten.
	function sorterMapper(a: string, b: string): number {
		const rangering = (m: string) => (m === 'raw' ? 0 : m === 'bilde' ? 1 : 2);
		return rangering(a) - rangering(b) || a.localeCompare(b, 'nb');
	}

	// Itererer etikettvis (relativ mappesti, filnavn) dybde-først.
	async function* avleng(
		relDir: string
	): AsyncGenerator<{ relDir: string; file: string }> {
		const absDir = relDir ? path.join(projectDir, relDir) : projectDir;
		const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
		const mapper: string[] = [];
		const filer: string[] = [];
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (entry.name.startsWith('.') || entry.name === PREVIEW_DIR) continue;
				if (erEkskludert(entry.name, ekskluder)) continue;
				mapper.push(entry.name);
			} else if (entry.isFile()) {
				if (entry.name.startsWith('.') || erSidecarFil(entry.name)) continue;
				if (erEkskludert(entry.name, ekskluder)) continue;
				filer.push(entry.name);
			}
		}
		filer.sort((a, b) => a.localeCompare(b, 'nb'));
		for (const file of filer) {
			yield { relDir, file };
		}
		mapper.sort(sorterMapper);
		for (const m of mapper) {
			yield* avleng(relDir ? `${relDir}/${m}` : m);
		}
	}

	for await (const { relDir, file } of avleng('')) {
		const subfolder = relDir;
		const sourcePath = path.join(projectDir, relDir, file);
		if (classify(file) === 'other') continue;
		const previewName = `${file}.webp`;
		const previewExists = await stat(path.join(projectDir, PREVIEW_DIR, previewName))
			.then((s) => s.isFile())
			.catch(() => false);
		// XMP-sidecar har forrang; .rrdata (RapidRAW JSON) er reservemeta
		// når bildet mangler XMP (prosjekt lagt direkte i biblioteket).
		const meta = (await readSidecar(sourcePath)) ?? (await readRrdata(sourcePath));
		yield {
			file,
			subfolder,
			raw: classify(file) === 'raw',
			preview: previewExists ? previewName : null,
			rating: meta?.rating ?? 0,
			flag: meta?.flag ?? false,
			tags: meta?.tags ?? []
		};
	}
}
