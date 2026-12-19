import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';

// RAF-grenen mockes: vi har ingen ekte Fujifilm-RAF å teste med her.
vi.mock('./exiftool', () => ({ exiftool: vi.fn() }));
const { exiftool } = await import('./exiftool');
const mocked = vi.mocked(exiftool);

const { generatePreviews, PREVIEW_DIR } = await import('./preview');

let library: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'preview-raf-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
});

async function jpegBytes(): Promise<Buffer> {
	return sharp({ create: { width: 96, height: 64, channels: 3, background: '#409070' } }).jpeg().toBuffer();
}

async function putRafProject(name: string): Promise<string> {
	const dir = path.join(library, name);
	await mkdir(path.join(dir, 'raw'), { recursive: true });
	await mkdir(path.join(dir, 'bilde'), { recursive: true });
	await writeFile(path.join(dir, 'raw', 'DSCF9999.RAF'), Buffer.from('FUJIFILMCCD-RAW ', 'ascii'), {
		flag: 'wx'
	});
	return dir;
}

beforeEach(() => {
	mockReset();
});

function mockReset() {
	mocked.mockReset();
	mocked.mockResolvedValue({ stdout: Buffer.alloc(0), stderr: '' });
}

describe('preview av RAF (med exiftool mock)', () => {
	it('henter JpgFromRaw og konverterer til webp', async () => {
		const jpeg = await jpegBytes();
		mocked.mockResolvedValue({ stdout: jpeg, stderr: '' });
		const project = await putRafProject('med-jpg');

		const result = await generatePreviews(project);
		expect(result.generated).toEqual([
			{ image: 'DSCF9999.RAF', subfolder: 'raw', preview: 'DSCF9999.RAF.webp', created: true }
		]);
		expect(mocked).toHaveBeenCalledWith(['-b', '-JpgFromRaw', path.join(project, 'raw', 'DSCF9999.RAF')]);

		const meta = await sharp(
			await readFile(path.join(project, PREVIEW_DIR, 'DSCF9999.RAF.webp'))
		).metadata();
		expect(meta.format).toBe('webp');
	});

	it('faller tilbake på PreviewImage når JpgFromRaw mangler', async () => {
		const project = await putRafProject('fallback');
		const jpeg = await jpegBytes();
		mocked.mockImplementation(async (args) => {
			if (args.includes('-JpgFromRaw')) return { stdout: Buffer.alloc(0), stderr: '' };
			if (args.includes('-PreviewImage')) return { stdout: jpeg, stderr: '' };
			return { stdout: Buffer.alloc(0), stderr: '' };
		});

		const result = await generatePreviews(project);
		expect(result.generated[0].created).toBe(true);
		expect(mocked).toHaveBeenCalledWith(['-b', '-PreviewImage', path.join(project, 'raw', 'DSCF9999.RAF')]);
	});

	it('rapporterer skip når ingen innebygd JPEG finnes', async () => {
		const project = await putRafProject('ingen');
		const result = await generatePreviews(project);
		expect(result.generated).toHaveLength(0);
		expect(result.skipped[0]).toMatchObject({ image: 'DSCF9999.RAF', subfolder: 'raw' });
	});
});
