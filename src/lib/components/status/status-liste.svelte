<script lang="ts">
	import StatusIkon from './status-ikon.svelte';
	import type { FilFremdrift, FilStatus } from '#lib/client/importjobb.svelte';

	let {
		filer,
		fremdrift,
		busy,
		ariaLabel = 'Status per fil'
	}: {
		filer: string[];
		fremdrift: Record<string, FilFremdrift>;
		busy: boolean;
		ariaLabel?: string;
	} = $props();

	const STATUS_TEKST: Record<FilStatus, string> = {
		kø: '',
		opplaster: 'Laster opp',
		leser: 'Leser EXIF',
		lagret: 'Lagret',
		xmp: 'Skriver XMP',
		preview: 'Lager preview',
		ferdig: 'Ferdig',
		feilet: 'Feilet',
		'hoppet-over': 'Hoppet over'
	};
</script>

{#snippet rad(navn: string, rad?: FilFremdrift)}
	<li data-status={rad?.status ?? 'kø'}>
		<StatusIkon fremdrift={rad} {busy} />
		<span data-slot="filnavn">{navn}</span>
		<span data-slot="status" data-status={rad?.status ?? 'kø'}>
			{#if rad && rad.status !== 'kø'}
				{STATUS_TEKST[rad.status]}{rad.detalj ? ` — ${rad.detalj}` : ''}
			{/if}
		</span>
	</li>
{/snippet}

<ul class="liste" aria-label={ariaLabel}>
	{#each filer as navn (navn)}
		{@render rad(navn, fremdrift[navn])}
	{/each}
</ul>

<style>
	.liste {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.liste li {
		display: flex;
		gap: 0.5rem;
		align-items: baseline;
		padding: 0.3rem 0.5rem;
		border-radius: 0.375rem;
	}

	.liste li[data-status='feilet'],
	.liste li[data-status='hoppet-over'] {
		background: light-dark(rgba(220, 38, 38, 0.08), rgba(220, 38, 38, 0.15));
	}

	.liste li[data-status='ferdig'] {
		background: light-dark(rgba(22, 163, 74, 0.08), rgba(22, 163, 74, 0.15));
	}

	.liste :global([data-slot='filnavn']) {
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.liste :global([data-slot='status']) {
		font-size: 0.85rem;
		margin-inline-start: auto;
		text-align: end;
	}

	.liste :global([data-slot='status'][data-status='ferdig']) {
		color: light-dark(#15803d, #4ade80);
	}

	.liste :global([data-slot='status'][data-status='feilet']),
	.liste :global([data-slot='status'][data-status='hoppet-over']) {
		color: light-dark(#b91c1c, #f87171);
	}
</style>
