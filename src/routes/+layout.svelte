<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import HovedMeny from '#lib/components/nav/hoved-meny.svelte';
	import ImportDrawer from '#lib/components/import/import-drawer.svelte';
	import '@ui-sdk/core/web.css';
	import '@arnstadfredrik/bilde-ui/tema.css';
	import ProsessToasts from '#lib/components/status/prosess-toasts.svelte';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Bilde Inject</title>
</svelte:head>

<header class="topp">
	<HovedMeny />
</header>

<ImportDrawer />
<ProsessToasts />

<main>
	{@render children()}
</main>

<style>
	.topp {
		position: sticky;
		top: 0;
		z-index: 10;
		padding-block: 0.5rem;
		background: var(--ui-background);
		border-block-end: 1px solid var(--ui-border);
	}
</style>
