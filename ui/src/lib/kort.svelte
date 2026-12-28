<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ChevronDownIcon } from '@lucide/svelte';

	/**
	 * Generisk kort (ui-props data-slot-stil): statisk kort, eller
	 * sammenleggbar med `onToggle` + `aapen`. Tittel og handlinger kan
	 * være tekst eller snippet; innholdet er alltid snippet.
	 */
	let {
		tittel = '',
		handlinger,
		aapen = true,
		onToggle,
		children
	}: {
		tittel?: string | Snippet;
		handlinger?: Snippet;
		/** Bare aktuell med onToggle — sammenlegget kort starter lukket. */
		aapen?: boolean;
		onToggle?: () => void;
		children: Snippet;
	} = $props();

	const sammenleggbar = onToggle !== undefined;
</script>

<section class="kort" data-slot="kort" data-sammenleggbar={sammenleggbar || undefined}>
	<header class="hode" class:trykkbar={sammenleggbar} onclick={onToggle}>
		{#if typeof tittel === 'string'}
			<h3 class="tittel">{tittel}</h3>
		{:else if tittel}
			{@render tittel()}
		{/if}
		{#if handlinger}
			<div class="handlinger" onclick={(e) => e.stopPropagation()}>
				{@render handlinger()}
			</div>
		{/if}
		{#if sammenleggbar}
			<ChevronDownIcon
				class="chevron"
				aria-hidden="true"
				data-aapen={aapen || undefined}
				aria-label={aapen ? 'Slå sammen kortet' : 'Åpne kortet'}
			/>
		{/if}
	</header>
	{#if aapen}
		<div class="innhold">
			{@render children()}
		</div>
	{/if}
</section>

<style>
	.kort {
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		background: var(--ui-card);
		overflow: hidden;
	}

	.hode {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.6rem 0.8rem;
		min-width: 0;
	}

	.hode.trykkbar {
		cursor: pointer;
	}

	.tittel {
		margin: 0;
		font-size: 0.95rem;
		min-width: 0;
	}

	.handlinger {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		margin-inline-start: auto;
	}

	.chevron {
		width: 1rem;
		height: 1rem;
		opacity: 0.6;
		flex: none;
		transition: transform 0.15s ease;
	}

	.chevron[data-aapen] {
		transform: rotate(180deg);
	}

	.innhold {
		padding: 0.75rem 0.8rem;
		border-block-start: 1px solid var(--ui-border);
	}
</style>
