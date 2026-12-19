<script lang="ts">
	import StatKort from '#lib/components/stat/stat-kort.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const stats = $derived(data.stats);
	const forhandsvisning = $derived(data.preview);

	function formatBytes(bytes: number): string {
		if (bytes === 0) return '0 B';
		const enheter = ['B', 'kB', 'MB', 'GB', 'TB'];
		const i = Math.min(enheter.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
		const verdi = bytes / 1024 ** i;
		return `${verdi >= 100 || i === 0 ? Math.round(verdi) : verdi.toFixed(1)} ${enheter[i]}`;
	}

	const ratingTekst: Record<number, string> = {
		[-1]: 'Avvist',
		0: 'Ubehandlet',
		1: '★',
		2: '★★',
		3: '★★★',
		4: '★★★★',
		5: '★★★★★'
	};
</script>

<h1>Innstillinger</h1>

<section aria-labelledby="statistikk-tittel">
	<h2 id="statistikk-tittel">Bibliotek-statistikk</h2>
	<dl class="totallinje">
		<StatKort label="RAW-filer" value={stats.totalRaw} />
		<StatKort label="JPEG/PNG m.fl." value={stats.totalBilde} />
		<StatKort label="Samlet størrelse" value={formatBytes(stats.totalBytes)} />
		<StatKort
			label="Prosjekter"
			value={stats.years.reduce((sum, y) => sum + y.projects.length, 0)}
		/>
	</dl>

	{#if stats.years.length === 0}
		<p>Biblioteket er tomt. <a href="/">Importer noen bilder</a> for å se statistikk.</p>
	{:else}
		<table class="statistikk">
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
				{#each stats.years as year (year.year)}
					{#each year.projects as project (project.name)}
						<tr>
							<td>{year.year}</td>
							<td>{project.name}</td>
							<td class="tall">{project.rawCount}</td>
							<td class="tall">{project.bildeCount}</td>
							<td class="tall">{formatBytes(project.bytes)}</td>
							<td class="tall">
								{project.previewCount}/{project.rawCount + project.bildeCount}
							</td>
						</tr>
					{/each}
				{/each}
			</tbody>
		</table>
	{/if}

	{#if stats.ratings.length > 0}
		<h3>Rating-fordeling</h3>
		<ul class="ratings">
			{#each stats.ratings as rad (rad.rating)}
				<li>
					<span>{ratingTekst[rad.rating] ?? rad.rating}</span>
					<span class="antall">{rad.count} {rad.count === 1 ? 'bilde' : 'bilder'}</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<section aria-labelledby="preview-tittel">
	<h2 id="preview-tittel">Previews</h2>
	<p>
		Previews er små webp-kopier som ligger i <code>{forhandsvisning.dir}/</code> under hvert prosjekt.
		De brukes av galleriet, og rører aldri originalene — eksisterende previews overskrives aldri.
	</p>
	<dl class="totallinje">
		<StatKort label="Største kant" value={`${forhandsvisning.maxEdge} px`} />
		<StatKort label="Webp-kvalitet" value={forhandsvisning.quality} />
		<StatKort label="Antall previews" value={stats.totalPreviews} />
		<StatKort label="Samlet størrelse" value={formatBytes(stats.totalPreviewBytes)} />
		<StatKort label="Gjennomsnitt" value={formatBytes(stats.averagePreviewBytes)} />
		<StatKort label="Største enkeltfil" value={formatBytes(stats.largestPreviewBytes)} />
	</dl>
	{#if stats.missingPreviews > 0}
		<p class="advarsel">{stats.missingPreviews} {stats.missingPreviews === 1 ? 'bilde mangler' : 'bilder mangler'} preview (f.eks. RAW uten innebygd JPEG).</p>
	{/if}
</section>

<style>
	section {
		margin-block-end: 2.5rem;
	}

	h2 {
		font-size: 1.2rem;
	}

	.totallinje {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 0.75rem;
		margin: 1rem 0;
		padding: 0;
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

	.advarsel {
		color: light-dark(#b45309, #fbbf24);
	}
</style>
