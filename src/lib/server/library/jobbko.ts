/**
 * Liten server-side bakgrunnskø for tunge biblioteksberegninger
 * (prosjekt-tre, statistikk). Én jobb per navn om gangen (single-flight);
 * planlegg underveis i en kjøring markere «treng ny» og jobben kjøres én
 * gang til når den ferdige kjøringen slippes — burst av endringer gir
 * aldri parallelle duplikatkjøringer.
 *
 * Oppgavekøen lever i globalThis slik at den overlever modul-hot-reload
 * i dev, og er prosess-lokal (adapter-node: én node-prosess).
 */

interface JobbTilstand {
	jobb: () => Promise<void>;
	kjorer: boolean;
	trengNy: boolean;
	timer: ReturnType<typeof setTimeout> | null;
	/** Pågående kjøring (for utforNå, som skal vente den ut). */
	kjoererNaa: Promise<void> | null;
}

/** Fast logg for jobbkøen — alltid synlig i `docker logs`, ikke DEBUG-godkjent. */
export function jobbLogg(navn: string, melding: string): void {
	console.log(`[jobbko] ${navn}: ${melding}`);
	const buf = hendelser();
	buf.unshift({ tid: Date.now(), navn, melding });
	if (buf.length > MAKS_HENDELSER) buf.length = MAKS_HENDELSER;
}

const MAKS_HENDELSER = 50;

interface Hendelse {
	tid: number;
	navn: string;
	melding: string;
}

/** Ring-buffer av siste jobbkø-hendelser (for UI-et). */
function hendelser(): Hendelse[] {
	const eksisterende = (globalThis as Record<string, unknown>).__bildeInjectJobbHendelser as
		| Hendelse[]
		| undefined;
	if (eksisterende) return eksisterende;
	const ny: Hendelse[] = [];
	(globalThis as Record<string, unknown>).__bildeInjectJobbHendelser = ny;
	return ny;
}

export interface JobbStatus {
	navn: string;
	/** 'kjoerer' | 'i-ko' (planlagt timer) | 'tom' (aldri eller utkjørt). */
	status: 'kjoerer' | 'i-ko' | 'tom';
	trengNy: boolean;
	/** Siste kjøring, hvis noen. */
	sist: { start: number; varighet_ms: number; status: 'ok' | 'feil' } | null;
}

/** Oversikt over registrerte jobber + siste hendelser (for /api/jobbko). */
export function koOversikt(): { jobber: JobbStatus[]; hendelser: Hendelse[] } {
	const statusListe: JobbStatus[] = [];
	for (const [navn, tilstand] of jobber) {
		statusListe.push({
			navn,
			status: tilstand.kjorer ? 'kjoerer' : tilstand.timer ? 'i-ko' : 'tom',
			trengNy: tilstand.trengNy,
			sist: sistKjoring.get(navn) ?? null
		});
	}
	return { jobber: statusListe, hendelser: [...hendelser()] };
}

const sistKjoring = new Map<
	string,
	{ start: number; varighet_ms: number; status: 'ok' | 'feil' }
>();

const jobber: Map<string, JobbTilstand> = ((globalThis as Record<string, unknown>).__bildeInjectJobbko ??
	new Map()) as Map<string, JobbTilstand>;
(globalThis as Record<string, unknown>).__bildeInjectJobbko = jobber;

/** Registrerer en navngitt bakgrunnsjobb (idempotent — siste registrering vinner). */
export function registrerJobb(navn: string, jobb: () => Promise<void>): void {
	const eksisterende = jobber.get(navn);
	if (eksisterende) {
		eksisterende.jobb = jobb;
		return;
	}
	jobber.set(navn, { jobb, kjorer: false, trengNy: false, timer: null, kjoererNaa: null });
}

/**
 * Planlegger en kjøring av den navngitte jobben etter forsinkelse
 * (standard umiddelbart). Gjenstand for single-flight: kjører jobben
 * allerede, planlegges på nytt etter at kjøringen er ferdig.
 */
export function planlegg(navn: string, forsinkelseMs = 0): void {
	const tilstand = jobber.get(navn);
	if (!tilstand) throw new Error(`Jobben «${navn}» er ikke registrert`);
	tilstand.trengNy = true;
	if (tilstand.kjorer || tilstand.timer) return;
	if (forsinkelseMs > 0) {
		jobbLogg(navn, `i kø (kjører om ${forsinkelseMs} ms)`);
	} else {
		jobbLogg(navn, 'i kø');
	}
	tilstand.timer = setTimeout(() => {
		tilstand.timer = null;
		void utfor(navn);
	}, forsinkelseMs);
	if (typeof tilstand.timer === 'object' && tilstand.timer && 'unref' in tilstand.timer) {
		// Hindre at en ventende jobb holder node-prosessens event loop i live.
		(tilstand.timer as { unref: () => void }).unref();
	}
}

async function utfor(navn: string): Promise<void> {
	const tilstand = jobber.get(navn);
	if (!tilstand) return;
	if (tilstand.kjorer) return; // single-flight; utforNå venter via kjoererNaa
	tilstand.kjorer = true;
	tilstand.trengNy = false;
	const start = performance.now();
	const startTid = Date.now();
	jobbLogg(navn, 'starter');
	const run = (async () => {
		try {
			await tilstand.jobb();
			const varighet = Math.round(performance.now() - start);
			sistKjoring.set(navn, { start: startTid, varighet_ms: varighet, status: 'ok' });
			jobbLogg(navn, `ferdig (${varighet} ms)`);
		} catch (e) {
			const varighet = Math.round(performance.now() - start);
			sistKjoring.set(navn, { start: startTid, varighet_ms: varighet, status: 'feil' });
			jobbLogg(navn, `feilet (${varighet} ms): ${(e as Error).message}`);
			console.error(`[jobbko] ${navn}:`, e);
		} finally {
			tilstand.kjorer = false;
			tilstand.kjoererNaa = null;
			if (tilstand.trengNy) {
				jobbLogg(navn, 'nytt behov mens jobben kjørte — re-kjører');
				planlegg(navn, 0);
			}
		}
	})();
	tilstand.kjoererNaa = run;
	await run;
}

/**
 * Kjører jobben nå — og venter til den (inkl. eventuelle re-kjøringer) er
 * ferdig. Venter også ut en pågående kjøring som en igjensatt timer rakk å
 * starte: uten dette leser kalleren tilstanden før jobben er ferdig.
 */
export async function utforNå(navn: string): Promise<void> {
	const tilstand = jobber.get(navn);
	if (!tilstand) throw new Error(`Jobben «${navn}» er ikke registrert`);
	for (let runde = 0; runde < 100; runde++) {
		if (tilstand.kjoererNaa) {
			// En kjøring er allerede i gang (planlagt timer rakk fyrst) — vent.
			await tilstand.kjoererNaa;
		} else if (tilstand.kjorer) {
			// Skal ikke kunne skje (kjoererNaa settes før første await), men
			// vær forsiktig: mikropause og prøv igjen.
			await new Promise((r) => setTimeout(r, 5));
		} else if (tilstand.timer !== null) {
			// Planlagt kjøring venter — la den starte og vent den ut.
			await new Promise((r) => setTimeout(r, 5));
		} else {
			await utfor(navn);
			if (!tilstand.kjorer && tilstand.timer === null && !tilstand.kjoererNaa) return;
		}
	}
	throw new Error(`utforNå: ${navn} kom aldri i ro (100 runder)`);
}

/** Sann mens den navngitte jobben kjører (eller har en planlagt kjøring). */
export function jobbenKjorer(navn: string): boolean {
	const tilstand = jobber.get(navn);
	return !!tilstand && (tilstand.kjorer || tilstand.timer !== null);
}

/** Antall ventende re-kjøringer (til tester/status). */
export function trengNyKjoring(navn: string): boolean {
	return jobber.get(navn)?.trengNy ?? false;
}
