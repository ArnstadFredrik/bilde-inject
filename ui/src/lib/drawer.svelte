<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ChevronDownIcon, ChevronUpIcon } from '@lucide/svelte';

	/**
	 * Generisk skrivebords-drawer: fast liggende i nederste høyre hjørne,
	 * fast hode (hode-rad + valgfri undertittel/rad) og rullende kropp.
	 * Import-drawerne i begge appene bygger på dette skallet — appene eier
	 * alt innhold og all logikk, pakken eier uttrykket.
	 *
	 * - `tittel` (snippet) vises i hode-raden med spin/prikke e.l. foran
	 * - `verktoy` (snippet) høyrejusteres i hode-raden (tannhjul o.l.)
	 * - `under` (snippet) er en ekstra hode-rad under tittelen (fremdrift)
	 * - `minimerbar` + `bind:minimer` gir minimer-knappen
	 */
	let {
		tittel,
		verktoy,
		under,
		minimerbar = false,
		minimer = $bindable(false),
		ariaLabel = 'Drawer',
		dataFase,
		children
	}: {
		tittel?: Snippet;
		verktoy?: Snippet;
		under?: Snippet;
		minimerbar?: boolean;
		minimer?: boolean;
		ariaLabel?: string;
		dataFase?: string;
		children: Snippet;
	} = $props();
</script>

<aside class="drawer" data-fase={dataFase} data-minimert={minimer || undefined} {ariaLabel}>
	<!-- Hodet ligger utenfor rullefeltet og står fast -->
	<header class="hode">
		<div class="hode-rad">
			<span class="tittel">
				{#if tittel}{@render tittel()}{/if}
			</span>
			{#if verktoy}
				<span class="verktoy">
					{@render verktoy()}
				</span>
			{/if}
			{#if minimerbar}
				<button
					type="button"
					class="minimer"
					aria-label={minimer ? 'Vis' : 'Minimer'}
					aria-pressed={minimer}
					title={minimer ? 'Vis' : 'Minimer'}
					onclick={() => (minimer = !minimer)}
				>
					{#if minimer}
						<ChevronUpIcon aria-hidden="true" />
					{:else}
						<ChevronDownIcon aria-hidden="true" />
					{/if}
				</button>
			{/if}
		</div>
		{#if under}
			{@render under()}
		{/if}
	</header>
	{#if !minimer}
		<div class="kropp" data-slot="drawer-kropp">
			{@render children()}
		</div>
	{/if}
</aside>

<style>
	.drawer {
		position: fixed;
		inset-block-end: 1rem;
		inset-inline-end: 1rem;
		z-index: 40;
		width: min(24rem, calc(100vw - 2rem));
		max-height: 75vh;
		display: flex;
		flex-direction: column;
		background: var(--ui-background);
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		box-shadow: var(--ui-shadow, 0 4px 16px rgba(0, 0, 0, 0.25));
		overflow: hidden;
	}

	.hode {
		position: sticky;
		inset-block-start: 0;
		flex: none;
		padding: 0.5rem 0.75rem;
		border-block-end: 1px solid var(--ui-border);
		background: var(--ui-background);
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.hode-rad {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.85rem;
		font-weight: 600;
	}

	.tittel {
		display: inline-flex;
		gap: 0.45rem;
		align-items: center;
		min-width: 0;
	}

	.verktoy {
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
		margin-inline-start: auto;
	}

	.minimer {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		border: none;
		border-radius: var(--ui-radius);
		background: none;
		color: var(--ui-muted-foreground);
		cursor: pointer;
	}

	.minimer:hover {
		background: var(--ui-muted);
		color: var(--ui-foreground);
	}

	.minimer :global(svg) {
		width: 0.95rem;
		height: 0.95rem;
	}

	.kropp {
		overflow-y: auto;
		padding: 0.6rem 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
</style>
