<script lang="ts">
	import JobberKnapp from '#lib/components/status/jobber-knapp.svelte';
	import { page } from '$app/state';
	import { FolderOpenIcon, SettingsIcon, UploadIcon } from '@lucide/svelte';
	import {
		NavigationMenu,
		NavigationMenuItem,
		NavigationMenuLink,
		NavigationMenuList
	} from '@ui-sdk/svelte/navigation-menu';

	const lenker = [
		{ href: '/', tekst: 'Importer', ikon: UploadIcon },
		{ href: '/prosjekter', tekst: 'Prosjekter', ikon: FolderOpenIcon },
		{ href: '/innstillinger', tekst: 'Innstillinger', ikon: SettingsIcon }
	];

	function aktiv(href: string): boolean {
		const sti = page.url.pathname;
		if (href === '/') return sti === '/';
		// Prosjekt-detaljsider (/prosjekt/…) hører under «Prosjekter»
		if (href === '/prosjekter') return sti.startsWith('/prosjekt');
		return sti.startsWith(href);
	}
</script>

<div class="meny">
	<NavigationMenu aria-label="Hovedmeny">
		<NavigationMenuList>
			{#each lenker as lenke (lenke.href)}
				<NavigationMenuItem>
					<NavigationMenuLink
						href={lenke.href}
						class="lenke"
						aria-current={aktiv(lenke.href) ? 'page' : undefined}
					>
						<lenke.ikon class="ikon" aria-hidden="true" />
						{lenke.tekst}
					</NavigationMenuLink>
				</NavigationMenuItem>
			{/each}
		</NavigationMenuList>
	</NavigationMenu>
	<!-- Jobber-samler: høyrejustert innenfor menyens bredde -->
	<span class="jobber">
		<JobberKnapp />
	</span>
</div>

<style>
	.meny {
		max-width: 46rem;
		margin: 0 auto;
		display: flex;
		align-items: center;
	}

	.jobber {
		margin-inline-start: auto;
	}

	.meny :global([data-slot='navigation-menu-list']) {
		gap: 0.375rem;
	}

	.meny :global(a.lenke) {
		flex-direction: row;
		gap: 0.4rem;
		align-items: center;
		padding: 0.375rem 0.85rem;
		border-radius: var(--ui-radius);
		font-weight: 500;
		text-decoration: none;
		color: var(--ui-muted-foreground);
	}

	.meny :global(a.lenke:hover),
	.meny :global(a.lenke:is([data-highlighted], :focus-visible)) {
		color: var(--ui-foreground);
		background: var(--ui-muted);
	}

	.meny :global(a.lenke[aria-current='page']) {
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
		font-weight: 600;
	}

	.meny :global(a.lenke[aria-current='page'] .ikon) {
		color: var(--ui-primary-foreground);
	}

	.meny :global(a.lenke[aria-current='page']:hover),
	.meny :global(a.lenke[aria-current='page']:is([data-highlighted], :focus-visible)) {
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
	}

	.meny :global(.ikon) {
		width: 0.9rem;
		height: 0.9rem;
	}
</style>
