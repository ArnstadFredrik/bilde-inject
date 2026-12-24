import { error, json } from '@sveltejs/kit';
import {
	apneIRapidraw,
	erRapidrawKlar,
	hentRapidrawConfig,
	kanVelgeIRapidraw,
	velgRedigerBilde
} from '#lib/server/library/rapidraw';
import type { RequestHandler } from './$types';

/**
 * «Rediger prosjekt»: velger prosjektets første flaggede bilde (ellers
 * høyest ratede) og svarer umiddelbart med URL-en, som klienten åpner i
 * en ny fane i BRUKERENS nettleser — derfor virker dette også når
 * RapidRAW ligger bak en gateway (Pangolin e.l.) som bare brukerens
 * maskin kan nå.
 *
 * Er token satt, fyres photo.select av som et stille sideoppdrag: ved
 * direkte nett (appens server kan nå RapidRAW) lander en eventuell åpen
 * fane på bildet; bak gateway feiler det lydløst. Siden svaret ikke
 * venter på det, koster forsøket ingen ventetid.
 */
export const POST: RequestHandler = async ({ params }) => {
	if (!erRapidrawKlar()) {
		error(400, 'RapidRAW er ikke konfigurert (Innstillinger → RapidRAW)');
	}
	const config = hentRapidrawConfig();

	let valg;
	try {
		valg = await velgRedigerBilde(params.ar, params.navn, config);
	} catch (e) {
		error(400, (e as Error).message);
	}

	// Stille sideoppdrag: åpner bildet i en allerede åpen RapidRAW-fane
	// hvis serveren har direkte nett og token er satt. Feil ignoreres.
	if (kanVelgeIRapidraw(config)) {
		void apneIRapidraw(valg, config).catch(() => undefined);
	}

	return json({ ok: true, url: config.url, bilde: valg.navn });
};
