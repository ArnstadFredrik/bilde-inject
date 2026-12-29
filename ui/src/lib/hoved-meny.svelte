<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import {
		NavigationMenu,
		NavigationMenuItem,
		NavigationMenuLink,
		NavigationMenuList
	} from '@ui-sdk/svelte/navigation-menu';

	/**
	 * Generisk toppmeny, delt av web-app (ruter) og desktop-app (faner):
	 * appen bestemmer punkter, aktiv-logikk og hva som skjer ved valg —
	 * uttrykket er felles.
	 *
	 * - `href`-punkt → ren lenke (SvelteKit-ruter)
	 * - uten href → `onVelg(nokkel)` kalles (faner i Tauri-appen)
	 * - `hoyre`-snippet → appens eget høyre-område (f.eks. jobb-ikon)
	 */
	export interface MenyPunkt {
		nokkel: string;
		tekst: string;
		ikon: Component;
		/** Sett for rute-basert navigasjon; utelat for fane-valg. */
		href?: string;
	}

	let {
		punkter,
		erAktiv,
		onVelg,
		hoyre
	}: {
		punkter: MenyPunkt[];
		erAktiv: (nokkel: string) => boolean;
		onVelg?: (nokkel: string) => void;
		hoyre?: Snippet;
	} = $props();
</script>

<div class="meny">
	<NavigationMenu aria-label="Hovedmeny">
		<NavigationMenuList>
			{#each punkter as punkt (punkt.nokkel)}
				<NavigationMenuItem>
					<NavigationMenuLink
						href={punkt.href ?? '#'}
						class="lenke"
						aria-current={erAktiv(punkt.nokkel) ? 'page' : undefined}
						onclick={(hendelse) => {
							if (!punkt.href) {
								hendelse.preventDefault();
								onVelg?.(punkt.nokkel);
							}
						}}
					>
						<punkt.ikon class="ikon" aria-hidden="true" />
						{punkt.tekst}
					</NavigationMenuLink>
				</NavigationMenuItem>
			{/each}
		</NavigationMenuList>
	</NavigationMenu>
	{#if hoyre}
		<span class="hoyre">
			{@render hoyre()}
		</span>
	{/if}
</div>

<style>
	.meny {
		max-width: 46rem;
		margin: 0 auto;
		display: flex;
		align-items: center;
	}

	.hoyre {
		margin-inline-start: auto;
		display: flex;
		gap: 0.5rem;
		align-items: center;
		min-width: 0;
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
