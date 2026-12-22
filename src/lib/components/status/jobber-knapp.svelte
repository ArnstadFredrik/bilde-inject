<script lang="ts">
	import { CheckCircle2Icon, LoaderCircleIcon, ListTodoIcon, XCircleIcon } from '@lucide/svelte';
	import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/svelte/popover';
	import { hentProsesser, type Prosess } from '#lib/client/prosesser.svelte';

	/**
	 * Jobb-ikon i menylinjen: samler ALLE bakgrunnsprosesser (også dem som
	 * ikke får toast fordi de ikke er aktuelle for ruten brukeren står i).
	 * Kjørende jobber først, deretter nylig fullførte/feilede.
	 */
	const prosesser = $derived(hentProsesser());
	const kjorende = $derived(prosesser.filter((p) => p.status === 'kjoerer'));
	const fullforte = $derived(prosesser.filter((p) => p.status !== 'kjoerer'));

	function statusIkon(p: Prosess) {
		if (p.status === 'kjoerer') return LoaderCircleIcon;
		return p.status === 'feil' ? XCircleIcon : CheckCircle2Icon;
	}
</script>

<div class="jobb-knapp">
	<Popover>
		<PopoverTrigger
			aria-label={kjorende.length > 0 ? `${kjorende.length} jobber kjører — vis jobber` : 'Vis jobber'}
		>
			<ListTodoIcon class="ikon" aria-hidden="true" />
			{#if kjorende.length > 0}
				<span class="merke">
					<LoaderCircleIcon class="snurr" aria-hidden="true" />
					{kjorende.length}
				</span>
			{/if}
		</PopoverTrigger>
		<PopoverContent side="bottom" align="end" class="jobb-panel">
			<h2>Bakgrunnsjobber</h2>
			{#if prosesser.length === 0}
				<p class="tom">Ingen pågående jobber.</p>
			{:else}
				<ul>
					{#each kjorende as prosess (prosess.id)}
						{@render rad(statusIkon(prosess), prosess, true)}
					{/each}
					{#each fullforte as prosess (prosess.id)}
						{@render rad(statusIkon(prosess), prosess, false)}
					{/each}
				</ul>
			{/if}
		</PopoverContent>
	</Popover>
</div>

{#snippet rad(Ikon: typeof CheckCircle2Icon, prosess: Prosess, kjoerer: boolean)}
	<li>
		<Ikon class={kjoerer ? 'ikon snurr' : 'ikon'} aria-hidden="true" />
		<span class="tekst">
			{prosess.tittel}
			{#if prosess.detalj}<small>{prosess.detalj}</small>{/if}
		</span>
	</li>
{/snippet}

<style>
	.jobb-knapp {
		display: inline-flex;
	}

	/* Trigger-knappen renderes av ui-sdk og får ikke scoped klasse —
	   styres via wrapperens data-slot-attributter. */
	.jobb-knapp :global(button) {
		position: relative;
		display: inline-flex;
		align-items: center;
		padding: 0.375rem 0.6rem;
		border: none;
		border-radius: var(--ui-radius);
		background: none;
		color: var(--ui-muted-foreground);
		cursor: pointer;
	}

	.jobb-knapp :global(button):hover,
	.jobb-knapp :global(button):focus-visible {
		color: var(--ui-foreground);
		background: var(--ui-muted);
	}

	.jobb-knapp :global(.ikon) {
		width: 1.1rem;
		height: 1.1rem;
	}

	.merke {
		position: absolute;
		inset-block-start: -0.2rem;
		inset-inline-end: -0.15rem;
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0.05rem 0.3rem;
		border-radius: 999px;
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
		font-size: 0.7rem;
		font-weight: 600;
		line-height: 1.2;
	}

	.merke :global(svg) {
		width: 0.6rem;
		height: 0.6rem;
	}

	:global(.jobb-panel) {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: min(18rem, calc(100vw - 2rem));
	}

	:global(.jobb-panel) h2 {
		margin: 0;
		font-size: 0.9rem;
	}

	:global(.jobb-panel) ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	:global(.jobb-panel) li {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
		padding: 0.3rem 0.4rem;
		border-radius: var(--ui-radius);
		font-size: 0.85rem;
		min-width: 0;
	}

	:global(.jobb-panel) li:nth-child(odd) {
		background: var(--ui-muted);
	}

	:global(.jobb-panel) .tekst {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	:global(.jobb-panel) .tekst small {
		font-size: 0.72rem;
		opacity: 0.7;
	}

	:global(.jobb-panel) :global(.ikon) {
		width: 1rem;
		height: 1rem;
		flex-shrink: 0;
		margin-block-start: 0.1rem;
	}

	:global(.jobb-panel) :global(.ikon.snurr) {
		animation: snurr 1.1s linear infinite;
	}

	.tom {
		margin: 0;
		font-size: 0.85rem;
		opacity: 0.7;
	}

	@keyframes snurr {
		to {
			transform: rotate(360deg);
		}
	}
</style>
