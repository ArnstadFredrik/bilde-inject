<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Galleri-grid for bildekort — felles uttrykk i begge appene:
	 * auto-fill-kolonner (13rem, 10rem på touch/små skjermer) med hard
	 * 2-kolonne-fallback, sentrert maks 72rem. Appen renderer selve
	 * kortene (BildeKort eller egne) som children.
	 */
	let { children }: { children: Snippet } = $props();
</script>

<ul class="bilde-grid">
	{@render children()}
</ul>

<style>
	.bilde-grid {
		list-style: none;
		margin-inline: auto;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr));
		gap: 1rem;
		/* Grid-et er en sentrert blokk — ikke strukket kant-til-kant */
		max-width: 72rem;
		justify-content: center;
	}

	/* Mobil/touch: større fliser (færre kolonner) og litt tettere rutenett */
	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.bilde-grid {
			grid-template-columns: repeat(auto-fill, minmax(min(10rem, 100%), 1fr));
			gap: 0.75rem;
		}

		.bilde-grid :global(.kort-filnavn) {
			display: none;
		}
	}

	@media (hover: none) and (pointer: coarse) and (max-width: 34rem) {
		.bilde-grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
