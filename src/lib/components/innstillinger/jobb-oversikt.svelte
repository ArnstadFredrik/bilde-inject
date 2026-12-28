<script lang="ts">
	import { LoaderCircleIcon, PlayIcon } from '@lucide/svelte';
	import type { JobbStatus } from '#lib/server/library/jobbko';
	import { visningsnavn } from '#lib/client/prosesser.svelte';

	interface Oversikt {
		jobber: JobbStatus[];
		hendelser: Array<{ tid: number; navn: string; melding: string }>;
	}

	let { initialOversikt }: { initialOversikt: Oversikt } = $props();

	// Initiverdien brukes bevisst bare som startpunkt — siden poller /api/jobbko.
	// svelte-ignore state_referenced_locally
	let oversikt = $state<Oversikt>(initialOversikt);
	let poller = $state(false);

	// Live-oppdatering mens siden er åpen.
	$effect(() => {
		const timer = setInterval(hent, 1_500);
		return () => clearInterval(timer);
	});

	async function hent(): Promise<void> {
		poller = true;
		try {
			const res = await fetch('/api/jobbko');
			if (res.ok) oversikt = (await res.json()) as Oversikt;
		} catch {
			// Midlertidig nettverksfeil — prøver igjen på neste poll.
		} finally {
			poller = false;
		}
	}

	function statusTekst(job: JobbStatus): string {
		if (job.status === 'kjoerer') return 'Kjører nå';
		if (job.status === 'i-ko') return job.trengNy ? 'I kø (kjører på nytt etterpå)' : 'I kø';
		if (job.sist) {
			const siden = Math.round((Date.now() - job.sist.start - job.sist.varighet_ms) / 1000);
			const sidenTekst = siden < 60 ? `${Math.max(siden, 1)} s siden` : `${Math.round(siden / 60)} min siden`;
			return `Ferdig ${sidenTekst} (${job.sist.varighet_ms} ms)`;
		}
		return 'Aldri kjørt';
	}

	function statusKlasse(job: JobbStatus): string {
		if (job.status === 'kjoerer') return 'status kjoerer';
		if (job.status === 'i-ko') return 'status i-ko';
		if (job.sist?.status === 'feil') return 'status feil';
		return 'status ok';
	}

	function klokkeslett(tid: number): string {
		return new Date(tid).toLocaleTimeString('nb-NO');
	}

	let starter = $state<string | null>(null);

	/** Kjør en fast jobb nå (f.eks. bilde-hash etter oppgradering). */
	async function kjoerNaa(navn: string): Promise<void> {
		if (starter !== null) return;
		starter = navn;
		try {
			await fetch('/api/jobbko/kjor', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ navn })
			});
			await hent();
		} catch {
			// pollingen tar opp statusen uansett
		} finally {
			starter = null;
		}
	}

	/** Faste jobber — tjenesteeide, uten per-prosjekt-suffiks. */
	const faste = $derived(oversikt.jobber.filter((j) => !j.navn.includes(':')));

	/** Tidsintervall/betingelser for de faste jobbene. */
	const intervaller: Record<string, string> = {
		statistikk: 'Ved behov (endringer i biblioteket)',
		'prosjekt-tre': 'Ved behov (strukturendringer)',
		'tre-sjekk': 'Ved behov (når treet er gammelt nok)',
		'bilde-indeks': 'Ved behov (nye/endrede filer)',
		'bilde-hash': 'Etter indeksering + «Kjør»-knappen',
		'xmp-skriv': 'Ved behov (utsettelser fra appen)',
		'meta-synk': 'Ved oppstart + ved behov',
		'sidecar-vakt': 'Hvert 60. sekund'
	};

	function intervall(navn: string): string {
		return intervaller[navn] ?? 'Ved behov';
	}

	/** Per-prosjekt-jobber: bare aktive eller nylig kjørte, begrenset antall. */
	const MAKS_PROSJEKTJOBBER = 8;
	const PROSJEKTJOBB_VINDU_MS = 10 * 60_000;

	const prosjektjobber = $derived.by(() => {
		const naa = Date.now();
		const relevante = oversikt.jobber
			.filter((j) => j.navn.includes(':'))
			.filter(
				(j) =>
					j.status !== 'tom' ||
					(j.sist && naa - (j.sist.start + j.sist.varighet_ms) < PROSJEKTJOBB_VINDU_MS)
			)
			.sort((a, b) => (b.sist?.start ?? 0) - (a.sist?.start ?? 0));
		const synlige = relevante.slice(0, MAKS_PROSJEKTJOBBER);
		return { synlige, skjulte: relevante.length - synlige.length };
	});

	function kortProsjektNavn(navn: string): string {
		// «meta-synk:2026/Filips Dåpsdag» → jobbtype + prosjekt
		const [type, ...rest] = navn.split(':');
		return `${visningsnavn(type)} — ${rest.join(':')}`;
	}
</script>

<div class="jobb-oversikt">
	<h2>Bakgrunnsjobber</h2>

	<h3>Faste jobber</h3>
	<ul class="jobber">
		{#each faste as job (job.navn)}
			<li class="jobb" data-status={job.status}>
				<span class="navn">{visningsnavn(job.navn)}</span>
				<span class="intervall">{intervall(job.navn)}</span>
				<span class={statusKlasse(job)}>
					{#if job.status === 'kjoerer'}
						<LoaderCircleIcon class="snurr" aria-hidden="true" />
					{/if}
					{statusTekst(job)}
				</span>
				<button
					class="kjor"
					onclick={() => kjoerNaa(job.navn)}
					disabled={starter !== null || job.status === 'kjoerer'}
					title="Kjør jobben nå"
				>
					{#if starter === job.navn}
						<LoaderCircleIcon class="snurr" aria-hidden="true" />
					{:else}
						<PlayIcon aria-hidden="true" />
					{/if}
					Kjør
				</button>
			</li>
		{:else}
			<li class="tom">Ingen faste jobber registrert ennå.</li>
		{/each}
	</ul>

	<h3>Prosjektjobber <small>(siste 10 minutter)</small></h3>
	<ul class="jobber">
		{#each prosjektjobber.synlige as job (job.navn)}
			<li class="jobb" data-status={job.status}>
				<span class="navn">{kortProsjektNavn(job.navn)}</span>
				<span class={statusKlasse(job)}>
					{#if job.status === 'kjoerer'}
						<LoaderCircleIcon class="snurr" aria-hidden="true" />
					{/if}
					{statusTekst(job)}
				</span>
			</li>
		{:else}
			<li class="tom">Ingen prosjektjobber siste 10 minutter.</li>
		{/each}
		{#if prosjektjobber.skjulte > 0}
			<li class="tom">+ {prosjektjobber.skjulte} eldre prosjektjobber (fullførte for over 10 min siden)</li>
		{/if}
	</ul>

	<h3>Siste hendelser</h3>
	<ol class="hendelser" aria-label="Logg fra jobbkøen">
		{#each oversikt.hendelser.slice(0, 25) as hendelse (hendelse.tid + hendelse.navn + hendelse.melding)}
			<li>
				<time>{klokkeslett(hendelse.tid)}</time>
				<span class="h-navn">{visningsnavn(hendelse.navn)}</span>
				<span class="h-melding">{hendelse.melding}</span>
			</li>
		{:else}
			<li class="tom">Ingen hendelser ennå.</li>
		{/each}
	</ol>

	<span class="poll" role="status">
		{#if poller}<LoaderCircleIcon class="snurr" aria-hidden="true" />{/if}
		Oppdateres hvert 1,5 sekund
	</span>
</div>

<style>
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}

	h3 {
		margin: 1.25rem 0 0.4rem;
		font-size: 0.9rem;
	}

	h3 small {
		font-weight: 400;
		opacity: 0.6;
	}

	.poll {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.78rem;
		opacity: 0.65;
		margin-block-start: 0.75rem;
	}

	.jobber {
		list-style: none;
		margin: 0.75rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.jobb {
		display: flex;
		gap: 1rem;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		padding: 0.55rem 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.5rem;
		background: var(--ui-card);
	}

	.navn {
		font-weight: 500;
		font-size: 0.9rem;
		min-width: 0;
	}

	.intervall {
		font-size: 0.78rem;
		opacity: 0.6;
		flex: 1;
		min-width: 8rem;
	}

	.kjor {
		display: inline-flex;
		gap: 0.3rem;
		align-items: center;
		font-size: 0.75rem;
		padding: 0.25rem 0.6rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.375rem;
		background: var(--ui-card);
		color: inherit;
		cursor: pointer;
	}

	.kjor:disabled {
		opacity: 0.45;
		cursor: default;
	}

	.kjor :global(svg) {
		width: 0.8rem;
		height: 0.8rem;
	}

	.status {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.8rem;
		opacity: 0.8;
	}

	.status.kjoerer {
		color: light-dark(#1d4ed8, #93c5fd);
		opacity: 1;
	}

	.status.i-ko {
		color: light-dark(#a16207, #fbbf24);
		opacity: 1;
	}

	.status.feil {
		color: light-dark(#b91c1c, #f87171);
		opacity: 1;
	}

	.snurr {
		animation: snurr 1.1s linear infinite;
		width: 0.9rem;
		height: 0.9rem;
	}

	@keyframes snurr {
		to {
			transform: rotate(360deg);
		}
	}

	.hendelser {
		list-style: none;
		margin: 0.75rem 0 0;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.5rem;
		background: var(--ui-card);
		font-size: 0.8rem;
		max-height: 18rem;
		overflow-y: auto;
		font-variant-numeric: tabular-nums;
	}

	.hendelser li {
		display: flex;
		gap: 0.6rem;
		padding-block: 0.15rem;
	}

	.hendelser time {
		opacity: 0.55;
		flex-shrink: 0;
	}

	.h-navn {
		font-weight: 500;
		flex-shrink: 0;
	}

	.h-melding {
		opacity: 0.8;
		overflow-wrap: anywhere;
	}

	.tom {
		opacity: 0.6;
	}
</style>
