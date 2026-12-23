<script lang="ts">
	import ProsjektVisning from '#lib/components/prosjekt/prosjekt-visning.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Shell-et (tittel, panel, filter, lasteindikator) rendres umiddelbart;
	// bildene strømmes fortløpende inn fra /bilder med inngangs-animasjon.
</script>

<ProsjektVisning
	ar={data.year}
	navn={data.name}
	beskrivelse={data.beskrivelse}
	prosjektTagger={data.prosjektTagger}
	rapidrawKlar={data.rapidrawKlar}
/>
