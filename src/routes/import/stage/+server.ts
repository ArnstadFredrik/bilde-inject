import { error, json } from '@sveltejs/kit';
import { stageFil } from '#lib/server/library/staging';
import type { RequestHandler } from './$types';

/**
 * Fase 1 av en import: én fil per request, stager filen på tmp og leser
 * EXIF-år. År-strukturen avgjøres (ved behov) før fullføringen flytter
 * filene inn i biblioteket.
 */
export const POST: RequestHandler = async ({ request }) => {
	const form = await request.formData();
	const jobId = String(form.get('jobb') ?? '');
	if (!jobId) error(400, 'Jobb-id mangler');
	const navn = String(form.get('navn') ?? '');
	if (!navn) error(400, 'Filnavn mangler');

	const fil = form.get('fil');
	if (!(fil instanceof File) || fil.size === 0) error(400, 'Ingen fil i opplastingen');

	try {
		const data = Buffer.from(await fil.arrayBuffer());
		const info = await stageFil(jobId, navn, data);
		return json({ ok: true, navn: info.navn, kind: info.kind, aar: info.aar });
	} catch (e) {
		error(400, (e as Error).message);
	}
};
