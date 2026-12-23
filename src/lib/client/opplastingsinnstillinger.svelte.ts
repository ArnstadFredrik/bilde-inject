/**
 * Innstillinger for opplastingen som overlever reload (localStorage) og er
 * reactive i UI-et ($state). I dag: antall samtidige opplastinger.
 *
 * Merk: Svelte 5 tillater ikke eksport av reassignet $state fra en modul
 * (state_invalid_export) — verdien bor derfor i et $state-objekt og leses
 * gjennom funksjoner, som fortsatt er reaktivt i komponentene.
 */

const MIN = 1;
const MAX = 6;
const STANDARD = 3;
const NOKKEL = 'bilde-inject:samtidige-opplastinger';

export { MAX, MIN, STANDARD };

function lesLagret(): number {
	try {
		const rå = localStorage.getItem(NOKKEL);
		if (rå === null) return STANDARD;
		const tall = Number(rå);
		return Number.isInteger(tall) ? Math.min(MAX, Math.max(MIN, tall)) : STANDARD;
	} catch {
		// localStorage kan mangle (private modus o.l.) — fall tilbake til standard.
		return STANDARD;
	}
}

const innstilling = $state({ samtidige: lesLagret() });

/** Antall samtidige opplastinger (reaktivt å lese fra komponenter). */
export function hentSamtidige(): number {
	return innstilling.samtidige;
}

/** Endrer antallet og lagrer det. Klamper til MIN..MAX. */
export function settSamtidige(antall: number): void {
	const klampet = Math.min(MAX, Math.max(MIN, Math.round(antall)));
	innstilling.samtidige = klampet;
	try {
		localStorage.setItem(NOKKEL, String(klampet));
	} catch {
		// Lagring feilet — innstillingen gjelder fortsatt for denne økten.
	}
}
