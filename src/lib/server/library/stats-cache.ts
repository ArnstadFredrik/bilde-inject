import { libraryRoot } from './config';
import { libraryStats, type LibraryStats } from './stats';
import { initDb, lesCache, skrivCache } from './settings';
import { jobbenKjorer, jobbLogg, planlegg, registrerJobb } from './jobbko';

/**
 * Bibliotek-statistikk cacher i SQLite — innstillingssiden laster fra cachen
 * (millisekunder) i stedet for å vandre gjennom hele biblioteket. Fersk
 * beregning skjer i bakgrunnen via jobbko (single-flight), trigget av
 * cache-alder eller endringer (import, rating-skriv, vedlikehold).
 */
const NOKKEL = 'bibliotekStats';
const MAKS_ALDER_MS = 60_000;

export interface StatsMedTid {
	stats: LibraryStats | null;
	tid: number | null;
}

export function hentCachedStats(): StatsMedTid {
	initDb();
	const rad = lesCache(NOKKEL);
	if (!rad) return { stats: null, tid: null };
	try {
		return { stats: JSON.parse(rad.verdi) as LibraryStats, tid: rad.tid };
	} catch {
		return { stats: null, tid: null };
	}
}

async function beregnOgLagreStats(): Promise<void> {
	const stats = await libraryStats(libraryRoot());
	skrivCache(NOKKEL, JSON.stringify(stats));
	jobbLogg(
		'statistikk',
		`${stats.totalRaw} raw, ${stats.totalBilde} bilde, ${(stats.totalBytes / 1e9).toFixed(1)} GB, ${stats.missingPreviews} mangler preview`
	);
}

registrerJobb('statistikk', beregnOgLagreStats);

/** Starter fersk beregning i bakgrunnen — true hvis den ble planlagt. */
export function startStatsBeregning(tving = false): boolean {
	const { tid } = hentCachedStats();
	const fersk = tid !== null && Date.now() - tid < MAKS_ALDER_MS;
	if (jobbenKjorer('statistikk') || (fersk && !tving)) return false;
	planlegg('statistikk', 0);
	return true;
}

export function statsBeregnes(): boolean {
	return jobbenKjorer('statistikk');
}

/** Cache-alder i ms, eller null hvis aldri beregnet. */
export function cacheAlder(): number | null {
	const { tid } = hentCachedStats();
	return tid === null ? null : Date.now() - tid;
}

/**
 * Markerer statistikken som endret uten å blokkere kalleren — bruk etter
 * skriv som påvirker tallene (rating/flagg, preview-generering, import).
 * forsinkelseMs de-Bouncer burst-skriv (f.eks. hurtig rating i grid-et).
 */
export function statistikkUgyldig(forsinkelseMs = 0): void {
	planlegg('statistikk', forsinkelseMs);
}
