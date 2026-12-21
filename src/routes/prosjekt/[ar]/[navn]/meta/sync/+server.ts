import { error, json } from '@sveltejs/kit';
import { stat } from 'node:fs/promises';
import { libraryRoot } from '#lib/server/library/config';
import { resolveProjectDir } from '#lib/server/library/project-access';
import { erIndeksert, planleggProsjektMetaSynk } from '#lib/server/library/bilde-indeks';
import type { RequestHandler } from './$types';

/**
 * Starter meta-synk for dette prosjektet i bakgrunnen (jobbkø): db-tilstanden
 * (rating, flagg, tags) skrives til XMP- og .rrdata-sidecarer for alle
 * indekserte bilder i prosjektet. Eksisterende sidecarer røres kun når de
 * avviker — .rrdata-filer som appen ikke eier (RapidRAWs egne, eller med
 * redigeringsdata) nektes av skrivRrdata og står urørt.
 */
export const POST: RequestHandler = async ({ params }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}
	const dirInfo = await stat(projectDir).catch(() => null);
	if (!dirInfo?.isDirectory()) {
		error(404, `Fant ikke prosjektet: ${params.ar}/${params.navn}`);
	}
	// Sørg for at katalogen er gyldig (resolvet) før køen planlegges:
	void projectDir;

	if (!erIndeksert(Number(params.ar), String(params.navn))) {
		error(409, 'Prosjektet er ikke indeksert ennå — synk trenger db-tilstanden');
	}

	planleggProsjektMetaSynk(Number(params.ar), String(params.navn));
	return json({ ok: true });
};
