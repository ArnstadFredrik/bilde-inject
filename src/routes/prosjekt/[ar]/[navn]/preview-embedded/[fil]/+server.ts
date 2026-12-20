import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { libraryRoot } from '#lib/server/library/config';
import { resolveProjectDir } from '#lib/server/library/project-access';
import { generatePreview, PREVIEW_DIR } from '#lib/server/library/preview';
import { error, type RequestHandler } from '@sveltejs/kit';

// Ett enkelt segment uten sti-skilletegn: da kan ingen input bevege seg
// ut av prosjektets mapper.
const FIL_RE = /^[^/\\]+$/;

/**
 * On-demand preview: hvis webp-previewen ikke finnes ennå, genereres den
 * her og nå av den innbakte JPEG-previewen i RAW-filen (exiftool) —
 * hele RAW-dekodingen unngås, og webp-en cacheres i .preview-mappen
 * slik at neste skanning ser den som en vanlig preview.
 */
export const GET: RequestHandler = async ({ params }) => {
	const { fil } = params;
	if (!fil || !FIL_RE.test(fil)) error(400, 'Ugyldig filnavn');

	const ar = String(params.ar);
	const navn = String(params.navn);
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), ar, navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	// Finn kilden i raw/ eller bilde/.
	let subfolder: 'raw' | 'bilde' | null = null;
	for (const m of ['raw', 'bilde'] as const) {
		const info = await stat(path.join(projectDir, m, fil))
			.then((s) => s.isFile())
			.catch(() => false);
		if (info) {
			subfolder = m;
			break;
		}
	}
	if (!subfolder) error(404, `Fant ikke bildet ${fil}`);

	const outcome = await generatePreview(projectDir, subfolder, fil);
	if (outcome.reason) error(404, outcome.reason);

	const previewPath = path.join(projectDir, PREVIEW_DIR, `${fil}.webp`);
	const data = await readFile(previewPath).catch(() => null);
	if (!data) error(404, 'Fant ikke previewen');

	return new Response(data, {
		headers: {
			'content-type': 'image/webp',
			'cache-control': 'no-store'
		}
	});
};
