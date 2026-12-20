import type { PageServerLoad } from './$types';
import { koOversikt } from '#lib/server/library/jobbko';
import '#lib/server/library/tre-cache';
import '#lib/server/library/stats-cache';
import '#lib/server/library/bilde-indeks';

export const load: PageServerLoad = async () => {
	return { oversikt: koOversikt() };
};
