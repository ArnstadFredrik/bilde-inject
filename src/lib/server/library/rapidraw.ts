import { dbInstans, lesCache, skrivCache } from './settings';
import { libraryRoot } from './config';
import { scanProject } from './scan';
import { resolveProjectDir } from './project-access';
import path from 'node:path';

/**
 * Integrasjon mot RapidRAW Web (self-hosted container): innstillinger,
 * MCP-klient og «Rediger prosjekt»-flyten.
 *
 * RapidRAW-web har ingen URL-dybde-lenker (undersøkt i
 * github.com/vedranius/rapidraw-web): biblioteket navigeres i intern state.
 * Den eneste eksterne kanalen er MCP-endepunktet `POST <url>/mcp`
 * (JSON-RPC 2.0, Bearer-token), hvor `rapidraw_run` med kommandoen
 * `photo.select { path }` åpner et gitt bilde i redigeringsvisningen i en
 * ÅPEN nettfane.
 *
 * Begge containerne mouter det samme bildebiblioteket på ulike stier
 * (bilde-inject: LIBRARY_ROOT, typisk /library; RapidRAW: typisk /photos) —
 * derfor lagres bibliotekstien slik RapidRAW ser den, og stier oversettes.
 */

export interface RapidrawConfig {
	/** Rot-URL til rapidraw-web, f.eks. http://home:8780 (uten /mcp). */
	url: string;
	/** Bearer-token for MCP (fra rrweb.json på RapidRAW-serveren). */
	token: string;
	/** Bildebiblioteket slik RapidRAW ser det, f.eks. /photos. */
	bibliotekSti: string;
}

const KOBling_NOKKEL = 'rapidrawKobling';

function lesInnstilling(nokkel: string): string | null {
	const rad = dbInstans()
		.prepare('SELECT verdi FROM innstilling WHERE nokkel = ?')
		.get(nokkel) as { verdi: string } | undefined;
	return rad?.verdi ?? null;
}

function skrivInnstilling(nokkel: string, verdi: string): void {
	dbInstans()
		.prepare(
			'INSERT INTO innstilling (nokkel, verdi) VALUES (?, ?) ON CONFLICT(nokkel) DO UPDATE SET verdi = excluded.verdi'
		)
		.run(nokkel, verdi);
}

/** Renser et token limt inn fra rrweb.json eller UI-snuttene: uten anførselstegn og «Bearer»-prefiks. */
export function rensToken(rå: string): string {
	return rå
		.trim()
		.replace(/^["']|["']$/g, '')
		.trim()
		.replace(/^Bearer\s+/i, '')
		.trim();
}

/** Leser RapidRAW-innstillingene (tomme strenger = ikke satt). */
export function hentRapidrawConfig(): RapidrawConfig {
	return {
		url: lesInnstilling('rapidrawUrl')?.trim() ?? '',
		token: rensToken(lesInnstilling('rapidrawToken') ?? ''),
		bibliotekSti: lesInnstilling('rapidrawBibliotekSti')?.trim() ?? ''
	};
}

/** Lagrer RapidRAW-innstillingene og nullstiller koblingsstatusen. */
export function lagreRapidrawConfig(config: RapidrawConfig): void {
	skrivInnstilling('rapidrawUrl', config.url.trim());
	skrivInnstilling('rapidrawToken', rensToken(config.token));
	skrivInnstilling('rapidrawBibliotekSti', config.bibliotekSti.trim());
	settKobling(false, 'Innstillinger endret — test tilkoblingen på nytt');
}

/** Er innstillingene lagret? URL og biblioteksti må være satt; token er valgfritt (kreves bare for automatisk bilde-åpning). */
export function erRapidrawKonfigurert(config = hentRapidrawConfig()): boolean {
	return config.url !== '' && config.bibliotekSti !== '';
}

/** Oversetter en bilde-inject-sti til RapidRAWs stirområde. */
export function oversettTilRapidrawSti(sti: string, config = hentRapidrawConfig()): string {
	const rot = libraryRoot().replace(/\/+$/, '');
	const mal = config.bibliotekSti.replace(/\/+$/, '');
	if (sti.startsWith(rot + '/')) return mal + sti.slice(rot.length);
	if (sti === rot) return mal;
	return sti;
}

export interface Koblingstatus {
	ok: boolean;
	tid: number;
	melding: string;
	editorTab?: 'open' | 'none';
}

function settKobling(ok: boolean, melding: string, editorTab?: 'open' | 'none'): void {
	const status: Koblingstatus = { ok, tid: Date.now(), melding, ...(editorTab ? { editorTab } : {}) };
	skrivCache(KOBling_NOKKEL, JSON.stringify(status));
}

/** Sist kjente koblingsstatus (brukt av prosjekt-siden til å vise knappen). */
export function hentKobling(): Koblingstatus | null {
	const rad = lesCache(KOBling_NOKKEL);
	if (!rad) return null;
	try {
		const status = JSON.parse(rad.verdi) as Koblingstatus;
		return typeof status.ok === 'boolean' ? status : null;
	} catch {
		return null;
	}
}

/**
 * Er RapidRAW-integrasjonen klar? Kriteriet er KUN at URL og biblioteksti er
 * lagret — tilkoblingstesten er valgfri. RapidRAW bak en gateway (Pangolin
 * o.l.) er ikke nåbar fra appens server, men «Rediger prosjekt» sender
 * brukeren til URL-en i dennes nettleser uansett; token-et brukes da til
 * et stille sideoppdrag som bare virker ved direkte nett.
 */
export function erRapidrawKlar(): boolean {
	return erRapidrawKonfigurert();
}

/** Kan photo.select-forsøket i det hele tatt prøves? (token satt) */
export function kanVelgeIRapidraw(config = hentRapidrawConfig()): boolean {
	return erRapidrawKonfigurert(config) && config.token !== '';
}

/**
 * Rå MCP-kall mot rapidraw-web: JSON-RPC 2.0 over POST /mcp med Bearer.
 * Svaret er JSON (reléet svarer application/json; SSE tolkes likevel
 * tolerannt). Returnerer tekst-innholdet fra tools/call-resultatet.
 */
async function mcpKall(config: RapidrawConfig, navn: string, argumenter: Record<string, unknown>) {
	const svar = await fetch(new URL('mcp', config.url), {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			authorization: `Bearer ${config.token}`
		},
		body: JSON.stringify({
			jsonrpc: '2.0',
			id: Date.now(),
			method: 'tools/call',
			params: { name: navn, arguments: argumenter }
		}),
		signal: AbortSignal.timeout(6_000)
	});
	if (svar.status === 401) {
		// RapidRAW avviser med nøyaktig token-sammenligning: vanlige årsaker
		// er anførselstegn/Bearer-prefiks i tokenet, et gammelt token (ny
		// data-volum), eller at en reverse proxy strippet Authorization.
		const kropp = await svar.text().catch(() => '');
		const detalj = /"error"\s*:\s*"([^"]+)"/.exec(kropp)?.[1] ?? '';
		throw new Error(
			`Token ble avvist av RapidRAW (401)${detalj ? `: ${detalj}` : ''} — sjekk at tokenet er den nakne verdien av mcpToken i /data/rrweb.json (uten anførselstegn og «Bearer»), og at URL-en ikke går via en proxy som fjerner Authorization-headeren`
		);
	}
	if (svar.status === 404) throw new Error('Finner ikke /mcp på URL-en — sjekk adressen');
	if (!svar.ok) throw new Error(`RapidRAW svarte ${svar.status}`);
	const tekst = await svar.text();
	const data = lesJsonFraMcp(tekst);
	if (data.error) throw new Error(String(data.error.message ?? data.error));
	const innhold = data.result?.content;
	const forste = Array.isArray(innhold) ? innhold.find((c) => typeof c === 'object' && c !== null) : null;
	return String((forste as { text?: unknown } | undefined)?.text ?? '');
}

interface McpRespons {
	error?: { message?: string };
	result?: { content?: Array<{ text?: string } | Record<string, unknown>> };
}

/** Svaret kan være ren JSON eller SSE-linjer («data: …») — tolker begge. */
function lesJsonFraMcp(tekst: string): McpRespons {
	try {
		return JSON.parse(tekst) as McpRespons;
	} catch {
		for (const linje of tekst.split('\n')) {
			const ren = linje.replace(/^data:\s*/, '').trim();
			if (ren === '' || ren === '[DONE]') continue;
			try {
				return JSON.parse(ren) as McpRespons;
			} catch {
				// prøv neste linje
			}
		}
	}
	throw new Error('Skjønte ikke svaret fra RapidRAW');
}

export interface RapidrawStatus {
	versjon: string;
	bridge: string;
	bibliotek: string | null;
	editorTab: 'open' | 'none';
	tekst: string;
}

/**
 * Tester tilkoblingen: kaller rapidraw_status og lagrer resultatet som
 * koblingsstatus (styrer synligheten av rediger-knappen).
 */
export async function testRapidrawKobling(config = hentRapidrawConfig()): Promise<RapidrawStatus> {
	const rå = await mcpKall(config, 'rapidraw_status', {});
	const status = JSON.parse(rå) as {
		version?: string;
		bridge?: string;
		library?: string | null;
		editorTab?: string;
	};
	const editorTab = status.editorTab === 'open' ? 'open' : 'none';
	const tekst =
		`RapidRAW ${status.version ?? '?'} svarer` +
		(status.bridge ? ` — bridge ${status.bridge}` : '') +
		` · nettfane ${editorTab === 'open' ? 'åpen' : 'ikke åpen'}` +
		(status.library ? ` · bibliotek ${status.library}` : '');
	settKobling(true, tekst, editorTab);
	return {
		versjon: status.version ?? '?',
		bridge: status.bridge ?? '?',
		bibliotek: status.library ?? null,
		editorTab,
		tekst
	};
}

export interface RedigerValg {
	/** Absolutt sti slik bilde-inject ser den. */
	sti: string;
	/** Absolutt sti slik RapidRAW ser den. */
	rapidrawSti: string;
	navn: string;
}

/**
 * Velger bildet prosjektet skal åpnes på. Fredriks arbeidsflyt: flagg før
 * stjerner — så førstevalget er det FØRSTE FLAGGEDE bildet (i
 * prosjektrekkefølge). Uten flagg: høyest ratede bilde, ellers første med
 * preview, ellers første bilde. Avviste (rating −1) velges aldri.
 */
export async function velgRedigerBilde(
	ar: string,
	navn: string,
	config = hentRapidrawConfig()
): Promise<RedigerValg> {
	const rot = libraryRoot();
	const projectDir = resolveProjectDir(rot, ar, navn);
	const { images } = await scanProject(rot, Number(ar), navn);
	if (images.length === 0) throw new Error('Prosjektet har ingen bilder');
	const levende = images.filter((bilde) => bilde.rating >= 0);
	const valgt =
		levende.find((bilde) => bilde.flag) ??
		[...levende]
			.sort((a, b) => b.rating - a.rating)
			.find((bilde) => bilde.rating > 0) ??
		levende.find((bilde) => bilde.preview) ??
		levende[0] ??
		images[0];
	const sti = path.join(projectDir, valgt.subfolder, valgt.file);
	return { sti, rapidrawSti: oversettTilRapidrawSti(sti, config), navn: valgt.file };
}

/**
 * Åpner valgt bilde i RapidRAW via MCP photo.select (krever åpen nettfane;
 * feil underveis er ikke farlig — fanen åpnes uansett av klienten).
 */
export async function apneIRapidraw(
	valg: RedigerValg,
	config = hentRapidrawConfig()
): Promise<{ ok: boolean; feil: string | null }> {
	try {
		await mcpKall(config, 'rapidraw_run', {
			steps: [{ tool: 'photo.select', params: { path: valg.rapidrawSti } }]
		});
		return { ok: true, feil: null };
	} catch (e) {
		return { ok: false, feil: (e as Error).message };
	}
}
