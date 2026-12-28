<script lang="ts">
	import { Rating, RatingItem } from '@ui-sdk/svelte/rating';
	import { StarIcon } from '@lucide/svelte';

	/**
	 * Stjernerating 0–5 for ett bilde — felles tolkning i begge appene:
	 * verdi 0 = ingen stjerner; avvis (−1) håndteres av appen selv og
	 * vises her som 0 stjerner. `onVelg` får alltid 0–5 (null → 0).
	 */
	let {
		verdi,
		onVelg,
		ariaLabel = 'Vurdering',
		deaktivert = false
	}: {
		verdi: number;
		onVelg: (verdi: number) => void;
		ariaLabel?: string;
		deaktivert?: boolean;
	} = $props();
</script>

<Rating
	value={verdi < 0 ? 0 : verdi}
	deselectable
	disabled={deaktivert}
	{ariaLabel}
	onValueChange={(ny) => onVelg(ny ?? 0)}
	getValueLabel={(v) => `${v} av 5 stjerner`}
>
	{#each [1, 2, 3, 4, 5] as _, indeks (indeks)}
		<RatingItem>
			<StarIcon aria-hidden="true" />
		</RatingItem>
	{/each}
</Rating>
