<script lang="ts">
	import { page } from '$app/state';
	import { LoaderCircleIcon, ChevronUpIcon, ChevronDownIcon, XIcon } from '@lucide/svelte';
	import { Progress, ProgressTrack, ProgressValue, ProgressLabel, ProgressIndicator } from '@ui-sdk/svelte/progress';
	import StatusListe from '#lib/components/status/status-liste.svelte';
	import AarValg from '#lib/components/import/aar-valg.svelte';
	import { avsluttImportJobb, hentImportJobb, startFullforing, avbrytImport } from '#lib/client/importjobb.svelte';

	const jobb = $derived(hentImportJobb());
	// Import-siden viser status i fillisten; draweren gjelder de andre sidene.
	const vis = $derived(
		!!jobb && (jobb.busy || !!jobb.resultat || !!jobb.feil) && page.url.pathname !== '/'
	);
	let minimer = $state(false);
</script>

{#if vis && jobb}
	{#snippet innhold()}
		<div class="fremdrift">
			{#if jobb.busy}
				<Progress value={jobb.ferdige} max={jobb.filer.length}>
					<ProgressLabel>Importerte filer</ProgressLabel>
					<ProgressValue />
					<ProgressTrack>
						<ProgressIndicator />
					</ProgressTrack>
				</Progress>
			{/if}
			{#if jobb.feil}
				<p class="feil" role="alert">{jobb.feil}</p>
			{/if}
		</div>

		{#if jobb.fase === 'venter-aar'}
			<AarValg
				aar={jobb.aarFunnet}
				onVelg={(valg) => startFullforing(valg)}
				onAvbryt={avbrytImport}
			/>
		{:else}
			<StatusListe filer={jobb.filer} fremdrift={jobb.fremdrift} busy={jobb.busy} ariaLabel="Importstatus per fil" />
		{/if}

		{#if !jobb.busy && jobb.resultat}
			<p class="resultat">
				{jobb.resultat.lagretAntall} bilder lagret i
				<a href="/prosjekt/{jobb.resultat.aar}/{encodeURIComponent(jobb.resultat.prosjekt)}"
					>{jobb.resultat.aar}/{jobb.resultat.prosjekt}</a
				>
			</p>
		{/if}
	{/snippet}

	<aside class="drawer" data-fase={jobb.fase} aria-label="Importstatus">
		<header class="hode">
			{#if jobb.busy}
				<LoaderCircleIcon class="spin" aria-hidden="true" />
			{/if}
			<span class="tittel">
				{#if jobb.fase === 'venter-aar'}
					Velg år-struktur
				{:else if jobb.busy}
					Importerer «{jobb.prosjektnavn}»
					{jobb.sender
						? `— laster opp fil ${jobb.aktivIndex + 1}/${jobb.filer.length}`
						: `— ${jobb.ferdige}/${jobb.filer.length}`}
					{#if jobb.aktivFil && (jobb.fase === 'fullforer' || jobb.fase === 'stager')}
						<span class="aktiv-fil">· {jobb.aktivFil}</span>
					{/if}
				{:else if jobb.feil}
					Import feilet
				{:else}
					Import ferdig
				{/if}
			</span>
			<div class="knapper">
				{#if !jobb.busy}
					<button type="button" aria-label="Lukk importstatus" onclick={avsluttImportJobb}>
						<XIcon aria-hidden="true" />
					</button>
				{/if}
				<button
					type="button"
					aria-label={minimer ? 'Vis importstatus' : 'Minimer importstatus'}
					onclick={() => (minimer = !minimer)}
				>
					{#if minimer}
						<ChevronUpIcon aria-hidden="true" />
					{:else}
						<ChevronDownIcon aria-hidden="true" />
					{/if}
				</button>
			</div>
		</header>
		{#if !minimer}
			<div class="kropp">
				{@render innhold()}
			</div>
		{/if}
	</aside>
{/if}

<style>
	.drawer {
		position: fixed;
		inset-block-end: 1rem;
		inset-inline-end: 1rem;
		z-index: 40;
		width: min(22rem, calc(100vw - 2rem));
		max-height: 70vh;
		display: flex;
		flex-direction: column;
		background: var(--ui-background);
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		box-shadow: var(--ui-shadow, 0 4px 16px rgba(0, 0, 0, 0.25));
		overflow: hidden;
	}

	.hode {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		padding: 0.5rem 0.75rem;
		border-block-end: 1px solid var(--ui-border);
		font-size: 0.85rem;
		font-weight: 600;
	}

	.hode :global(svg.spin) {
		width: 0.9rem;
		height: 0.9rem;
		animation: roter 1.2s linear infinite;
		flex: none;
	}

	.tittel {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tittel :global(.aktiv-fil) {
		font-weight: 400;
		opacity: 0.7;
	}

	.knapper {
		margin-inline-start: auto;
		display: flex;
		gap: 0.25rem;
	}

	.knapper button {
		display: inline-flex;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0.15rem;
		border-radius: 0.25rem;
	}

	.knapper button:hover {
		background: var(--ui-muted);
	}

	.knapper :global(svg) {
		width: 0.9rem;
		height: 0.9rem;
	}

	.kropp {
		padding: 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		overflow-y: auto;
	}

	.kropp :global([data-slot='status-liste']) {
		font-size: 0.8rem;
	}

	.fremdrift {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.feil {
		margin: 0;
		color: light-dark(#b91c1c, #f87171);
	}

	.resultat {
		margin: 0;
		font-size: 0.85rem;
	}
</style>
