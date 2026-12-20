<script lang="ts">
	import { LoaderCircleIcon } from '@lucide/svelte';
	import StatKort from '#lib/components/stat/stat-kort.svelte';
	import type { LibraryStats } from '#lib/server/library/stats';

	/**
	 * Bibliotek-statistikk med dynamiske widgets: siden serverer cached
	 * statistikk fra SQLite umiddelbart; denne komponenten starter fersk
	 * beregning når cachen er gammel og oppdaterer widgetene når den lander.
	 */
	let {
		initialStats,
		initialTid
	}: {
		initialStats: LibraryStats | null;
		initialTid: number | null;
	} = $props();

	// svelte-ignore state_referenced_locally
	let stats = $state<LibraryStats | null>(initialStats);
	// svelte-ignore state_referenced_locally
	let tid = $state<number | null>(initialTid);
	let beregner = $state(false);

	function formatBytes(bytes: number): string {
		if (bytes === 0) return '0 B';
		const enheter = ['B', 'kB', 'MB', 'GB', 'TB'];
		const i = Math.min(enheter.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
		const verdi = bytes / 1024 ** i;
		return `${verdi >= 100 || i === 0 ? Math.round(verdi) : verdi.toFixed(1)} ${enheter[i]}`;
	}

	$effect(() => {
		let avbrutt = false;
		void (async () => {
			// Fersk nok (< 60 s) fra cache? Da er vi ferdige.
			if (tid !== null && Date.now() - tid < 60_000) return;
			beregner = true;
			await fetch('/innstillinger/api/stats', { method: 'POST' });
			// Poll til tid-stempelet endres (beregningen lagres i db).
			const startTid = tid;
			for (;;) {
				await new Promise((r) => setTimeout(r, 1500));
				if (avbrutt) return;
				const data = (await fetch('/innstillinger/api/stats').then((r) => r.json())) as {
					stats: LibraryStats | null;
					tid: number | null;
					kjorer: boolean;
				};
				if (data.tid !== startTid && data.stats) {
					stats = data.stats;
					tid = data.tid;
					beregner = false;
					return;
				}
				if (!data.kjorer && data.stats) {
					// Beregningen fullførte uten ny tid? Sikring mot heng.
					stats = data.stats;
					tid = data.tid;
					beregner = false;
					return;
				}
			}
		})();
		return () => {
			avbrutt = true;
		};
	});

	// Tabellfilter — prosjektlisten kan bli lang.
	let filter = $state('');

	const ratingTekst: Record<number, string> = {
		[-1]: 'Avvist',
		0: 'Ubehandlet',
		1: '★',
		2: '★★',
		3: '★★★',
		4: '★★★★',
		5: '★★★★★'
	};

	const filtrerteAar = $derived.by(() => {
		if (!stats) return [];
		const sokt = filter.trim().toLowerCase();
		return stats.years
			.map((y) => ({
				...y,
				projects: sokt
					? y.projects.filter((p) => p.name.toLowerCase().includes(sokt))
					: y.projects
			}))
			.filter((y) => y.projects.length > 0);
	});
</script>

<p class="status" role="status">
	{#if beregner}
		<LoaderCircleIcon class="spin" aria-hidden="true" />
		Statistikk beregnes …
	{:else if stats}
		Oppdatert {tid ? new Date(tid).toLocaleTimeString('nb-NO') : '—'}
		<button type="button" class="oppdater" onclick={() => fetch('/innstillinger/api/stats?tving=1', { method: 'POST' }).then(() => (beregner = true))}>
			Beregn på nytt
		</button>
	{:else}
		Ingen statistikk ennå.
	{/if}
</p>

{#if stats}
	<!-- Widget 1: totallinjen -->
	<dl class={"totallinje" + (beregner ? " oppdateres" : "")}>
		<StatKort label="RAW-filer" value={stats.totalRaw} />
		<StatKort label="JPEG/PNG m.fl." value={stats.totalBilde} />
		<StatKort label="Samlet størrelse" value={formatBytes(stats.totalBytes)} />
		<StatKort
			label="Prosjekter"
			value={stats.years.reduce((sum, y) => sum + y.projects.length, 0)}
		/>
	</dl>

	<!-- Widget 2: prosjekttabellen med filter -->
	{#if stats.years.length === 0}
		<p>Biblioteket er tomt. <a href="/">Importer noen bilder</a> for å se statistikk.</p>
	{:else}
		<input
			type="search"
			class="tabell-filter"
			placeholder="Filtrer prosjekter …"
			aria-label="Filtrer prosjekter"
			bind:value={filter}
		/>
		<table class={"statistikk" + (beregner ? " oppdateres" : "")}>
			<thead>
				<tr>
					<th>År</th>
					<th>Prosjekt</th>
					<th class="tall">RAW</th>
					<th class="tall">JPEG/PNG m.fl.</th>
					<th class="tall">Størrelse</th>
					<th class="tall">Previews</th>
				</tr>
			</thead>
			<tbody>
				{#each filtrerteAar as year (year.year)}
					{#each year.projects as project (project.name)}
						<tr>
							<td>{year.year}</td>
							<td>{project.name}</td>
							<td class="tall">{project.rawCount}</td>
							<td class="tall">{project.bildeCount}</td>
							<td class="tall">{formatBytes(project.bytes)}</td>
							<td class="tall">{project.previewCount}/{project.rawCount + project.bildeCount}</td>
						</tr>
					{/each}
				{/each}
			</tbody>
		</table>

		<!-- Widget 3: rating-fordelingen -->
		{#if stats.ratings.length > 0}
			<h3>Rating-fordeling</h3>
			<ul class={"ratings" + (beregner ? " oppdateres" : "")}>
				{#each stats.ratings as rad (rad.rating)}
					<li>
						<span>{ratingTekst[rad.rating] ?? rad.rating}</span>
						<span class="antall">{rad.count} {rad.count === 1 ? 'bilde' : 'bilder'}</span>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
{:else if !beregner}
	<p>Biblioteket er tomt. <a href="/">Importer noen bilder</a> for å se statistikk.</p>
{/if}

<style>
	.status {
		display: inline-flex;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.9rem;
		opacity: 0.8;
		margin: 0 0 1rem;
	}

	.status :global(svg.spin) {
		width: 0.9rem;
		height: 0.9rem;
		animation: roter 1.2s linear infinite;
	}

	@keyframes roter {
		to {
			transform: rotate(360deg);
		}
	}

	.oppdater {
		background: none;
		border: none;
		color: inherit;
		cursor: pointer;
		font: inherit;
		font-size: 0.85rem;
		text-decoration: underline;
		padding: 0;
	}

	.oppdateres {
		opacity: 0.55;
		transition: opacity 0.3s ease;
	}

	.totallinje {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 0.75rem;
		margin: 1rem 0;
		padding: 0;
	}

	.tabell-filter {
		width: 100%;
		max-width: 22rem;
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.375rem;
		background: transparent;
		color: inherit;
		margin-block-end: 0.75rem;
	}

	.statistikk {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.95rem;
	}

	.statistikk th,
	.statistikk td {
		text-align: start;
		padding: 0.4rem 0.75rem 0.4rem 0;
		border-block-end: 1px solid rgba(127, 127, 127, 0.25);
	}

	.statistikk .tall {
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	h3 {
		font-size: 1.05rem;
	}

	.ratings {
		list-style: none;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.ratings li {
		display: flex;
		gap: 0.6rem;
		align-items: baseline;
		border: 1px solid rgba(127, 127, 127, 0.35);
		border-radius: 0.5rem;
		padding: 0.3rem 0.75rem;
	}

	.ratings .antall {
		font-size: 0.85rem;
		opacity: 0.7;
	}
</style>
