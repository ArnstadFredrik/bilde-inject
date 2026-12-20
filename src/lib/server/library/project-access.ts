import path from 'node:path';
import { sanitizeProjectName } from './paths';

const YEAR_RE = /^\d{4}$/;
const SEGMENT_RE = /^[^/\\]+$/;

/**
 * Løser et prosjekt til en sti under biblioteket, med samme validering som
 * scanProject. Kaster ved ugyldig år eller prosjektnavn.
 */
export function resolveProjectDir(root: string, year: string, name: string): string {
	if (!YEAR_RE.test(year)) throw new Error(`Ugyldig år: ${year}`);
	const safeName = sanitizeProjectName(name);
	if (!safeName || safeName !== name) throw new Error(`Ugyldig prosjektnavn: ${name}`);
	return path.join(root, year, safeName);
}

/**
 * Løser en fil inne i et prosjekt uten at noe av input kan unnslippe
 * prosjektet: subfolder er en relativ mappesti ('' = roten, 'raw',
 * 'bilde/edited', …) med trygge segmenter, og filnavnet ett enkelt segment.
 * (Biblioteket er read-only utenom nye filer og sidecarer — se AGENTS.md.)
 */
export function resolveInsideProject(projectDir: string, subfolder: string, file: string): string {
	const segmenter = subfolder === '' ? [] : subfolder.split('/');
	for (const segment of segmenter) {
		if (!SEGMENT_RE.test(segment) || segment === '.' || segment === '..') {
			throw new Error(`Ugyldig mappe: ${subfolder}`);
		}
	}
	if (!SEGMENT_RE.test(file) || file === '.' || file === '..') {
		throw new Error(`Ugyldig filnavn: ${file}`);
	}
	return path.join(projectDir, ...segmenter, file);
}
