<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import StatKort from '#lib/components/stat/stat-kort.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const stats = $derived(data.stats);
	const forhandsvisning = $derived(data.preview);
	const ekskluderGlobs = $derived(data.ekskluderGlobs);

	let nyGlob = $state('');
	let endret = $state('');

	async function lagreGlobs(globs: string[]) {
		const response = await fetch('/innstillinger/api', {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ ekskluderGlobs: globs })
		});
		if (!response.ok) {
			const problem = (await response.json().catch(() => null)) as { message?: string } | null;
			endret = problem?.message ?? 'Lagring feilet';
			return;
		}
		endret = 'Ekskluderingslisten er lagret. Skann på nytt ved neste side lasting.';
		void invalidateAll();
	}

	function leggTilGlob() {
		const g = nyGlob.trim();
		if (!g || ekskluderGlobs.includes(g)) return;
		void lagreGlobs([...ekskluderGlobs, g]);
		nyGlob = '';
	}

	function fjernGlob(i: number) {
		void lagreGlobs(ekskluderGlobs.filter((_, index) => index !== i));
	}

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

<section aria-labelledby="ekskluder-tittel">
	<h2 id="ekskluder-tittel">Ekskluderte mapper og filer</h2>
	<p>
		Mønstre (glob, <code>*</code> = vilkårlig) for mapper og filer som skal holdes utenfor
		appen — f.eks. ferdig redigerte eksporter. Gjelder alle undermapper i hvert prosjekt.
	</p>
	<ul class="ekskluder-liste">
		{#each ekskluderGlobs as glob, i (glob)}
			<li>
				<code>{glob}</code>
				<button type="button" aria-label={`Fjern ${glob}`} onclick={() => fjernGlob(i)}>×</button>
			</li>
		{/each}
	</ul>
	<div class="ekskluder-rad">
		<input
			type="text"
			bind:value={nyGlob}
			placeholder="f.eks. ekspor* eller (export|eksport)"
			aria-label="Nytt ekskluderingsmønster"
		/>
		<button type="button" onclick={leggTilGlob} disabled={!nyGlob.trim()}>Legg til</button>
	</div>
	{#if endret}
		<p class="status" role="status">{endret}</p>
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

	.ekskluder-liste {
		list-style: none;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.ekskluder-liste li {
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
		border: 1px solid rgba(127, 127, 127, 0.4);
		border-radius: 999px;
		padding: 0.2rem 0.6rem;
	}

	.ekskluder-liste button {
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0 0.2rem;
		border-radius: 999px;
	}

	.ekskluder-liste button:hover {
		background: var(--ui-muted);
	}

	.ekskluder-rad {
		display: flex;
		gap: 0.5rem;
		margin-block-start: 0.75rem;
		max-width: 26rem;
	}

	.ekskluder-rad input {
		flex: 1;
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.375rem;
		background: transparent;
		color: inherit;
	}

	.status {
		color: light-dark(#15803d, #4ade80);
		font-size: 0.9rem;
	}
</style>
