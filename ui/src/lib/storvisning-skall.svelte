<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Skall for storvisning (lightbox): bilde til venstre (78vh,
	 * roterbart, fast mål for målt passeringsstørrelse) og meta-panel
	 * til høyre (18rem) — felles uttrykk for begge appene. Appen eier
	 * Dialog-en og fyller panelet via `panel`-snippet.
	 */
	let {
		src = null,
		alt,
		rotasjon = 0,
		bredde = null,
		hoyde = null,
		bilde = $bindable(null),
		onLastet,
		panel
	}: {
		src?: string | null;
		alt: string;
		rotasjon?: number;
		/** Målt bredde i px (null = auto). */
		bredde?: number | null;
		/** Målt høyde i px (null = auto). */
		hoyde?: number | null;
		/** Img-elementet — bindes i appen for egen måling/rotasjon. */
		bilde?: HTMLImageElement | null;
		/** Kalles når bildet har lastet (f.eks. for størrelsesmåling). */
		onLastet?: () => void;
		panel: Snippet;
	} = $props();
</script>

<div class="storvisning-rad">
	<div class="stor-bilde">
		{#if src}
			<img
				bind:this={bilde}
				src={src}
				{alt}
				onload={onLastet}
				style="transform: rotate({rotasjon}deg); width: {bredde ? `${bredde}px` : 'auto'}; height: {hoyde
					? `${hoyde}px`
					: 'auto'};"
			/>
		{:else}
			<span class="ingen-preview">Ingen preview for {alt}</span>
		{/if}
	</div>
	<div class="stor-panel">
		{@render panel()}
	</div>
</div>

<style>
	.storvisning-rad {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18rem;
		gap: 1.25rem;
		min-height: 0;
	}

	.stor-bilde {
		display: grid;
		place-items: center;
		/* Eksplisitt høyde: roterte bilder (90/270) får da et stabilt mål å
		   tilpasses — ellers vokser boksen med bildet og målingen blir 0. */
		height: 78vh;
		background: rgba(127, 127, 127, 0.08);
		border-radius: 0.5rem;
		overflow: hidden;
	}

	.stor-bilde img {
		max-width: 100%;
		max-height: 78vh;
		object-fit: contain;
	}

	.ingen-preview {
		opacity: 0.6;
		font-size: 0.9rem;
	}

	.stor-panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}

	.stor-panel :global(.stor-tittel) {
		font-size: 1.1rem;
		overflow-wrap: anywhere;
	}

	/* Felt-rader i panelet (Vurdering / Avvis / Tags / Rotasjon) */
	.stor-panel :global(.felt) {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	/* Rating i panelet: nøyaktig 5 stjerner i normal størrelse — RatingItem
	   skal ikke strekke seg over panelbredden (fuvi-gap uten begrensning ga
	   "enorme" stjerner i storvisningen). */
	.stor-panel :global([data-slot='rating']) {
		display: inline-flex;
		gap: 0.15rem;
		width: fit-content;
	}

	.stor-panel :global([data-slot='rating'] [data-slot='rating-item'] svg) {
		width: 1.25rem;
		height: 1.25rem;
		flex: none;
	}

	.stor-panel :global(.felt-leder) {
		font-weight: 600;
	}

	.stor-panel :global(.snarvei-hint) {
		font-size: 0.78rem;
	}

	.stor-panel :global(.stor-knapper) {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-block-start: auto;
	}

	/* Mobil/touch: storvisningen stables (bilde over, panel under) */
	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.storvisning-rad {
			grid-template-columns: 1fr;
			gap: 0.5rem;
		}

		.stor-bilde {
			height: auto;
		}

		.stor-bilde img {
			max-height: 52vh;
		}

		.stor-panel {
			gap: 0.6rem;
		}

		.stor-panel :global(.stor-knapper button) {
			height: 2.25rem;
			padding-inline: 0.6rem;
			font-size: 0.85rem;
		}

		.stor-panel :global(.stor-knapper button svg) {
			width: 0.9rem;
			height: 0.9rem;
		}

		.stor-panel :global(.stor-knapper [data-slot='dialog-close']) {
			margin-inline-start: auto;
		}
	}

	@media (max-width: 50rem) {
		.storvisning-rad {
			grid-template-columns: 1fr;
		}

		.stor-bilde img {
			max-height: 55vh;
		}
	}
</style>
