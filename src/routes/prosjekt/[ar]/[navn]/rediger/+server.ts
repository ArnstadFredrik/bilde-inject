import { error, json } from '@sveltejs/kit';
import {
	apneIRapidraw,
	erRapidrawKlar,
	hentKobling,
	hentRapidrawConfig,
	velgRedigerBilde
} from '#lib/server/library/rapidraw';
import type { RequestHandler } from './$types';

/**
 * «Rediger prosjekt»: velger prosjektets høyest ratede bilde, ber RapidRAW
 * (via MCP photo.select) åpne det i en åpen nettfane, og returnerer URL-en
 * som klienten åpner i en ny fane. Mangler innstillinger eller er
 * tilkoblingen ikke testet, svares 400 — knappen skal ikke vises, men
 * endpointet forsvarer seg likevel.
 */
export const POST: RequestHandler = async ({ params }) => {
	if (!erRapidrawKlar()) {
		const kobling = hentKobling();
		error(400, kobling?.melding ?? 'RapidRAW er ikke konfigurert og testet');
	}
	const config = hentRapidrawConfig();

	let valg;
	try {
		valg = await velgRedigerBilde(params.ar, params.navn, config);
	} catch (e) {
		error(400, (e as Error).message);
	}

	const apning = await apneIRapidraw(valg, config);
	return json({
		ok: true,
		url: config.url,
		bilde: valg.navn,
		// null = bildet åpnet i en allerede åpen fane; tekst = hvorfor det ikke
		// ble forsøkt/lyktes (f.eks. ingen fane åpen — den nye fanen viser
		// appen, og brukeren velger prosjektet der).
		feil: apning.feil
	});
};
