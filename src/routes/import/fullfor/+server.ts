import { error, json } from '@sveltejs/kit';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { inject } from '#lib/server/library/inject';
import { debugLog, feilLog } from '#lib/server/library/log';
import { generatePreview } from '#lib/server/library/preview';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import { treUgyldig } from '#lib/server/library/tre-cache';
import { planleggBibliotekIndeks } from '#lib/server/library/bilde-indeks';
import { hentStagedeFiler, ryddJobb } from '#lib/server/library/staging';
import { writeSidecar } from '#lib/server/library/xmp';
import type { RequestHandler } from './$types';

interface FullforBody {
	jobb?: unknown;
	prosjektNavn?: unknown;
	modus?: unknown;
	aar?: unknown;
}

type StreamEvent =
	| { type: 'start'; total: number }
	| { type: 'leser'; fil: string; kind: 'raw' | 'bilde' }
	| { type: 'lagret'; fil: string; lagretSom: string; mappe: 'raw' | 'bilde' }
	| { type: 'xmp'; fil: string }
	| { type: 'preview'; fil: string; ok: boolean; aarsak?: string }
	| { type: 'hoppet-over'; fil: string; aarsak: string }
	| { type: 'duplikat'; fil: string; finnesAllerede: string }
	| { type: 'ferdig'; fil: string; aar: number; prosjekt: string }
	| { type: 'feil'; fil?: string; aarsak: string }
	| {
			type: 'fullfort';
			lagretAntall: number;
			hoppetOver: Array<{ name: string; reason: string }>;
			duplikater: Array<{ name: string; finnesAllerede: string }>;
			previewHoppetOver: Array<{ image: string; reason: string }>;
	  };

/**
 * Fase 2 av en import: flytter stagede filer inn i biblioteket, én og én,
 * med XMP og preview, og streamer fremdriften som NDJSON. År-modus:
 * «exif» = hvert bilde i sitt EXIF-år, «fast» = alle i angitt år.
 */
export const POST: RequestHandler = async ({ request }) => {
	debugLog('fullfor: request mottatt');
	const body = (await request.json().catch(() => null)) as FullforBody | null;
	if (!body) {
		feilLog('fullfor: ugyldig JSON-body');
		error(400, 'Forventet JSON');
	}
	const jobId = String(body.jobb ?? '');
	const prosjektNavn = String(body.prosjektNavn ?? '').trim();
	if (!prosjektNavn) {
		feilLog('fullfor: prosjektnavn mangler');
		error(400, 'Prosjektnavn mangler');
	}
	const modus = String(body.modus ?? '');
	if (modus !== 'exif' && modus !== 'fast') {
		feilLog('fullfor: ugyldig år-modus', modus);
		error(400, 'Ugyldig år-modus');
	}
	const fastAar = modus === 'fast' ? Number(body.aar) : undefined;
	if (modus === 'fast' && (!Number.isInteger(fastAar) || (fastAar as number) < 1900)) {
		feilLog('fullfor: ugyldig år', body.aar);
		error(400, 'Ugyldig år');
	}

	let staged: ReturnType<typeof hentStagedeFiler>;
	try {
		staged = hentStagedeFiler(jobId);
	} catch (e) {
		feilLog(`fullfor: staging-jobb mangler (${jobId})`, e);
		error(404, (e as Error).message);
	}
	if (staged.length === 0) {
		feilLog(`fullfor: staging-jobben ${jobId} har ingen filer`);
		error(400, 'Staging-jobben har ingen filer');
	}

	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (event: StreamEvent) =>
				controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
			debugLog(`fullfor: starter`, {
				jobb: jobId,
				total: staged.length,
				prosjekt: prosjektNavn,
				modus,
				aar: modus === 'fast' ? fastAar : 'exif'
			});
			try {
				send({ type: 'start', total: staged.length });
				const hoppetOver: Array<{ name: string; reason: string }> = [];
					const duplikater: Array<{ name: string; finnesAllerede: string }> = [];
					const previewHoppetOver: Array<{ image: string; reason: string }> = [];
				let lagret = 0;

				for (const [indeks, fil] of staged.entries()) {
					const filTid = Date.now();
					try {
						const result = await inject(
						[{ name: fil.name, path: fil.path, ...(fil.hash ? { hash: fil.hash } : {}) }],
						prosjektNavn,
						{
							root: libraryRoot(),
							onEvent: (event) => {
								if (event.type === 'leser') {
									// inject leser EXIF på nytt — med aarOverride er det en no-op
									debugLog(`fullfor ${indeks + 1}/${staged.length}: leser`, { fil: event.fil });
									send({ type: 'leser', fil: event.fil, kind: event.kind });
								} else if (event.type === 'lagret') {
									debugLog(`fullfor ${indeks + 1}/${staged.length}: lagret i biblioteket`, {
										fil: event.fil,
										mappe: event.mappe,
										lagretSom: event.lagretSom
									});
									send({
										type: 'lagret',
										fil: event.fil,
										lagretSom: event.lagretSom,
										mappe: event.mappe
									});
								} else if (event.type === 'duplikat') {
									duplikater.push({ name: event.fil, finnesAllerede: event.finnesAllerede });
									debugLog(`fullfor: duplikat avvist`, {
										fil: event.fil,
										finnesAllerede: event.finnesAllerede
									});
									send({
										type: 'duplikat',
										fil: event.fil,
										finnesAllerede: event.finnesAllerede
									});
								} else if (event.type === 'hoppet-over') {
									hoppetOver.push({ name: event.fil, reason: event.aarsak });
									debugLog(`fullfor: hoppet over`, { fil: event.fil, aarsak: event.aarsak });
									send({ type: 'hoppet-over', fil: event.fil, aarsak: event.aarsak });
								}
							},
							aarOverride: modus === 'fast' ? (fastAar as number) : (fil.aar ?? undefined)
						});
						lagret += result.stored.length;

						for (const stored of result.stored) {
							const imagePath = path.join(result.projectDir, stored.subfolder, stored.stored);
							try {
								await writeSidecar(imagePath, { rating: 0, tags: [] });
								send({ type: 'xmp', fil: stored.original });
							} catch (e) {
								send({ type: 'feil', fil: stored.original, aarsak: `xmp: ${(e as Error).message}` });
							}
							try {
								const outcome = await generatePreview(
									result.projectDir,
									stored.subfolder,
									stored.stored
								);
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
						for (const skipped of result.skipped) hoppetOver.push(skipped);
						debugLog(`fullfor ${indeks + 1}/${staged.length}: ferdig`, {
							fil: fil.name,
							aar: result.year,
							ms: Date.now() - filTid
						});
						send({ type: 'ferdig', fil: fil.name, aar: result.year, prosjekt: result.projectName });
					} catch (e) {
						feilLog(`fullfor: feilet for ${fil.name}`, e);
						send({ type: 'feil', fil: fil.name, aarsak: (e as Error).message });
					}
				}

				debugLog(`fullfor: fullført`, { lagret, hoppetOver: hoppetOver.length });
				send({ type: 'fullfort', lagretAntall: lagret, hoppetOver, duplikater, previewHoppetOver });
				// Strukturen endret seg: oppdater tre, statistikk og bilde-indeks
				// i bakgrunnen (jobbko, single-flight).
				treUgyldig();
				statistikkUgyldig(2_000);
				planleggBibliotekIndeks(3_000);
			} finally {
				await ryddJobb(jobId).catch(() => undefined);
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
