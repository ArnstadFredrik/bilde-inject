<script lang="ts">
	import { LoaderCircleIcon } from '@lucide/svelte';
	import ProsjektVisning from '#lib/components/prosjekt/prosjekt-visning.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

{#await data.prosjekt}
	<div class="laster" role="status">
		<LoaderCircleIcon class="spin" aria-hidden="true" />
		<span>Laster prosjektet …</span>
	</div>
{:then prosjekt}
	{#if prosjekt.ok}
		<ProsjektVisning
			ar={data.year}
			navn={data.name}
			beskrivelse={data.beskrivelse}
			images={prosjekt.images}
			prosjektTagger={prosjekt.prosjektTagger}
		/>
	{:else}
		<p class="feil">{prosjekt.feil}</p>
		<a href="/prosjekter">Tilbake til prosjektene</a>
	{/if}
{/await}

<style>
	.laster {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		padding: 2rem 0;
		opacity: 0.75;
	}

	.laster :global(svg.spin) {
		width: 1.1rem;
		height: 1.1rem;
		animation: roter 1.2s linear infinite;
	}

	@keyframes roter {
		to {
			transform: rotate(360deg);
		}
	}

	.feil {
		color: light-dark(#b91c1c, #f87171);
	}
</style>
