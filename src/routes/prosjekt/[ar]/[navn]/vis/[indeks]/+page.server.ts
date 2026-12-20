import { error } from '@sveltejs/kit';
import { libraryRoot } from '#lib/server/library/config';
import { scanProject } from '#lib/server/library/scan';
import type { PageServerLoad } from './$types';

/** Mobil-storvisning: skanningen streams slik at siden viser laster til den er klar. */
export const load: PageServerLoad = async ({ params }) => {
	const prosjekt = scanProject(libraryRoot(), Number(params.ar), params.navn)
		.then((d) => ({ ok: true as const, images: d.images }))
		.catch((e: unknown) => ({ ok: false as const, feil: (e as Error).message }));
	return { prosjekt };
};
