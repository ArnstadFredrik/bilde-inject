<script lang="ts">
	import { ChevronDownIcon } from '@lucide/svelte';
	import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/svelte/collapsible';
	import type { Snippet } from 'svelte';

	let {
		aar,
		antall,
		apen = false,
		children
	}: {
		aar: number;
		antall: number;
		apen?: boolean;
		children: Snippet;
	} = $props();
</script>

<div class="gruppe">
	<Collapsible defaultOpen={apen}>
		<CollapsibleTrigger class="tigger">
			<span class="aar">{aar}</span>
			<span class="antall">{antall} {antall === 1 ? 'prosjekt' : 'prosjekter'}</span>
			<ChevronDownIcon class="chevron" aria-hidden="true" />
		</CollapsibleTrigger>
		<CollapsiblePanel>
			<div class="liste">
				{@render children()}
			</div>
		</CollapsiblePanel>
	</Collapsible>
</div>

<style>
	.gruppe :global(button.tigger) {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		width: 100%;
		padding: 0.5rem 0.25rem;
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 600;
		cursor: pointer;
		text-align: left;
	}

	.gruppe :global(button.tigger:hover) {
		background: var(--ui-muted);
		border-radius: var(--ui-radius);
	}

	.gruppe :global(button.tigger svg.chevron) {
		width: 1rem;
		height: 1rem;
		margin-inline-start: auto;
		transition: transform 0.15s ease;
	}

	.gruppe :global(button.tigger[aria-expanded='true'] svg.chevron) {
		transform: rotate(180deg);
	}

	.gruppe :global(.antall) {
		font-weight: 400;
		font-size: 0.85rem;
		opacity: 0.7;
	}

	.liste {
		display: grid;
		gap: 0.75rem;
		padding-block: 0.25rem 0.75rem;
	}
</style>
