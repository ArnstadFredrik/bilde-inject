import { mkdtemp, mkdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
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
	planleggProsjektMetaSynk,
	prosjektFingeravtrykk,
	leggIXmpKo,
	tvingFullIndeksering,
	finnBildeMedHash
} from './bilde-indeks';
import { utforNå } from './jobbko';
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
	process.env.LIBRARY_ROOT = rot; // meta-synk resolved bildestier mot libraryRoot()
	await mkdir(path.join(rot, '2026/Testprosjekt/raw'), { recursive: true });
	await mkdir(path.join(rot, '2026/Testprosjekt/.preview'), { recursive: true });
	await writeFile(path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF'), 'rawdata');
	await writeFile(path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF.xmp'), XMP(3));
	await writeFile(path.join(rot, '2026/Testprosjekt/.preview/DSCF0001.RAF.webp'), 'preview');
});

afterAll(async () => {
	await rm(rot, { recursive: true, force: true });
	delete process.env.SETTINGS_DB;
	delete process.env.LIBRARY_ROOT;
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
		// app-stemplet fil MED RapidRAW-adjustments oppdateres også —
		// adjustments bevares ordrett (RapidRAW bevarer våre felt omvendt)
		await writeFile(
			sti + '.rrdata',
			JSON.stringify({
				version: 1,
				rating: 5,
				flag: null,
				tags: [],
				adjustments: { exposure: 0.5, contrast: 10 },
				exif: {},
				kilde: 'bilde-inject'
			})
		);
		const okMed = await skrivRrdata(sti, { rating: 3, flag: true, tags: ['jul'] });
		expect(okMed).toBe(sti + '.rrdata');
		const med = JSON.parse(await readFile(sti + '.rrdata', 'utf8'));
		expect(med.rating).toBe(3);
		expect(med.flag).toBe('pick');
		// RapidRAWs tag-konvensjon: flat «user:»-prefiks + hierarkipaths
		expect(med.tags).toEqual(['user:jul']);
		expect(med.keywords).toEqual([['jul']]);
		expect(med.adjustments).toEqual({ exposure: 0.5, contrast: 10 });
		expect(med.kilde).toBe('bilde-inject');
		// RapidRAWs egen fil (uten stempel): KUN rating/flagg oppdateres —
		// tags og adjustments er RapidRAWs data og bevares ordrett
		const fremmedSti = path.join(rot, '2026/Testprosjekt/raw/fremmed.RAF');
		await writeFile(fremmedSti, 'rawdata');
		await writeFile(
			fremmedSti + '.rrdata',
			JSON.stringify({
				version: 1,
				rating: 5,
				flag: 'pick',
				tags: ['user:rapidraw'],
				keywords: [['rapidraw']],
				adjustments: { eksponering: -0.3 }
			})
		);
		const ok2 = await skrivRrdata(fremmedSti, { rating: 1, flag: false, tags: [] });
		expect(ok2).toBe(fremmedSti + '.rrdata');
		const fremmed = JSON.parse(await readFile(fremmedSti + '.rrdata', 'utf8'));
		expect(fremmed.rating).toBe(1);
		expect(fremmed.flag).toBeNull();
		expect(fremmed.tags).toEqual(['user:rapidraw']);
		expect(fremmed.keywords).toEqual([['rapidraw']]);
		expect(fremmed.adjustments).toEqual({ eksponering: -0.3 });
		expect(fremmed.kilde).toBeUndefined();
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

	it('meta-synk: backfiller manglende rrdata uten å røre xmp-en', async () => {
		const sti = path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF');
		// Db stemmer med xmp-en på disk (rating 5), men rrdata mangler —
		// slik gamle prosjekter (indeksert før rrdata-støtten) ser ut.
		dbInstans()
			.prepare('UPDATE bilde SET rating = 5, flag = 0, tags = ? WHERE fil = ?')
			.run('[]', 'DSCF0001.RAF');
		await rm(`${sti}.rrdata`);
		const xmpFoer = await readFile(`${sti}.xmp`, 'utf8');
		await utforNå('meta-synk');
		// xmp-en er byte-identisk (ingen unødvendig skriv/mtime-bump):
		expect(await readFile(`${sti}.xmp`, 'utf8')).toBe(xmpFoer);
		expect(await readRrdata(sti)).toEqual({ rating: 5, flag: false, tags: [] });
		const stempel = JSON.parse(await readFile(`${sti}.rrdata`, 'utf8'));
		expect(stempel.kilde).toBe('bilde-inject');
	});

	it('meta-synk: db vinner når disk og db ikke er enige (nullstilling)', async () => {
		const sti = path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF');
		dbInstans()
			.prepare('UPDATE bilde SET rating = 0, flag = 0, tags = ? WHERE fil = ?')
			.run('[]', 'DSCF0001.RAF');
		await utforNå('meta-synk');
		const xmp = await readFile(`${sti}.xmp`, 'utf8');
		expect(xmp).toContain('xmp:Rating="0"');
		expect(xmp).toContain('xmpDM:pick="0"');
		const rr = JSON.parse(await readFile(`${sti}.rrdata`, 'utf8'));
		expect(rr).toMatchObject({ rating: 0, flag: null });
	});

	it('meta-synk: lager ingen sidecarer for urørte bilder', async () => {
		dbInstans()
			.prepare('UPDATE bilde SET rating = 0, flag = 0, tags = ? WHERE fil = ?')
			.run('[]', 'DSCF0002.RAF');
		await utforNå('meta-synk');
		await expect(stat(path.join(rot, '2026/Testprosjekt/raw/DSCF0002.RAF.xmp'))).rejects.toThrow();
		await expect(
			stat(path.join(rot, '2026/Testprosjekt/raw/DSCF0002.RAF.rrdata'))
		).rejects.toThrow();
	});

	it('meta-synk: fremmed rrdata får kirurgisk rating/flagg, tags adopteres', async () => {
		// fremmed.RAF har RapidRAWs egen rrdata (rating 5, pick, tags,
		// adjustments) og er ikke indeksert fra før — db har samme rating.
		dbInstans()
			.prepare(
				`INSERT INTO bilde (prosjekt, subfolder, fil, raw, mtime_ms, preview, rating, flag, tags, rotasjon)
				 VALUES ('2026/Testprosjekt', 'raw', 'fremmed.RAF', 1, 0, NULL, 5, 0, '[]', 0)`
			)
			.run();
		const sti = path.join(rot, '2026/Testprosjekt/raw/fremmed.RAF');
		await utforNå('meta-synk');
		// RapidRAWs tags og adjustments er urørt i rrdata:
		const rr = JSON.parse(await readFile(`${sti}.rrdata`, 'utf8'));
		expect(rr.rating).toBe(5);
		expect(rr.flag).toBeNull();
		expect(rr.tags).toEqual(['user:rapidraw']);
		expect(rr.adjustments).toEqual({ eksponering: -0.3 });
		expect(rr.kilde).toBeUndefined();
		// ... men xmp-en er skapt fra app-tilstanden (rating 5):
		const xmp = await readFile(`${sti}.xmp`, 'utf8');
		expect(xmp).toContain('xmp:Rating="5"');
		expect(xmp).toContain('xmpDM:pick="0"');
		dbInstans().prepare('DELETE FROM bilde WHERE fil = ?').run('fremmed.RAF');
	});

	it('meta-synk: fremmed rrdata-tags adopteres inn i db og ut på bildet', async () => {
		// DSCF0002 er urørt i db (rating 0), men har en fremmed rrdata med
		// tags fra RapidRAW — de skal inn i db og ut på xmp-en.
		dbInstans()
			.prepare('UPDATE bilde SET rating = 0, flag = 0, tags = ? WHERE fil = ?')
			.run('[]', 'DSCF0002.RAF');
		const sti = path.join(rot, '2026/Testprosjekt/raw/DSCF0002.RAF');
		await writeFile(
			`${sti}.rrdata`,
			JSON.stringify({
				version: 1,
				rating: 2,
				flag: 'pick',
				tags: ['user:ferie', 'color:red'],
				keywords: [['ferie']],
				adjustments: { contrast: 5 }
			})
		);
		await utforNå('meta-synk');
		// Adoptert: db har nå «ferie» (color:-prefiks er en merkelapp, ikke tag):
		const rad = dbInstans()
			.prepare('SELECT tags FROM bilde WHERE fil = ?')
			.get('DSCF0002.RAF') as { tags: string };
		expect(JSON.parse(rad.tags)).toEqual(['ferie']);
		// xmp-en er skapt med den adopterte taggen:
		const xmp = await readFile(`${sti}.xmp`, 'utf8');
		expect(xmp).toContain('<rdf:li>ferie</rdf:li>');
		expect(xmp).toContain('lr:hierarchicalSubject');
		// rrdata-en beholder RapidRAWs egne tags/adjustments urørt;
		// kun rating/flagg er skrevet kirurgisk fra db:
		const rr = JSON.parse(await readFile(`${sti}.rrdata`, 'utf8'));
		expect(rr.rating).toBe(0);
		expect(rr.flag).toBeNull();
		expect(rr.tags).toEqual(['user:ferie', 'color:red']);
		expect(rr.keywords).toEqual([['ferie']]);
		expect(rr.adjustments).toEqual({ contrast: 5 });
		// Leses inn igjen: prefikser strippes, merkelapp hoppes over.
		expect(await readRrdata(sti)).toEqual({ rating: 0, flag: false, tags: ['ferie'] });
	});

	it('meta-synk: app-stemplede rrdata-tags adopteres ikke (beskytter sletting)', async () => {
		// DSCF0001 har app-stempled rrdata; tags der er appens egen siste
		// skriv — hvis db har fjernet dem skal de ikke gjenopplives.
		dbInstans()
			.prepare('UPDATE bilde SET rating = 0, flag = 0, tags = ? WHERE fil = ?')
			.run('[]', 'DSCF0001.RAF');
		const sti = path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF');
		await writeFile(
			`${sti}.rrdata`,
			JSON.stringify({
				version: 1,
				rating: 0,
				flag: null,
				tags: ['user:gammel'],
				keywords: [['gammel']],
				adjustments: {},
				kilde: 'bilde-inject'
			})
		);
		await utforNå('meta-synk');
		const rad = dbInstans()
			.prepare('SELECT tags FROM bilde WHERE fil = ?')
			.get('DSCF0001.RAF') as { tags: string };
		expect(JSON.parse(rad.tags)).toEqual([]);
		const rr = JSON.parse(await readFile(`${sti}.rrdata`, 'utf8'));
		expect(rr.tags).toEqual([]);
	});

	it('prosjekt-synk: rører bare det gitte prosjektets sidecarer', async () => {
		// Annet prosjekt med avvik mellom db (rating 3) og disk (rating 5) —
		// en global synk ville rettet det, prosjekt-synken skal ikke røre det.
		dbInstans()
			.prepare(
				`INSERT INTO bilde (prosjekt, subfolder, fil, raw, mtime_ms, preview, rating, flag, tags, rotasjon)
				 VALUES ('2026/Annetprosjekt', 'raw', 'annet.RAF', 1, 0, NULL, 3, 0, '[]', 0)`
			)
			.run();
		const annetDir = path.join(rot, '2026/Annetprosjekt/raw');
		await mkdir(annetDir, { recursive: true });
		const annetXmp = XMP(5);
		await writeFile(path.join(annetDir, 'annet.RAF.xmp'), annetXmp, 'utf8');
		const annetSti = path.join(annetDir, 'annet.RAF');

		// Målprosjektet: db (rating 2) avviker fra diskens xmp (rating 3).
		dbInstans()
			.prepare('UPDATE bilde SET rating = 2, flag = 0, tags = ? WHERE prosjekt = ? AND fil = ?')
			.run('[]', '2026/Testprosjekt', 'DSCF0001.RAF');
		const sti = path.join(rot, '2026/Testprosjekt/raw/DSCF0001.RAF');

		planleggProsjektMetaSynk(2026, 'Testprosjekt');
		await utforNå('meta-synk:2026/Testprosjekt');

		// Målprosjektet er synkronisert fra db til begge sidecar-formatene:
		expect(await readFile(`${sti}.xmp`, 'utf8')).toContain('xmp:Rating="2"');
		expect((await readRrdata(sti))?.rating).toBe(2);
		// Annet prosjekt er urørt: xmp-en er byte-identisk, ingen rrdata laget.
		expect(await readFile(`${annetSti}.xmp`, 'utf8')).toBe(annetXmp);
		await expect(stat(`${annetSti}.rrdata`)).rejects.toThrow();

		dbInstans().prepare('DELETE FROM bilde WHERE prosjekt = ?').run('2026/Annetprosjekt');
	});
});

describe('finnBildeMedHash og meta_endret_ms', () => {
	it('finner bilde via hash; eldre endringer avvises, nyere vinner', async () => {
		const ar = 2026;
		const navn = 'Hash-prosjekt';
		const prosjektDir = path.join(rot, String(ar), navn);
		await mkdir(path.join(prosjektDir, 'raw'), { recursive: true });
		await writeFile(path.join(prosjektDir, 'raw', 'DSCF0001.RAF'), 'x'.repeat(1024));
		await indekserProsjekt(rot, ar, navn);
		// Sett en hash manuelt (som importen gjør)
		dbInstans().prepare('UPDATE bilde SET hash = ? WHERE fil = ?').run('a'.repeat(64), 'DSCF0001.RAF');

		// 1) hash-oppdagelse
		const funnet = finnBildeMedHash(ar, navn, 'a'.repeat(64));
		expect(funnet).toEqual({ subfolder: 'raw', fil: 'DSCF0001.RAF' });
		expect(finnBildeMedHash(ar, navn, 'b'.repeat(64))).toBeNull();

		// 2) meta_endret_ms: eldre endring avvises, nyere vinner
		const t1 = oppdaterBildeMeta(ar, navn, 'raw', 'DSCF0001.RAF', { rating: 3, flag: false, tags: [] });
		const t2 = oppdaterBildeMeta(ar, navn, 'raw', 'DSCF0001.RAF', { rating: 2, flag: false, tags: [] }, t1.endretMs - 5000);
		expect(t2.endretMs).toBe(t1.endretMs);
		const bilde1 = hentIndekserteBilder(ar, navn).find((r) => r.file === 'DSCF0001.RAF');
		expect(bilde1?.rating).toBe(3);

		const t3 = oppdaterBildeMeta(ar, navn, 'raw', 'DSCF0001.RAF', { rating: 5, flag: true, tags: ['x'] }, t1.endretMs + 5000);
		expect(t3.endretMs).toBe(t1.endretMs + 5000);
		const bilde2 = hentIndekserteBilder(ar, navn).find((r) => r.file === 'DSCF0001.RAF');
		expect(bilde2?.rating).toBe(5);
		expect(bilde2?.flag).toBe(true);
	});
});
