<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const forhandsvisning = $derived(data.preview);
	const stats = $derived(data.stats);

	function formatBytes(bytes: number): string {
		if (bytes === 0) return '0 B';
		const enheter = ['B', 'kB', 'MB', 'GB', 'TB'];
		const i = Math.min(enheter.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
		const verdi = bytes / 1024 ** i;
		return `${verdi >= 100 || i === 0 ? Math.round(verdi) : verdi.toFixed(1)} ${enheter[i]}`;
	}
</script>

<p>
	Previews er små webp-kopier som ligger i <code>{forhandsvisning.dir}/</code> under hvert prosjekt.
	De brukes av galleriet, og rører aldri originalene — eksisterende previews overskrives aldri.
	Mangler en bilde en preview, hentes den innbakte JPEG-en i RAW-filen on demand.
</p>
<dl class="totallinje">
	<div class="stat">
		<dt>Største kant</dt>
		<dd>{forhandsvisning.maxEdge} px</dd>
	</div>
	<div class="stat">
		<dt>Webp-kvalitet</dt>
		<dd>{forhandsvisning.quality}</dd>
	</div>
	<div class="stat">
		<dt>Antall previews</dt>
		<dd>{stats?.totalPreviews ?? 0}</dd>
	</div>
	<div class="stat">
		<dt>Samlet størrelse</dt>
		<dd>{formatBytes(stats?.totalPreviewBytes ?? 0)}</dd>
	</div>
	<div class="stat">
		<dt>Gjennomsnitt</dt>
		<dd>{formatBytes(stats?.averagePreviewBytes ?? 0)}</dd>
	</div>
	<div class="stat">
		<dt>Største enkeltfil</dt>
		<dd>{formatBytes(stats?.largestPreviewBytes ?? 0)}</dd>
	</div>
</dl>
{#if stats && stats.missingPreviews > 0}
	<p class="advarsel">{stats.missingPreviews} {stats.missingPreviews === 1 ? 'bilde mangler' : 'bilder mangler'} preview (f.eks. RAW uten innebygd JPEG).</p>
{/if}

<style>
	dl {
		display: grid;
		/* Maks 2 kolonner — samme grunn som på statistikk-siden */
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		margin: 1rem 0;
	}

	.stat {
		min-width: 0;
	}

	dt {
		font-weight: 600;
		font-size: 0.85rem;
		opacity: 0.75;
	}

	dd {
		margin: 0.15rem 0 0;
	}

	.advarsel {
		color: light-dark(#b45309, #fbbf24);
	}
</style>
