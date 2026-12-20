import { libraryRoot } from '#lib/server/library/config';
import {
	hentIndekserteBilder,
	lagretFingeravtrykk,
	prosjektFingeravtrykk,
	planleggProsjektIndeks
} from '#lib/server/library/bilde-indeks';
import { scanProject } from '#lib/server/library/scan';
import type { PageServerLoad } from './$types';

/**
 * Mobil-storvisning: fra db-indeksen når den er fersk (øyeblikkelig),
 * ellers strømmes skanningen som promise slik at siden viser «laster»
 * til den er klar. Indeksering planlegges i bakgrunnen ved behov.
 */
export const load: PageServerLoad = async ({ params }) => {
	const ar = Number(params.ar);
	const navn = String(params.navn);
	const root = libraryRoot();

	const indeksert = hentIndekserteBilder(ar, navn);
	planleggProsjektIndeks(ar, navn, 0);
	if (indeksert.length > 0) {
		const fp = await prosjektFingeravtrykk(root, ar, navn);
		if (fp === lagretFingeravtrykk(ar, navn)) {
			return {
				prosjekt: Promise.resolve({ ok: true as const, images: indeksert })
			};
		}
	}

	const prosjekt = scanProject(root, ar, navn)
		.then((d) => ({ ok: true as const, images: d.images }))
		.catch((e: unknown) => ({ ok: false as const, feil: (e as Error).message }));
	return { prosjekt };
};
