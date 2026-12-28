/**
 * Global butikk for bakgrunnsprosesser som skal vises som toasts.
 * Modul-nivå $state: pilla lever ved siden av komponentene, så prosessen
 * holdes synlig når brukeren navigerer (SvelteKits klient-router holder
 * appen i live). Prosesser meldes enten direkte (import, preview-
 * generering) eller av prosess-toast-komponentens polling av /api/jobbko
 * (server-side jobbkø).
 */

export type ProsessStatus = 'kjoerer' | 'ferdig' | 'feil';

export interface Prosess {
	id: string;
	tittel: string;
	detalj?: string;
	status: ProsessStatus;
	/**
	 * Er prosessen aktuell for det brukeren gjør akkurat nå? Ikke-aktuelle
	 * prosesser (serverens husarbeid: indeksering, prosjekt-tre, vaktrunder)
	 * vises bare i jobb-listen i menyen — aldri som toast.
	 */
	aktuell: boolean;
}

let prosesser = $state<Prosess[]>([]);
/** Planlagt fjerning av fullførte pills. */
const fjerning = new Map<string, ReturnType<typeof setTimeout>>();

const LEVETID_FERDIG_MS = 6_000;
const LEVETID_FEIL_MS = 12_000;

function sett(prosess: Prosess, levetidMs: number): void {
	const eksisterende = fjerning.get(prosess.id);
	if (eksisterende) {
		clearTimeout(eksisterende);
		fjerning.delete(prosess.id);
	}
	const indeks = prosesser.findIndex((p) => p.id === prosess.id);
	if (indeks >= 0) prosesser[indeks] = prosess;
	else prosesser = [...prosesser, prosess];
	// Maks 5 pills: eldste fullførte fjernes først, ellers eldste.
	while (prosesser.length > 5) {
		const stoey = prosesser.find((p) => p.status !== 'kjoerer') ?? prosesser[0];
		if (!stoey || stoey.id === prosess.id) break;
		fjern(stoey.id);
	}
	if (levetidMs > 0) {
		fjerning.set(prosess.id, setTimeout(() => fjern(prosess.id), levetidMs));
	}
}

function fjern(id: string): void {
	clearTimeout(fjerning.get(id));
	fjerning.delete(id);
	prosesser = prosesser.filter((p) => p.id !== id);
}

/** Registrerer eller oppdaterer en kjørende prosess (upsert). */
export function startProsess(id: string, tittel: string, detalj?: string, aktuell = true): void {
	oppdater({ id, tittel, detalj, status: 'kjoerer', aktuell });
}

/** Oppdaterer detalj-teksten på en kjørende prosess. */
export function detaljProsess(id: string, detalj: string): void {
	const p = prosesser.find((x) => x.id === id);
	if (p) sett({ ...p, detalj }, 0);
}

/** Markerer en prosess som ferdig — pillen fjerner seg selv etter kort tid. */
export function fullforProsess(
	id: string,
	tittel: string,
	detalj?: string,
	ok = true,
	aktuell = true
): void {
	oppdater({ id, tittel, detalj, status: ok ? 'ferdig' : 'feil', aktuell });
}

function oppdater(prosess: Prosess): void {
	sett(prosess, prosess.status === 'kjoerer' ? 0 : prosess.status === 'feil' ? LEVETID_FEIL_MS : LEVETID_FERDIG_MS);
}

/** Fjerner en prosess fra toast-stacken umiddelbart. */
export function stansProsess(id: string): void {
	fjern(id);
}

/** Lese-tilgang for komponenter (traking av $state). */
export function hentProsesser(): Prosess[] {
	return prosesser;
}

/** Lesbare navn for jobbkø-jobber — brukes av toasts og innstillingene. */
export function visningsnavn(navn: string): string {
	if (navn === 'prosjekt-tre') return 'Oppdaterer prosjektstruktur';
	if (navn === 'statistikk') return 'Beregner statistikk';
	if (navn === 'bilde-indeks') return 'Indekserer biblioteket';
	if (navn === 'bilde-hash') return 'Hasher bilder (duplikatsikring)';
	if (navn === 'xmp-skriv') return 'Skriver sidecarer';
	if (navn === 'meta-synk') return 'Synkroniserer sidecarer';
	if (navn === 'tre-sjekk') return 'Sjekker prosjektstruktur';
	if (navn === 'sidecar-vakt') return 'Sjekker etter RapidRAW-endringer';
	if (navn.startsWith('meta-synk:')) return `Synkroniserer sidecarer · ${navn.slice(10)}`;
	if (navn.startsWith('sidecar-vakt:')) return `Sjekker sidecarer · ${navn.slice(13)}`;
	if (navn.startsWith('indeks:')) return `Indekserer ${navn.slice(7)}`;
	return navn;
}
