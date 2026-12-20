import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { scanProject } from '#lib/server/library/scan';
import { resolveProjectDir } from '#lib/server/library/project-access';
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
 * Laster prosjektet. Skanningen (315+ sidecarer) streams som et promise slik
 * at siden rendrer umiddelbart med lasteindikator i stedet for å blokkere.
 */
export const load: PageServerLoad = async ({ params }) => {
	const ar = String(params.ar);
	const navn = String(params.navn);

	const prosjekt = scanProject(libraryRoot(), Number(ar), navn)
		.then((d) => {
			// Prosjekttagger = tagger som sitter på ALLE bilder (kandidater for
			// bulk-fjerning; bulk-legg-til gjør en tag til en prosjekttag).
			const prosjektTagger = d.images.length
				? [...d.images]
						.sort((a, b) => a.tags.length - b.tags.length)[0]
						.tags.filter((tag) => d.images.every((image) => image.tags.includes(tag)))
				: [];
			return { ok: true as const, images: d.images, prosjektTagger };
		})
		.catch((e: unknown) => ({ ok: false as const, feil: (e as Error).message }));

	const beskrivelse = await lesBeskrivelse(ar, navn);

	return { year: Number(ar), name: navn, beskrivelse, prosjekt };
};
