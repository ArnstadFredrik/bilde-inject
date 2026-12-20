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
}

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
	jobber.set(navn, { jobb, kjorer: false, trengNy: false, timer: null });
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
	if (!tilstand || tilstand.kjorer) return;
	tilstand.kjorer = true;
	tilstand.trengNy = false;
	try {
		await tilstand.jobb();
	} finally {
		tilstand.kjorer = false;
		if (tilstand.trengNy) planlegg(navn, 0);
	}
}

/** Kjører jobben nå — og venter til den (inkl. eventuell re-kjøring) er ferdig. */
export async function utforNå(navn: string): Promise<void> {
	const tilstand = jobber.get(navn);
	if (!tilstand) throw new Error(`Jobben «${navn}» er ikke registrert`);
	await utfor(navn);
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
