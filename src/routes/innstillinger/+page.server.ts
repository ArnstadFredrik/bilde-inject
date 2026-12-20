import { libraryRoot } from '#lib/server/library/config';
import { PREVIEW_DIR, PREVIEW_MAX_EDGE, PREVIEW_QUALITY } from '#lib/server/library/preview';
import { libraryStats } from '#lib/server/library/stats';
import { hentEkskluderGlobs } from '#lib/server/library/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const stats = await libraryStats(libraryRoot());
	return {
		stats,
		ekskluderGlobs: await hentEkskluderGlobs(),
		preview: {
			dir: PREVIEW_DIR,
			maxEdge: PREVIEW_MAX_EDGE,
			quality: PREVIEW_QUALITY
		}
	};
};
