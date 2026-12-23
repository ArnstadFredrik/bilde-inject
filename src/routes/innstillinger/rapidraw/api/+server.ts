import { json, type RequestHandler } from '@sveltejs/kit';
import {
	erRapidrawKonfigurert,
	hentRapidrawConfig,
	lagreRapidrawConfig,
	testRapidrawKobling,
	type RapidrawConfig
} from '#lib/server/library/rapidraw';

interface RapidrawBody {
	url?: unknown;
	token?: unknown;
	bibliotekSti?: unknown;
}

function rensConfig(body: RapidrawBody): RapidrawConfig {
	return {
		url: typeof body.url === 'string' ? body.url.trim() : '',
		token: typeof body.token === 'string' ? body.token.trim() : '',
		bibliotekSti: typeof body.bibliotekSti === 'string' ? body.bibliotekSti.trim() : ''
	};
}

/** GET: lagret config + sist kjente koblingsstatus. */
export const GET: RequestHandler = async () => {
	return json({ config: hentRapidrawConfig() });
};

/** PUT: lagre innstillinger (nullstiller koblingsstatusen). */
export const PUT: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as RapidrawBody | null;
	if (!body) return json({ message: 'Forventet JSON' }, { status: 400 });
	const config = rensConfig(body);
	if (!config.url.startsWith('http')) {
		return json({ message: 'URL-en må starte med http:// eller https://' }, { status: 400 });
	}
	if (!config.bibliotekSti.startsWith('/')) {
		return json({ message: 'Bibliotekstien må starte med /' }, { status: 400 });
	}
	lagreRapidrawConfig(config);
	return json({ ok: true, config });
};

/** POST: test tilkoblingen mot rapidraw-web via MCP. */
export const POST: RequestHandler = async () => {
	const config = hentRapidrawConfig();
	if (!erRapidrawKonfigurert(config)) {
		return json({ message: 'Fyll inn URL, token og biblioteksti først' }, { status: 400 });
	}
	try {
		const status = await testRapidrawKobling(config);
		return json({ ok: true, status });
	} catch (e) {
		return json({ message: (e as Error).message }, { status: 502 });
	}
};
