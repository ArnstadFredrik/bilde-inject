<script lang="ts">
	import { XIcon } from '@lucide/svelte';
	import { Input } from '@ui-sdk/svelte/input';

	let {
		tags,
		onAdd,
		onRemove,
		label = 'Tags'
	}: {
		tags: string[];
		onAdd: (tag: string) => void;
		onRemove: (tag: string) => void;
		label?: string;
	} = $props();

	let utkast = $state('');

	function leggTil(event: SubmitEvent) {
		event.preventDefault();
		const tag = utkast.trim();
		if (!tag || tags.includes(tag)) return;
		utkast = '';
		onAdd(tag);
	}
</script>

<div class="editor" role="group" aria-label={label}>
	<ul class="chips">
		{#each tags as tag (tag)}
			<li class="chip" data-slot="tag-chip">
				{tag}
				<button
					type="button"
					class="fjern"
					aria-label={`Fjern taggen ${tag}`}
					onclick={() => onRemove(tag)}
				>
					<XIcon aria-hidden="true" />
				</button>
			</li>
		{/each}
	</ul>
	<form class="skjema" onsubmit={leggTil}>
		<Input bind:value={utkast} placeholder="Ny tag, Enter for å legge til" aria-label={`Ny ${label.toLowerCase()}`} />
	</form>
</div>

<style>
	.editor {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.chips {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.chip {
		display: inline-flex;
		gap: 0.25rem;
		align-items: center;
		padding: 0.125rem 0.5rem;
		border: 1px solid rgba(127, 127, 127, 0.5);
		border-radius: 999px;
		font-size: 0.8rem;
		background: transparent;
		color: inherit;
	}

	.fjern {
		display: inline-flex;
		background: none;
		border: none;
		padding: 0;
		color: inherit;
		cursor: pointer;
	}

	.fjern :global(svg) {
		width: 0.85rem;
		height: 0.85rem;
	}
</style>
