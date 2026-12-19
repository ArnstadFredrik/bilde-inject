<script lang="ts">
	import { Progress, ProgressTrack, ProgressValue, ProgressLabel, ProgressIndicator } from '@ui-sdk/svelte/progress';
	import { Button } from '@ui-sdk/svelte/button';
	import AarValg from '#lib/components/import/aar-valg.svelte';
	import { avsluttImportJobb, avbrytImport, hentImportJobb, startFullforing } from '#lib/client/importjobb.svelte';

	const jobb = $derived(hentImportJobb());
	const vis = $derived(!!jobb && (jobb.busy || !!jobb.resultat || !!jobb.feil));

	// Totalfremdrift per fase, lik draweren: staging teller stagete filer,
	// fullføring teller fullt importerte filer.
	const totalVerdi = $derived.by(() => {
		if (!jobb) return 0;
		return jobb.fase === 'stager' ? jobb.stagetAntall : jobb.ferdige;
	});
	const totalTekst = $derived.by(() => {
		if (!jobb) return '';
		if (jobb.fase === 'stager') return `Staget ${jobb.stagetAntall}/${jobb.filer.length}`;
		return `Importert ${jobb.ferdige}/${jobb.filer.length}`;
	});
</script>

{#if vis && jobb}
	<section class="panel" data-fase={jobb.fase}>
		<h2 data-slot="tittel">
			{#if jobb.fase === 'venter-aar'}
				Velg år-struktur
			{:else if jobb.fase === 'stager'}
				Stager filer …
			{:else if jobb.fase === 'fullforer'}
				Importerer …
			{:else if jobb.feil}
				Importen feilet
			{:else}
				Importen er ferdig
			{/if}
		</h2>
		{#if jobb.busy && (jobb.fase === 'stager' || jobb.fase === 'fullforer')}
			<div data-slot="fremdrift">
				<Progress value={totalVerdi} max={jobb.filer.length}>
					<ProgressLabel>{totalTekst}</ProgressLabel>
					<ProgressValue />
					<ProgressTrack>
						<ProgressIndicator />
					</ProgressTrack>
				</Progress>
				{#if jobb.fase === 'fullforer'}
					<p data-slot="fasetellere">
						EXIF {jobb.exifAntall}/{jobb.filer.length} · Previews {jobb.previewAntall}/
						{jobb.filer.length}
					</p>
				{/if}
			</div>
		{/if}
		{#if jobb.feil}
			<p data-slot="feil" role="alert">{jobb.feil}</p>
		{/if}
		{#if jobb.fase === 'venter-aar'}
			<AarValg aar={jobb.aarFunnet} onVelg={(valg) => startFullforing(valg)} onAvbryt={avbrytImport} />
		{/if}
		{#if !jobb.busy}
			<div data-slot="avslutning">
				{#if jobb.resultat}
					<p data-slot="sammendrag">
						{jobb.resultat.lagretAntall} bilder lagret i
						<a href="/prosjekt/{jobb.resultat.aar}/{encodeURIComponent(jobb.resultat.prosjekt)}"
							>{jobb.resultat.aar}/{jobb.resultat.prosjekt}</a
						>.
					</p>
				{/if}
				<Button type="button" onclick={avsluttImportJobb}>Ny import</Button>
			</div>
		{/if}
	</section>
{/if}

<style>
	.panel {
		margin-block-start: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.panel :global([data-slot='tittel']) {
		font-size: 1.2rem;
		margin: 0;
	}

	.panel :global([data-slot='fremdrift']) {
		margin-block-start: 0.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.panel :global([data-slot='fasetellere']) {
		margin: 0;
		font-size: 0.8rem;
		opacity: 0.75;
		font-variant-numeric: tabular-nums;
	}

	.panel :global([data-slot='feil']) {
		color: light-dark(#b91c1c, #f87171);
		margin: 0;
	}

	.panel :global([data-slot='avslutning']) {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.panel :global([data-slot='sammendrag']) {
		margin: 0;
	}
</style>
