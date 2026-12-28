<script lang="ts">
	import { page } from '$app/state';
	import { ChartColumnIcon, CopyIcon, FilterIcon, ImageIcon, ListIcon, WandSparklesIcon } from '@lucide/svelte';
	import { APP_VERSJON } from '#lib/versjon';
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();

	const lenker = [
		{ href: '/innstillinger/statistikk', tekst: 'Statistikk', ikon: ChartColumnIcon },
		{ href: '/innstillinger/previews', tekst: 'Previews', ikon: ImageIcon },
		{ href: '/innstillinger/ekskludering', tekst: 'Ekskludering', ikon: FilterIcon },
		{ href: '/innstillinger/duplikater', tekst: 'Duplikater', ikon: CopyIcon },
		{ href: '/innstillinger/rapidraw', tekst: 'RapidRAW', ikon: WandSparklesIcon },
		{ href: '/innstillinger/jobber', tekst: 'Jobber', ikon: ListIcon }
	];
</script>

<h1>Innstillinger</h1>

<div class="innstillinger-rad">
	<nav class="sidemeny" aria-label="Innstillinger">
		{#each lenker as lenke (lenke.href)}
			<a
				href={lenke.href}
				class="lenke"
				aria-current={page.url.pathname === lenke.href ? 'page' : undefined}
			>
				<lenke.ikon class="ikon" aria-hidden="true" />
				{lenke.tekst}
			</a>
		{/each}
	</nav>

	<div class="innhold">
		{@render children()}
	</div>
</div>

<p class="versjon" title="Kjørende app-versjon (release-tag)">v{APP_VERSJON}</p>

<style>
	.innstillinger-rad {
		display: flex;
		gap: 2rem;
		align-items: flex-start;
	}

	.sidemeny {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 11rem;
		position: sticky;
		top: 4.5rem;
	}

	.lenke {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		padding: 0.55rem 0.9rem;
		border-radius: var(--ui-radius);
		color: inherit;
		text-decoration: none;
		font-weight: 500;
	}

	.lenke:hover {
		background: var(--ui-muted);
	}

	.lenke[aria-current='page'] {
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
	}

	.lenke :global(svg.ikon) {
		width: 1rem;
		height: 1rem;
	}

	.versjon {
		margin: 1.5rem 0 0;
		font-size: 0.75rem;
		opacity: 0.5;
		font-variant-numeric: tabular-nums;
	}

	.innhold {
		flex: 1;
		min-width: 0;
	}

	/* Mobil: menyen blir en horisontal rad øverst */
	@media (hover: none) and (pointer: coarse), (max-width: 50rem) {
		.innstillinger-rad {
			flex-direction: column;
			gap: 1rem;
		}

		.sidemeny {
			flex-direction: row;
			flex-wrap: wrap;
			position: static;
			min-width: 0;
		}
	}
</style>
