import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { libraryRoot } from './config';
import { classify, sanitizeProjectName } from './paths';
import { erSidecarFil } from './scan';
import { erEkskludert, hentEkskluderMatchere, initDb, lesCache, skrivCache } from './settings';
import { planlegg, registrerJobb } from './jobbko';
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
const FP_MEMO_MS = 10_000;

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
 * Ingen stat()-kall og ingen sidecar-lesing — sidecarter, .rrdata og
 * .preview påvirker det ikke, så rating-skriv og preview-generering
 * ugyldiggjør ikke treet.
 */
export async function treFingeravtrykk(root: string): Promise<string> {
	const ekskluder = await hentEkskluderMatchere();
	const deler: string[] = [];

	const yearEntries = await readdir(root, { withFileTypes: true }).catch(() => []);
	for (const year of yearEntries.sort((a, b) => a.name.localeCompare(b.name, 'nb'))) {
		if (!year.isDirectory() || !/^\d{4}$/.test(year.name)) continue;
		deler.push(`ÅR ${year.name}`);
		const yearDir = path.join(root, year.name);
		const projectEntries = await readdir(yearDir, { withFileTypes: true }).catch(() => []);
		for (const project of projectEntries.sort((a, b) => a.name.localeCompare(b.name, 'nb'))) {
			if (!project.isDirectory() || project.name !== sanitizeProjectName(project.name)) continue;
			deler.push(`P ${year.name}/${project.name}`);
			await fingeravtrykkMappe(
				path.join(yearDir, project.name),
				`${year.name}/${project.name}`,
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
	const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
	const filer: string[] = [];
	for (const entry of entries) {
		if (entry.isDirectory()) {
			if (entry.name.startsWith('.') || entry.name === PREVIEW_DIR) continue;
			if (erEkskludert(entry.name, ekskluder)) continue;
			await fingeravtrykkMappe(path.join(absDir, entry.name), `${relDir}/${entry.name}`, deler, ekskluder);
		} else if (!entry.isFile() || entry.name.startsWith('.') || erSidecarFil(entry.name)) continue;
		else if (erEkskludert(entry.name, ekskluder) || classify(entry.name) === 'other') continue;
		else filer.push(entry.name);
	}
	if (filer.length > 0) deler.push(`F ${relDir}: ${filer.sort().join(',')}`);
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
	const tre = await beregnTre(root);
	const fingeravtrykk = await treFingeravtrykk(root);
	skrivCache(NOKKEL, JSON.stringify({ tre, fingeravtrykk, tid: Date.now() } satisfies CacheRad));
}

registrerJobb('prosjekt-tre', beregnOgLagre);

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
		// Første innlasting (eller ny db): beregn synkront og lagre —
		// alle senere innlastinger svarer fra cachen.
		const root = libraryRoot();
		const tre = await beregnTre(root);
		const fingeravtrykk = await treFingeravtrykk(root);
		skrivCache(NOKKEL, JSON.stringify({ tre, fingeravtrykk, tid: Date.now() } satisfies CacheRad));
		return { tre, fersk: true };
	}
	const fp = await fingeravtrykkMemo(libraryRoot());
	if (fp === cached.fingeravtrykk) return { tre: cached.tre, fersk: true };
	planlegg('prosjekt-tre', 0);
	return { tre: cached.tre, fersk: false };
}

/** Markerer treet som endret (kall etter strukturendringer i biblioteket). */
export function treUgyldig(): void {
	planlegg('prosjekt-tre', 0);
}
