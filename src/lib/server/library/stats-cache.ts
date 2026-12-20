import { libraryRoot } from './config';
import { libraryStats, type LibraryStats } from './stats';
import { initDb, lesCache, skrivCache } from './settings';

/**
 * Bibliotek-statistikk cacher i SQLite — innstillingssiden laster fra cachen
 * (millisekunder) i stedet for å vandre gjennom hele biblioteket. En fersk
 * beregning kjører i bakgrunnen (single-flight) når cachen er gammel.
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

// Single-flight: én beregning om gangen per prosess — parallelle kaller
// deler samme løfte i stedet for å doble arbeidet.
let beregner: Promise<LibraryStats> | null = null;

export function statsBeregnes(): boolean {
	return beregner !== null;
}

export function startStatsBeregning(tving = false): boolean {
	const { tid } = hentCachedStats();
	const fersk = tid !== null && Date.now() - tid < MAKS_ALDER_MS;
	if (beregner || (fersk && !tving)) return false;
	beregner = libraryStats(libraryRoot())
		.then((stats) => {
			skrivCache(NOKKEL, JSON.stringify(stats));
			return stats;
		})
		.finally(() => {
			beregner = null;
		});
	return true;
}

/** Cache-alder i ms, eller null hvis aldri beregnet. */
export function cacheAlder(): number | null {
	const { tid } = hentCachedStats();
	return tid === null ? null : Date.now() - tid;
}
