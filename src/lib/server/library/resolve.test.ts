import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveImage, resolvePreview } from './resolve';

let library: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'resolve-bibliotek-'));
	const project = path.join(library, '2026', 'Testprosjekt');
	await mkdir(path.join(project, 'raw'), { recursive: true });
	await mkdir(path.join(project, 'bilde'), { recursive: true });
	await mkdir(path.join(project, '.preview'), { recursive: true });
	await writeFile(path.join(project, 'bilde', 'en.jpg'), 'jpeg', { flag: 'wx' });
	await writeFile(path.join(project, 'bilde', 'en.jpg.xmp'), 'sidecar', { flag: 'wx' });
	await writeFile(path.join(project, 'raw', 'DSCF0001.RAF'), 'raf', { flag: 'wx' });
	await writeFile(path.join(project, '.preview', 'en.jpg.webp'), 'webp', { flag: 'wx' });
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
});

describe('resolveImage', () => {
	it('slår opp bilder i raw/ og bilde/ med prosjekt og absolutt sti', async () => {
		const bilde = await resolveImage(library, '2026', 'Testprosjekt', 'bilde/en.jpg');
		expect(bilde).toMatchObject({
			subfolder: 'bilde',
			file: 'en.jpg',
			absolute: path.join(library, '2026', 'Testprosjekt', 'bilde', 'en.jpg')
		});
		const raf = await resolveImage(library, '2026', 'Testprosjekt', 'raw/DSCF0001.RAF');
		expect(raf.subfolder).toBe('raw');
	});

	it('avviser ugyldige år, navn, undermapper og id-er', async () => {
		await expect(resolveImage(library, '26', 'Testprosjekt', 'bilde/en.jpg')).rejects.toThrow(
			/Ugyldig år/
		);
		await expect(resolveImage(library, '2026', '../2025/X', 'bilde/en.jpg')).rejects.toThrow(
			/Ugyldig prosjektnavn/
		);
		await expect(resolveImage(library, '2026', 'Testprosjekt', 'hemmelig/en.jpg')).rejects.toThrow(
			/Ugyldig undermappe/
		);
		await expect(resolveImage(library, '2026', 'Testprosjekt', 'en.jpg')).rejects.toThrow(
			/Ugyldig bilde-id/
		);
	});

	it('avviser sti-triks og filer som ikke finnes', async () => {
		await expect(
			resolveImage(library, '2026', 'Testprosjekt', 'bilde/../../2025/X/en.jpg')
		).rejects.toThrow(/Ugyldig filnavn|Ugyldig bilde-id/);
		await expect(
			resolveImage(library, '2026', 'Testprosjekt', 'bilde/.xmp')
		).rejects.toThrow();
		await expect(
			resolveImage(library, '2026', 'Testprosjekt', 'bilde/en.jpg.xmp')
		).rejects.toThrow(/Sidecar/);
		await expect(
			resolveImage(library, '2026', 'Testprosjekt', 'bilde/finnes-ikke.jpg')
		).rejects.toThrow(/Finner ikke bildet/);
	});
});

describe('resolvePreview', () => {
	it('slår opp webp-previews i .preview/', async () => {
		const preview = await resolvePreview(library, '2026', 'Testprosjekt', 'bilde', 'en.jpg.webp');
		expect(preview).toBe(path.join(library, '2026', 'Testprosjekt', '.preview', 'en.jpg.webp'));
	});

	it('avviser alt som ikke er webp eller utenfor .preview', async () => {
		await expect(
			resolvePreview(library, '2026', 'Testprosjekt', 'bilde', 'en.jpg')
		).rejects.toThrow(/Ugyldig preview/);
		await expect(
			resolvePreview(library, '2026', 'Testprosjekt', 'hemmelig', 'en.jpg.webp')
		).rejects.toThrow(/Ugyldig undermappe/);
		await expect(
			resolvePreview(library, '2026', 'Testprosjekt', 'bilde', 'en.jpg.xmp')
		).rejects.toThrow(/Sidecar/);
		await expect(
			resolvePreview(library, '2026', 'Testprosjekt', 'bilde', '../../raw/DSCF0001.RAF.webp')
		).rejects.toThrow(/Ugyldig filnavn/);
	});
});
