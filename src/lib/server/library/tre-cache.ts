import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { libraryRoot } from './config';
import { classify, sanitizeProjectName } from './paths';
import { erSidecarFil } from './scan';
import { dbInstans, erEkskludert, hentEkskluderMatchere, initDb, lesCache, skrivCache } from './settings';
import { jobbLogg, planlegg, registrerJobb } from './jobbko';
import { listYears } from './scan';
import { PREVIEW_DIR } from './preview';

/**
 * Prosjekt-treet (år → prosjekter med bildeantall) cachet i SQLite.
 *
 * /prosjekter-serverload svarer fra cachen — også når den er gammel —
 * og en fersk beregning kjøres i bakgrunnen (via jobbko, single-flight)
 * når fingeravtrykket av mappestrukturen har endret seg. Fingeravtrykket
 * lages uten stat()-kall og uten sidecar-lesing: bare rekursiv readdir
 * av mappestrukturen med klassifiserte bilde-navn, så det er raskt selv
 * for store biblioteker. Sidecarter og .preview påvirker det ikke.
 */

const NOKKEL = 'prosjektTre';
const FP_MEMO_MS = 60_000;
/** Hvor lenge treet i cachen stoles på uten fingeravtrykk-sjekk. */
const TRE_FERSK_MS = 60_000;

export interface TreProsjekt {
	year: number;
	name: string;
	imageCount: number;
	href: string;
}

export interface ProsjektTre {
	years: number[];
	projects: TreProsjekt[];
}

interface CacheRad {
	tre: ProsjektTre;
	fingeravtrykk: string;
	tid: number;
}

export function hentCachedTre(): CacheRad | null {
	initDb();
	const rad = lesCache(NOKKEL);
	if (!rad) return null;
	try {
		return JSON.parse(rad.verdi) as CacheRad;
	} catch {
		return null;
	}
}

/** Bygger treet fra disken — same shape som tidligere /prosjekter-load. */
export async function beregnTre(root: string): Promise<ProsjektTre> {
	const { listProjects, listYears } = await import('./scan');
	const years = await listYears(root);
	const projects = (
		await Promise.all(
			years.map(async (year) => {
				const list = await listProjects(root, year);
				return list.map((project) => ({
					year,
					name: project.name,
					imageCount: project.imageCount,
					href: `/prosjekt/${year}/${encodeURIComponent(project.name)}`
				}));
			})
		)
	).flat();
	return { years, projects };
}

/**
 * Rimelig fingeravtrykk av bibliotekets bilde-struktur: rekursiv mappe-
 * liste per prosjekt med klassifiserte bilde-navn (raw/bilde), sortert.
 *
 * Bruker KUN readdir av navn — ingen stat() og ingen d_type-oppslag:
 * virtiofs/Docker-mounts returnerer ofte DT_UNKNOWN, og da gjør Node
 * ett stat()-kall per fil (650+ syscalls = sekunder over tunnelen).
 * Sidecarter og .preview påvirker det ikke, så rating-skriv og preview-
 * generering ugyldiggjør ikke treet.
 */
export async function treFingeravtrykk(root: string): Promise<string> {
	const ekskluder = await hentEkskluderMatchere();
	const deler: string[] = [];

	const yearNames = (await readdir(root).catch(() => [])).sort();
	for (const yearName of yearNames) {
		if (!/^\d{4}$/.test(yearName)) continue;
		deler.push(`ÅR ${yearName}`);
		const yearDir = path.join(root, yearName);
		const projectNames = (await readdir(yearDir).catch(() => [])).sort();
		for (const projectName of projectNames) {
			if (projectName !== sanitizeProjectName(projectName)) continue;
			deler.push(`P ${yearName}/${projectName}`);
			await fingeravtrykkMappe(
				path.join(yearDir, projectName),
				`${yearName}/${projectName}`,
				deler,
				ekskluder
			);
		}
	}
	return deler.join('\n');
}

async function fingeravtrykkMappe(
	absDir: string,
	relDir: string,
	deler: string[],
	ekskluder: Array<(navn: string) => boolean>
): Promise<void> {
	const names = (await readdir(absDir).catch(() => [])).sort();
	const filer: string[] = [];
	const mapper: string[] = [];
	for (const name of names) {
		if (name.startsWith('.')) continue;
		if (erEkskludert(name, ekskluder)) continue;
		// Undermapper går vi gjennom; PREVIEW_DIR inneholder bare previews.
		// Filen kan være mappe eller fil — navnbasisert klassifisering:
		// bilde-etternavn = bilde, .xmp/.rrdata = sidecar, ellers prøver vi
		// som undermappe (feiler stille for filer uten bilde-etternavn).
		if (erSidecarFil(name)) continue;
		if (classify(name) === 'other') {
			if (name === PREVIEW_DIR) continue;
			mapper.push(name);
		} else {
			filer.push(name);
		}
	}
	if (filer.length > 0) deler.push(`F ${relDir}: ${filer.join(',')}`);
	for (const mappe of mapper) {
		await fingeravtrykkMappe(path.join(absDir, mappe), `${relDir}/${mappe}`, deler, ekskluder);
	}
}

// Fingeravtrykket memoiseres kort i minnet — /prosjekter kan lastes flere
// ganger på rad (navigasjon frem/tilbake) uten å gå gjennom alle mapper.
let fpMemo: { verdi: string; tid: number; root: string } | null = ((globalThis as Record<string, unknown>)
	.__bildeInjectFpMemo ?? null) as typeof fpMemo;
(globalThis as Record<string, unknown>).__bildeInjectFpMemo = fpMemo;

async function fingeravtrykkMemo(root: string): Promise<string> {
	if (fpMemo && fpMemo.root === root && Date.now() - fpMemo.tid < FP_MEMO_MS) return fpMemo.verdi;
	const verdi = await treFingeravtrykk(root);
	fpMemo = { verdi, tid: Date.now(), root };
	return verdi;
}

async function beregnOgLagre(): Promise<void> {
	const root = libraryRoot();

	// Foretrakk db-avledning: bilde-indeksen (kjørt ved oppstart) har allerede
	// vandret gjennom biblioteket — da trenger treet bare billige readdir-kall
	// + en SQL-telling, i stedet for en ny fullgang med stat + sidecar-lesing.
	const fraDb = await treFraDb(root);
	if (fraDb) {
		skrivCache(NOKKEL, JSON.stringify({ tre: fraDb.tre, fingeravtrykk: fraDb.fingeravtrykk, tid: Date.now() } satisfies CacheRad));
		jobbLogg('prosjekt-tre', `${fraDb.tre.years.length} år, ${fraDb.tre.projects.length} prosjekter (fra bilde-indeks)`);
		cachedFp = fraDb.fingeravtrykk;
		return;
	}

	const tre = await beregnTre(root);
	const fingeravtrykk = await treFingeravtrykk(root);
	skrivCache(NOKKEL, JSON.stringify({ tre, fingeravtrykk, tid: Date.now() } satisfies CacheRad));
	jobbLogg(
		'prosjekt-tre',
		`${tre.years.length} år, ${tre.projects.length} prosjekter` +
			(fingeravtrykk !== cachedFp ? ' (endret)' : '')
	);
	cachedFp = fingeravtrykk;
}

let cachedFp: string | null = null;

/**
 * Bygger treet fra bilde-indeksen i db: år- og prosjektnavn via readdir
 * (billig), bildeantall via SQL. Returnerer null når indeksen er tom
 * (første oppstart før indeksering) — da faller jobben tilbake til disk.
 */
export async function treFraDb(root: string): Promise<{ tre: ProsjektTre; fingeravtrykk: string } | null> {
	const rad = dbInstans().prepare('SELECT COUNT(*) AS n FROM bilde').get() as { n: number };
	if (rad.n === 0) return null;

	const years = await listYears(root);
	const tell = dbInstans().prepare(
		'SELECT COUNT(*) AS n FROM bilde WHERE prosjekt = ?'
	);
	const projects: TreProsjekt[] = [];
	for (const year of years) {
		const yearDir = path.join(root, String(year));
		const names = (await readdir(yearDir).catch(() => [])) as string[];
		for (const name of names.sort((a, b) => a.localeCompare(b, 'nb'))) {
			if (name !== sanitizeProjectName(name)) continue;
			const antall = tell.get(nokkelDb(year, name)) as { n: number } | undefined;
			projects.push({
				year,
				name,
				imageCount: antall?.n ?? 0,
				href: `/prosjekt/${year}/${encodeURIComponent(name)}`
			});
		}
	}
	return { tre: { years, projects }, fingeravtrykk: await treFingeravtrykk(root) };
}

/**
 * Skriver treet fra bilde-indeksen til cachen — brukes progressivt av
 * bilde-indeksen (etter hvert prosjekt) og av 'prosjekt-tre'-jobben.
 */
export async function oppdaterTreFraDb(root: string): Promise<void> {
	const fraDb = await treFraDb(root);
	if (!fraDb) return;
	const gammel = hentCachedTre();
	const uendret = gammel && JSON.stringify(gammel.tre) === JSON.stringify(fraDb.tre);
	skrivCache(
		NOKKEL,
		JSON.stringify({ tre: fraDb.tre, fingeravtrykk: fraDb.fingeravtrykk, tid: Date.now() } satisfies CacheRad)
	);
	cachedFp = fraDb.fingeravtrykk;
	// Ikke spam loggen ved restart: logg bare når innholdet faktisk endret seg.
	if (!uendret) {
		jobbLogg(
			'prosjekt-tre',
			`oppdatert fra bilde-indeks: ${fraDb.tre.years.length} år, ${fraDb.tre.projects.length} prosjekter`
		);
	}
}

function nokkelDb(year: number, name: string): string {
	return `${year}/${name}`;
}

registrerJobb('prosjekt-tre', beregnOgLagre);

/**
 * Bakgrunnssjekk av strukturen (kjøres fra hentTre når cachen er eldre enn
 * TRE_FERSK_MS). Mismatch → bilde-indeksen kjøres på nytt: den oppdaterer
 * db og skriver treet progressivt. Ingen disk-gang på request-tråden.
 */
async function treSjekk(): Promise<void> {
	const cached = hentCachedTre();
	if (!cached) {
		planlegg('prosjekt-tre', 0);
		return;
	}
	const fp = await fingeravtrykkMemo(libraryRoot());
	if (fp !== cached.fingeravtrykk) {
		jobbLogg('prosjekt-tre', 'strukturendring oppdaget — indekserer på nytt');
		const { planleggBibliotekIndeks } = await import('./bilde-indeks');
		planleggBibliotekIndeks(0, true);
	}
}

registrerJobb('tre-sjekk', treSjekk);

/** Starter fersk beregning i bakgrunnen (single-flight). */
export function startTreBeregning(tving = false): boolean {
	const cached = hentCachedTre();
	if (cached && !tving) return false; // kallet skjer via hentTre ved uendret fp
	planlegg('prosjekt-tre', 0);
	return true;
}

export interface TreResultat {
	tre: ProsjektTre;
	/** false = cachen er gammel og en fersk beregning pågår i bakgrunnen. */
	fersk: boolean;
}

/**
 * Hovedinngang for /prosjekter: svarer fra SQLite-cachen når strukturen
 * er uendret, fra gammel cache + bakgrunnsberegning når den er endret,
 * og beregner synkront kun aller første gang (før cachen finnes).
 */
export async function hentTre(): Promise<TreResultat> {
	const cached = hentCachedTre();
	if (!cached) {
		// Ingen cache: IKKE beregn synkront — oversikten svarer umiddelbart
		// med «Laster …», og bilde-indeksen (eller denne planleggingen)
		// bygger treet i bakgrunnen.
		planlegg('prosjekt-tre', 0);
		return { tre: { years: [], projects: [] }, fersk: false };
	}
	// Fersk nok → server direkte fra db, ingen disk-gang på request-tråden
	// (fingeravtrykk-gangen tok 15+ s på NAS bak Docker-mount).
	if (Date.now() - cached.tid < TRE_FERSK_MS) {
		return { tre: cached.tre, fersk: true };
	}
	// Eldre cache: server umiddelbart og sjekk strukturen i bakgrunnen.
	planlegg('tre-sjekk', 0);
	return { tre: cached.tre, fersk: true };
}

/** Markerer treet som endret (kall etter strukturendringer i biblioteket). */
export function treUgyldig(): void {
	planlegg('prosjekt-tre', 0);
}
