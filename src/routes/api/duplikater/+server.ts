import { json, type RequestHandler } from '@sveltejs/kit';
import { hentDuplikatGrupper } from '#lib/server/library/hash';

/**
 * Maskin-API: alle duplikatgruppene i biblioteket — samme innhold
 * (SHA-256) lagret flere steder. Read-only oversikt for klienter som
 * vil vise duplikat-info (fuji-transfer kan f.eks. flagge prosjekter
 * med duplikater eller liste gruppene).
 */
export const GET: RequestHandler = () => {
	return json({ grupper: hentDuplikatGrupper() });
};
