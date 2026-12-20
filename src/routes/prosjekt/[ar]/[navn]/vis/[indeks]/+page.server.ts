import { error } from '@sveltejs/kit';
import { libraryRoot } from '#lib/server/library/config';
import { scanProject } from '#lib/server/library/scan';
import type { PageServerLoad } from './$types';

/** Mobil-storvisning: samme data som prosjekt-siden, indeks i URL-en. */
export const load: PageServerLoad = async ({ params }) => {
	try {
		return await scanProject(libraryRoot(), Number(params.ar), params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}
};
