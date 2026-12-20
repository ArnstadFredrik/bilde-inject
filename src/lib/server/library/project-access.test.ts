import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveInsideProject, resolveProjectDir } from './project-access';

let library: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'project-access-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
});

describe('resolveProjectDir', () => {
	it('løser et gyldig prosjekt under biblioteket', () => {
		expect(resolveProjectDir('/bib', '2024', 'Høsttur')).toBe(path.join('/bib', '2024', 'Høsttur'));
	});

	it('nekter ugyldig år og prosjektnavn', () => {
		expect(() => resolveProjectDir('/bib', '24', 'X')).toThrow();
		expect(() => resolveProjectDir('/bib', 'abcd', 'X')).toThrow();
		expect(() => resolveProjectDir('/bib', '2024', '../annet')).toThrow();
		expect(() => resolveProjectDir('/bib', '2024', 'a/b')).toThrow();
		expect(() => resolveProjectDir('/bib', '2024', '')).toThrow();
	});
});

describe('resolveInsideProject', () => {
	it('nekter sti-traversal og fremmede mapper', () => {
		const dir = resolveProjectDir(library, '2024', 'X');
		expect(() => resolveInsideProject(dir, 'raw', '../bilde/a.jpg')).toThrow();
		expect(() => resolveInsideProject(dir, 'raw', '..')).toThrow();
		expect(() => resolveInsideProject(dir, 'raw', '.')).toThrow();
		expect(() => resolveInsideProject(dir, 'raw', 'a/b.jpg')).toThrow();
		expect(() => resolveInsideProject(dir, 'raw', 'a\\b.jpg')).toThrow();
		// Rekursive skanninger bruker nå relativ mappesti — gyldig så lenge
		// segmentene er rene.
		expect(resolveInsideProject(dir, 'bilde/edited', 'a.jpg')).toBe(path.join(dir, 'bilde', 'edited', 'a.jpg'));
		expect(resolveInsideProject(dir, '', 'a.jpg')).toBe(path.join(dir, 'a.jpg'));
	});

	it('løser navnekollisjonssikre filnavn inne i prosjektet', async () => {
		const dir = resolveProjectDir(library, '2024', 'X');
		const target = resolveInsideProject(dir, 'raw', 'DSCF0001.RAF');
		expect(target).toBe(path.join(dir, 'raw', 'DSCF0001.RAF'));
		await mkdir(path.dirname(target), { recursive: true });
		await writeFile(target, 'innhold', { flag: 'wx' });
		expect(await (await import('node:fs/promises')).readFile(target, 'utf8')).toBe('innhold');
	});

	it('tillater filnavn med punktum (previews har dobbel endelse)', () => {
		const dir = resolveProjectDir(library, '2024', 'X');
		expect(resolveInsideProject(dir, 'raw', 'DSCF0001.RAF.webp')).toBe(
			path.join(dir, 'raw', 'DSCF0001.RAF.webp')
		);
	});
});
