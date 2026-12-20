import { hentEkskluderGlobs } from '#lib/server/library/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	return { ekskluderGlobs: await hentEkskluderGlobs() };
};
