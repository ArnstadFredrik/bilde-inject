import { error, json, type RequestHandler } from '@sveltejs/kit';
import { jobbenKjorer, koOversikt, utforNå } from '#lib/server/library/jobbko';
// Importerer jobbmodulene så alle jobber er registrert.
import '#lib/server/library/tre-cache';
import '#lib/server/library/stats-cache';
import '#lib/server/library/bilde-indeks';

/**
 * Kjører en registrert FASTE jobb nå (f.eks. bilde-hash etter en
 * oppgradering). Per-prosjekt-jobber (navn med «:») avvises — de styres
 * av appen selv. Pute-variabel: utforNå venter selv ut pågående kjøring.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as { navn?: unknown } | null;
	const navn = typeof body?.navn === 'string' ? body.navn : '';
	if (!navn || navn.includes(':')) {
		error(400, 'Forventet {"navn": "<fast jobb>"}');
	}
	const kjent = koOversikt().jobber.some((j) => j.navn === navn);
	if (!kjent) {
		error(404, `Jobben «${navn}» er ikke registrert`);
	}
	if (jobbenKjorer(navn)) {
		return json({ ok: true, melding: 'Kjører allerede — ventet ut' });
	}
	try {
		await utforNå(navn);
	} catch (e) {
		error(500, (e as Error).message);
	}
	return json({ ok: true });
};
