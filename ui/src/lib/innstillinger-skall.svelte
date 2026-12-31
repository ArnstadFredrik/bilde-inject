<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	/**
	 * Innstillings-sider som punkt i menyen. `href` gir rute-lenke
	 * (web-appen); uten href velges fanen via `onVelg` (desktop-appen).
	 */
	export interface Innstillingsside {
		nokkel: string;
		tekst: string;
		ikon: Component;
		href?: string;
	}

	/**
	 * Skallet for innstillinger: tittel, sidemeny (ruter eller fane-valg),
	 * innhold og valgfri versjon-fot — felles uttrykk for web- og
	 * desktop-appen.
	 */
	let {
		sider,
		aktivNokkel,
		onVelg,
		tittel = 'Innstillinger',
		versjon = '',
		children
	}: {
		sider: Innstillingsside[];
		/** Nøkkelen til den aktive siden (styrer aria-current/utheving). */
		aktivNokkel: string;
		/** Kalles ved fane-valg i desktop-modus (sider uten href). */
		onVelg?: (nokkel: string) => void;
		tittel?: string;
		/** Valgfri versjon-tekst i foten (f.eks. app-versjon). */
		versjon?: string;
		children: Snippet;
	} = $props();
</script>

<h1>{tittel}</h1>

<div class="innstillinger-rad">
	<nav class="sidemeny" aria-label={tittel}>
		{#each sider as side (side.nokkel)}
			{#if side.href}
				<a
					href={side.href}
					class="lenke"
					aria-current={side.nokkel === aktivNokkel ? 'page' : undefined}
				>
					<side.ikon class="ikon" aria-hidden="true" />
					{side.tekst}
				</a>
			{:else}
				<button
					type="button"
					class="lenke"
					aria-current={side.nokkel === aktivNokkel ? 'page' : undefined}
					onclick={() => onVelg?.(side.nokkel)}
				>
					<side.ikon class="ikon" aria-hidden="true" />
					{side.tekst}
				</button>
			{/if}
		{/each}
		{#if versjon}
			<p class="versjon">{versjon}</p>
		{/if}
	</nav>

	<div class="innhold">
		{@render children()}
	</div>
</div>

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
		background: none;
		border: none;
		font: inherit;
		font-weight: 500;
		cursor: pointer;
		text-align: left;
		width: 100%;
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
		flex: none;
	}

	.versjon {
		opacity: 0.6;
		font-size: 0.8rem;
		margin-block-start: 0.75rem;
	}
</style>
