<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Fastsatt toast-stabel (topp-høyre, sentrert på mobil) — appen
	 * legger Toast-komponentene sine som children.
	 */
	let { children }: { children: Snippet } = $props();
</script>

<div class="toast-stabel" role="status" aria-live="polite">
	{@render children()}
</div>

<style>
	.toast-stabel {
		position: fixed;
		inset-block-start: 3.6rem;
		inset-inline-end: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		align-items: flex-end;
		z-index: 40;
		pointer-events: none;
	}

	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.toast-stabel {
			inset-inline: 1rem;
			align-items: center;
		}
	}
</style>
