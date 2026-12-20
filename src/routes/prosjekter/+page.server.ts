import { hentTre } from '#lib/server/library/tre-cache';
import { jobbenKjorer } from '#lib/server/library/jobbko';
import type { PageServerLoad } from './$types';

/**
 * Svarer fra SQLite-cachen (millisekunder). Treet bygges progressivt av
 * bilde-indeksen — mens den kjører rapporteres `indekserer`, så klienten
 * holder pollingen i gang og nye prosjekter animerer inn fortløpende.
 */
export const load: PageServerLoad = async () => {
	const { tre, fersk } = await hentTre();
	return {
		years: tre.years,
		projects: tre.projects,
		treOppdateres: !fersk,
		indekserer: jobbenKjorer('bilde-indeks') || jobbenKjorer('prosjekt-tre')
	};
};
