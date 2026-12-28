<script lang="ts">
	import { CheckCircle2Icon, LoaderCircleIcon, XCircleIcon } from '@lucide/svelte';

	/**
	 * Prosess-toast (pill): kjører (spinner), ferdig (grønn) eller
	 * feil (rød) — med tittel og valgfri detaljtekst.
	 */
	let {
		status,
		tittel,
		detalj
	}: {
		status: 'kjoerer' | 'ferdig' | 'feil';
		tittel: string;
		detalj?: string;
	} = $props();
</script>

<p class="pill" data-status={status}>
	{#if status === 'kjoerer'}
		<LoaderCircleIcon class="snurr" aria-hidden="true" />
	{:else if status === 'feil'}
		<XCircleIcon class="ikon" aria-hidden="true" />
	{:else}
		<CheckCircle2Icon class="ikon" aria-hidden="true" />
	{/if}
	<span class="tekst">
		{tittel}
		{#if detalj}<small>{detalj}</small>{/if}
	</span>
</p>

<style>
	.pill {
		display: inline-flex;
		gap: 0.45rem;
		align-items: center;
		margin: 0;
		padding: 0.3rem 0.7rem;
		border: 1px solid var(--ui-border);
		border-radius: 999px;
		background: var(--ui-background);
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
		font-size: 0.8rem;
		max-width: min(24rem, calc(100vw - 2rem));
		animation: pill-inn 0.18s ease-out;
	}

	.pill :global(svg.snurr),
	.pill :global(svg.ikon) {
		width: 0.9rem;
		height: 0.9rem;
		flex-shrink: 0;
	}

	.pill :global(svg.snurr) {
		animation: snurr 1.1s linear infinite;
	}

	.pill[data-status='ferdig'] :global(.ikon) {
		color: light-dark(#15803d, #4ade80);
	}

	.pill[data-status='feil'] :global(.ikon) {
		color: light-dark(#b91c1c, #f87171);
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

	@keyframes pill-inn {
		from {
			opacity: 0;
			transform: translateY(-0.25rem);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes snurr {
		to {
			transform: rotate(360deg);
		}
	}
</style>
