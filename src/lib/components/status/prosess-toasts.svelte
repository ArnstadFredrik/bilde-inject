<script lang="ts">
	import { page } from '$app/state';
	import { Toast, ToastStabel } from '@arnstadfredrik/bilde-ui';
	import { hentImportJobb } from '#lib/client/importjobb.svelte';
	import {
		fullforProsess,
		hentProsesser,
		startProsess,
		stansProsess,
		visningsnavn
	} from '#lib/client/prosesser.svelte';

	/**
	 * Global toast-stack for alle bakgrunnsprosesser:
	 *  - direktemeldte prosesser (import, preview-generering) fra butikken
	 *  - serverens jobbkø via polling av /api/jobbko (bilde-indeks,
	 *    prosjekt-tre, statistikk, xmp-skriv, meta-synk, sidecar-vakt …)
	 * Den lever i layouten og overlever navigasjon — prosesser «forsvinner
	 * ikke» når brukeren klikker seg videre.
	 */

	const prosesser = $derived(hentProsesser());

	/**
	 * Toast viser bare det som er relevant for det brukeren gjør akkurat nå.
	 * Alt annet (husarbeid, jobber for andre prosjekter) samles bak
	 * jobb-ikonet i menylinjen.
	 */
	const relevante = $derived(prosesser.filter((p) => p.aktuell && omfangErAapent(p)));

	/**
	 * Prosess-scopede jobber (meta-synk/sidecar-vakt/indeks/previews for ett
	 * prosjekt) er bare aktuelle mens det prosjektet er åpent.
	 */
	function omfangErAapent(p: { id: string }): boolean {
		const omfang = /(?:^|:)(?:meta-synk|sidecar-vakt|indeks|previews):(.+)$/.exec(p.id)?.[1];
		if (!omfang) return true;
		const sti = decodeURIComponent(page.url.pathname);
		return sti.startsWith(`/prosjekt/${omfang}`);
	}

	/**
	 * Er en jobbkø-jobb aktuell for ruten brukeren står i? Statistikk hører
	 * hjemme på innstillingssiden, prosjekt-scopede jobber i sitt prosjekt —
	 * alt annet er husarbeid som bare skal ligge i jobb-listen.
	 */
	function jobbErAktuell(navn: string): boolean {
		const sti = decodeURIComponent(page.url.pathname);
		if (navn === 'statistikk') return sti.startsWith('/innstillinger');
		const omfang = /^(?:meta-synk|sidecar-vakt|indeks):(.+)$/.exec(navn)?.[1];
		if (omfang) return sti.startsWith(`/prosjekt/${omfang}`);
		return false;
	}

	// Import: klientdrevet prosess som allerede overlever navigasjon.
	let importFase = $state('');
	$effect(() => {
		const jobb = hentImportJobb();
		const fase = jobb?.fase ?? '';
		if (jobb?.busy && fase === 'fullforer') {
			startProsess('import', `Importerer ${jobb.prosjektnavn} …`, `${jobb.ferdige}/${jobb.filer.length} filer`);
		} else if (jobb?.busy && fase === 'stager') {
			startProsess('import', `Stager ${jobb.prosjektnavn} …`, `${jobb.stagetAntall}/${jobb.filer.length} filer`);
		} else if (fase === 'ferdig' && importFase === 'fullforer') {
			if (jobb?.resultat) {
				fullforProsess('import', 'Import fullført', `${jobb.resultat.lagretAntall} filer lagret`, true);
			} else {
				fullforProsess('import', 'Import feilet', jobb?.feil || undefined, false);
			}
		} else if (fase !== 'fullforer' && fase !== 'stager') {
			stansProsess('import');
		}
		importFase = fase;
	});

	// Server-side jobbkø: diff av hendelsesloggen («starter» / «ferdig (n ms)»
	// / «feilet») fanger opp også kortvarige jobber; status 'kjoerer' er
	// sikkerhetsnettet for lange jobber som gikk i gang før page load.
	//
	// Støyfilter: husarbeid som tre-sjekk, meta-synk og sidecar-vakt går på
	// sekunder eller mindre og står i løkker (vakten hvert 60. sekund) — de
	// skal IKKE lage toast ved hver runde. En pill vises derfor bare hvis
	// jobben fortsatt går etter 3 s, eller en fullføring tok ≥ 3 s (feil
	// vises alltid).
	const VIS_GRENSE_MS = 3_000;
	const ventendeStart = new Map<string, ReturnType<typeof setTimeout>>();
	const ferdigTid = new Map<string, number>();
	const startTid = new Map<string, number>();

	function planleggVisning(navn: string): void {
		const gammel = ventendeStart.get(navn);
		if (gammel) clearTimeout(gammel);
		const start = startTid.get(navn) ?? Date.now();
		const t = setTimeout(() => {
			ventendeStart.delete(navn);
			// Vis bare hvis jobben ikke er fullført etter planlagt start.
			if ((ferdigTid.get(navn) ?? 0) < start) {
				startProsess(`jobb:${navn}`, visningsnavn(navn), undefined, jobbErAktuell(navn));
			}
		}, VIS_GRENSE_MS);
		ventendeStart.set(navn, t);
	}

	function avbrytVisning(navn: string): void {
		const t = ventendeStart.get(navn);
		if (t) {
			clearTimeout(t);
			ventendeStart.delete(navn);
		}
	}

	let sisteHendelseTid = $state(0);
	$effect(() => {
		let avbrutt = false;
		let initialisert = false;
		void (async () => {
			while (!avbrutt) {
				try {
					const res = await fetch('/api/jobbko');
					if (res.ok) {
						const data = (await res.json()) as {
							jobber: Array<{
								navn: string;
								status: 'kjoerer' | 'i-ko' | 'tom';
								sist: { status: 'ok' | 'feil' } | null;
							}>;
							hendelser: Array<{ tid: number; navn: string; melding: string }>;
						};
						// Sikkerhetsnett: jobben kjører nå (kan ha startet før load).
						for (const jobb of data.jobber) {
							if (jobb.status === 'kjoerer') {
								startProsess(`jobb:${jobb.navn}`, visningsnavn(jobb.navn), undefined, jobbErAktuell(jobb.navn));
							}
						}
						// Nyeste hendelser eldste først.
						const nye = data.hendelser
							.filter((h) => h.tid > sisteHendelseTid)
							.sort((a, b) => a.tid - b.tid);
						for (const h of nye) {
							if (!initialisert) continue; // første poll: bare etablerer posisjon
							if (h.melding === 'starter') {
								startTid.set(h.navn, h.tid);
								planleggVisning(h.navn);
							} else if (/^ferdig \((\d+) ms\)/.test(h.melding)) {
								ferdigTid.set(h.navn, h.tid);
								avbrytVisning(h.navn);
								const varighet = Number(/ferdig \((\d+) ms\)/.exec(h.melding)?.[1] ?? 0);
								if (varighet >= VIS_GRENSE_MS) {
									const aktuell = jobbErAktuell(h.navn);
									fullforProsess(
										`jobb:${h.navn}`,
										visningsnavn(h.navn),
										`Ferdig på ${(varighet / 1000).toFixed(1)} s`,
										true,
										aktuell
									);
								} else {
									// Kort husarbeid: ingen toast — rykk bare bort
									// eventuell kjørende pill som sikkerhetsnettet lagde.
									stansProsess(`jobb:${h.navn}`);
								}
								} else if (/^feilet/.test(h.melding)) {
									ferdigTid.set(h.navn, h.tid);
									avbrytVisning(h.navn);
									// Feil vises alltid — også for husarbeid.
									fullforProsess(`jobb:${h.navn}`, visningsnavn(h.navn), h.melding.slice(0, 80), false, true);
								}
						}
						const nyeste = nye.at(-1)?.tid ?? 0;
						if (nyeste > sisteHendelseTid) sisteHendelseTid = nyeste;
						initialisert = true;
					}
				} catch {
					// Tapte polls er ufarlige — neste runde prøver igjen.
				}
				await new Promise((r) => setTimeout(r, 1500));
			}
		})();
		return () => {
			avbrutt = true;
		};
	});
</script>

{#if relevante.length}
	<ToastStabel>
		{#each relevante as prosess (prosess.id)}
			<Toast status={prosess.status} tittel={prosess.tittel} detalj={prosess.detalj} />
		{/each}
	</ToastStabel>
{/if}


