<script lang="ts">
	import StatusIkon from './status-ikon.svelte';
	import { STATUS_TEKST } from './status-tekst';
	import type { FilFremdrift } from '#lib/client/importjobb.svelte';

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
		{#if rad?.status === 'opplaster' && typeof rad.opplastet === 'number'}
			<span
				class="opplastingsbar"
				role="progressbar"
				aria-valuenow={rad.opplastet}
				aria-valuemin="0"
				aria-valuemax="100"
				aria-label={`Laster opp ${navn}`}
			>
				<span class="fyll" style="width: {rad.opplastet}%"></span>
			</span>
			<span class="prosent">{rad.opplastet} %</span>
		{/if}
	</li>
{/snippet}

<ul class="liste" data-slot="status-liste" aria-label={ariaLabel}>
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
		flex-wrap: wrap;
	}

	.liste li[data-status='opplaster'] {
		align-items: center;
	}

	.opplastingsbar {
		flex: 1 1 100%;
		height: 0.3rem;
		border-radius: 999px;
		background: var(--ui-muted);
		overflow: hidden;
		display: block;
	}

	.opplastingsbar .fyll {
		display: block;
		height: 100%;
		background: var(--ui-primary);
		transition: width 0.2s ease;
	}

	.prosent {
		font-size: 0.75rem;
		opacity: 0.7;
		margin-inline-start: auto;
		font-variant-numeric: tabular-nums;
	}

	.liste li[data-status='feilet'],
	.liste li[data-status='hoppet-over'] {
		background: light-dark(rgba(220, 38, 38, 0.08), rgba(220, 38, 38, 0.15));
	}

	/* Opplasting fullført: grønn prikk-følelse, men roligere enn «ferdig». */
	.liste li[data-status='staget'] {
		background: light-dark(rgba(22, 163, 74, 0.05), rgba(22, 163, 74, 0.1));
	}

	/* Duplikat: gult varsel — bildet finnes i biblioteket fra før og er IKKE
	   lastet opp. Ikke en feil. */
	.liste li[data-status='duplikat'] {
		background: light-dark(rgba(217, 119, 6, 0.08), rgba(217, 119, 6, 0.14));
	}

	.liste li[data-status='duplikat'] :global(.ikon) {
		color: light-dark(#b45309, #fbbf24);
	}

	.liste :global([data-slot='status'][data-status='duplikat']) {
		color: light-dark(#b45309, #fbbf24);
	}

	.liste li[data-status='ferdig'] {
		background: light-dark(rgba(22, 163, 74, 0.08), rgba(22, 163, 74, 0.15));
	}

	.liste li[data-status='staget'] :global(.ikon),
	.liste li[data-status='ferdig'] :global(.ikon) {
		color: light-dark(#15803d, #4ade80);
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

	.liste :global([data-slot='status'][data-status='staget']),
	.liste :global([data-slot='status'][data-status='ferdig']) {
		color: light-dark(#15803d, #4ade80);
	}

	.liste :global([data-slot='status'][data-status='feilet']),
	.liste :global([data-slot='status'][data-status='hoppet-over']) {
		color: light-dark(#b91c1c, #f87171);
	}
</style>
