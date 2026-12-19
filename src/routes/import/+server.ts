import { error } from '@sveltejs/kit';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { inject, type InjectEvent, type IncomingFile } from '#lib/server/library/inject';
import { generatePreview } from '#lib/server/library/preview';
import { writeSidecar } from '#lib/server/library/xmp';
import type { RequestHandler } from './$types';

type StreamEvent =
	| InjectEvent
	| { type: 'start'; total: number }
	| { type: 'xmp'; fil: string }
	| { type: 'preview'; fil: string; ok: boolean; aarsak?: string }
	| { type: 'feil'; fil?: string; aarsak: string }
	| {
			type: 'ferdig';
			aar: number;
			prosjekt: string;
			lagretAntall: number;
			hoppetOver: Array<{ name: string; reason: string }>;
			previewHoppetOver: Array<{ image: string; reason: string }>;
	  };

export const POST: RequestHandler = async ({ request }) => {
	// Ingen catch her: SvelteKitError (f.eks. 413 ved BODY_SIZE_LIMIT) skal
	// propagere med riktig status og melding til klienten.
	const form = await request.formData();

	const projectName = String(form.get('prosjektnavn') ?? '').trim();
	if (!projectName) error(400, 'Prosjektnavn mangler');

	const incoming: IncomingFile[] = [];
	for (const entry of form.getAll('filer')) {
		if (entry instanceof File && entry.size > 0) {
			incoming.push({ name: entry.name, data: Buffer.from(await entry.arrayBuffer()) });
		}
	}
	if (incoming.length === 0) error(400, 'Ingen filer i opplastingen');

	// NDJSON-strøm: én JSON-linje per hendelse, sendes etter hvert som filen behandles
	// (les EXIF → lagre → XMP → preview), slik at klienten ser fremdriften live.
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (event: StreamEvent) =>
				controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
			try {
				send({ type: 'start', total: incoming.length });

				const result = await inject(incoming, projectName, {
					root: libraryRoot(),
					onEvent: (event) => send(event)
				});

				const previewHoppetOver: Array<{ image: string; reason: string }> = [];
				for (const stored of result.stored) {
					const imagePath = path.join(result.projectDir, stored.subfolder, stored.stored);
					try {
						await writeSidecar(imagePath, { rating: 0, tags: [] });
						send({ type: 'xmp', fil: stored.original });
					} catch (e) {
						send({ type: 'feil', fil: stored.original, aarsak: `xmp: ${(e as Error).message}` });
					}
					try {
						const outcome = await generatePreview(result.projectDir, stored.subfolder, stored.stored);
						if (outcome.reason) {
							previewHoppetOver.push({ image: stored.stored, reason: outcome.reason });
							send({ type: 'preview', fil: stored.original, ok: false, aarsak: outcome.reason });
						} else {
							send({ type: 'preview', fil: stored.original, ok: true });
						}
					} catch (e) {
						const aarsak = (e as Error).message;
						previewHoppetOver.push({ image: stored.stored, reason: aarsak });
						send({ type: 'preview', fil: stored.original, ok: false, aarsak });
					}
				}

				send({
					type: 'ferdig',
					aar: result.year,
					prosjekt: result.projectName,
					lagretAntall: result.stored.length,
					hoppetOver: result.skipped,
					previewHoppetOver
				});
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
