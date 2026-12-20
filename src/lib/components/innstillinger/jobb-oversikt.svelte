<script lang="ts">
	import { LoaderCircleIcon } from '@lucide/svelte';
	import type { JobbStatus } from '#lib/server/library/jobbko';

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

	const jobbVisningsnavn: Record<string, string> = {
		'prosjekt-tre': 'Prosjekt-tre',
		statistikk: 'Bibliotek-statistikk',
		'bilde-indeks': 'Bilde-indeks (alle prosjekter)',
		'xmp-skriv': 'XMP-skriving til sidecarer'
	};

	function visningsnavn(navn: string): string {
		if (jobbVisningsnavn[navn]) return jobbVisningsnavn[navn];
		if (navn.startsWith('indeks:')) return `Indekserer ${navn.slice('indeks:'.length)}`;
		return navn;
	}
</script>

<div class="jobb-oversikt">
	<header class="hode">
		<h2>Bakgrunnsjobber</h2>
		<span class="poll" role="status">
			{#if poller}<LoaderCircleIcon class="snurr" aria-hidden="true" />{/if}
			Oppdateres hvert 1,5 sekund
		</span>
	</header>

	<ul class="jobber">
		{#each oversikt.jobber as job (job.navn)}
			<li class="jobb" data-status={job.status}>
				<span class="navn">{visningsnavn(job.navn)}</span>
				<span class={statusKlasse(job)}>
					{#if job.status === 'kjoerer'}
						<LoaderCircleIcon class="snurr" aria-hidden="true" />
					{/if}
					{statusTekst(job)}
				</span>
			</li>
		{:else}
			<li class="tom">Ingen jobber registrert ennå.</li>
		{/each}
	</ul>

	<h3>Siste hendelser</h3>
	<ol class="hendelser" aria-label="Logg fra jobbkøen">
		{#each oversikt.hendelser.slice(0, 25) as hendelse (hendelse.tid + hendelse.navn + hendelse.melding)}
			<li>
				<time>{klokkeslett(hendelse.tid)}</time>
				<span class="h-navn">{hendelse.navn}</span>
				<span class="h-melding">{hendelse.melding}</span>
			</li>
		{:else}
			<li class="tom">Ingen hendelser ennå.</li>
		{/each}
	</ol>
</div>

<style>
	.hode {
		display: flex;
		gap: 1rem;
		align-items: baseline;
		justify-content: space-between;
		flex-wrap: wrap;
	}

	h2 {
		margin: 0;
		font-size: 1.05rem;
	}

	h3 {
		margin: 1.25rem 0 0.4rem;
		font-size: 0.9rem;
	}

	.poll {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.78rem;
		opacity: 0.65;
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
		margin: 0;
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
