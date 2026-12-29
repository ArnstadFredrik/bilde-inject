<script lang="ts">
	import { Rating, RatingItem } from '@ui-sdk/svelte/rating';
	import { StarIcon } from '@lucide/svelte';

	/**
	 * Stjernerating 0–5 for ett bilde — felles tolkning i begge appene:
	 * verdi 0 = ingen stjerner; avvis (−1) håndteres av appen selv og
	 * vises her som 0 stjerner. `onVelg` får alltid 0–5 (null → 0).
	 *
	 * VIKTIG: Rating-komponentens content rendres ÉN gang per stjerne
	 * («Its content renders once per star») — children skal derfor være
	 * ÉN RatingItem, ikke en each over fem. En each ga 5 × 5 = 25 stjerner.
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
	<RatingItem>
		<StarIcon aria-hidden="true" />
	</RatingItem>
</Rating>
