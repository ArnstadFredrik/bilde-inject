<script lang="ts">
	export interface Brotebit {
		tekst: string;
		/** Rute-lenke (web) eller fane-valg (desktop) — utelat for aktiv bit. */
		href?: string;
		onVelg?: () => void;
		/** Siste biten er normalt aktiv (uthevet, aria-current). */
		aktiv?: boolean;
	}

	/** Sti-navigasjon («Prosjekter / 2026 / Høsttur»), felles for begge appene. */
	let { sti, ariaLabel = 'Sti' }: { sti: Brotebit[]; ariaLabel?: string } = $props();
</script>

<nav class="breadcrumb" aria-label={ariaLabel}>
	{#each sti as bit, indeks (indeks)}
		{#if indeks > 0}
			<span class="skille" aria-hidden="true">/</span>
		{/if}
		{#if bit.aktiv || (indeks === sti.length - 1 && !bit.href && !bit.onVelg)}
			<span class="bit aktiv" aria-current="page">{bit.tekst}</span>
		{:else if bit.href}
			<a class="bit" href={bit.href}>{bit.tekst}</a>
		{:else if bit.onVelg}
			<button type="button" class="bit" onclick={bit.onVelg}>{bit.tekst}</button>
		{:else}
			<span class="bit">{bit.tekst}</span>
		{/if}
	{/each}
</nav>

<style>
	.breadcrumb {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.85rem;
	}

	.skille {
		opacity: 0.4;
	}

	.bit {
		color: var(--ui-muted-foreground);
		text-decoration: none;
		border: none;
		background: none;
		padding: 0;
		font: inherit;
		cursor: pointer;
	}

	a.bit:hover,
	button.bit:hover {
		color: var(--ui-foreground);
		text-decoration: underline;
	}

	.bit.aktiv {
		color: var(--ui-foreground);
		font-weight: 600;
		cursor: default;
	}
</style>
