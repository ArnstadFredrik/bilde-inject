import path from 'node:path';
import { stat } from 'node:fs/promises';
import { libraryRoot } from './config';
import { jobbLogg, planlegg, registrerJobb, jobbenKjorer } from './jobbko';
import { sanitizeProjectName } from './paths';
import { lesRrdata } from './rrdata';
import { dbInstans } from './settings';
import { readSidecar, sammeMeta, type ImageMeta } from './xmp';

/**
 * Sidecar-vakt: henter endringer fra disken inn i db-en automatisk.
 *
 * RapidRAW skriver rating/flagg/tags til sine sidecarer uten å røre
 * bildefilene, så den inkrementelle indekseringen (som nøkler på bilde-
 * mtime) ser dem aldri. Vakten lagrer høyeste sidecar-mtime per bilde
 * (bilde.sidecar_mtime_ms) og trekker bare inn bilder der en sidecar er
 * nyere — dvs. kun endringene, ikke hele biblioteket.
 *
 * - Periodisk: hvert 60. sekund over hele biblioteket (bakgrunnsjobb).
 * - Ved prosjektsåpning: per-prosjekt-scan planlegges fra /bilder-strømmen.
 * - Bonus: prosjektlenker i prosjektlisten prefetcher samme jobb ved
 *   pointerenter (se #lib/client/sidecar-prefetch).
 *
 * Pull-retningen er «disken vinner» for rating/flagg (RapidRAW-endringer
 * skal overleve), mens tags alltid unions-merges etter adopteringsregelen
 * — tags fra app-stemplede rrdata-filer leses ikke, så en sletting i
 * appen gjenopplives ikke. Ene our egne skriv registrerer sin egen mtime
 * (lagreSidecarMtime), så vaken sover til noen andre rører filene.
 */

const NAVN = 'sidecar-vakt';
const INTERVAL_MS = 60_000;

interface VaktResultat {
	fullfortTid: number;
	endringer: number;
}

/** Siste kjøring per jobbnavn — prosjektsiden poller dette for toast/refresh. */
const resultater = new Map<string, VaktResultat>();

function registrerResultat(navn: string, endringer: number): void {
	resultater.set(navn, { fullfortTid: Date.now(), endringer });
}

function prosjektSti(prosjekt: string): string {
	const [aar, ...navnDeler] = prosjekt.split('/');
	return path.join(libraryRoot(), aar, sanitizeProjectName(navnDeler.join('/')));
}

interface SidecarRad {
	prosjekt: string;
	subfolder: string;
	fil: string;
	rating: number;
	flag: number;
	tags: string;
	sidecar_mtime_ms: number;
}

async function filMtime(sti: string): Promise<number | null> {
	return stat(sti)
		.then((s) => (s.isFile() ? s.mtimeMs : null))
		.catch(() => null);
}

/** Høyeste mtime blant xmp- og rrdata-sidecaren, eller null hvis ingen finnes. */
async function nyesteSidecarMtime(bildeSti: string): Promise<{ xmp: number | null; rrdata: number | null; maks: number | null }> {
	const xmp = await filMtime(`${bildeSti}.xmp`);
	const rrdata = await filMtime(`${bildeSti}.rrdata`);
	const maks = [xmp, rrdata].reduce<number | null>((m, v) => (v === null ? m : m === null ? v : Math.max(m, v)), null);
	return { xmp, rrdata, maks };
}

/**
 * Registrerer appens egne sidecar-skriv hos vaken — ellers ville synkens
 * egne skriv sett ut som eksterne endringer og trukket inn onødvendig.
 */
export async function lagreSidecarMtime(prosjekt: string, subfolder: string, fil: string, bildeSti: string): Promise<void> {
	const { maks } = await nyesteSidecarMtime(bildeSti);
	dbInstans()
		.prepare('UPDATE bilde SET sidecar_mtime_ms = ? WHERE prosjekt = ? AND subfolder = ? AND fil = ?')
		.run(maks ?? 0, prosjekt, subfolder, fil);
}

/**
 * Trekker sidecar-endringer inn i db-en for ett bilde. Returnerer true
 * når db-en ble endret. Rating/flagg tas fra den nyeste sidecaren
 * (xmp og rrdata holdes i sync av RapidRAW; ved uenighet vinner den
 * sist endrede). Tags unions-merges etter adopteringsregelen.
 */
async function trekkInn(rad: SidecarRad, bildeSti: string): Promise<boolean> {
	const xmp = await readSidecar(bildeSti);
	const rr = await lesRrdata(bildeSti);
	if (!xmp && !rr.meta) return false;

	const { xmp: xmpM, rrdata: rrM } = await nyesteSidecarMtime(bildeSti);
	const nyeste = (() => {
		if (xmp && rr.meta) return (xmpM ?? 0) >= (rrM ?? 0) ? xmp : rr.meta;
		if (xmp) return xmp;
		return rr.meta;
	})() as ImageMeta;

	// Tag-adoptering: samme regel som meta-synken — aldri fra app-stemplede
	// rrdata-filer (der er taggene appens egen siste skriv).
	const kilderTags = [xmp?.tags ?? [], ...(rr.stemplet ? [] : [rr.meta?.tags ?? []])];
	const dbNokler = new Set(rad.tags ? (JSON.parse(rad.tags) as string[]).map((t) => t.toLowerCase()) : []);
	const nyeTags = kilderTags.flat().filter((tag) => tag && !dbNokler.has(tag.toLowerCase()));
	const tags = [...(JSON.parse(rad.tags) as string[]), ...nyeTags];

	const ny = {
		rating: nyeste.rating,
		flag: nyeste.flag ?? false,
		tags
	};
	dbInstans()
		.prepare(
			`UPDATE bilde SET rating = ?, flag = ?, tags = ?, sidecar_mtime_ms = ?,
			 meta_endret_ms = MAX(COALESCE(meta_endret_ms, 0), ?)
			 WHERE prosjekt = ? AND subfolder = ? AND fil = ?`
		)
		.run(
			ny.rating,
			ny.flag ? 1 : 0,
			JSON.stringify(ny.tags),
			Math.max(xmpM ?? 0, rrM ?? 0),
			Math.max(xmpM ?? 0, rrM ?? 0),
			rad.prosjekt,
			rad.subfolder,
			rad.fil
		);
	return !sammeMeta(ny, { rating: rad.rating, flag: rad.flag === 1, tags: JSON.parse(rad.tags) as string[] });
}

/**
 * Skanner (del av) biblioteket for sidecar-endringer og trekker dem inn.
 * Returnerer antall bilder der db-en faktisk ble endret.
 */
async function skann(filterProsjekt?: string): Promise<number> {
	const db = dbInstans();
	const sql = filterProsjekt
		? 'SELECT prosjekt, subfolder, fil, rating, flag, tags, sidecar_mtime_ms FROM bilde WHERE prosjekt = ?'
		: 'SELECT prosjekt, subfolder, fil, rating, flag, tags, sidecar_mtime_ms FROM bilde';
	const rader = db
		.prepare(sql)
		.all(...(filterProsjekt ? [filterProsjekt] : [])) as unknown as Array<SidecarRad>;
	let trukket = 0;
	for (const rad of rader) {
		try {
			const bildeSti = path.join(prosjektSti(rad.prosjekt), rad.subfolder, rad.fil);
			const { maks } = await nyesteSidecarMtime(bildeSti);
			// Ingen sidecar, eller ikke endret siden vaken så den sist.
			if (maks === null || maks <= rad.sidecar_mtime_ms) continue;
			if (await trekkInn(rad, bildeSti)) trukket += 1;
		} catch (e) {
			console.error(`sidecar-vakt: feilet for ${rad.prosjekt}/${rad.subfolder}/${rad.fil}`, e);
		}
	}
	return trukket;
}

let startet = false;

/**
 * Registrerer den periodiske vakten (kalles fra instrumentation). Hver
 * runde planlegger neste — med setTimeout utenfor jobbkøen, fordi
 * trengNy-mekanismen der gjenkjører med null forsinkelse.
 */
export function registrerSidecarVakt(): void {
	if (startet) return;
	startet = true;
	registrerJobb(NAVN, async () => {
		const trukket = await skann();
		registrerResultat(NAVN, trukket);
		if (trukket > 0) {
			jobbLogg(NAVN, `${trukket} sidecar-endringer hentet inn fra disken`);
		}
		const timer = setTimeout(() => planlegg(NAVN, 0), INTERVAL_MS);
		if (typeof timer === 'object' && timer && 'unref' in timer) {
			(timer as { unref: () => void }).unref();
		}
	});
}

/** Starter den periodiske vakten (registrerer den først — idempotent). */
export function startSidecarVakt(forsinkelseMs = INTERVAL_MS): void {
	registrerSidecarVakt();
	planlegg(NAVN, forsinkelseMs);
}

/**
 * Planlegger en engangs-scan for ett prosjekt — kjøres asynkront når
 * prosjektet åpnes (/bilder), og ved prefetch fra prosjektlisten.
 */
export function planleggSidecarSjekkProsjekt(ar: number | string, navn: string, forsinkelseMs = 0): void {
	const key = `${ar}/${navn}`;
	const navn2 = `sidecar-vakt:${key}`;
	registrerJobb(navn2, async () => {
		const trukket = await skann(key);
		registrerResultat(navn2, trukket);
		if (trukket > 0) {
			jobbLogg(navn2, `${trukket} sidecar-endringer hentet inn fra disken`);
		}
	});
	planlegg(navn2, forsinkelseMs);
}

export interface SidecarSjekkStatus {
	kjorer: boolean;
	fullfortTid: number | null;
	endringer: number;
}

/**
 * Status for bakgrunnssjekkene som gjelder ett prosjekt: per-prosjekt-
 * sjekken (planlagt ved åpning/prefetch) og den globale vakten. Prosjekt-
 * siden poller denne og oppdaterer galleriet når endringer er trukket inn.
 */
export function sidecarStatus(ar: number | string, navn: string): {
	sjekk: SidecarSjekkStatus;
	vakt: SidecarSjekkStatus;
} {
	const sjekkNavn = `sidecar-vakt:${ar}/${navn}`;
	const les = (navn: string): SidecarSjekkStatus => ({
		kjorer: jobbenKjorer(navn),
		fullfortTid: resultater.get(navn)?.fullfortTid ?? null,
		endringer: resultater.get(navn)?.endringer ?? 0
	});
	return { sjekk: les(sjekkNavn), vakt: les(NAVN) };
}
