import { scanProjectIter } from '#lib/server/library/scan';
import { libraryRoot } from '#lib/server/library/config';
import { error, json, type RequestHandler } from '@sveltejs/kit';

/**
 * Strømmer prosjektets bilder som NDJSON — én linje per bilde etter hvert
 * som skanningen finner dem — slik at prosjekt-siden kan tegne grid-et
 * fortløpende mens importen/preview-byggingen fortsatt går.
 * Siste linje er {"ferdig":true}.
 */
export const GET: RequestHandler = async ({ params }) => {
	const ar = String(params.ar);
	const navn = String(params.navn);

	const iter = scanProjectIter(libraryRoot(), Number(ar), navn);

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		async start(controller) {
			try {
				for await (const image of iter) {
					controller.enqueue(encoder.encode(JSON.stringify(image) + '\n'));
				}
				controller.enqueue(encoder.encode('{"ferdig":true}\n'));
			} catch (e) {
				// Finner ikke prosjektet / ugyldig navn: feil-linje så klienten ikke henger.
				controller.enqueue(encoder.encode(JSON.stringify({ feil: (e as Error).message }) + '\n'));
			} finally {
				controller.close();
			}
		}
	});

	return new Response(stream, {
		status: 200,
		headers: {
			'content-type': 'application/x-ndjson; charset=utf-8',
			'cache-control': 'no-store'
		}
	});
};

export const POST = () => json({ message: 'Bruk GET' });
