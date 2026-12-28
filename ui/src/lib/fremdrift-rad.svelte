<script lang="ts">
	import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from '@ui-sdk/svelte/progress';

	/**
	 * Fremdrifts-linje for drawere: ui-sdk Progress med label, teller og
	 * valgfri detaljlinje under — felles uttrykk i begge appenes drawers.
	 */
	let {
		verdi,
		maks,
		tekst,
		detaljer,
		ariaLabel = 'Fremdrift'
	}: {
		verdi: number;
		maks: number;
		/** Tekst ved linjen (f.eks. «12 av 30»); valgfri. */
		tekst?: string;
		/** Valgfri detaljlinje under linjen (fase-detaljer, fart e.l.). */
		detaljer?: string;
		ariaLabel?: string;
	} = $props();
</script>

<div class="fremdrift-rad">
	<Progress {verdi} {maks} {ariaLabel}>
		{#if tekst}
			<ProgressLabel>{tekst}</ProgressLabel>
		{/if}
		<ProgressValue />
		<ProgressTrack>
			<ProgressIndicator />
		</ProgressTrack>
	</Progress>
	{#if detaljer}
		<p class="detaljer">{detaljer}</p>
	{/if}
</div>

<style>
	.fremdrift-rad {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.detaljer {
		margin: 0;
		font-size: 0.75rem;
		opacity: 0.75;
		font-variant-numeric: tabular-nums;
	}
</style>
