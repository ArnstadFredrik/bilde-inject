import { error } from '@sveltejs/kit';
import { libraryRoot } from '#lib/server/library/config';
import { resolveProjectDir } from '#lib/server/library/project-access';
import { vedlikeholdProsjekt } from '#lib/server/library/vedlikehold';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import { planleggProsjektIndeks } from '#lib/server/library/bilde-indeks';
import type { RequestHandler } from './$types';

/**
 * Vedlikehold av prosjektet: sikrer XMP-sidecar og webp-preview for alle
 * bilder — eksisterende filer gjenbrukes urørt, bare manglende genereres.
 * Streamer fremdriften som NDJSON.
 */
export const POST: RequestHandler = async ({ params }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (event: unknown) =>
				controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
			try {
				await vedlikeholdProsjekt(projectDir, (event) => send(event));
				// Vedlikehold genererer previews/sidecars — oppdater statistikk
				// og bilde-indeks for prosjektet i bakgrunnen:
				statistikkUgyldig(1_000);
				planleggProsjektIndeks(Number(params.ar), String(params.navn), 1_500);
			} catch (e) {
				send({ type: 'feil', aarsak: (e as Error).message });
			} finally {
				controller.close();
			}
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'application/x-ndjson; charset=utf-8',
			'cache-control': 'no-store',
			'x-accel-buffering': 'no'
		}
	});
};
