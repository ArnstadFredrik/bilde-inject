import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { readSidecar, writeSidecar } from './xmp';
import { PREVIEW_DIR, PREVIEW_MAX_EDGE } from './preview';
import { vedlikeholdProsjekt } from './vedlikehold';

let library: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'vedlikehold-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
});

async function jpegBytes(width = 1200, height = 800): Promise<Buffer> {
	return sharp({ create: { width, height, channels: 3, background: '#2a6f4e' } }).jpeg().toBuffer();
}

describe('vedlikeholdProsjekt', () => {
	it('lager XMP og preview der de mangler, og gjenbruker eksisterende urørt', async () => {
		const projectDir = path.join(library, '2023', 'Vedlikehold');
		await mkdir(path.join(projectDir, 'raw'), { recursive: true });
		await mkdir(path.join(projectDir, 'bilde'), { recursive: true });
		await mkdir(path.join(projectDir, PREVIEW_DIR), { recursive: true });

		// a.jpg: sidecar finnes fra før med rating 3 — skal GJENBRUKES urørt
		await writeFile(path.join(projectDir, 'bilde', 'a.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeSidecar(path.join(projectDir, 'bilde', 'a.jpg'), { rating: 3, tags: ['familie'] });
		const sidecarFoer = await readFile(path.join(projectDir, 'bilde', 'a.jpg.xmp'), 'utf8');

		// b.jpg: verken sidecar eller preview
		await writeFile(path.join(projectDir, 'bilde', 'b.jpg'), await jpegBytes(2400, 1200), {
			flag: 'wx'
		});

		const events: Array<{ type: string; navn?: string; utfall?: string; sidecar?: string }> = [];
		const resultat = await vedlikeholdProsjekt(projectDir, (event) => events.push(event));

		expect(resultat.total).toBe(2);
		expect(resultat.sidecarerNy).toBe(1);
		expect(resultat.sidecarerGjenbrukt).toBe(1);
		expect(resultat.previewsLaget).toBe(2);
		expect(resultat.previewsFantes).toBe(0);

		// Eksisterende sidecar er urørt — rating 3 er bevart, ikke nullstilt
		expect(await readFile(path.join(projectDir, 'bilde', 'a.jpg.xmp'), 'utf8')).toBe(sidecarFoer);
		expect(await readSidecar(path.join(projectDir, 'bilde', 'a.jpg'))).toMatchObject({
			rating: 3,
			tags: ['familie']
		});
		// Manglende sidecar er laget med rating 0
		expect(await readSidecar(path.join(projectDir, 'bilde', 'b.jpg'))).toMatchObject({
			rating: 0,
			tags: []
		});

		// Previews er laget og skalert riktig
		const meta = await sharp(await readFile(path.join(projectDir, PREVIEW_DIR, 'b.jpg.webp'))).metadata();
		expect(meta.width).toBe(PREVIEW_MAX_EDGE);

		// Hendelsesflyten: start → fil per bilde → fullfort
		expect(events[0].type).toBe('start');
		expect(events.filter((e) => e.type === 'fil').map((e) => e.navn)).toEqual(['a.jpg', 'b.jpg']);
		expect(events.at(-1)?.type).toBe('fullfort');
	});

	it('genererer ikke på nytt når alt finnes (preview-fantes, ingen sidecarer laget)', async () => {
		const projectDir = path.join(library, '2023', 'Vedlikehold');
		const events: Array<{ type: string; utfall?: string; sidecar?: string }> = [];
		const resultat = await vedlikeholdProsjekt(projectDir, (event) => events.push(event));

		expect(resultat.previewsLaget).toBe(0);
		expect(resultat.previewsFantes).toBe(2);
		expect(resultat.sidecarerNy).toBe(0);
		expect(resultat.sidecarerGjenbrukt).toBe(2);
		expect(events.filter((e) => e.type === 'fil').every((e) => e.utfall === 'preview-fantes')).toBe(
			true
		);
	});
});
