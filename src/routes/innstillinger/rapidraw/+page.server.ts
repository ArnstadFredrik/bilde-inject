import type { PageServerLoad } from './$types';
import { hentKobling, hentRapidrawConfig } from '#lib/server/library/rapidraw';

export const load: PageServerLoad = async () => {
	return {
		config: hentRapidrawConfig(),
		kobling: hentKobling()
	};
};
