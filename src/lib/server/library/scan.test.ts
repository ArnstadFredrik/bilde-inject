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

	it('avviser ugyldige år, sti-triks og prosjekter som ikke finnes', async () => {
		await expect(scanProject(library, 22, 'Full')).rejects.toThrow(/Ugyldig år/);
		await expect(scanProject(library, 2022, '../2023')).rejects.toThrow(/Ugyldig prosjektnavn/);
		await expect(scanProject(library, 2022, 'FinnesIkke')).rejects.toThrow(/Finner ikke prosjektet/);
	});
});
