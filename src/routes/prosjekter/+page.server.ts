import { hentTre } from '#lib/server/library/tre-cache';
import type { PageServerLoad } from './$types';

/**
 * Svarer fra SQLite-cachen (millisekunder) — første innlasting etter
 * tom cache beregner synkront, endringer i biblioteket utløser fersk
 * beregning i bakgrunnen mens gammelt tre serveres umiddelbart.
 */
export const load: PageServerLoad = async () => {
	const { tre, fersk } = await hentTre();
	return { years: tre.years, projects: tre.projects, treOppdateres: !fersk };
};
