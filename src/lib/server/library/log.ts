/**
 * Enkel logg for import-flyten. Sett DEBUG=1 (eller hvilken som helst verdi)
 * i compose for å få per-fil-logg i `docker logs`; feil logges alltid.
 */
export function debugLog(melding: string, felter?: Record<string, unknown>): void {
	if (!process.env.DEBUG) return;
	console.log(`[bilde-inject] ${melding}${felter ? ' ' + JSON.stringify(felter) : ''}`);
}

/** Feil logges alltid — docker logs skal aldri være taus når noe går galt. */
export function feilLog(melding: string, err?: unknown): void {
	console.error(`[bilde-inject] ${melding}`, err ?? '');
}
