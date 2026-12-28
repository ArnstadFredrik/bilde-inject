<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	/**
	 * Lite inline-merke (badge) med valgfritt ikon og variantfarge:
	 * nøytral (muted), ok (grønn), feil (rød) eller advarsel (gul) —
	 * f.eks. status, flagg, avvist og duplikat i begge appene.
	 */
	let {
		variant = 'nøytral',
		ikon,
		title,
		children
	}: {
		variant?: 'nøytral' | 'ok' | 'feil' | 'advarsel';
		ikon?: Component;
		/** Verktøy-tips (f.eks. hvor duplikatet ellers finnes). */
		title?: string;
		children: Snippet;
	} = $props();
</script>

<span class="merke" data-variant={variant} title={title}>
	{#if ikon}
		<ikon class="ikon" aria-hidden="true" />
	{/if}
	{@render children()}
</span>

<style>
	.merke {
		display: inline-flex;
		gap: 0.25rem;
		align-items: center;
		font-size: 0.8rem;
		white-space: nowrap;
		color: var(--ui-muted-foreground);
	}

	.merke[data-variant='ok'] {
		color: light-dark(#15803d, #4ade80);
	}

	.merke[data-variant='feil'] {
		color: light-dark(#b91c1c, #f87171);
		font-weight: 600;
	}

	.merke[data-variant='advarsel'] {
		color: light-dark(#b45309, #fbbf24);
		font-weight: 600;
	}

	.ikon {
		width: 0.8rem;
		height: 0.8rem;
		flex: none;
	}
</style>
