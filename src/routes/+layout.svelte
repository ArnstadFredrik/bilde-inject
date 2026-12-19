<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import '@ui-sdk/core/web.css';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Bilde Inject</title>
</svelte:head>

<nav class="nav">
	<a href="/">Importer</a>
	<a href="/prosjekter">Prosjekter</a>
</nav>

<main>
	{@render children()}
</main>
