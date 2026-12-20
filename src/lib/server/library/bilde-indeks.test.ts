import { mkdtemp, mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * SETTINGS_DB MÅ settes FØR modulene importeres — settings.ts leser env
 * ved modul-last (DB_STI-resolution). Uten hoisting havner testene i
 * prosjektets dev-db.
 */
const { DB_FIL } = vi.hoisted(() => {
	// TMPDIR-variant uten import-avhengighet (hoisted blokk kjører før imports).
	const fil = `${process.env.TMPDIR || '/tmp'}/bilde-inject-idx-test-${process.pid}.db`;
	process.env.SETTINGS_DB = fil;
	return { DB_FIL: fil };
});
import {
	erIndeksert,
	hentIndekserteBilder,
	indekserProsjekt,
	lagretFingeravtrykk,
	oppdaterBildeMeta,
	prosjektFingeravtrykk,
	leggIXmpKo,
	tvingFullIndeksering
} from './bilde-indeks';
import { readRrdata, skrivRrdata } from './rrdata';
import { dbInstans, initDb } from './settings';

/** Testene kjører mot en separat db (SETTINGS_DB satt i tests/setup? nei — her). */
let rot: string;
let dbSti: string;

const XMP = (rating: number) =>
	`<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmp:Rating="${rating}"/>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

beforeAll(async () => {
	rot = await mkdtemp(path.join(tmpdir(), 'bilde-inject-idx-'));
	dbSti = DB_FIL;
	await mkdir(path.join(rot, '2026/Testprosjekt/raw'), { recursive: true });
	await mkdir(path.join(rot, '2026/Testprosjekt/.preview'), { recursive: true });
	await writeFile(path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF'), 'rawdata');
	await writeFile(path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF.xmp'), XMP(3));
	await writeFile(path.join(rot, '2026/Testprosjekt/.preview/DSCF0001.RAF.webp'), 'preview');
});

afterAll(async () => {
	await rm(rot, { recursive: true, force: true });
	delete process.env.SETTINGS_DB;
});

describe('bilde-indeks', () => {
	beforeEach(() => {
		initDb();
		dbInstans().prepare('DELETE FROM xmp_ko').run();
	});

	it('indekserer bilder med meta fra sidecar og preview-status', async () => {
		const antall = await indekserProsjekt(rot, 2026, 'Testprosjekt');
		expect(antall).toBe(1);
		const bilder = hentIndekserteBilder(2026, 'Testprosjekt');
		expect(bilder).toHaveLength(1);
		expect(bilder[0]).toMatchObject({
			file: 'DSCF0001.RAF',
			subfolder: 'raw',
			raw: true,
			preview: 'DSCF0001.RAF.webp',
			rating: 3,
			flag: false
		});
	});

	it('gjenbruker db-raden når filen er uendret (inkrementelt)', async () => {
		// Endre sidecaren på disk UTEN å endre bildets mtime — indeksering skal
		// fortsatt servere db-verdiene (rating 3), ikke diskens rating 5.
		await writeFile(path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF.xmp'), XMP(5));
		await indekserProsjekt(rot, 2026, 'Testprosjekt');
		const bilder = hentIndekserteBilder(2026, 'Testprosjekt');
		expect(bilder[0].rating).toBe(3);
	});

	it('leser sidecaren på nytt når bildets mtime endres', async () => {
		const nå = new Date();
		await utimes(path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF'), nå, nå);
		await indekserProsjekt(rot, 2026, 'Testprosjekt');
		const bilder = hentIndekserteBilder(2026, 'Testprosjekt');
		expect(bilder[0].rating).toBe(5);
	});

	it('fingeravtrykket endres når et bilde legges til', async () => {
		const foer = await prosjektFingeravtrykk(rot, 2026, 'Testprosjekt');
		expect(foer).toBe(lagretFingeravtrykk(2026, 'Testprosjekt'));
		await writeFile(path.join(rot, '2026/Testprosjekt/raw/DSCF0002.RAF'), 'ny');
		const etter = await prosjektFingeravtrykk(rot, 2026, 'Testprosjekt');
		expect(etter).not.toBe(foer);
		await indekserProsjekt(rot, 2026, 'Testprosjekt');
		expect(hentIndekserteBilder(2026, 'Testprosjekt')).toHaveLength(2);
	});

	it('oppdaterBildeMeta skriver til db umiddelbart og legger i xmp-ko', async () => {
		oppdaterBildeMeta(2026, 'Testprosjekt', 'raw', 'DSCF0001.RAF', {
			rating: 5,
			flag: true,
			tags: ['jul']
		});
		const bilder = hentIndekserteBilder(2026, 'Testprosjekt');
		expect(bilder[0].rating).toBe(5);
		expect(bilder[0].flag).toBe(true);
		expect(bilder[0].tags).toEqual(['jul']);
		// Køen inneholder den ventende skrivingen:
		const ko = dbInstans()
			.prepare('SELECT prosjekt, subfolder, fil, rating, flag, tags FROM xmp_ko WHERE prosjekt = ?')
			.all('2026/Testprosjekt') as Array<{ prosjekt: string; subfolder: string; fil: string; rating: number; flag: number; tags: string }>;
		expect(ko).toHaveLength(1);
		expect(ko[0]).toMatchObject({ rating: 5, flag: 1, tags: '["jul"]' });
	});

	it('erIndeksert/tvingFullIndeksering: skip-logikk', async () => {
		// Testprosjektet er indeksert:
		expect(erIndeksert(2026, 'Testprosjekt')).toBe(true);
		// Tving full indeksering sletter indeks-radene (ikke bilde-dataene):
		tvingFullIndeksering();
		expect(erIndeksert(2026, 'Testprosjekt')).toBe(false);
		expect(hentIndekserteBilder(2026, 'Testprosjekt').length).toBe(2);
		// Neste indeksering gjenoppretter indeks-radene:
		await indekserProsjekt(rot, 2026, 'Testprosjekt');
		expect(erIndeksert(2026, 'Testprosjekt')).toBe(true);
	});

	it('skrivRrdata: mapping av rating/flagg + wx-modus', async () => {
		const sti = path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF');
		// flagg (pick)
		await skrivRrdata(sti, { rating: 4, flag: true, tags: ['ferie'] });
		let lest = await readRrdata(sti);
		expect(lest).toEqual({ rating: 4, flag: true, tags: ['ferie'] });
		// avvis (rating −1) → RapidRAWs 'reject' + rating 0
		await skrivRrdata(path.join(rot, '2026/Testprosjekt/raw/annet.RAF'), { rating: -1, flag: false, tags: [] });
		const avvisSti = path.join(rot, '2026/Testprosjekt/raw/annet.RAF.rrdata');
		const innhold = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(avvisSti, 'utf8')));
		expect(innhold.flag).toBe('reject');
		expect(innhold.rating).toBe(0);
		// eksisterende .rrdata med app-stempel og tomme adjustments oppdateres
		const ok = await skrivRrdata(sti, { rating: 1, flag: false, tags: [] });
		expect(ok).toBe(sti + '.rrdata');
		lest = await readRrdata(sti);
		expect(lest).toEqual({ rating: 1, flag: false, tags: [] });
		// RapidRAWs egen fil (uten stempel, med adjustments) røres aldri
		const fremmedSti = path.join(rot, '2026/Testprosjekt/raw/fremmed.RAF');
		await writeFile(fremmedSti, 'rawdata');
		await writeFile(
			fremmedSti + '.rrdata',
			JSON.stringify({ version: 1, rating: 5, flag: 'pick', tags: [], adjustments: { eksponering: -0.3 } })
		);
		const ok2 = await skrivRrdata(fremmedSti, { rating: 1, flag: false, tags: [] });
		expect(ok2).toBeNull();
		const fremmed = JSON.parse(await readFile(fremmedSti + '.rrdata', 'utf8'));
		expect(fremmed.rating).toBe(5);
		expect(fremmed.adjustments).toEqual({ eksponering: -0.3 });
	});

	it('initDb oppretter alle tabeller', () => {
		initDb();
		const tabeller = dbInstans()
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
			.all() as Array<{ name: string }>;
		for (const forventet of ['bilde', 'indeks', 'xmp_ko', 'cache', 'innstilling']) {
			expect(tabeller.map((t) => t.name)).toContain(forventet);
		}
	});

	it('leggIXmpKo oppdaterer eksisterende kø-rad (siste vinner)', () => {
		leggIXmpKo(2026, 'Testprosjekt', 'raw', 'DSCF0002.RAF', { rating: 1, flag: false, tags: [] });
		leggIXmpKo(2026, 'Testprosjekt', 'raw', 'DSCF0002.RAF', { rating: 4, flag: false, tags: [] });
		const ko = dbInstans()
			.prepare('SELECT rating FROM xmp_ko WHERE prosjekt = ? AND fil = ?')
			.all('2026/Testprosjekt', 'DSCF0002.RAF') as Array<{ rating: number }>;
		expect(ko).toHaveLength(1);
		expect(ko[0].rating).toBe(4);
	});
});
