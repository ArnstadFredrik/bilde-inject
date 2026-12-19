import { mkdtemp, mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { exiftool } from './exiftool';
import { inject, type IncomingFile, type InjectEvent } from './inject';

let library: string;
let work: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'bibliotek-'));
	work = await mkdtemp(path.join(tmpdir(), 'inject-test-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
	await rm(work, { recursive: true, force: true });
});

async function plainJpeg(): Promise<Buffer> {
	return sharp({
		create: { width: 64, height: 48, channels: 3, background: { r: 120, g: 60, b: 200 } }
	})
		.jpeg()
		.toBuffer();
}

/** Lager en JPEG med EXIF DateTimeOriginal skrevet inn (via exiftool selv). */
async function jpegWithDate(date: string): Promise<Buffer> {
	const file = path.join(work, `med-exif-${date.replaceAll(':', '')}.jpg`);
	await writeFile(file, await plainJpeg(), { flag: 'wx' });
	await exiftool(['-overwrite_original', `-DateTimeOriginal=${date}`, file]);
	return readFile(file);
}

function fakeRaf(bytes = 2048): Buffer {
	const header = Buffer.from('FUJIFILMCCD-RAW ', 'ascii');
	return Buffer.concat([header, Buffer.alloc(bytes - header.length, 7)]);
}

describe('inject', () => {
	it('sorterer RAF i raw/ og JPEG i bilde/', async () => {
		const result = await inject(
			[
				{ name: 'DSCF0001.RAF', data: fakeRaf() },
				{ name: 'DSCF0001.JPG', data: await plainJpeg() }
			],
			'Fjelltur',
			{ root: library }
		);
		expect(result.projectDir).toBe(path.join(library, String(result.year), 'Fjelltur'));
		const raw = await readFile(path.join(result.projectDir, 'raw', 'DSCF0001.RAF'));
		expect(raw.subarray(0, 16).toString('ascii')).toBe('FUJIFILMCCD-RAW ');
		const jpg = await readFile(path.join(result.projectDir, 'bilde', 'DSCF0001.JPG'));
		expect(jpg.length).toBeGreaterThan(0);
		expect(result.stored.map((s) => s.subfolder).sort()).toEqual(['bilde', 'raw']);
	});

	it('sender per-fil hendelser i rekkefølge til onEvent', async () => {
		const events: InjectEvent[] = [];
		await inject(
			[
				{ name: 'DSCF0001.RAF', data: fakeRaf() },
				{ name: 'notat.txt', data: Buffer.from('ikke et bilde') },
				{ name: 'DSCF0001.JPG', data: await plainJpeg() }
			],
			'Hendelser',
			{ root: library, onEvent: (event) => events.push(event) }
		);
		expect(events.map((e) => `${e.type}:${e.fil}`)).toEqual([
			'hoppet-over:notat.txt',
			'leser:DSCF0001.RAF',
			'leser:DSCF0001.JPG',
			'lagret:DSCF0001.RAF',
			'lagret:DSCF0001.JPG'
		]);
		const rawHendelse = events.find((e) => e.type === 'lagret' && e.fil === 'DSCF0001.RAF');
		expect(rawHendelse?.type === 'lagret' && rawHendelse.mappe).toBe('raw');
		const jpgHendelse = events.find((e) => e.type === 'lagret' && e.fil === 'DSCF0001.JPG');
		expect(jpgHendelse?.type === 'lagret' && jpgHendelse.lagretSom).toBe('DSCF0001.JPG');
	});

	it('bruker EXIF-år (tidligste DateTimeOriginal) som prosjektår', async () => {
		const result = await inject([{ name: 'sommmer.jpg', data: await jpegWithDate('2024:07:15 12:00:00') }], 'Sommer', {
			root: library
		});
		expect(result.year).toBe(2024);
		expect(result.yearSource).toBe('exif');
		await expect(readFile(path.join(library, '2024', 'Sommer', 'bilde', 'sommmer.jpg'))).resolves.toBeTruthy();
	});

	it('faller tilbake på opplastingsår når EXIF mangler', async () => {
		const result = await inject([{ name: 'uten-exif.jpg', data: await plainJpeg() }], 'Uten exif', {
			root: library,
			now: () => new Date('2026-12-19T12:00:00Z')
		});
		expect(result.year).toBe(2026);
		expect(result.yearSource).toBe('fallback');
	});

	it('rører aldri eksisterende filer ved navnekollisjon (innhold og mtime)', async () => {
		const dir = path.join(library, '2020', 'Kollisjon', 'bilde');
		await mkdir(dir, { recursive: true });
		const existingPath = path.join(dir, 'eksempel.jpg');
		await writeFile(existingPath, 'gammelt innhold', { flag: 'wx' });
		const oldMtime = new Date('2020-01-01T00:00:00Z');
		await utimes(existingPath, oldMtime, oldMtime);

		const result = await inject([{ name: 'eksempel.jpg', data: await plainJpeg() }], 'Kollisjon', {
			root: library,
			now: () => new Date('2020-06-01T00:00:00Z')
		});

		expect(result.stored[0].stored).toBe('eksempel-1.jpg');
		expect(await readFile(existingPath, 'utf8')).toBe('gammelt innhold');
		const stats = await (await import('node:fs/promises')).stat(existingPath);
		expect(stats.mtimeMs).toBe(oldMtime.getTime());
	});

	it('samme prosjektnavn i to inject-kall lander i samme prosjektmappe', async () => {
		// Per-fil-opplastingen kjører ett inject-kall per fil — de må samles
		// i samme år/prosjekt uten å røre hverandres filer.
		const a = await inject([{ name: 'a.jpg', data: await plainJpeg() }], 'Samme', {
			root: library,
			now: () => new Date('2025-01-01T00:00:00Z')
		});
		const b = await inject([{ name: 'b.jpg', data: await plainJpeg() }], 'Samme', {
			root: library,
			now: () => new Date('2025-01-02T00:00:00Z')
		});
		expect(b.projectDir).toBe(a.projectDir);
		expect(b.stored[0].stored).toBe('b.jpg');
		await expect(readFile(path.join(a.projectDir, 'bilde', 'a.jpg'))).resolves.toBeTruthy();
		await expect(readFile(path.join(b.projectDir, 'bilde', 'b.jpg'))).resolves.toBeTruthy();
	});

	it('avviser farlige prosjektnavn og sti-deler i filnavn', async () => {
		await expect(inject([{ name: 'a.jpg', data: await plainJpeg() }], '', { root: library })).rejects.toThrow(
			/Prosjektnavn/
		);
		await expect(inject([{ name: 'a.jpg', data: await plainJpeg() }], '..', { root: library })).rejects.toThrow(
			/Prosjektnavn/
		);
		const result = await inject([{ name: '../../ont/fil.jpg', data: await plainJpeg() }], 'Skumle navn', {
			root: library
		});
		expect(result.stored[0].stored).toBe('fil.jpg');
		expect(result.stored[0].subfolder).toBe('bilde');
	});

	it('hopper over filer som ikke er bilder, og skriver dem ikke', async () => {
		const result = await inject(
			[
				{ name: 'video.MOV', data: Buffer.from('fakefilm') },
				{ name: 'notat.txt', data: Buffer.from('hei') },
				{ name: 'gyldig.jpg', data: await plainJpeg() }
			],
			'Skipped-test',
			{ root: library }
		);
		expect(result.skipped).toEqual([
			{ name: 'video.MOV', reason: 'ikke et støttet bildeformat' },
			{ name: 'notat.txt', reason: 'ikke et støttet bildeformat' }
		]);
		expect(result.stored).toHaveLength(1);
		expect(result.stored[0].stored).toBe('gyldig.jpg');
	});
});

describe('inject — sikkerhetsinvariant', () => {
	it('feiler (og skriver ingenting) når årstallet finnes som fil fra før', async () => {
		await writeFile(path.join(library, '2030'), 'jeg er en fil, ikke en mappe', { flag: 'wx' });
		await expect(
			inject([{ name: 'a.jpg', data: await plainJpeg() }], 'Aldri overskriv', {
				root: library,
				now: () => new Date('2030-01-01T00:00:00Z')
			})
		).rejects.toThrow();
	});
});
