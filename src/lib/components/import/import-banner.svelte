<script lang="ts">
	import { LoaderCircleIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { avsluttImportJobb, hentImportJobb } from '#lib/client/importjobb.svelte';

	const jobb = $derived(hentImportJobb());
	const vis = $derived(!!jobb && (jobb.busy || !!jobb.resultat || !!jobb.feil));
</script>

{#if vis && jobb}
	<div
		class="banner"
		data-tilstand={jobb.busy ? 'paarar' : jobb.feil ? 'feilet' : 'ferdig'}
		role="status"
	>
		{#if jobb.busy}
			<LoaderCircleIcon class="spin" aria-hidden="true" />
			<span data-slot="tekst">
				Importerer «{jobb.prosjektnavn}» —
				{jobb.sender
					? `laster opp fil ${jobb.senderIndex + 1} av ${jobb.filer.length} …`
					: `${jobb.ferdige}/${jobb.filer.length}`}
			</span>
			<a href="/">Detaljer</a>
		{:else}
			{#if jobb.resultat}
				<span data-slot="tekst">
					Importen er ferdig: {jobb.resultat.lagretAntall} bilder i
					<a href="/prosjekt/{jobb.resultat.aar}/{encodeURIComponent(jobb.resultat.prosjekt)}"
						>{jobb.resultat.aar}/{jobb.resultat.prosjekt}</a
					>
				</span>
			{:else}
				<span data-slot="tekst">Importen feilet: {jobb.feil}</span>
			{/if}
			<Button type="button" aria-label="Lukk importvarsel" onclick={avsluttImportJobb}>
				Lukk
			</Button>
		{/if}
	</div>
{/if}

<style>
	.banner {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		max-width: 46rem;
		margin: 0 auto;
		padding: 0.5rem 1rem;
		border: 1px solid rgba(127, 127, 127, 0.4);
		border-radius: 0.5rem;
		font-size: 0.9rem;
	}

	.banner[data-tilstand='ferdig'] {
		border-color: light-dark(#15803d, #4ade80);
	}

	.banner[data-tilstand='feilet'] {
		border-color: light-dark(#b91c1c, #f87171);
	}

	.banner :global(svg.spin) {
		width: 1rem;
		height: 1rem;
		animation: roter 1.2s linear infinite;
	}

	@keyframes roter {
		to {
			transform: rotate(360deg);
		}
	}

	.banner :global([data-slot='button']) {
		margin-inline-start: auto;
	}
</style>
