import { error, json, type RequestHandler } from '@sveltejs/kit';
import { erIndeksert } from '#lib/server/library/bilde-indeks';
import { planleggSidecarSjekkProsjekt, sidecarStatus } from '#lib/server/library/sidecar-vakt';

/**
 * Prefetch: planlegger en asynkron sidecar-sjekk for prosjektet. Kalles fra
 * prosjektlisten ved pointerenter/focus (se #lib/client/sidecar-prefetch),
 * slik at RapidRAW-endringer allerede er trukket inn i db-en når brukeren
 * faktisk åpner prosjektet. Jobbkøen single-flighter, så gjentatte kall
 * er gratis.
 */
export const POST: RequestHandler = async ({ params }) => {
	const ar = Number(params.ar);
	const navn = String(params.navn);
	if (!Number.isInteger(ar) || !navn) error(400, 'Ugyldig prosjekt');
	if (!erIndeksert(ar, navn)) return json({ ok: false, grunn: 'ikke-indeksert' });
	planleggSidecarSjekkProsjekt(ar, navn);
	return json({ ok: true });
};

/**
 * GET: status for sidecar-sjekken og den globale vakten. Prosjekt-siden
 * poller denne og viser en liten toast mens bakgrunnen oppdaterer — og
 * henter galleriet på nytt når endringer er trukket inn.
 */
export const GET: RequestHandler = async ({ params }) => {
	const ar = Number(params.ar);
	const navn = String(params.navn);
	if (!Number.isInteger(ar) || !navn) error(400, 'Ugyldig prosjekt');
	return json(sidecarStatus(ar, navn));
};
