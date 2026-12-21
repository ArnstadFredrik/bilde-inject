<script lang="ts">
	import { LoaderCircleIcon, RefreshCwIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';

	let { ar, navn }: { ar: string; navn: string } = $props();

	let jobber = $state(false);
	let melding = $state('');
	let feilet = $state(false);
	let meldingTimer: ReturnType<typeof setTimeout> | null = null;

	const baseUrl = $derived(`/prosjekt/${ar}/${encodeURIComponent(navn)}`);

	async function synk() {
		if (jobber) return;
		jobber = true;
		melding = '';
		feilet = false;
		try {
			const response = await fetch(`${baseUrl}/meta/sync`, { method: 'POST' });
			const data = (await response.json().catch(() => null)) as { message?: string } | null;
			if (!response.ok) {
				throw new Error(data?.message ?? `Synk feilet (${response.status})`);
			}
			melding = 'Synk av sidecarer (xmp + rrdata) kjører i bakgrunnen.';
			if (meldingTimer) clearTimeout(meldingTimer);
			meldingTimer = setTimeout(() => (melding = ''), 8_000);
		} catch (e) {
			melding = (e as Error).message;
			feilet = true;
		} finally {
			jobber = false;
		}
	}
</script>

<span class="synk">
	<Button
		class="utloser"
		aria-label="Synkroniser rating, flagg og tags fra databasen til XMP- og rrdata-sidecarer"
		title="Synk sidecarer (xmp + rrdata)"
		onclick={() => void synk()}
	>
		{#if jobber}
			<LoaderCircleIcon class="spin" aria-hidden="true" />
		{:else}
			<RefreshCwIcon aria-hidden="true" />
		{/if}
	</Button>
	{#if melding}<span class={feilet ? 'status feilet' : 'status'} role="status">{melding}</span>{/if}
</span>

<style>
	.synk {
		display: inline-flex;
		gap: 0.5rem;
		align-items: center;
	}

	/* class havner på Buttonens rot via rest-props, derfor :global */
	:global(button.utloser) {
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
	}

	:global(button.utloser svg) {
		width: 1.1rem;
		height: 1.1rem;
	}

	.status {
		font-size: 0.8rem;
		opacity: 0.75;
	}

	.status.feilet {
		color: light-dark(#b91c1c, #f87171);
		opacity: 1;
	}

	:global(svg.spin) {
		width: 0.85rem;
		height: 0.85rem;
		animation: roter 1.2s linear infinite;
	}
</style>
