<script lang="ts">
	import {
		AlertTriangleIcon,
		CircleCheckIcon,
		CircleXIcon,
		ClockIcon,
		CloudUploadIcon,
		CopyIcon,
		FileIcon,
		LoaderCircleIcon
	} from '@lucide/svelte';
	import type { FilFremdrift, FilStatus } from '#lib/client/importjobb.svelte';

	let { fremdrift, busy }: { fremdrift: FilFremdrift | undefined; busy: boolean } = $props();

	const AKTIV: ReadonlySet<FilStatus> = new Set(['opplaster', 'leser', 'lagret', 'xmp', 'preview']);
</script>

<span class="ikon" data-status={fremdrift?.status ?? 'kø'} aria-hidden="true">
	{#if !fremdrift || fremdrift.status === 'kø'}
		{#if busy}<ClockIcon />{:else}<FileIcon />{/if}
	{:else if AKTIV.has(fremdrift.status)}
		<LoaderCircleIcon class="spin" />
	{:else if fremdrift.status === 'staget'}
		<CloudUploadIcon />
	{:else if fremdrift.status === 'duplikat'}
		<CopyIcon />
	{:else if fremdrift.status === 'ferdig'}
		<CircleCheckIcon />
	{:else if fremdrift.status === 'hoppet-over'}
		<AlertTriangleIcon />
	{:else}
		<CircleXIcon />
	{/if}
</span>

<style>
	.ikon {
		display: inline-flex;
		flex: none;
	}

	.ikon :global(svg) {
		width: 1rem;
		height: 1rem;
		vertical-align: -0.125em;
	}

	.ikon :global(.spin) {
		animation: roter 1.2s linear infinite;
	}

	@keyframes roter {
		to {
			transform: rotate(360deg);
		}
	}
</style>
