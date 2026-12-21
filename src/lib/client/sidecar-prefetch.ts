/**
 * Prefetch av sidecar-sjekker fra prosjektlisten: pointerenter/focus på en
 * prosjektlenke planlegger en bakgrunnsscan (sidecar-vakt) slik at
 * RapidRAW-endringer er trukket inn i db-en når brukeren åpner prosjektet.
 * Ett kall per prosjekt per sidevisning — gjentatte hover er gratis.
 */

const sendt = new Set<string>();

export function prefetchSidecarSjekk(href: string): void {
	if (!href.startsWith('/prosjekt/') || sendt.has(href)) return;
	sendt.add(href);
	void fetch(`${href}/sidecar-sjekk`, { method: 'POST' }).catch(() => sendt.delete(href));
}
