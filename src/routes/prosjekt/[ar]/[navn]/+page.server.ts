import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { scanProject } from '#lib/server/library/scan';
import { resolveProjectDir } from '#lib/server/library/project-access';
import type { PageServerLoad } from './$types';

const DATA_FILE = 'prosjekt.json';

/** Laster alle bilder i prosjektet pluss prosjektets egne metadata. */
export const load: PageServerLoad = async ({ params }) => {
	let detaljer;
	try {
		detaljer = await scanProject(libraryRoot(), Number(params.ar), params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	// Beskrivelsen ligger i prosjekt.json inne i prosjektmappen.
	let beskrivelse = '';
	try {
		const projectDir = resolveProjectDir(libraryRoot(), String(params.ar), params.navn);
		const raw = await readFile(path.join(projectDir, DATA_FILE), 'utf8');
		const parsed = JSON.parse(raw) as { beskrivelse?: unknown };
		if (typeof parsed.beskrivelse === 'string') beskrivelse = parsed.beskrivelse;
	} catch {
		// Manglende/ugyldig prosjekt.json = ingen beskrivelse.
	}

	// Prosjekttagger = tagger som sitter på ALLE bilder (kandidater for
	// bulk-fjerning; bulk-legg-til gjør en tag til en prosjekttag).
	const taggerPåAlle = detaljer.images.length
		? [...detaljer.images].sort((a, b) => a.tags.length - b.tags.length)[0].tags.filter((tag) =>
				detaljer.images.every((image) => image.tags.includes(tag))
			)
		: [];

	return { ...detaljer, beskrivelse, prosjektTagger: taggerPåAlle };
};
