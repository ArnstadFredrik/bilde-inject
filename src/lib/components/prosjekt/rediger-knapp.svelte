<script lang="ts">
	import { ExternalLinkIcon, LoaderCircleIcon, WandSparklesIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';

	let { ar, navn }: { ar: string; navn: string } = $props();

	let aapner = $state(false);
	let feil = $state('');

	async function rediger() {
		if (aapner) return;
		aapner = true;
		feil = '';
		try {
			const response = await fetch(`/prosjekt/${ar}/${encodeURIComponent(navn)}/rediger`, {
				method: 'POST'
			});
			const resultat = (await response.json()) as {
				message?: string;
				url?: string;
				bilde?: string;
				feil?: string | null;
			};
			if (!response.ok || !resultat.url) throw new Error(resultat.message ?? 'Klarte ikke åpne RapidRAW');
			// Ny fane; hvis en fane allerede var åpen, har photo.select allerede
			// landet den på bildet (noen nettlesere fokuserer da bare fanen).
			window.open(resultat.url, '_blank', 'noopener');
		} catch (e) {
			feil = (e as Error).message;
		} finally {
			aapner = false;
		}
	}
</script>

<Button onclick={rediger} disabled={aapner} title={feil || undefined}>
	{#if aapner}
		<LoaderCircleIcon class="snurr" aria-hidden="true" />
	{:else}
		<WandSparklesIcon aria-hidden="true" />
	{/if}
	Rediger prosjekt
</Button>

{#if feil}
	<p class="feil" role="alert">{feil}</p>
{/if}

<style>
	.feil {
		color: light-dark(#b91c1c, #f87171);
		font-size: 0.8rem;
	}

	/* Ikonet renderes av lucide-komponenten — global selektor. */
	:global(.snurr) {
		animation: snurr 1.1s linear infinite;
	}

	@keyframes snurr {
		to {
			transform: rotate(360deg);
		}
	}
</style>
