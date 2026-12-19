import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { libraryStats } from './stats';
import { PREVIEW_DIR } from './preview';
import { writeSidecar } from './xmp';

let library: string;

beforeAll(async () => {
	library = await mkdtemp(path.join(tmpdir(), 'stats-bibliotek-'));
});

afterAll(async () => {
	await rm(library, { recursive: true, force: true });
});

describe('libraryStats', () => {
	it('teller filer, byte, previews og rating-fordeling per år/prosjekt', async () => {
		const bilde = Buffer.from('jpeg-data-24-byte'.repeat(2));
		const raw = Buffer.from('raw-data-100-byte'.repeat(4));
		const webp = Buffer.from('webp-40'.repeat(4));

		const prosjekt2023 = path.join(library, '2023', 'Vinter');
		await mkdir(path.join(prosjekt2023, 'bilde'), { recursive: true });
		await mkdir(path.join(prosjekt2023, PREVIEW_DIR), { recursive: true });
		await writeFile(path.join(prosjekt2023, 'bilde', 'en.jpg'), bilde, { flag: 'wx' });
		await writeFile(path.join(prosjekt2023, 'bilde', 'to.jpg'), bilde, { flag: 'wx' });
		await writeFile(path.join(prosjekt2023, PREVIEW_DIR, 'en.jpg.webp'), webp, { flag: 'wx' });
		await writeSidecar(path.join(prosjekt2023, 'bilde', 'en.jpg'), { rating: 4, tags: [] });
		await writeSidecar(path.join(prosjekt2023, 'bilde', 'to.jpg'), { rating: 4, tags: [] });

		const prosjekt2024 = path.join(library, '2024', 'Sommer');
		await mkdir(path.join(prosjekt2024, 'raw'), { recursive: true });
		await writeFile(path.join(prosjekt2024, 'raw', 'a.raf'), raw, { flag: 'wx' });

		await mkdir(path.join(library, 'ikke-et-ar'), { recursive: true });
		await writeFile(path.join(library, 'los-fil.txt'), 'x', { flag: 'wx' });

		const stats = await libraryStats(library);

		expect(stats.years.map((y) => y.year)).toEqual([2024, 2023]);

		const vinter = stats.years[1].projects[0];
		expect(vinter.name).toBe('Vinter');
		expect(vinter.bildeCount).toBe(2);
		expect(vinter.rawCount).toBe(0);
		expect(vinter.previewCount).toBe(1);
		expect(vinter.missingPreviews).toBe(1);
		expect(vinter.bytes).toBe(bilde.length * 2);

		const sommer = stats.years[0].projects[0];
		expect(sommer.rawCount).toBe(1);
		expect(sommer.missingPreviews).toBe(1);

		expect(stats.totalRaw).toBe(1);
		expect(stats.totalBilde).toBe(2);
		expect(stats.totalPreviews).toBe(1);
		expect(stats.averagePreviewBytes).toBe(webp.length);
		expect(stats.largestPreviewBytes).toBe(webp.length);
		expect(stats.missingPreviews).toBe(2);
		expect(stats.ratings).toEqual([{ rating: 4, count: 2 }]);
	});

	it('håndterer et tomt bibliotek', async () => {
		const empty = await mkdtemp(path.join(tmpdir(), 'stats-tom-'));
		try {
			const stats = await libraryStats(empty);
			expect(stats.years).toEqual([]);
			expect(stats.totalRaw).toBe(0);
			expect(stats.totalPreviews).toBe(0);
			expect(stats.averagePreviewBytes).toBe(0);
			expect(stats.largestPreviewBytes).toBe(0);
			expect(stats.ratings).toEqual([]);
		} finally {
			await rm(empty, { recursive: true, force: true });
		}
	});
});
