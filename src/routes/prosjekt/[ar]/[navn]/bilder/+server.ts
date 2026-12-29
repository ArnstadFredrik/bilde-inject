import { scanProjectIter } from '#lib/server/library/scan';
import { libraryRoot } from '#lib/server/library/config';
import { duplikatFlaggForProsjekt } from '#lib/server/library/hash';
import {
	hentIndekserteBilder,
	lagretFingeravtrykk,
	prosjektFingeravtrykk,
	planleggProsjektIndeks
} from '#lib/server/library/bilde-indeks';
import { planleggSidecarSjekkProsjekt } from '#lib/server/library/sidecar-vakt';
import { error, json, type RequestHandler } from '@sveltejs/kit';

/**
 * Strømmer prosjektets bilder som NDJSON — én linje per bilde.
 *
 * Når prosjektet er indeksert i db (og fingeravtrykket av strukturen er
 * uendret), sendes alle bildene fra SQLite i én slurv — ingen disk-gang
 * per request. Uten gyldig indeks strømmes disk-skanningen fortløpende
 * (slik at prosjekt-siden tegner under import/preview-bygging) og en
 * indeksering planlegges i bakgrunnen.
 */
export const GET: RequestHandler = async ({ params }) => {
	const ar = Number(params.ar);
	const navn = String(params.navn);
	if (!Number.isInteger(ar)) error(400, 'Ugyldig år');

	// Prosjektet åpnes: planlegg en asynkron sidecar-sjekk i bakgrunnen —
	// RapidRAW-endringer (rating/flagg/tags på sidecarene) trekkes inn i
	// db-en uten at dette svaret venter på dem.
	planleggSidecarSjekkProsjekt(ar, navn);

	const encoder = new TextEncoder();
	const bilder = hentIndekserteBilder(ar, navn);
	if (bilder.length > 0) {
		const fp = await prosjektFingeravtrykk(libraryRoot(), ar, navn);
		if (fp === lagretFingeravtrykk(ar, navn)) {
			// Indeksen er fersk — server alt fra db på én slurr. Duplikat-
			// flagget (finnes dette innholdet også et annet sted i
			// biblioteket?) leses i én spørring.
			const duplikater = duplikatFlaggForProsjekt(`${ar}/${navn}`);
			const kropp =
				bilder
					.map((b) =>
						JSON.stringify({
							file: b.file,
							subfolder: b.subfolder,
							raw: b.raw,
							preview: b.preview,
							rating: b.rating,
							flag: b.flag,
							tags: b.tags,
							rotasjon: b.rotasjon,
							meta_endret_ms: b.meta_endret_ms,
							hash: b.hash,
							duplikatAv: duplikater.get(`${b.subfolder}/${b.file}`) ?? null
						})
					)
					.join('\n') + '\n{"ferdig":true}\n';
			return new Response(kropp, {
				headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' }
			});
		}
		// Strukturen endret seg — server indeksen (nesten fersk) og oppdater i bakgrunnen.
		planleggProsjektIndeks(ar, navn, 0);
	}

	const iter = scanProjectIter(libraryRoot(), ar, navn);
	planleggProsjektIndeks(ar, navn, 5_000);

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
