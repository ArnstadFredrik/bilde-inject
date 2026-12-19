import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { exiftool } from './exiftool';
import { generatePreview, generatePreviews, PREVIEW_DIR, PREVIEW_MAX_EDGE } from './preview';

let library: string;
let work: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'preview-bibliotek-'));
	work = await mkdtemp(path.join(tmpdir(), 'preview-test-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
	await rm(work, { recursive: true, force: true });
});

async function jpegBytes(width = 64, height = 48): Promise<Buffer> {
	return sharp({ create: { width, height, channels: 3, background: '#7a3cc8' } }).jpeg().toBuffer();
}

async function putProject(name: string): Promise<string> {
	const dir = path.join(library, name);
	await mkdir(path.join(dir, 'raw'), { recursive: true });
	await mkdir(path.join(dir, 'bilde'), { recursive: true });
	return dir;
}

describe('preview-generering', () => {
	it('lager webp-preview av JPEG i bilde/ med riktige dimensjoner', async () => {
		const project = await putProject('enkelt');
		await writeFile(path.join(project, 'bilde', 'bilde.jpg'), await jpegBytes(1200, 800), { flag: 'wx' });

		const result = await generatePreviews(project);
		expect(result.generated).toEqual([
			{ image: 'bilde.jpg', subfolder: 'bilde', preview: 'bilde.jpg.webp', created: true }
		]);

		const previewPath = path.join(project, PREVIEW_DIR, 'bilde.jpg.webp');
		const meta = await sharp(await readFile(previewPath)).metadata();
		expect(meta.format).toBe('webp');
		expect(meta.width).toBe(1200);
		expect(meta.height).toBe(800);
	});

	it('roterer preview etter EXIF-orientering', async () => {
		const project = await putProject('orientert');
		const file = path.join(work, 'rot.jpg');
		await writeFile(file, await jpegBytes(64, 48), { flag: 'wx' });
		await exiftool(['-overwrite_original', '-Orientation=Rotate 90 CW', file]);
		await writeFile(path.join(project, 'bilde', 'rot.jpg'), await readFile(file), { flag: 'wx' });

		await generatePreviews(project);
		const meta = await sharp(
			await readFile(path.join(project, PREVIEW_DIR, 'rot.jpg.webp'))
		).metadata();
		expect(meta.width).toBe(48);
		expect(meta.height).toBe(64);
	});

	it('skalerer ned til maks 1600 px på lengste side, aldri opp', async () => {
		const project = await putProject('stor');
		await writeFile(path.join(project, 'bilde', 'stor.jpg'), await jpegBytes(2400, 1000), { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'liten.jpg'), await jpegBytes(320, 200), { flag: 'wx' });

		await generatePreviews(project);
		const stor = await sharp(await readFile(path.join(project, PREVIEW_DIR, 'stor.jpg.webp'))).metadata();
		expect(stor.width).toBe(1600);
		expect(stor.height).toBeLessThanOrEqual(1000);
		const liten = await sharp(await readFile(path.join(project, PREVIEW_DIR, 'liten.jpg.webp'))).metadata();
		expect(liten.width).toBe(320);
	});

	it('generatePreview lager preview for én fil og rører aldri eksisterende (wx)', async () => {
		const project = await putProject('perf');
		await writeFile(path.join(project, 'bilde', 'en.jpg'), await jpegBytes(PREVIEW_MAX_EDGE + 200, 600), {
			flag: 'wx'
		});

		const first = await generatePreview(project, 'bilde', 'en.jpg');
		expect(first.created).toBe(true);
		const meta = await sharp(await readFile(path.join(project, PREVIEW_DIR, 'en.jpg.webp'))).metadata();
		expect(meta.width).toBe(PREVIEW_MAX_EDGE);

		// Andre runde: eksisterende preview er urørt (created: false, samme innhold)
		const previewPath = path.join(project, PREVIEW_DIR, 'en.jpg.webp');
		const before = await readFile(previewPath);
		const second = await generatePreview(project, 'bilde', 'en.jpg');
		expect(second.created).toBe(false);
		expect(await readFile(previewPath)).toEqual(before);
	});

	it('overskriver aldri eksisterende preview (andre runde = created: false, uendret fil)', async () => {
		const project = await putProject('idempotent');
		await writeFile(path.join(project, 'bilde', 'a.jpg'), await jpegBytes(), { flag: 'wx' });
		const first = await generatePreviews(project);
		expect(first.generated[0].created).toBe(true);

		const previewPath = path.join(project, PREVIEW_DIR, 'a.jpg.webp');
		const before = await readFile(previewPath);
		const statsBefore = await stat(previewPath);

		const second = await generatePreviews(project);
		expect(second.generated[0].created).toBe(false);
		expect(await readFile(previewPath)).toEqual(before);
		const statsAfter = await stat(previewPath);
		expect(statsAfter.mtimeMs).toBe(statsBefore.mtimeMs);
	});

	it('hopper over sidecarer og uleselige filer uten å feile hele runden', async () => {
		const project = await putProject('stoy');
		await writeFile(path.join(project, 'bilde', 'ok.jpg'), await jpegBytes(), { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'ok.jpg.xmp'), 'ikke et bilde', { flag: 'wx' });
		await writeFile(path.join(project, 'bilde', 'fake.png'), Buffer.from('definitivt ikke png'), {
			flag: 'wx'
		});

		const result = await generatePreviews(project);
		expect(result.generated).toHaveLength(1);
		expect(result.generated[0].image).toBe('ok.jpg');
		expect(result.skipped).toHaveLength(1);
		expect(result.skipped[0].image).toBe('fake.png');
		expect(result.skipped[0].subfolder).toBe('bilde');
	});
});
