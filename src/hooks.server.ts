// CORS for klienter som ikke serveres fra samme opphav — fuji-transfer
// (desktop-appen) kjører i en Tauri-webview med eget opphav og kaller
// prosjekt-API-et direkte. Lokalt nettverk, ingen auth: tillat alt.
import type { Handle } from '@sveltejs/kit/hooks';

const corsHeadere: Record<string, string> = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
	'Access-Control-Allow-Headers': 'content-type',
	'Access-Control-Max-Age': '86400'
};

export const handle: Handle = async ({ event, resolve }) => {
	if (event.request.method === 'OPTIONS') {
		return new Response(null, { status: 204, headers: corsHeadere });
	}
	const response = await resolve(event);
	for (const [navn, verdi] of Object.entries(corsHeadere)) {
		response.headers.set(navn, verdi);
	}
	return response;
};
