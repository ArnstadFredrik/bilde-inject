<script lang="ts">
	import BibliotekStatistikk from '#lib/components/innstillinger/bibliotek-statistikk.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<BibliotekStatistikk initialStats={data.stats} initialTid={data.statsTid} />
