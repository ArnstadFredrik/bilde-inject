import { json, type RequestHandler } from '@sveltejs/kit';
import { koOversikt } from '#lib/server/library/jobbko';
// Importerer jobbmodulene så alle jobber er registrert i oversikten.
import '#lib/server/library/tre-cache';
import '#lib/server/library/stats-cache';
import '#lib/server/library/bilde-indeks';

/** Live-status for serverens bakgrunnsjobber (kø, kjøring, siste kjøring). */
export const GET: RequestHandler = async () => {
	return json(koOversikt());
};
