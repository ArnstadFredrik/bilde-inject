import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { DB_FIL } = vi.hoisted(() => {
	const fil = `${process.env.TMPDIR || '/tmp'}/bilde-inject-vakt-test-${process.pid}.db`;
	process.env.SETTINGS_DB = fil;
	return { DB_FIL: fil };
});
import { dbInstans, initDb } from './settings';
import { lagreSidecarMtime, planleggSidecarSjekkProsjekt } from './sidecar-vakt';
import { utforNå } from './jobbko';

let rot: string;

const XMP = (rating: number, tags: string[] = []) =>
	`<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="${rating}">
   <dc:subject>
    <rdf:Bag>${tags.map((t) => `<rdf:li>${t}</rdf:li>`).join('')}</rdf:Bag>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

function settRad(fil: string, rating: number, flag: number, tags: string, mtime = 0): void {
	dbInstans()
		.prepare(
			`INSERT INTO bilde (prosjekt, subfolder, fil, raw, mtime_ms, preview, rating, flag, tags, rotasjon, sidecar_mtime_ms)
			 VALUES ('2026/Vaktprosjekt', 'bilde', ?, 0, 0, NULL, ?, ?, ?, 0, ?)
			 ON CONFLICT(prosjekt, subfolder, fil) DO UPDATE SET rating = excluded.rating, flag = excluded.flag, tags = excluded.tags, sidecar_mtime_ms = excluded.sidecar_mtime_ms`
		)
		.run(fil, rating, flag, tags, mtime);
}

function hentRad(fil: string): { rating: number; flag: number; tags: string; sidecar_mtime_ms: number } {
	return dbInstans()
		.prepare('SELECT rating, flag, tags, sidecar_mtime_ms FROM bilde WHERE fil = ?')
		.get(fil) as never;
}

beforeAll(async () => {
	rot = await mkdtemp(path.join(tmpdir(), 'bilde-inject-vakt-'));
	process.env.LIBRARY_ROOT = rot;
	initDb();
	await mkdir(path.join(rot, '2026/Vaktprosjekt/bilde'), { recursive: true });
	for (const navn of ['a.jpg', 'b.jpg', 'c.jpg']) {
		await writeFile(path.join(rot, '2026/Vaktprosjekt/bilde', navn), 'data');
	}
});

afterAll(async () => {
	await rm(rot, { recursive: true, force: true });
	delete process.env.SETTINGS_DB;
	delete process.env.LIBRARY_ROOT;
});

describe('sidecar-vakt', () => {
	it('henter fremmed rrdata-endring inn i db (rating/flagg fra disk, tags adopteres)', async () => {
		settRad('a.jpg', 5, 0, '[]');
		const sti = path.join(rot, '2026/Vaktprosjekt/bilde/a.jpg');
		// RapidRAW-eid rrdata (uten stempel) skrevet ETTER db-tilstanden:
		await writeFile(
			`${sti}.rrdata`,
			JSON.stringify({
				version: 1,
				rating: 2,
				flag: 'pick',
				tags: ['user:rapidraw-valgt'],
				keywords: [['rapidraw-valgt']],
				adjustments: { exposure: 0.3 }
			})
		);
		planleggSidecarSjekkProsjekt(2026, 'Vaktprosjekt');
		await utforNå('sidecar-vakt:2026/Vaktprosjekt');
		const rad = hentRad('a.jpg');
		expect(rad.rating).toBe(2);
		expect(rad.flag).toBe(1);
		expect(JSON.parse(rad.tags)).toEqual(['rapidraw-valgt']);
		expect(rad.sidecar_mtime_ms).toBeGreaterThan(0);
		// adjustments i fremmed fil er urørt:
		const rr = JSON.parse(await (await import('node:fs/promises')).readFile(`${sti}.rrdata`, 'utf8'));
		expect(rr.adjustments).toEqual({ exposure: 0.3 });
	});

	it('gjør ingenting når sidecar-mtime er uendret', async () => {
		settRad('b.jpg', 4, 0, '["beholdt"]', 5_000); // lagret mtime i fremtiden
		await utforNå('sidecar-vakt:2026/Vaktprosjekt');
		expect(hentRad('b.jpg')).toMatchObject({ rating: 4, flag: 0, tags: '["beholdt"]' });
	});

	it('app-stemplede rrdata-tags adopteres ikke (sletting gjenopplives ikke)', async () => {
		// db: ingen tags; stemplet rrdata med gammel tag — skal bli værende
		// urørt i db-en (tags rewrites til db-tilstanden av synken, ikke pull).
		settRad('c.jpg', 3, 0, '[]');
		const sti = path.join(rot, '2026/Vaktprosjekt/bilde/c.jpg');
		await writeFile(
			`${sti}.rrdata`,
			JSON.stringify({
				version: 1,
				rating: 1,
				flag: null,
				tags: ['user:gammel'],
				keywords: [['gammel']],
				adjustments: {},
				kilde: 'bilde-inject'
			})
		);
		planleggSidecarSjekkProsjekt(2026, 'Vaktprosjekt');
		await utforNå('sidecar-vakt:2026/Vaktprosjekt');
		const rad = hentRad('c.jpg');
		// rating/flagg trekkes inn (disk vinner), men ikke taggen:
		expect(rad.rating).toBe(1);
		expect(JSON.parse(rad.tags)).toEqual([]);
	});

	it('lagreSidecarMtime registrerer våre egne skriv (vaken sover)', async () => {
		settRad('a.jpg', 2, 1, '["rapidraw-valgt"]', 0);
		const sti = path.join(rot, '2026/Vaktprosjekt/bilde/a.jpg');
		// Simuler appens egen rrdata-skriv (stemplet) + mtime-registrering:
		await writeFile(
			`${sti}.rrdata`,
			JSON.stringify({ version: 1, rating: 2, flag: 'pick', tags: [], adjustments: {}, kilde: 'bilde-inject' })
		);
		await lagreSidecarMtime('2026/Vaktprosjekt', 'bilde', 'a.jpg', sti);
		const foer = hentRad('a.jpg');
		planleggSidecarSjekkProsjekt(2026, 'Vaktprosjekt');
		await utforNå('sidecar-vakt:2026/Vaktprosjekt');
		expect(hentRad('a.jpg')).toEqual(foer); // ingen endring trukket inn
	});

	it('xmp-tags (inkl. hierarchicalSubject-form) adopteres', async () => {
		settRad('b.jpg', 0, 0, '[]', 0);
		const sti = path.join(rot, '2026/Vaktprosjekt/bilde/b.jpg');
		await writeFile(`${sti}.xmp`, XMP(1, ['sommer']));
		// mtime nyere enn lagret (0):
		const nå = new Date();
		await utimes(`${sti}.xmp`, nå, nå);
		planleggSidecarSjekkProsjekt(2026, 'Vaktprosjekt');
		await utforNå('sidecar-vakt:2026/Vaktprosjekt');
		const rad = hentRad('b.jpg');
		expect(rad.rating).toBe(1);
		expect(JSON.parse(rad.tags)).toEqual(['sommer']);
	});
});
