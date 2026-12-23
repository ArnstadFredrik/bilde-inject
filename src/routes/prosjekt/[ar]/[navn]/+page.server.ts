import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { scanProject } from '#lib/server/library/scan';
import { resolveProjectDir } from '#lib/server/library/project-access';
import { erRapidrawKlar } from '#lib/server/library/rapidraw';
import type { PageServerLoad } from './$types';

const DATA_FILE = 'prosjekt.json';

async function lesBeskrivelse(ar: string, navn: string): Promise<string> {
	try {
		const projectDir = resolveProjectDir(libraryRoot(), ar, navn);
		const raw = await readFile(path.join(projectDir, DATA_FILE), 'utf8');
		const parsed = JSON.parse(raw) as { beskrivelse?: unknown };
		return typeof parsed.beskrivelse === 'string' ? parsed.beskrivelse : '';
	} catch {
		// Manglende/ugyldig prosjekt.json = ingen beskrivelse.
		return '';
	}
}

/**
 * Laster prosjektet. Shell-et (tittel, beskrivelse, panel, filter) svarer
 * umiddelbart; bildene strømmes fortløpende til klienten fra /bilder
 * (NDJSON) mens skanning/import pågår. Kun prosjekt-taggene (sidecar-scan)
 * er et strømmet promise.
 */
export const load: PageServerLoad = async ({ params }) => {
	const ar = String(params.ar);
	const navn = String(params.navn);

	// Prosjekttagger = tagger som sitter på ALLE bilder (kandidater for
	// bulk-fjerning; bulk-legg-til gjør en tag til en prosjekttag).
	const prosjektTagger = scanProject(libraryRoot(), Number(ar), navn)
		.then((d) => {
			const prosjektTagger = d.images.length
				? [...d.images]
						.sort((a, b) => a.tags.length - b.tags.length)[0]
						.tags.filter((tag) => d.images.every((image) => image.tags.includes(tag)))
				: [];
			return prosjektTagger;
		})
		.catch(() => [] as string[]);

	const beskrivelse = await lesBeskrivelse(ar, navn);

	return {
		year: Number(ar),
		name: navn,
		beskrivelse,
		prosjektTagger,
		// Rediger-knappen vises bare når RapidRAW-integrasjonen er konfigurert
		// og testet OK (innstillinger → RapidRAW).
		rapidrawKlar: erRapidrawKlar()
	};
};
