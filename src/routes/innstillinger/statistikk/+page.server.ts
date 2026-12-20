import { hentCachedStats } from '#lib/server/library/stats-cache';
import type { PageServerLoad } from './$types';

/** Svarer øyeblikkelig fra SQLite-cachen — beregning skjer i klienten. */
export const load: PageServerLoad = async () => {
	const { stats, tid } = hentCachedStats();
	return { stats, statsTid: tid };
};
