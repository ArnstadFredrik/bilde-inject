import { error, json } from '@sveltejs/kit';
import { libraryRoot } from '#lib/server/library/config';
import { resolveInsideProject, resolveProjectDir } from '#lib/server/library/project-access';
import { writeSidecar } from '#lib/server/library/xmp';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import type { RequestHandler } from './$types';

interface MetaBody {
	file?: unknown;
	subfolder?: unknown;
	rating?: unknown;
	tags?: unknown;
	flag?: unknown;
}

/** Oppdaterer rating, flagg og tags for ett bilde via sidecaren (xmp.ts). */
export const POST: RequestHandler = async ({ params, request }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	const body = (await request.json().catch(() => null)) as MetaBody | null;
	if (!body) error(400, 'Forventet JSON');

	const { file, subfolder } = body;
	if (typeof file !== 'string' || typeof subfolder !== 'string') {
		error(400, 'file og subfolder må være tekst');
	}
	const rating = body.rating;
	if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < -1 || rating > 5) {
		error(400, 'Rating må være −1 (avvis) eller et heltall 0–5');
	}
	const tags = body.tags;
	if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
		error(400, 'Tags må være en liste av tekster');
	}
	const flag = body.flag === true;

	let imagePath: string;
	try {
		imagePath = resolveInsideProject(projectDir, subfolder, file);
	} catch (e) {
		error(400, (e as Error).message);
	}

	try {
		await writeSidecar(imagePath, { rating, tags: tags as string[], flag });
		// Rating/flagg endrer statistikk-fordelingen — de-Bouncet oppdatering
		// i bakgrunnen så hurtig rating i grid-et ikke utløser gjentatte ganger.
		statistikkUgyldig(5_000);
	} catch (e) {
		error(400, (e as Error).message);
	}
	return json({ ok: true, file, subfolder, rating, flag, tags });
};
