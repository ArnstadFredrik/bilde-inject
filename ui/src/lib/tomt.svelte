<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Tom-tilstand: dempet melding når en liste/grid er tom
	 * («Ingen bilder ennå», «Ingen treff» …). `rolle='status'` gjør
	 * meldingen lesbar for skjermlesere når innholdet oppdateres.
	 */
	let {
		rolle = null,
		children
	}: {
		rolle?: 'status' | null;
		children: Snippet;
	} = $props();
</script>

<p class="tomt" role={rolle}>
	{@render children()}
</p>

<style>
	.tomt {
		opacity: 0.7;
		color: var(--ui-muted-foreground, currentcolor);
		font-size: 0.9rem;
	}
</style>
