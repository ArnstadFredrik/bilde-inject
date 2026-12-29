import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { libraryRoot } from './config';
import { classify, sanitizeProjectName } from './paths';
import { PREVIEW_DIR } from './preview';
import { erSidecarFil } from './scan';
import type { LibraryImage } from './scan';
import { lesRrdata, readRrdata, skrivRrdata } from './rrdata';
import { dbInstans, erEkskludert, hentEkskluderMatchere, initDb } from './settings';
import { sha256Fil } from './hash';
import { jobbLogg, registrerJobb, planlegg } from './jobbko';
import { lagreSidecarMtime } from './sidecar-vakt';
import { readSidecar, sammeMeta, writeSidecar } from './xmp';
import { listProjects, listYears } from './scan';

/**
 * Bilde-indeks i SQLite: data om hvert bilde (sti, raw, preview, rating,
 * flagg, tags) lagres pr prosjekt i bakgrunnen på serversiden — frontend
 * er ikke involvert. Når et prosjekt er indeksert, serveres bildene fra
 * db (millisekunder) i stedet for en skanning med stat + sidecar-lesing
 * per fil (sekunder over tunge mounts).
 *
 * Skrivevei (rating/flagg): endringen skriver til db umiddelbart og legges
 * i xmp_ko-køen; en de-Bouncet bakgrunnsjobb tømmer køen til XMP-sidecarer
 * på disk. UI-et svarer dermed øyeblikkelig, og filskriving skjer aldri på
 * request-tråden. Køen ligger i db, så en restart mister ikke ventende
 * skriv — de tømmes ved neste oppstart.
 */

const SAFE_YEAR = /^\d{4}$/;

function nokkel(ar: number | string, navn: string): string {
	return `${ar}/${sanitizeProjectName(navn)}`;
}

function prosjektDir(root: string, ar: number, navn: string): string {
	return path.join(root, String(ar), sanitizeProjectName(navn));
}

export interface IndeksRad extends LibraryImage {
	mtime_ms: number;
	/** Visningsrotasjon i grader (0/90/180/270, med klokken). */
	rotasjon: number;
	/** Når meta sist ble endret gjennom appen / maskin-API (siste-vinner). */
	meta_endret_ms: number;
	/** Innholds-hash (SHA-256) — maskin-API kan oppdatere meta via hash. */
	hash: string | null;
}

// ---------------------------------------------------------------- lesing

export function hentIndekserteBilder(ar: number, navn: string): IndeksRad[] {
	const rader = dbInstans()
		.prepare(
			`SELECT subfolder, fil, raw, mtime_ms, preview, rating, flag, tags, rotasjon, meta_endret_ms, hash
			 FROM bilde WHERE prosjekt = ?
			 ORDER BY raw DESC, subfolder ASC, fil COLLATE NOCASE ASC`
		)
		.all(nokkel(ar, navn)) as Array<{
		subfolder: string;
		fil: string;
		raw: number;
		mtime_ms: number;
		preview: string | null;
		rating: number;
		flag: number;
		tags: string;
		rotasjon: number;
		meta_endret_ms: number;
		hash: string | null;
	}>;
	return rader.map((rad) => ({
		file: rad.fil,
		subfolder: rad.subfolder,
		raw: rad.raw === 1,
		preview: rad.preview,
		rating: rad.rating,
		flag: rad.flag === 1,
		tags: JSON.parse(rad.tags) as string[],
		rotasjon: rad.rotasjon,
		mtime_ms: rad.mtime_ms,
		meta_endret_ms: rad.meta_endret_ms,
		hash: rad.hash
	}));
}

/** Sann når prosjektet er ferdig indeksert (har en lagret fingeravtrykk-rad). */
export function erIndeksert(ar: number, navn: string): boolean {
	const rad = dbInstans()
		.prepare('SELECT COUNT(*) AS n FROM indeks WHERE prosjekt = ?')
		.get(nokkel(ar, navn)) as { n: number };
	return rad.n > 0;
}

/** Indekser alle prosjekter på nytt ved neste kjøring (f.eks. nye ekskluderingsglobs). */
export function tvingFullIndeksering(): void {
	initDb();
	dbInstans().prepare('DELETE FROM indeks').run();
	jobbLogg('bilde-indeks', 'full indeksering tvunget — alle prosjekter kjøres på nytt');
}

/**
 * Rimelig fingeravtrykk av prosjektets bilde-struktur (readdir av navn,
 * ingen stat — se tre-cache). Uendret fingeravtrykk = indeksen er fortsatt
 * gyldig, og /bilder kan svare utelukkende fra db.
 */
export async function prosjektFingeravtrykk(root: string, ar: number, navn: string): Promise<string> {
	const ekskluder = await hentEkskluderMatchere();
	const deler: string[] = [];
	await fpMappe(prosjektDir(root, ar, navn), '', deler, ekskluder);
	return deler.join('\n');
}

async function fpMappe(
	absDir: string,
	relDir: string,
	deler: string[],
	ekskluder: Array<(navn: string) => boolean>
): Promise<void> {
	const names = (await readdir(absDir).catch(() => [])) as string[];
	const filer: string[] = [];
	const mapper: string[] = [];
	for (const name of names) {
		if (name.startsWith('.')) continue;
		if (erEkskludert(name, ekskluder)) continue;
		if (erSidecarFil(name)) continue;
		if (classify(name) === 'other') {
			if (name === PREVIEW_DIR) continue;
			mapper.push(name);
		} else {
			filer.push(name);
		}
	}
	if (filer.length > 0) deler.push(`F ${relDir}: ${filer.sort().join(',')}`);
	for (const mappe of mapper.sort()) {
		await fpMappe(path.join(absDir, mappe), relDir ? `${relDir}/${mappe}` : mappe, deler, ekskluder);
	}
}

export function lagretFingeravtrykk(ar: number, navn: string): string | null {
	const rad = dbInstans()
		.prepare('SELECT fingeravtrykk FROM indeks WHERE prosjekt = ?')
		.get(nokkel(ar, navn)) as { fingeravtrykk: string } | undefined;
	return rad?.fingeravtrykk ?? null;
}

// ------------------------------------------------------------- indeksering

/** Indekserer ett prosjekt i db (inkrementelt: sidecar leses bare for nye/endrede filer). */
export async function indekserProsjekt(root: string, ar: number, navn: string): Promise<number> {
	const db = dbInstans();
	const dir = prosjektDir(root, ar, navn);
	const dirInfo = await stat(dir).catch(() => null);
	if (!dirInfo?.isDirectory()) return 0;

	const ekskluder = await hentEkskluderMatchere();
	const key = nokkel(ar, navn);
	const eksisterende = new Map<
		string,
		{ mtime_ms: number; rating: number; flag: number; tags: string; rotasjon: number }
	>();
	for (const rad of db
		.prepare(
			'SELECT subfolder, fil, mtime_ms, rating, flag, tags, rotasjon FROM bilde WHERE prosjekt = ?'
		)
		.all(key) as Array<{
		subfolder: string;
		fil: string;
		mtime_ms: number;
		rating: number;
		flag: number;
		tags: string;
		rotasjon: number;
	}>) {
		eksisterende.set(`${rad.subfolder}/${rad.fil}`, rad);
	}

	const visteNokler = new Set<string>();
	const upsert = db.prepare(
		`INSERT INTO bilde (prosjekt, subfolder, fil, raw, mtime_ms, preview, rating, flag, tags, rotasjon)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(prosjekt, subfolder, fil) DO UPDATE SET
			raw = excluded.raw, mtime_ms = excluded.mtime_ms, preview = excluded.preview,
			rating = excluded.rating, flag = excluded.flag, tags = excluded.tags,
			rotasjon = excluded.rotasjon`
	);

	async function ga(relDir: string): Promise<void> {
		const absDir = relDir ? path.join(dir, relDir) : dir;
		const entries = await readdir(absDir, { withFileTypes: true }).catch(() => [] as import('node:fs').Dirent[]);
		const mapper: string[] = [];
		const filer: Array<{ name: string; raw: boolean }> = [];
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (entry.name.startsWith('.') || entry.name === PREVIEW_DIR) continue;
				if (erEkskludert(entry.name, ekskluder)) continue;
				mapper.push(entry.name);
			} else if (entry.isFile()) {
				if (entry.name.startsWith('.') || erSidecarFil(entry.name)) continue;
				if (erEkskludert(entry.name, ekskluder) || classify(entry.name) === 'other') continue;
				filer.push({ name: entry.name, raw: classify(entry.name) === 'raw' });
			}
		}
		filer.sort((a, b) => a.name.localeCompare(b.name, 'nb'));
		for (const { name, raw } of filer) {
			const filePath = path.join(absDir, name);
			const fileInfo = await stat(filePath).catch(() => null);
			const mtime = fileInfo?.mtimeMs ?? 0;
			const bildeNokkel = `${relDir}/${name}`;
			visteNokler.add(bildeNokkel);

			// Inkrementelt: rating/flagg/tags leses på nytt bare når filen er
			// ny eller endret — ellers bevares db-raden (rating/flagg som er
			// skrevet via db kan være nyere enn sidecaren på disk).
			const gammel = eksisterende.get(bildeNokkel);
			let meta: { rating: number; flag: boolean; tags: string[]; rotasjon: number } | null = null;
			if (!gammel || Math.abs(gammel.mtime_ms - mtime) > 1) {
				const imagePath = filePath;
				const lest = (await readSidecar(imagePath)) ?? (await readRrdata(imagePath));
				meta = lest
					? { rating: lest.rating, flag: lest.flag === true, tags: lest.tags, rotasjon: 0 }
					: null;
			} else {
				meta = {
					rating: gammel.rating,
					flag: gammel.flag === 1,
					tags: JSON.parse(gammel.tags) as string[],
					rotasjon: gammel.rotasjon
				};
			}
			const previewName = `${name}.webp`;
			const previewFinnes = await stat(path.join(dir, PREVIEW_DIR, previewName))
				.then((s) => s.isFile())
				.catch(() => false);
			upsert.run(
				key,
				relDir,
				name,
				raw ? 1 : 0,
				mtime,
				previewFinnes ? previewName : null,
				meta?.rating ?? 0,
				meta?.flag === true ? 1 : 0,
				JSON.stringify(meta?.tags ?? []),
				meta?.rotasjon ?? 0
			);
		}
		mapper.sort((a, b) => {
			const rangering = (m: string) => (m === 'raw' ? 0 : m === 'bilde' ? 1 : 2);
			return rangering(a) - rangering(b) || a.localeCompare(b, 'nb');
		});
		for (const m of mapper) {
			await ga(relDir ? `${relDir}/${m}` : m);
		}
	}

	await ga('');

	// Filer som forsvant fra disken fjernes fra indeksen.
	for (const borteNokkel of eksisterende.keys()) {
		if (!visteNokler.has(borteNokkel)) {
			const [subfolder, ...rest] = borteNokkel.split('/');
			db.prepare('DELETE FROM bilde WHERE prosjekt = ? AND subfolder = ? AND fil = ?').run(
				key,
				subfolder,
				rest.join('/')
			);
		}
	}

	const fingeravtrykk = await prosjektFingeravtrykk(root, ar, navn);

	// Backfill: rader uten hash får SHA-256 nå (duplikatdeteksjon for
	// biblioteket som eksisterte før hash-kolonnen). Kjører i indeks-jobben,
	// som allerede er bakgrunn — koster ikke fremdriften noe.
	await backfillHashes(key);

	db.prepare(
		'INSERT INTO indeks (prosjekt, fingeravtrykk, tid) VALUES (?, ?, ?) ON CONFLICT(prosjekt) DO UPDATE SET fingeravtrykk = excluded.fingeravtrykk, tid = excluded.tid'
	).run(key, fingeravtrykk, Date.now());
	return visteNokler.size;
}

/**
 * Hasher ALLE bilder i registeret som mangler hash — på tvers av prosjekter.
 * Egen jobb (ikke bare per prosjekt) fordi indekserAlle hopper over
 * allerede indekserte prosjekter: et bibliotek som eksisterte før
 * hash-kolonnen ville aldri blitt backfylt ellers. Rapporterer fremdrift
 * i jobb-loggen, og ugyldiggjør statistikken til slutt så dekningsraden
 * på Innstillinger → Statistikk oppdaterer seg.
 */
async function hasheAlle(): Promise<void> {
	const db = dbInstans();
	const mangler = db
		.prepare('SELECT prosjekt, subfolder, fil FROM bilde WHERE hash IS NULL')
		.all() as Array<{ prosjekt: string; subfolder: string; fil: string }>;
	if (mangler.length === 0) {
		const totalt = (db.prepare('SELECT COUNT(*) AS n FROM bilde').get() as { n: number }).n;
		jobbLogg('bilde-hash', `alle ${totalt} bilder er allerede hashet`);
		return;
	}
	jobbLogg('bilde-hash', `${mangler.length} bilder mangler hash — starter`);
	const root = libraryRoot();
	const oppdater = db.prepare('UPDATE bilde SET hash = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?');
	let ok = 0;
	let feilet = 0;
	for (const [indeks, rad] of mangler.entries()) {
		const [ar, ...navnDeler] = rad.prosjekt.split('/');
		const pDir = prosjektDir(root, Number(ar), navnDeler.join('/'));
		try {
			const hash = await sha256Fil(path.join(pDir, rad.subfolder, rad.fil));
			oppdater.run(hash, rad.prosjekt, rad.subfolder, rad.fil);
			ok += 1;
		} catch {
			feilet += 1; // fil borte/ulesbar — står uhashet til neste runde
		}
		if ((indeks + 1) % 250 === 0) {
			jobbLogg('bilde-hash', `${ok} av ${mangler.length} hashet`);
		}
	}
	jobbLogg(
		'bilde-hash',
		`ferdig: ${ok} bilder hashet` +
			(feilet > 0 ? `, ${feilet} kunne ikke leses (prøves igjen ved neste kjøring)` : '')
	);
	// Dekningen (X av Y) lever i statistikken — beregn på nytt.
	const { statistikkUgyldig } = await import('./stats-cache');
	statistikkUgyldig(0);
}

registrerJobb('bilde-hash', hasheAlle);

// --------------------------------------------------------------- jobbkø

/**
 * Fyller hash for prosjektets indeks-rader som mangler den (bibliotek fra
 * før hash-kolonnen). Hash-feil på enkeltfiler ignoreres — neste indeks-
 * gjennomgang prøver igjen.
 */
async function backfillHashes(prosjektNokkel: string): Promise<void> {
	const db = dbInstans();
	const mangler = db
		.prepare('SELECT subfolder, fil FROM bilde WHERE prosjekt = ? AND hash IS NULL')
		.all(prosjektNokkel) as Array<{ subfolder: string; fil: string }>;
	if (mangler.length === 0) return;
	const root = libraryRoot();
	const [ar, ...navnDeler] = prosjektNokkel.split('/');
	const pDir = prosjektDir(root, Number(ar), navnDeler.join('/'));
	const oppdater = db.prepare('UPDATE bilde SET hash = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?');
	for (const rad of mangler) {
		try {
			const hash = await sha256Fil(path.join(pDir, rad.subfolder, rad.fil));
			oppdater.run(hash, prosjektNokkel, rad.subfolder, rad.fil);
		} catch {
			// fil borte/ulesbar — står uhashet til neste runde
		}
	}
}

/** Indekserer alle prosjekter i treet sekvensielt (oppstart / etter import). */
async function indekserAlle(): Promise<void> {
	const root = libraryRoot();
	const { hentCachedTre } = await import('./tre-cache');
	let prosjekter: Array<{ year: number; name: string }> = [];
	const cached = hentCachedTre();
	if (cached) {
		prosjekter = cached.tre.projects.map((p) => ({ year: p.year, name: p.name }));
	} else {
		const years = await listYears(root);
		for (const year of years) {
			for (const p of await listProjects(root, year)) {
				prosjekter.push({ year, name: p.name });
			}
		}
	}
	let hoppetOver = 0;
	for (const { year, name } of prosjekter) {
		try {
			// Allerede indeksert (fra tidligere kjøring/restart)? Hopp over —
			// endringer fanges av /bilder-fingerprintsjekken, hendelser og
			// tvungen full indeksering (ekskluderingsglobs/strukturendring).
			if (erIndeksert(year, name)) {
				hoppetOver += 1;
				continue;
			}
			const antall = await indekserProsjekt(root, year, name);
			jobbLogg('bilde-indeks', `${year}/${name}: ${antall} bilder`);
			// Progressivt tre: oversikten viser prosjektene etter hvert som de
			// indekseres, i stedet for å vente til hele biblioteket er ferdig.
			const { oppdaterTreFraDb } = await import('./tre-cache');
			await oppdaterTreFraDb(root);
		} catch (e) {
			console.error(`[jobbko] bilde-indeks: feilet for ${year}/${name}`, e);
		}
	}
	jobbLogg(
		'bilde-indeks',
		`${prosjekter.length - hoppetOver} prosjekter indeksert` +
			(hoppetOver > 0 ? `, ${hoppetOver} allerede indeksert (hoppet over)` : '')
	);
	// Hash-dekningen fylles av den egne bilde-hash-jobben — planlegg den
	// rett etter indekseringen (idempotent: hopper raskt over ferdige).
	planlegg('bilde-hash', 2_000);
}

registrerJobb('bilde-indeks', indekserAlle);

/** Planlegger indeksering av ett prosjekt (de-Bouncet, single-flight). */
export function planleggProsjektIndeks(ar: number | string, navn: string, forsinkelseMs = 0): void {
	void (async () => {
		const key = nokkel(ar, navn);
		registrerJobb(`indeks:${key}`, async () => {
			await indekserProsjekt(libraryRoot(), Number(ar), String(navn));
		});
		planlegg(`indeks:${key}`, forsinkelseMs);
	})();
}

/**
 * Planlegger bibliotek-indeksering. Uten tving: bare prosjekter som
 * mangler indeks (gjenopptar avbrutte første-ganger, ellers et raskt
 * nei-takk). Med tving: alle prosjekter kjøres på nytt.
 */
export function planleggBibliotekIndeks(forsinkelseMs = 0, tving = false): void {
	if (tving) tvingFullIndeksering();
	planlegg('bilde-indeks', forsinkelseMs);
}

// ------------------------------------------------- XMP-skriving via db-ko

export function leggIXmpKo(ar: number, navn: string, subfolder: string, fil: string, meta: { rating: number; flag: boolean; tags: string[] }): void {
	dbInstans()
		.prepare(
			`INSERT INTO xmp_ko (prosjekt, subfolder, fil, rating, flag, tags)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(prosjekt, subfolder, fil) DO UPDATE SET
				rating = excluded.rating, flag = excluded.flag, tags = excluded.tags`
		)
		.run(nokkel(ar, navn), subfolder, fil, meta.rating, meta.flag ? 1 : 0, JSON.stringify(meta.tags));
}

async function tømXmpKo(): Promise<void> {
	const db = dbInstans();
	const rader = db
		.prepare('SELECT prosjekt, subfolder, fil, rating, flag, tags FROM xmp_ko')
		.all() as Array<{ prosjekt: string; subfolder: string; fil: string; rating: number; flag: number; tags: string }>;
	if (rader.length === 0) return;
	jobbLogg('xmp-skriv', `${rader.length} ventende sidecar-skriv`);
	for (const rad of rader) {
		const [aar, ...navnDeler] = rad.prosjekt.split('/');
		try {
			const bildeSti = path.join(prosjektDir(libraryRoot(), Number(aar), navnDeler.join('/')), rad.subfolder, rad.fil);
			const meta = { rating: rad.rating, flag: rad.flag === 1, tags: JSON.parse(rad.tags) as string[] };
			await writeSidecar(bildeSti, meta);
			// RapidRAW leser sine egne .rrdata-sidecars, ikke XMP — skriv begge
			// så rating/flagg synker i begge verktøyene.
			await skrivRrdata(bildeSti, meta);
			// Registrer våre egne skriv hos sidecar-vakten:
			await lagreSidecarMtime(rad.prosjekt, rad.subfolder, rad.fil, bildeSti);
			db.prepare('DELETE FROM xmp_ko WHERE prosjekt = ? AND subfolder = ? AND fil = ?').run(
				rad.prosjekt,
				rad.subfolder,
				rad.fil
			);
		} catch (e) {
			console.error(`xmp-ko: feilet for ${rad.prosjekt}/${rad.subfolder}/${rad.fil}`, e);
		}
	}
}

registrerJobb('xmp-skriv', tømXmpKo);

/**
 * Skriver rating/flagg/tags til db (øyeblikkelig) og legger filskriving i
 * køen — de-Bouncet bakgrunnstømming til XMP-sidecarer på disk.
 */
export function oppdaterBildeMeta(
	ar: number,
	navn: string,
	subfolder: string,
	fil: string,
	meta: { rating: number; flag: boolean; tags: string[] },
	endretMs?: number
): { endretMs: number } {
	const key = nokkel(ar, navn);
	// Siste-vinner: en NYERE klient-endring vinner; en ELDRE (maskin-POST
	// fra fuji-transfer med gammel sidecar-mtime) endrer ingenting.
	const naa = Date.now();
	const endret = endretMs ?? naa;
	const eksisterende = dbInstans()
		.prepare('SELECT meta_endret_ms FROM bilde WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
		.get(key, subfolder, fil) as { meta_endret_ms: number } | undefined;
	const eksisterendeTid = eksisterende?.meta_endret_ms ?? 0;
	if (endretMs !== undefined && endretMs < eksisterendeTid) {
		return { endretMs: eksisterendeTid }; // eldre endring avvises
	}
	dbInstans()
		.prepare(
			'UPDATE bilde SET rating = ?, flag = ?, tags = ?, meta_endret_ms = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?'
		)
		.run(meta.rating, meta.flag ? 1 : 0, JSON.stringify(meta.tags), endret, key, subfolder, fil);
	leggIXmpKo(ar, navn, subfolder, fil, meta);
	planlegg('xmp-skriv', 2_000);
	return { endretMs: endret };
}

/** Tømmer ventende XMP-skriv ved oppstart (f.eks. etter en krasjet prosess). */
export function tømXmpKoVedOppstart(): void {
	planlegg('xmp-skriv', 0);
}

// --------------------------------------- oppstartssynk: app-tilstand → sidecarer

/**
 * Synkroniserer sidecarer med app-tilstanden (db) for alle indekserte
 * bilder: gamle prosjekter (indeksert før .rrdata-støtten) får rrdata
 * backfillert, og nullstillinger/endringer som bare lå i db får skrevet
 * både xmp og rrdata. Db vinner over disken — appen er kilden for
 * rating/flagg/tags, samme modell som indekseringen («db-raden bevares
 * når filen er uendret»). Tag-unntaket: tags på disken som db-en ikke
 * kjenner (fra RapidRAW/annet verktøy, via xmp eller fremmed rrdata)
 * adopteres inn i db-en først, så synken aldri sletter dem. App-stemplede
 * rrdata-filer oppdateres også når RapidRAW har lagt redigeringsdata i
 * dem (adjustments bevares ordrett); RapidRAWs egne filer (uten stempel)
 * får kun rating/flagg kirurgisk — tags/adjustments røres ikke der.
 */
async function synkSidecarer(filterProsjekt?: string): Promise<void> {
	const db = dbInstans();
	const rader = (
		filterProsjekt
			? db
					.prepare('SELECT prosjekt, subfolder, fil, rating, flag, tags FROM bilde WHERE prosjekt = ?')
					.all(filterProsjekt)
			: db.prepare('SELECT prosjekt, subfolder, fil, rating, flag, tags FROM bilde').all()
	) as Array<{
		prosjekt: string;
		subfolder: string;
		fil: string;
		rating: number;
		flag: number;
		tags: string;
	}>;
	if (rader.length === 0) {
		if (filterProsjekt) {
			jobbLogg('meta-synk', `${filterProsjekt}: ingen indekserte bilder å synkronisere`);
		}
		return;
	}
	let oppdatert = 0;
	let hoppetOver = 0;
	for (const rad of rader) {
		const [aar, ...navnDeler] = rad.prosjekt.split('/');
		try {
			const bildeSti = path.join(
				prosjektDir(libraryRoot(), Number(aar), navnDeler.join('/')),
				rad.subfolder,
				rad.fil
			);
			const meta = {
				rating: rad.rating,
				flag: rad.flag === 1,
				tags: JSON.parse(rad.tags) as string[]
			};
			const xmp = await readSidecar(bildeSti);
			const rr = await lesRrdata(bildeSti);
			const rrdataFinnes = rr.meta !== null;

			// Tag-adoptering: tags på disken som db-en ikke kjenner (lagt til i
			// RapidRAW eller et annet verktøy) hentes inn i db-en FØR
			// sammenligningen — da kan ingenting på disken bli slettet av
			// synken. Fra app-stemplede rrdata-filer adopteres ingenting: der
			// er taggene appens egen siste skriv, og å lese dem inn ville
			// gjenopplivet tags som er slettet i appen.
			const kilder = [xmp?.tags ?? [], ...(rr.stemplet ? [] : [rr.meta?.tags ?? []])];
			const dbNokler = new Set(meta.tags.map((t) => t.toLowerCase()));
			const nyeTags = kilder
				.flat()
				.filter((tag) => tag && !dbNokler.has(tag.toLowerCase()));
			if (nyeTags.length > 0) {
				meta.tags = [...meta.tags, ...nyeTags];
				dbInstans()
					.prepare('UPDATE bilde SET tags = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
					.run(JSON.stringify(meta.tags), rad.prosjekt, rad.subfolder, rad.fil);
			}

			if (xmp && sammeMeta(xmp, meta)) {
				// xmp-en stemmer — da skal bare rrdata kunne avvike.
				if (rr.meta && sammeMeta(rr.meta, meta)) {
					hoppetOver += 1;
					continue;
				}
				// skrivRrdata lager/oppdaterer app-stemplede filer (også med
				// RapidRAW-adjustments) og nekter for fremmede — xmp-en røres
				// ikke (ingen onødvendig mtime-bump).
				if (await skrivRrdata(bildeSti, meta)) oppdatert += 1;
				else hoppetOver += 1;
				continue;
			}
			// Standard meta og ingen sidecarer på disk = urørt bilde, lag ingenting.
			if (
				!xmp &&
				!rrdataFinnes &&
				meta.rating === 0 &&
				!meta.flag &&
				meta.tags.length === 0
			) {
				hoppetOver += 1;
				continue;
			}
			await writeSidecar(bildeSti, meta);
			await skrivRrdata(bildeSti, meta);
			// Registrer våre egne skriv hos sidecar-vakten:
			await lagreSidecarMtime(rad.prosjekt, rad.subfolder, rad.fil, bildeSti);
			oppdatert += 1;
		} catch (e) {
			console.error(`meta-synk: feilet for ${rad.prosjekt}/${rad.subfolder}/${rad.fil}`, e);
		}
	}
	const omfang = filterProsjekt ? `${filterProsjekt}: ` : '';
	jobbLogg('meta-synk', `${omfang}${oppdatert} sidecarer synkronisert, ${hoppetOver} allerede i sync`);
}

registrerJobb('meta-synk', synkSidecarer);

/**
 * Planlegger oppstartssynk av xmp/rrdata mot app-tilstanden. Kjøres med
 * forsinkelse etter xmp-skriv-tømmingen slik at de to jobbene ikke rivråker
 * om de samme filene ved oppstart.
 */
export function planleggMetaSynk(forsinkelseMs = 0): void {
	planlegg('meta-synk', forsinkelseMs);
}

/**
 * Planlegger meta-synk for ett prosjekt (synk-knappen i prosjektvisningen):
 * samme db-vinner-over-disk-modell som oppstartssynken, men bare for
 * prosjektet — retter sidecarer som avvek (f.eks. redigert i RapidRAW
 * eller en krasjet xmp-skriv). Registreres per prosjekt-navn så
 * single-flight gjelder per prosjekt.
 */
export function planleggProsjektMetaSynk(ar: number | string, navn: string, forsinkelseMs = 0): void {
	const key = nokkel(ar, navn);
	registrerJobb(`meta-synk:${key}`, () => synkSidecarer(key));
	planlegg(`meta-synk:${key}`, forsinkelseMs);
}

/**
 * Roterer et bilde 90° med/uten klokken og lagrer visningsrotasjonen i db.
 * Rent visningsinnstilling — skrives IKKE til XMP-sidecaren (appen har
 * bevisst ingen redigeringsfunksjoner), men overlever reload og restart.
 * Returnerer ny rotasjon i grader.
 */
/** Setter visningsrotasjonen direkte (0/90/180/270) — maskin-API
 * (fuji-transfer sender rotasjon med meta). Gir usann nyhet hvis lik. */
/** Finn subfolder/fil for en innholds-hash i ett prosjekt (maskin-API:
 * meta-oppdatering via hash uten bilde-opplasting). */
export function finnBildeMedHash(
	ar: number,
	navn: string,
	hash: string
): { subfolder: string; fil: string } | null {
	initDb();
	const rad = dbInstans()
		.prepare(
			'SELECT subfolder, fil FROM bilde WHERE prosjekt = ? AND hash = ?'
		)
		.get(nokkel(ar, navn), hash) as { subfolder: string; fil: string } | undefined;
	return rad ?? null;
}

export function settRotasjon(
	ar: number,
	navn: string,
	subfolder: string,
	fil: string,
	rotasjon: number
): number {
	initDb();
	if (![0, 90, 180, 270].includes(rotasjon)) {
		throw new Error('rotasjon må være 0, 90, 180 eller 270');
	}
	const key = nokkel(ar, navn);
	dbInstans()
		.prepare('SELECT rotasjon FROM bilde WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
		.get(key, subfolder, fil) as { rotasjon: number } | undefined;
	dbInstans()
		.prepare('UPDATE bilde SET rotasjon = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
		.run(rotasjon, key, subfolder, fil);
	return rotasjon;
}

export function roterBilde(
	ar: number,
	navn: string,
	subfolder: string,
	fil: string,
	delta: -90 | 90
): number {
	initDb();
	const key = nokkel(ar, navn);
	const rad = dbInstans()
		.prepare('SELECT rotasjon FROM bilde WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
		.get(key, subfolder, fil) as { rotasjon: number } | undefined;
	const ny = ((((rad?.rotasjon ?? 0) + delta) % 360) + 360) % 360;
	dbInstans()
		.prepare('UPDATE bilde SET rotasjon = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
		.run(ny, key, subfolder, fil);
	return ny;
}
