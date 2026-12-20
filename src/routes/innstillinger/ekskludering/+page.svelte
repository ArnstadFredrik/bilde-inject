<script lang="ts">
	import EkskluderEditor from '#lib/components/innstillinger/ekskluder-editor.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<EkskluderEditor globs={data.ekskluderGlobs} />
