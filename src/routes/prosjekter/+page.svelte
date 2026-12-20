<script lang="ts">
	import { SearchIcon } from '@lucide/svelte';
	import { Input } from '@ui-sdk/svelte/input';
	import ArsGruppe from '#lib/components/prosjekt/ars-gruppe.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let sok = $state('');

	const filtrert = $derived(
		data.projects.filter((project) => {
			const sokt = sok.trim().toLowerCase();
			if (!sokt) return true;
			return project.name.toLowerCase().includes(sokt) || String(project.year).includes(sokt);
		})
	);

	// Grupper per år i data-rekkefølge (årene er allerede sortert nyeste først)
	const grupper = $derived.by(() => {
		const map = new Map<number, typeof filtrert>();
		for (const project of filtrert) {
			const liste = map.get(project.year) ?? [];
			liste.push(project);
			map.set(project.year, liste);
		}
		return [...map.entries()].map(([aar, prosjekter]) => ({ aar, prosjekter }));
	});
</script>

<h1>Prosjekter</h1>

<div class="sokelinje">
	<SearchIcon class="sok-ikon" aria-hidden="true" />
	<Input
		bind:value={sok}
		placeholder="Søk i prosjekter (navn eller år)"
		aria-label="Søk i prosjekter"
	/>
</div>

{#if data.projects.length === 0}
	<p>Ingen prosjekter i biblioteket ennå. <a href="/">Importer noen bilder</a>.</p>
{:else if filtrert.length === 0}
	<p class="tomt">Ingen prosjekter matcher «{sok}».</p>
{:else}
	{#each grupper as gruppe (gruppe.aar)}
		<ArsGruppe aar={gruppe.aar} antall={gruppe.prosjekter.length} apen={sok.trim().length > 0}>
			{#each gruppe.prosjekter as project (project.href)}
				<a class="prosjektlenke" href={project.href}>
					<span class="navn">{project.name}</span>
					<span class="antall"
						>{project.imageCount} {project.imageCount === 1 ? 'bilde' : 'bilder'}</span
					>
				</a>
			{/each}
		</ArsGruppe>
	{/each}
{/if}

<style>
	.sokelinje {
		position: relative;
		display: flex;
		align-items: center;
		margin-block-end: 1.25rem;
		/* Søkefeltet trenger ikke hele bredden (shadcn-toolbar-konvensjonen) */
		max-width: 28rem;
	}

	.sokelinje :global(.sok-ikon) {
		position: absolute;
		inset-inline-start: 0.6rem;
		width: 0.9rem;
		height: 0.9rem;
		opacity: 0.6;
		pointer-events: none;
	}

	.sokelinje :global([data-slot='input']) {
		padding-inline-start: 2rem;
	}

	.prosjektlenke {
		display: flex;
		gap: 1rem;
		align-items: baseline;
		padding: 0.75rem 1rem;
		border: 1px solid rgba(127, 127, 127, 0.35);
		border-radius: var(--ui-radius);
		color: inherit;
		text-decoration: none;
	}

	.prosjektlenke:hover {
		background: var(--ui-muted);
	}

	.navn {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.antall {
		margin-inline-start: auto;
		opacity: 0.7;
	}

	.tomt {
		opacity: 0.7;
	}
</style>
