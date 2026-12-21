<script lang="ts">
	let { label, value }: { label: string; value: string | number } = $props();
</script>

<div class="kort" data-slot="stat-kort">
	<dt data-slot="label">{label}</dt>
	<dd data-slot="verdi">{value}</dd>
</div>

<style>
	.kort {
		border: 1px solid rgba(127, 127, 127, 0.35);
		border-radius: 0.5rem;
		padding: 0.6rem 0.9rem;
		/* Kortene skal kunne krympe i grid-et (minmax(0, 1fr)) */
		min-width: 0;
	}

	.kort :global([data-slot='label']),
	.kort :global([data-slot='verdi']) {
		overflow-wrap: anywhere;
	}

	.kort :global([data-slot='label']) {
		font-size: 0.8rem;
		opacity: 0.7;
	}

	.kort :global([data-slot='verdi']) {
		margin: 0.15rem 0 0;
		font-size: 1.15rem;
		font-weight: 600;
	}
</style>
