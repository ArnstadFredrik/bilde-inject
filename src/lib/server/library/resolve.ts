import { stat } from 'node:fs/promises';
import path from 'node:path';
import { PREVIEW_DIR } from './preview';
import { sanitizeFilename, sanitizeProjectName } from './paths';

const YEAR_RE = /^\d{4}$/;
const SUBFOLDERS = ['raw', 'bilde'] as const;

export type Subfolder = (typeof SUBFOLDERS)[number];

export interface ResolvedImage {
	projectDir: string;
	subfolder: Subfolder;
	file: string;
	absolute: string;
}

export function parseYear(value: string): number {
	if (!YEAR_RE.test(value)) throw new Error(`Ugyldig år: ${value}`);
	return Number(value);
}

function projectDir(root: string, year: number, name: string): string {
	const safeName = sanitizeProjectName(name);
	if (!safeName || safeName !== name) throw new Error(`Ugyldig prosjektnavn: ${name}`);
	return path.join(root, String(year), safeName);
}

function safeFile(file: string): string {
	if (!file || file === '.' || file === '..' || file !== sanitizeFilename(file)) {
		throw new Error(`Ugyldig filnavn: ${file}`);
	}
	if (file.endsWith('.xmp')) throw new Error(`Sidecar-filer kan ikke adresseres direkte: ${file}`);
	return file;
}

/**
 * Slår opp et bilde i et prosjekt ut fra en id som «raw/DSCF0001.RAF».
 * Kaster hvis noe av det ikke validerer — kan aldri lande utenfor
 * <prosjekt>/raw/ eller <prosjekt>/bilde/.
 */
export async function resolveImage(
	root: string,
	yearValue: string,
	name: string,
	id: string
): Promise<ResolvedImage> {
	const year = parseYear(String(yearValue));
	const dir = projectDir(root, year, name);
	const slash = id.indexOf('/');
	if (slash === -1) throw new Error(`Ugyldig bilde-id: ${id}`);
	const subfolder = id.slice(0, slash);
	if (!SUBFOLDERS.includes(subfolder as Subfolder)) {
		throw new Error(`Ugyldig undermappe: ${subfolder}`);
	}
	const file = safeFile(id.slice(slash + 1));
	const absolute = path.join(dir, subfolder, file);
	const info = await stat(absolute).catch(() => null);
	if (!info?.isFile()) throw new Error(`Finner ikke bildet ${id} i ${year}/${name}`);
	return { projectDir: dir, subfolder: subfolder as Subfolder, file, absolute };
}

/** Slår opp en webp-preview i <prosjekt>/.preview/ med samme sikkerhet. */
export async function resolvePreview(
	root: string,
	yearValue: string,
	name: string,
	subfolder: string,
	previewFile: string
): Promise<string> {
	const year = parseYear(String(yearValue));
	const dir = projectDir(root, year, name);
	if (!SUBFOLDERS.includes(subfolder as Subfolder)) {
		throw new Error(`Ugyldig undermappe: ${subfolder}`);
	}
	const file = safeFile(previewFile);
	if (!file.endsWith('.webp')) throw new Error(`Ugyldig preview-fil: ${previewFile}`);
	const absolute = path.join(dir, PREVIEW_DIR, file);
	const info = await stat(absolute).catch(() => null);
	if (!info?.isFile()) throw new Error(`Finner ikke preview ${subfolder}/${file} i ${year}/${name}`);
	return absolute;
}
