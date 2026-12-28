import { error, json, type RequestHandler } from '@sveltejs/kit';
import { finnesHashBeskrivelse } from '#lib/server/library/hash';

/**
 * Valgfritt pre-upload-steg for programatiske klienter (f.eks. fuji-transfer
 * på Mac-en): klienten hash-er bildene LOKALT (SHA-256 av hele filinnholdet,
 * hex) og spør hvilke som allerede finnes i biblioteket — duplikatene kan
 * deretter droppes FØR opplastingen, uten å sende filene i det hele tatt.
 *
 * POST JSON: { "hashes": ["<sha256-hex>", …] } (maks 1000 per kall)
 * Svar:      { "duplikater": { "<hash>": "<år>/<prosjekt> (<subfolder>/<fil>)", … } }
 *           — kun treffene er med; en hash som ikke er i svaret er ny.
 *
 * Merk: svaret er et øyeblikksbilde — mellom sjekken og opplastingen kan
 * andre importere samme bildet; selve /api/import/fil avviser uansett.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as { hashes?: unknown } | null;
	if (!body || !Array.isArray(body.hashes) || body.hashes.length === 0) {
		error(400, 'Forventet {"hashes": ["<sha256-hex>", …]}');
	}
	if (body.hashes.length > 1000) {
		error(400, 'Maks 1000 hasher per kall');
	}
	const duplikater: Record<string, string> = {};
	for (const rå of body.hashes) {
		const hash = String(rå);
		if (!/^[0-9a-f]{64}$/.test(hash)) {
			error(400, `Ugyldig sha256-hash: ${hash.slice(0, 16)}…`);
		}
		const sted = finnesHashBeskrivelse(hash);
		if (sted) duplikater[hash] = sted;
	}
	return json({ duplikater });
};
