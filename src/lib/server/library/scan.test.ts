import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { generatePreviews } from './preview';
import { listProjects, listYears, scanProject } from './scan';
import { writeSidecar } from './xmp';

let library: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'scan-bibliotek-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
});

async function jpegBytes(width = 64, height = 48): Promise<Buffer> {
	return sharp({ create: { width, height, channels: 3, background: '#c05a3c' } }).jpeg().toBuffer();
}

describe('scan', () => {
	it('lister år (kun 4-sifrede mapper) og prosjekter med bildeantall', async () => {
		const project = path.join(library, '2023', 'Vinter');
		await mkdir(path.join(project, 'bilde'), { recursive: true });
		await writeFile(path.join(project, 'bilde', 'en.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'to.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'en.jpg.xmp'), 'sidecar', { flag: 'wx' });
		await mkdir(path.join(library, '2024'), { recursive: true });
		await mkdir(path.join(library, 'diverse-mappe'), { recursive: true });

		const years = await listYears(library);
		expect(years).toEqual([2024, 2023]);
		const projects = await listProjects(library, 2023);
		expect(projects).toEqual([{ year: 2023, name: 'Vinter', imageCount: 2 }]);
		expect(await listProjects(library, 2025)).toEqual([]);
	});

	it('gir full oversikt med preview og sidecar-metadata per bilde', async () => {
		const project = path.join(library, '2022', 'Full');
		await mkdir(path.join(project, 'raw'), { recursive: true });
		await mkdir(path.join(project, 'bilde'), { recursive: true });
		const medPreview = path.join(project, 'bilde', 'valgt.jpg');
		await writeFile(medPreview, await jpegBytes(), { flag: 'wx' });
		await writeSidecar(medPreview, { rating: 5, tags: ['utvalgt', 'familie'] });
		const utenPreview = path.join(project, 'bilde', 'upålagt.jpg');
		await writeFile(utenPreview, await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'raw', 'DSCF0001.RAF'), 'RAF-innhold', { flag: 'wx' });
		await generatePreviews(project);

		const detail = await scanProject(library, 2022, 'Full');
		expect(detail.name).toBe('Full');
		expect(detail.images).toHaveLength(3);

		const valgt = detail.images.find((image) => image.file === 'valgt.jpg');
		expect(valgt).toMatchObject({
			subfolder: 'bilde',
			preview: 'valgt.jpg.webp',
			rating: 5,
			tags: ['utvalgt', 'familie']
		});
		const upa = detail.images.find((image) => image.file === 'upålagt.jpg');
		expect(upa).toMatchObject({ rating: 0, tags: [] });
		expect(upa?.preview).toBe('upålagt.jpg.webp');
		const raf = detail.images.find((image) => image.file === 'DSCF0001.RAF');
		expect(raf).toMatchObject({ subfolder: 'raw', preview: null, rating: 0, tags: [] });
	});

	it('leser .rrdata (RapidRAW JSON) som reservemeta når bildet mangler XMP', async () => {
		const project = path.join(library, '2021', 'RapidRAW');
		await mkdir(path.join(project, 'raw'), { recursive: true });
		// pick-flagg + 5 stjerner, ingen XMP-sidecar
		await writeFile(path.join(project, 'raw', 'IMG_2231.NEF'), 'NEF-innhold', { flag: 'wx' });
		await writeFile(
			path.join(project, 'raw', 'IMG_2231.NEF.rrdata'),
			JSON.stringify({ version: 1, rating: 5, flag: 'pick', tags: null, adjustments: {} }),
			{ flag: 'wx' }
		);
		// reject-flagg → appens avvis-semantikk (rating −1)
		await writeFile(path.join(project, 'raw', 'IMG_2232.NEF'), 'NEF-innhold', { flag: 'wx' });
		await writeFile(
			path.join(project, 'raw', 'IMG_2232.NEF.rrdata'),
			JSON.stringify({ version: 1, rating: 3, flag: 'reject', tags: ['gris'] }),
			{ flag: 'wx' }
		);
		// XMP vinner over .rrdata
		await writeFile(path.join(project, 'raw', 'IMG_2233.NEF'), 'NEF-innhold', { flag: 'wx' });
		await writeSidecar(path.join(project, 'raw', 'IMG_2233.NEF'), { rating: 2, tags: ['xmp'] });
		await writeFile(
			path.join(project, 'raw', 'IMG_2233.NEF.rrdata'),
			JSON.stringify({ version: 1, rating: 5, flag: 'pick', tags: ['rrdata'] }),
			{ flag: 'wx' }
		);

		const detail = await scanProject(library, 2021, 'RapidRAW');
		expect(detail.images).toHaveLength(3);
		expect(detail.images.find((i) => i.file === 'IMG_2231.NEF')).toMatchObject({
			rating: 5,
			flag: true,
			tags: []
		});
		expect(detail.images.find((i) => i.file === 'IMG_2232.NEF')).toMatchObject({
			rating: -1,
			flag: false,
			tags: ['gris']
		});
		// XMP-sidecar har forrang når begge finnes
		expect(detail.images.find((i) => i.file === 'IMG_2233.NEF')).toMatchObject({
			rating: 2,
			flag: false,
			tags: ['xmp']
		});
	});

	it('skanner hele prosjektmappen rekursivt og respekterer ekskluderingslisten', async () => {
		const project = path.join(library, '2020', 'Historisk');
		await mkdir(path.join(project, 'export'), { recursive: true });
		await mkdir(path.join(project, 'bilde', 'redigert'), { recursive: true });
		await mkdir(path.join(project, 'raw'), { recursive: true });
		await mkdir(path.join(project, '.preview'), { recursive: true });
		// Bildel i prosjektroten (historiske prosjekter er ikke alltid delt)
		await writeFile(path.join(project, 'rot.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'redigert', 'best.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'raw', '0001.RAF'), 'RAF', { flag: 'wx' });
		// eksport-mappen og ferdig*-filer er ekskludert (standardlisten)
		await writeFile(path.join(project, 'export', 'ferdig.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'ferdig-redigert.jpg'), await jpegBytes(), { flag: 'wx' });
		await mkdir(path.join(project, '.preview'), { recursive: true });
		await writeFile(path.join(project, '.preview', 'rot.jpg.webp'), await jpegBytes(), { flag: 'wx' });

		const detail = await scanProject(library, 2020, 'Historisk');
		expect(detail.images).toHaveLength(3); // rot.jpg, best.jpg, 0001.RAF
		expect(detail.images.find((i) => i.file === 'rot.jpg')).toMatchObject({
			subfolder: '',
			raw: false,
			preview: 'rot.jpg.webp'
		});
		expect(detail.images.find((i) => i.file === 'best.jpg')).toMatchObject({
			subfolder: 'bilde/redigert',
			raw: false
		});
		expect(detail.images.find((i) => i.file === '0001.RAF')).toMatchObject({
			subfolder: 'raw',
			raw: true
		});
		// Ingen ekskluderte filer i lista
		expect(detail.images.some((i) => i.file.includes('ferdig'))).toBe(false);
		expect(detail.images.some((i) => i.subfolder === 'export')).toBe(false);
	});

	it('avviser ugyldige år, sti-triks og prosjekter som ikke finnes', async () => {
		await expect(scanProject(library, 22, 'Full')).rejects.toThrow(/Ugyldig år/);
		await expect(scanProject(library, 2022, '../2023')).rejects.toThrow(/Ugyldig prosjektnavn/);
		await expect(scanProject(library, 2022, 'FinnesIkke')).rejects.toThrow(/Finner ikke prosjektet/);
	});
});
