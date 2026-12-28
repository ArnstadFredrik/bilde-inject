<script lang="ts">
	import { CheckCircle2Icon, ListTodoIcon, LoaderCircleIcon, XCircleIcon } from '@lucide/svelte';
	import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/svelte/popover';

	export interface JobbMenyRad {
		id: string;
		tittel: string;
		detalj?: string;
		status: 'kjoerer' | 'ferdig' | 'feil';
	}

	/**
	 * Jobb-meny i menylinjen: ikon med antall kjørende (spinner-merke),
	 * popover med alle bakgrunnsjobbene — kjørende først. Appen eier
	 * dataene og leverer ferdig mappede rader.
	 */
	let {
		jobber,
		tittel = 'Bakgrunnsjobber',
		tomTekst = 'Ingen pågående jobber.'
	}: {
		jobber: JobbMenyRad[];
		tittel?: string;
		tomTekst?: string;
	} = $props();

	const kjorende = $derived(jobber.filter((j) => j.status === 'kjoerer'));
	const fullforte = $derived(jobber.filter((j) => j.status !== 'kjoerer'));
</script>

<div class="jobb-meny">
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
			<h2>{tittel}</h2>
			{#if jobber.length === 0}
				<p class="tom">{tomTekst}</p>
			{:else}
				<ul>
					{#each kjorende as jobb (jobb.id)}
						{@render rad(jobb, true)}
					{/each}
					{#each fullforte as jobb (jobb.id)}
						{@render rad(jobb, false)}
					{/each}
				</ul>
			{/if}
		</PopoverContent>
	</Popover>
</div>

{#snippet rad(jobb: JobbMenyRad, kjoerer: boolean)}
	<li>
		{#if kjoerer}
			<LoaderCircleIcon class="ikon snurr" aria-hidden="true" />
		{:else if jobb.status === 'feil'}
			<XCircleIcon class="ikon" aria-hidden="true" />
		{:else}
			<CheckCircle2Icon class="ikon" aria-hidden="true" />
		{/if}
		<span class="tekst">
			{jobb.tittel}
			{#if jobb.detalj}<small>{jobb.detalj}</small>{/if}
		</span>
	</li>
{/snippet}

<style>
	.jobb-meny {
		display: inline-flex;
	}

	/* Trigger-knappen renderes av ui-sdk og får ikke scoped klasse —
	   styres via wrapperens global-selektorer. */
	.jobb-meny :global(button) {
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

	.jobb-meny :global(button):hover,
	.jobb-meny :global(button):focus-visible {
		color: var(--ui-foreground);
		background: var(--ui-muted);
	}

	.jobb-meny :global(.ikon) {
		width: 1.1rem;
		height: 1.1rem;
	}

	.jobb-meny :global(.snurr) {
		animation: jobb-snurr 1.1s linear infinite;
	}

	.jobb-meny :global(.merke) {
		position: absolute;
		inset-block-start: -0.15rem;
		inset-inline-end: -0.15rem;
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0 0.3rem;
		border-radius: 999px;
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
		font-size: 0.65rem;
		font-weight: 700;
		line-height: 1.35;
	}

	.jobb-meny :global(.merke .snurr) {
		width: 0.6rem;
		height: 0.6rem;
	}

	.jobb-meny :global(.jobb-panel) {
		padding: 0.75rem;
		width: min(22rem, calc(100vw - 2rem));
	}

	.jobb-meny :global(.jobb-panel h2) {
		margin: 0 0 0.4rem;
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--ui-muted-foreground);
	}

	.jobb-meny :global(.jobb-panel ul) {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.jobb-meny :global(.jobb-panel li) {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
		padding: 0.3rem 0.4rem;
		border-radius: var(--ui-radius);
		font-size: 0.85rem;
		min-width: 0;
	}

	.jobb-meny :global(.jobb-panel li:nth-child(odd)) {
		background: var(--ui-muted);
	}

	.jobb-meny :global(.jobb-panel .ikon) {
		width: 0.9rem;
		height: 0.9rem;
		margin-block-start: 0.15rem;
		flex: none;
	}

	.tom {
		color: var(--ui-muted-foreground);
		font-size: 0.85rem;
	}

	.tekst {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}

	.tekst small {
		font-size: 0.72rem;
		opacity: 0.7;
	}

	@keyframes jobb-snurr {
		to {
			transform: rotate(360deg);
		}
	}
</style>
