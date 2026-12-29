import { error, json } from '@sveltejs/kit';
import { stageFil } from '#lib/server/library/staging';
import { debugLog, feilLog } from '#lib/server/library/log';
import type { RequestHandler } from './$types';

/**
 * Fase 1 av en import: én fil per request, stager filen på tmp og leser
 * EXIF-år. År-strukturen avgjøres (ved behov) før fullføringen flytter
 * filene inn i biblioteket.
 */
export const POST: RequestHandler = async ({ request }) => {
	const startTid = Date.now();
	const form = await request.formData();
	const jobId = String(form.get('jobb') ?? '');
	if (!jobId) error(400, 'Jobb-id mangler');
	const navn = String(form.get('navn') ?? '');
	if (!navn) error(400, 'Filnavn mangler');

	const fil = form.get('fil');
	// Sidecarer skal aldri stages som bilder (fikk 500 på inject tidligere)
	if (fil instanceof File && /\.(xmp|rrdata)$/i.test(fil.name)) {
		error(400, 'Sidecar-filer (.xmp/.rrdata) skal ikke stages som bilder');
	}
	if (!(fil instanceof File) || fil.size === 0) error(400, 'Ingen fil i opplastingen');

	// Valgfri klient-beregnet SHA-256 (hex). Valideres UTENFOR try: error()
	// inni try-blokken fanges av catch-all og ville blitt 400-melding som 500.
	const klientHash = String(form.get('hash') ?? '').trim().toLowerCase();
	if (klientHash && !/^[0-9a-f]{64}$/.test(klientHash)) {
		error(400, 'Ugyldig hash-format (forventet 64 hex-tegn)');
	}

	debugLog(`stage: mottar fil`, { jobId, navn, byte: fil.size });

	try {
		const data = Buffer.from(await fil.arrayBuffer());
		const info = await stageFil(jobId, navn, data, klientHash || undefined);
		debugLog(`stage: lagret på tmp`, {
			jobId,
			navn: info.navn,
			kind: info.kind,
			aar: info.aar,
			ms: Date.now() - startTid
		});
		return json({ ok: true, navn: info.navn, kind: info.kind, aar: info.aar, duplikat: info.duplikat || null });
	} catch (e) {
		feilLog(`stage: feilet for ${navn} (jobb ${jobId})`, e);
		error(400, (e as Error).message);
	}
};
