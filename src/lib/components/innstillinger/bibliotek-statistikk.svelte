<script lang="ts">
	import { ChevronLeftIcon, ChevronRightIcon } from '@lucide/svelte';
	import {
		Pagination,
		PaginationEllipsis,
		PaginationItem,
		PaginationLink,
		PaginationList,
		PaginationNext,
		PaginationPrevious
	} from '@ui-sdk/svelte/pagination';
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

	// Paginering: tabellen kan bli kjempelang med mange år/prosjekter.
	const SIDE_STORRELSE = 10;
	let side = $state(1);

	const rader = $derived(
		filtrerteAar.flatMap((y) => y.projects.map((p) => ({ aar: y.year, prosjekt: p })))
	);
	const synligeRader = $derived(
		rader.slice((side - 1) * SIDE_STORRELSE, side * SIDE_STORRELSE)
	);

	// Nytt søk = tilbake til første side.
	$effect(() => {
		void filter;
		side = 1;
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

	<p class="hash-dekning" data-ferdig={stats.bilderUtenHash === 0}>
		{#if stats.bilderTotalt === 0}
			Bildehash: ingen bilder i registeret ennå.
		{:else if stats.bilderUtenHash === 0}
			✓ Bildehash: alle {stats.bilderTotalt} bilder er hashet — duplikatsikringen dekker hele biblioteket.
		{:else}
			Bildehash: {stats.bilderUtenHash} av {stats.bilderTotalt} bilder mangler hash —
			duplikatsikringen dekker ikke dem ennå. «Hasher bilder»-jobben (Innstillinger → Jobber)
			fyller dem i bakgrunnen; kjør den på nytt om de står lenge.
		{/if}
	</p>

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
		<div class="tabell-scroll">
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
					{#each synligeRader as rad (rad.aar + '/' + rad.prosjekt.name)}
						<tr>
							<td>{rad.aar}</td>
							<td>{rad.prosjekt.name}</td>
							<td class="tall">{rad.prosjekt.rawCount}</td>
							<td class="tall">{rad.prosjekt.bildeCount}</td>
							<td class="tall">{formatBytes(rad.prosjekt.bytes)}</td>
							<td class="tall">{rad.prosjekt.previewCount}/{rad.prosjekt.rawCount + rad.prosjekt.bildeCount}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<nav aria-label="Prosjektsider" class="paginering">
			{#if rader.length > SIDE_STORRELSE}
				<Pagination
					bind:page={side}
					aria-label="Prosjektsider"
					total={rader.length}
					pageSize={SIDE_STORRELSE}
				>
					<PaginationList>
						{#snippet children({ items })}
							<PaginationItem>
								<PaginationPrevious data-variant="ghost">
									<ChevronLeftIcon aria-hidden="true" />
									<span class="visually-hidden">Forrige</span>
								</PaginationPrevious>
							</PaginationItem>
							{#each items as item (item)}
								<PaginationItem>
									{#if typeof item === 'number'}
										<PaginationLink data-variant="ghost" page={item} />
									{:else}
										<PaginationEllipsis />
									{/if}
								</PaginationItem>
							{/each}
							<PaginationItem>
								<PaginationNext data-variant="ghost">
									<span class="visually-hidden">Neste</span>
									<ChevronRightIcon aria-hidden="true" />
								</PaginationNext>
							</PaginationItem>
						{/snippet}
					</PaginationList>
				</Pagination>
			{/if}
			<span class="sideinfo">
				{rader.length}
				{rader.length === 1 ? 'prosjekt' : 'prosjekter'} · {SIDE_STORRELSE} per side
			</span>
		</nav>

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

	.hash-dekning {
		margin: 0.75rem 0 0;
		padding: 0.55rem 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.5rem;
		background: light-dark(rgba(217, 119, 6, 0.07), rgba(217, 119, 6, 0.12));
		font-size: 0.85rem;
	}

	.hash-dekning[data-ferdig='true'] {
		background: light-dark(rgba(22, 163, 74, 0.07), rgba(22, 163, 74, 0.12));
	}

	.totallinje {
		display: grid;
		/* Maks 2 kolonner — kortenes min-content ville ellers presse
		   siden bredere enn viewporten på mobil */
		grid-template-columns: repeat(2, minmax(0, 1fr));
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
		/* table-layout: fixed — tabellen kan da ALDRI bli bredere enn
		   min-width/containere uansett hvor lange prosjektnavnene er
		   (auto-layout utvider ellers width:100%-tabeller). Wrapperen
		   scroller når min-width overstiger containeren. */
		table-layout: fixed;
		width: 100%;
		min-width: 30rem;
		border-collapse: collapse;
		font-size: 0.95rem;
	}

	/* Mobil: tabellen scroller i sin egen beholder — aldri på selve siden */
	.tabell-scroll {
		width: 100%;
		max-width: 100%;
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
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

	.paginering {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-block: 0.75rem;
	}

	.paginering :global([data-slot='pagination-list']) {
		gap: 0.25rem;
	}

	.paginering :global([data-slot='pagination-link']),
	.paginering :global([data-slot='pagination-previous']),
	.paginering :global([data-slot='pagination-next']),
	.paginering :global([data-slot='pagination-ellipsis']) {
		min-width: 2rem;
		height: 2rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 0.375rem;
		font-size: 0.9rem;
		font-variant-numeric: tabular-nums;
	}

	.paginering :global(svg) {
		width: 1rem;
		height: 1rem;
	}

	.sideinfo {
		font-size: 0.85rem;
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
</style>
