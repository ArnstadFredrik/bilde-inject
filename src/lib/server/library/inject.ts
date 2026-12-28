import path from 'node:path';
import { constants as fsConstants } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dateTaken } from './exiftool';
import { finnesHashBeskrivelse, registrerHash, sha256Fil } from './hash';
import { classify, sanitizeFilename, sanitizeProjectName } from './paths';

export interface IncomingFileBuffer {
	name: string;
	data: Buffer;
	/** Valgfri forhåndsberegnet SHA-256 (duplikatdeteksjon); beregnes ellers her. */
	hash?: string;
}

/** Allerede skrevet til disk (f.eks. strømmet fra opplastingen) — kopieres til staging. */
export interface IncomingFilePath {
	name: string;
	path: string;
	/** Valgfri forhåndsberegnet SHA-256 (duplikatdeteksjon); beregnes ellers her. */
	hash?: string;
}

export type IncomingFile = IncomingFileBuffer | IncomingFilePath;

export interface StoredFile {
	original: string;
	stored: string;
	subfolder: 'raw' | 'bilde';
}

export interface InjectOptions {
	root: string;
	now?: () => Date;
	/** Kalles per fil underveis (staging/EXIF, lagret, hoppet over) for live fremdrift. */
	onEvent?: (event: InjectEvent) => void;
	/** Tvinger prosjektår (brukes når klienten allerede har lest EXIF ved staging). */
	aarOverride?: number;
}

export type InjectEvent =
	| { type: 'leser'; fil: string; kind: 'raw' | 'bilde' }
	| { type: 'lagret'; fil: string; lagretSom: string; mappe: 'raw' | 'bilde' }
	| { type: 'duplikat'; fil: string; finnesAllerede: string }
	| { type: 'hoppet-over'; fil: string; aarsak: string };

export interface InjectResult {
	year: number;
	yearSource: 'exif' | 'fallback';
	projectName: string;
	projectDir: string;
	stored: StoredFile[];
	skipped: Array<{ name: string; reason: string }>;
	/** Innholdsduplikater som ble avvist (ikke skrevet) med hvor de finnes fra før. */
	duplicates: Array<{ name: string; finnesAllerede: string }>;
}

const MAX_COLLISION_RETRIES = 10_000;

/**
 * Stager filene i tmp (utenfor biblioteket), leser EXIF-dato for å bestemme år,
 * og kopierer deretter med COPYFILE_EXCL til endelig navn — eksisterende filer i
 * biblioteket kan aldri overskrives.
 */
export async function inject(
	files: IncomingFile[],
	projectName: string,
	opts: InjectOptions
): Promise<InjectResult> {
	if (files.length === 0) throw new Error('Ingen filer å importere');
	const name = sanitizeProjectName(projectName);
	if (!name) throw new Error('Prosjektnavn mangler');

	const skipped: InjectResult['skipped'] = [];
	const onEvent = opts.onEvent;
	const classified = files.map((file) => ({ file, kind: classify(file.name) }));
	const accepted = classified.filter(
		(entry): entry is { file: IncomingFile; kind: 'raw' | 'image' } => {
			if (entry.kind === 'other') {
				skipped.push({ name: entry.file.name, reason: 'ikke et støttet bildeformat' });
				onEvent?.({ type: 'hoppet-over', fil: entry.file.name, aarsak: 'ikke et støttet bildeformat' });
				return false;
			}
			return true;
		}
	);
	if (accepted.length === 0) return emptyResult(name, opts, skipped);

	const duplicates: InjectResult['duplicates'] = [];
	const staging = await mkdtemp(path.join(tmpdir(), 'bilde-inject-'));
	try {
		const staged: Array<{ original: string; path: string; kind: 'raw' | 'image'; date: Date | null; hash: string }> = [];
		// Hasher sett i DENNE importen — samme innhold to ganger i én bunke er
		// også et duplikat (den første vinner, resten avvises).
		const sett = new Set<string>();
		for (const [index, { file, kind }] of accepted.entries()) {
			onEvent?.({ type: 'leser', fil: file.name, kind: kind === 'raw' ? 'raw' : 'bilde' });
			const stagedPath = path.join(staging, `${index}-${sanitizeFilename(file.name) || 'bilde'}`);
			if ('path' in file) {
				await copyFile(file.path, stagedPath, fsConstants.COPYFILE_EXCL);
			} else {
				await writeFile(stagedPath, file.data, { flag: 'wx' });
			}
			// Innholdsbasert duplikatdeteksjon: finnes dette innholdet fra før
			// (i biblioteket eller tidligere i samme bunke), skrives det IKKE.
			const hash = file.hash ?? (await sha256Fil(stagedPath));
			if (sett.has(hash)) {
				duplicates.push({ name: file.name, finnesAllerede: 'samme import' });
				onEvent?.({ type: 'duplikat', fil: file.name, finnesAllerede: 'samme import' });
				continue;
			}
			const finnesAllerede = finnesHashBeskrivelse(hash);
			if (finnesAllerede) {
				duplicates.push({ name: file.name, finnesAllerede });
				onEvent?.({ type: 'duplikat', fil: file.name, finnesAllerede });
				continue;
			}
			sett.add(hash);
			let date: Date | null = null;
			if (opts.aarOverride === undefined) {
				try {
					date = await dateTaken(stagedPath);
				} catch {
					date = null;
				}
			}
			staged.push({ original: file.name, path: stagedPath, kind, date, hash });
		}

		// Alt duplikater? Da skrives ingenting — heller ikke prosjektmapper.
		if (staged.length === 0) {
			return {
				year: (opts.now ?? (() => new Date()))().getFullYear(),
				yearSource: 'fallback',
				projectName: name,
				projectDir: '',
				stored: [],
				skipped,
				duplicates
			};
		}

		const year =
			opts.aarOverride ?? pickYear(staged.map((s) => s.date), opts.now ?? (() => new Date()));
		const yearSource: InjectResult['yearSource'] = staged.some((s) => s.date) ? 'exif' : 'fallback';
		const projectDir = path.join(opts.root, String(year), name);
		await mkdir(path.join(projectDir, 'raw'), { recursive: true });
		await mkdir(path.join(projectDir, 'bilde'), { recursive: true });

		const stored: StoredFile[] = [];
		for (const file of staged) {
			const subfolder = file.kind === 'raw' ? 'raw' : 'bilde';
			const target = await copyUnique(file.path, path.join(projectDir, subfolder), file.original);
			stored.push({ original: file.original, stored: target, subfolder });
			// Hash registreres umiddelbart, så et ny-import-forsøk av samme
			// innhold fanges opp selv om indeks-jobben ikke har rukket ennå.
			registrerHash(`${year}/${name}`, subfolder, target, file.hash);
			onEvent?.({ type: 'lagret', fil: file.original, lagretSom: target, mappe: subfolder });
		}
		return { year, yearSource, projectName: name, projectDir, stored, skipped, duplicates };
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
}

function emptyResult(name: string, opts: InjectOptions, skipped: InjectResult['skipped']): InjectResult {
	const year = (opts.now ?? (() => new Date()))().getFullYear();
	return { year, yearSource: 'fallback', projectName: name, projectDir: '', stored: [], skipped, duplicates: [] };
}

function pickYear(dates: Array<Date | null>, now: () => Date): number {
	const years = dates.filter((d): d is Date => d !== null).map((d) => d.getFullYear());
	if (years.length === 0) return now().getFullYear();
	return Math.min(...years);
}

async function copyUnique(source: string, dir: string, originalName: string): Promise<string> {
	const sanitized = sanitizeFilename(originalName) || 'bilde';
	const ext = path.extname(sanitized);
	const base = ext ? sanitized.slice(0, -ext.length) : sanitized;
	for (let attempt = 0; attempt < MAX_COLLISION_RETRIES; attempt++) {
		const candidate = attempt === 0 ? `${base}${ext}` : `${base}-${attempt}${ext}`;
		try {
			await copyFile(source, path.join(dir, candidate), fsConstants.COPYFILE_EXCL);
			return candidate;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
			throw error;
		}
	}
	throw new Error(`Fant ikke unikt filnavn for ${originalName}`);
}
