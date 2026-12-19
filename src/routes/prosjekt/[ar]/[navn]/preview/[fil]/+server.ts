import { error } from '@sveltejs/kit';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { libraryRoot } from '#lib/server/library/config';
import { resolveProjectDir } from '#lib/server/library/project-access';
import { PREVIEW_DIR } from '#lib/server/library/preview';
import type { RequestHandler } from './$types';

// Ett enkelt segment uten sti-skilletegn, og alltid .webp: da kan ingen input
// bevege seg ut av prosjektets .preview-mappe.
const PREVIEW_RE = /^[^/\\]+\.webp$/;

/** Serverer en webp-preview fra prosjektets .preview-mappe. */
export const GET: RequestHandler = async ({ params }) => {
	if (!PREVIEW_RE.test(params.fil)) error(400, 'Ugyldig preview-filnavn');

	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	const previewPath = path.join(projectDir, PREVIEW_DIR, params.fil);
	const info = await stat(previewPath).catch(() => null);
	if (!info?.isFile()) error(404, 'Fant ikke previewen');

	const data = await readFile(previewPath).catch(() => null);
	if (data === null) error(404, 'Fant ikke previewen');

	return new Response(new Uint8Array(data), {
		headers: {
			'content-type': 'image/webp',
			'cache-control': 'private, max-age=3600'
		}
	});
};
