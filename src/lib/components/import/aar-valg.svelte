<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Input } from '@ui-sdk/svelte/input';
	import type { AarModus } from '#lib/client/importjobb.svelte';

	let {
		aar,
		onVelg,
		onAvbryt
	}: {
		aar: number[];
		onVelg: (valg: { modus: AarModus; aar?: number }) => void;
		onAvbryt: () => void;
	} = $props();

	// aar er prop: synkroniser valgt år hvis komponenten gjenbrukes med nye år
	// svelte-ignore state_referenced_locally
	let valgtAar = $state<number>(aar[0]);
	$effect(() => {
		valgtAar = aar[0];
	});
	let egetAar = $state('');
</script>

<div class="aarvalg" data-slot="aar-valg">
	<p data-slot="leder">
		Bildene spenner over {aar.length} år ({aar.join(', ')}). Hvordan skal de struktureres?
	</p>
	<div class="valg" role="group" aria-label="År-struktur">
		<Button onclick={() => onVelg({ modus: 'exif' })}>Én prosjektmappe per år (etter EXIF)</Button>
		<div class="rad">
			<select bind:value={valgtAar} aria-label="Velg år fra EXIF-data">
				{#each aar as a (a)}
					<option value={a}>{a}</option>
				{/each}
			</select>
			<Button onclick={() => onVelg({ modus: 'fast', aar: valgtAar })}>Samle i dette året</Button>
		</div>
		<div class="rad">
			<Input
				type="number"
				min="1900"
				max="3000"
				bind:value={egetAar}
				placeholder="Eget år, f.eks. 2026"
				aria-label="Eget år"
			/>
			<Button
				disabled={!egetAar || Number(egetAar) < 1900}
				onclick={() => Number(egetAar) >= 1900 && onVelg({ modus: 'fast', aar: Number(egetAar) })}
			>
				Bruk eget år
			</Button>
		</div>
	</div>
	<button type="button" class="avbryt" onclick={onAvbryt}>Avbryt importen</button>
</div>

<style>
	.aarvalg {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
	}

	.aarvalg :global([data-slot='leder']) {
		margin: 0;
		font-weight: 600;
	}

	.valg {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.rad {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.rad :global(select),
	.rad :global(input) {
		flex: 1;
		min-width: 0;
	}

	.avbryt {
		align-self: flex-start;
		background: none;
		border: none;
		color: var(--ui-muted-foreground);
		text-decoration: underline;
		cursor: pointer;
		padding: 0;
		font: inherit;
		font-size: 0.85rem;
	}
</style>
