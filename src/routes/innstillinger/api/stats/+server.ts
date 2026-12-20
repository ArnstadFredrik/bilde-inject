import { json, type RequestHandler } from '@sveltejs/kit';
import { cacheAlder, hentCachedStats, startStatsBeregning, statsBeregnes } from '#lib/server/library/stats-cache';

/**
 * Bibliotek-statistikk med cache: GET svarer øyeblikkelig fra SQLite.
 * POST starter fersk beregning i bakgrunnen (single-flight) — klienten
 * poller GET til tid-stempelet endres.
 */
export const GET: RequestHandler = async () => {
	const { stats, tid } = hentCachedStats();
	return json({ stats, tid, kjorer: statsBeregnes(), alder: cacheAlder() });
};

export const POST: RequestHandler = async ({ url }) => {
	const tving = url.searchParams.get('tving') === '1';
	const startet = startStatsBeregning(tving);
	return json({ startet, kjorer: statsBeregnes() });
};
