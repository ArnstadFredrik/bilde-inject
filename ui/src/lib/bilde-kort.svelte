<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Bildekort i galleriet: ramme-knapp (klikk → storvisning) med
	 * plassholder ved manglende preview, filnavn under rammen (skjules
	 * på touch via BildeGrid) og meta-rad for appens merker
	 * (rating/flagg/tags/duplikat — via `meta`-snippet).
	 *
	 * Avvist/valgt gir rød/grønn outline på rammen — samme signal som i
	 * begge appene. Root-elementet er en `article` med
	 * `data-slot="bilde-kort"`; appen legger Svelte-animasjoner på sin
	 * egen `<li>`-wrapper rundt kortet.
	 */
	let {
		filnavn,
		src = null,
		avvist = false,
		valgt = false,
		rotasjon = 0,
		eager = false,
		filnavnKlasse = '',
		onAapne,
		meta
	}: {
		filnavn: string;
		/** Preview-URL (webp) — null viser plassholder i rammen. */
		src?: string | null;
		avvist?: boolean;
		valgt?: boolean;
		/** Visningsrotasjon i grader (0/90/180/270) — roterer og skalerer img. */
		rotasjon?: number;
		/** De første bildene lastes først (fetchpriority high). */
		eager?: boolean;
		/** Ekstra klasse på filnavnet (f.eks. RAW-stil). */
		filnavnKlasse?: string;
		onAapne: () => void;
		meta?: Snippet;
	} = $props();
</script>

<article class="kort" data-slot="bilde-kort" data-avvist={avvist} data-valgt={valgt}>
	<button
		type="button"
		class="ramme-knapp"
		onclick={onAapne}
		aria-label={`Åpne ${filnavn} i storvisning`}
	>
		<span class="ramme">
			{#if src}
				<img
					src={src}
					alt={filnavn}
					style="transform: rotate({rotasjon}deg){rotasjon % 180 !== 0 ? ' scale(1.415)' : ''}"
					loading={eager ? 'eager' : 'lazy'}
					fetchpriority={eager ? 'high' : 'auto'}
					onerror={(hendelse) => {
						// Fant ingen embedded preview heller — vis plassholder.
						const ramme = (hendelse.currentTarget as HTMLImageElement).closest('.ramme');
						if (ramme) ramme.classList.add('uten-preview');
						(hendelse.currentTarget as HTMLImageElement).style.display = 'none';
					}}
				/>
			{:else}
				<span class="ingen-preview" aria-hidden="true">Ingen preview</span>
			{/if}
		</span>
		<span class="kort-filnavn {filnavnKlasse}">{filnavn}</span>
	</button>
	{#if meta}
		<div class="kort-meta">
			{@render meta()}
		</div>
	{/if}
</article>

<style>
	.kort {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		padding: 0.5rem;
		border: 1px solid rgba(127, 127, 127, 0.3);
		border-radius: 0.5rem;
	}

	.kort:hover {
		border-color: currentcolor;
	}

	.kort[data-avvist='true'] .ramme {
		outline: 2px solid light-dark(#b91c1c, #f87171);
	}

	.kort[data-valgt='true'] .ramme {
		outline: 2px solid light-dark(#15803d, #4ade80);
	}

	.ramme-knapp {
		display: block;
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		width: 100%;
	}

	.ramme {
		display: block;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		border-radius: 0.25rem;
		background: rgba(127, 127, 127, 0.12);
	}

	.ramme img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.ingen-preview {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		opacity: 0.6;
		font-size: 0.85rem;
	}

	/* Plassholder når embedded preview også feilet (img skjules av onerror);
	   klassen settes fra JS, derfor :global-wrapper for scoping */
	:global(.ramme.uten-preview)::after {
		content: 'Ingen preview';
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		opacity: 0.6;
		font-size: 0.85rem;
	}

	.kort-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		align-items: center;
		/* Reservert rad: kort uten stjerner får samme høyde som ratede */
		min-height: 1.35rem;
	}

	.kort-meta :global([data-slot='rating-item'] svg) {
		width: 1rem;
		height: 1rem;
	}

	.kort-meta :global([data-slot='rating']) {
		min-height: 1.35rem;
	}

	.kort-filnavn {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
	}
</style>
