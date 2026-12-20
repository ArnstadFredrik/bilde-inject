<script lang="ts">
	import JobbOversikt from '#lib/components/innstillinger/jobb-oversikt.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<JobbOversikt initialOversikt={data.oversikt} />
