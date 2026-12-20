import { libraryRoot } from '#lib/server/library/config';
import { PREVIEW_DIR, PREVIEW_MAX_EDGE, PREVIEW_QUALITY } from '#lib/server/library/preview';
import { hentCachedStats } from '#lib/server/library/stats-cache';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	return {
		preview: {
			dir: PREVIEW_DIR,
			maxEdge: PREVIEW_MAX_EDGE,
			quality: PREVIEW_QUALITY
		},
		stats: hentCachedStats().stats,
		rot: libraryRoot()
	};
};
