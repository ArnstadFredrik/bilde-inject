import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { beregnTre, treFingeravtrykk } from './tre-cache';

/**
 * Fingeravtrykk og tre-beregning mot en temp-bibliotek.
 * Skriver KUN i temp-mappen — aldri mot det ekte biblioteket.
 */
let rot: string;

beforeAll(async () => {
	rot = await mkdtemp(path.join(tmpdir(), 'bilde-inject-tre-'));
	await mkdir(path.join(rot, '2026/Julekortbilder/raw'), { recursive: true });
	await mkdir(path.join(rot, '2026/Julekortbilder/.preview'), { recursive: true });
	await mkdir(path.join(rot, '2026/Filip Fødsel/bilde'), { recursive: true });
	await mkdir(path.join(rot, '2026/Filip Fødsel/eksport'), { recursive: true });
	await writeFile(path.join(rot, '2026/Julekortbilder/raw/DSCF0001.RAF'), 'x');
	await writeFile(path.join(rot, '2026/Julekortbilder/raw/DSCF0001.RAF.xmp'), 'x');
	await writeFile(path.join(rot, '2026/Julekortbilder/.preview/DSCF0001.RAF.webp'), 'x');
	await writeFile(path.join(rot, '2026/Filip Fødsel/bilde/b1.jpg'), 'x');
	await writeFile(path.join(rot, '2026/Filip Fødsel/eksport/ferdig-b1.jpg'), 'x');
	await writeFile(path.join(rot, 'lesmeg.txt'), 'x');
});

afterAll(async () => {
	await rm(rot, { recursive: true, force: true });
});

describe('treFingeravtrykk', () => {
	it('gjenkjenner år, prosjekter og bildefiler', async () => {
		const fp = await treFingeravtrykk(rot);
		expect(fp).toContain('P 2026/Julekortbilder');
		expect(fp).toContain('DSCF0001.RAF');
		expect(fp).toContain('b1.jpg');
	});

	it('er urørt av sidecarer, .preview og ikke-bilder', async () => {
		const foer = await treFingeravtrykk(rot);
		// Rating-skriv og preview-generering (typiske app-skriv):
		await writeFile(path.join(rot, '2026/Julekortbilder/raw/DSCF0001.RAF.xmp'), 'ny-rating');
		await writeFile(path.join(rot, '2026/Filip Fødsel/bilde/b1.rrdata'), '{}');
		await writeFile(path.join(rot, '2026/Julekortbilder/.preview/DSCF0002.RAF.webp'), 'x');
		await writeFile(path.join(rot, 'notat.txt'), 'x');
		const etter = await treFingeravtrykk(rot);
		expect(etter).toBe(foer);
	});

	it('endres når et bilde legges til eller fjernes', async () => {
		const foer = await treFingeravtrykk(rot);
		await writeFile(path.join(rot, '2026/Filip Fødsel/bilde/b2.jpg'), 'x');
		const etterLeggTil = await treFingeravtrykk(rot);
		expect(etterLeggTil).not.toBe(foer);
		await rm(path.join(rot, '2026/Filip Fødsel/bilde/b2.jpg'));
		const etterFjern = await treFingeravtrykk(rot);
		expect(etterFjern).toBe(foer);
	});

	it('sorterer stabilt uavhengig av readdir-rekkefølge', async () => {
		const en = await treFingeravtrykk(rot);
		const to = await treFingeravtrykk(rot);
		expect(en).toBe(to);
	});
});

describe('beregnTre', () => {
	it('listet år og prosjekter med bildeantall og href', async () => {
		const tre = await beregnTre(rot);
		expect(tre.years).toEqual([2026]);
		const julekort = tre.projects.find((p) => p.name === 'Julekortbilder');
		const filip = tre.projects.find((p) => p.name === 'Filip Fødsel');
		expect(julekort?.imageCount).toBe(1); // sidecar og preview teller ikke
		expect(filip?.imageCount).toBe(1); // eksport/ er ekskludert
		expect(julekort?.href).toBe('/prosjekt/2026/Julekortbilder');
	});
});
