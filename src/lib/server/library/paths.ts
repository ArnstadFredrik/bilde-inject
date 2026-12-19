import path from 'node:path';

const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f]/g;

/** Fjern sti-deler og tegn som ikke hører hjemme i et filnavn. */
export function sanitizeFilename(name: string): string {
	const base = name.split(/[/\\]/).pop() ?? '';
	let s = base
		.normalize('NFC')
		.replace(FORBIDDEN, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^\.+/, '');
	if (s.length > 180) s = s.slice(0, 180).trim();
	return s;
}

/** Prosjektnavn blir mappenavn — kun rimelige skilletegn, aldri sti-deler. */
export function sanitizeProjectName(name: string): string {
	let s = name
		.normalize('NFC')
		.replace(FORBIDDEN, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^\.+/, '');
	if (s.length > 80) s = s.slice(0, 80).trim();
	return s;
}

const RAW_EXTENSIONS = new Set(['.raf', '.cr3', '.cr2', '.nef', '.arw', '.dng', '.rw2', '.orf']);
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.heic', '.avif', '.gif', '.bmp']);

export type FileKind = 'raw' | 'image' | 'other';

export function classify(filename: string): FileKind {
	const ext = path.extname(filename).toLowerCase();
	if (RAW_EXTENSIONS.has(ext)) return 'raw';
	if (IMAGE_EXTENSIONS.has(ext)) return 'image';
	return 'other';
}
