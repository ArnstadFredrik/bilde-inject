<script lang="ts">
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import { SearchIcon } from '@lucide/svelte';
	import { XIcon } from '@lucide/svelte';
	import { prosjektSoek } from '#lib/client/prosjektsoek.svelte';
	import { prefetchSidecarSjekk } from '#lib/client/sidecar-prefetch';
	import { Input } from '@ui-sdk/svelte/input';
	import ArsGruppe from '#lib/components/prosjekt/ars-gruppe.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Delt tilstand: søket overlever navigasjon inn/ut av prosjekter.
	const sok = prosjektSoek;

	// Treet bygges progressivt mens bilde-indeksen går — hold pollingen i
	// gang til både tre og indeks er ferdige, så nye prosjekter animerer inn.
	$effect(() => {
		if (!data.treOppdateres && !data.indekserer) return;
		const timer = setInterval(() => void invalidateAll(), 1_500);
		return () => clearInterval(timer);
	});

	/** Fuzzy: delstreng eller tegn i rekkefølge (subsekvens), på navn eller år. */
	function subsekvens(tekst: string, sokt: string): boolean {
		let i = 0;
		for (const tegn of sokt) {
			i = tekst.indexOf(tegn, i);
			if (i === -1) return false;
			i += 1;
		}
		return true;
	}

	function matcher(name: string, year: number, sokt: string): boolean {
		if (!sokt) return true;
		const navn = name.toLowerCase();
		const aar = String(year);
		return navn.includes(sokt) || aar.includes(sokt) || subsekvens(navn, sokt) || subsekvens(aar, sokt);
	}

	const sokt = $derived(sok.tekst.trim().toLowerCase());

	const filtrert = $derived(data.projects.filter((project) => matcher(project.name, project.year, sokt)));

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

	const sokAktiv = $derived(sokt.length > 0);

	/**
	 * Retur-tilstand: når brukeren navigerer inn i et prosjekt lagres
	 * scroll-plasseringen; ved retur gjenopprettes den slik at prosjektet
	 * man kom fra står der det var. Fold-tilstand bor i ars-gruppe
	 * (sessionStorage) og gjenopprettes av komponenten selv.
	 */
	beforeNavigate((nav) => {
		sessionStorage.setItem('prosjekter-scroll', String(window.scrollY));
		sessionStorage.setItem(
			'prosjekter-tilbake',
			nav.to?.url.pathname.startsWith('/prosjekt/') ? '1' : '0'
		);
	});

	$effect(() => {
		if (sessionStorage.getItem('prosjekter-tilbake') !== '1') return;
		sessionStorage.removeItem('prosjekter-tilbake');
		// Layout-høyden er stabil (kortene har aspect-ratio), så scroll kan
		// gjenopprettes umiddelbart — rAF sikrer at foldene har rukket å åpne.
		const lagret = Number(sessionStorage.getItem('prosjekter-scroll')) || 0;
		requestAnimationFrame(() => window.scrollTo(0, lagret));
	});
</script>

<h1>Prosjekter</h1>

{#if data.treOppdateres}
	<p class="tre-oppdateres" role="status">
		Listen viser sist kjente tilstand — oppdateres i bakgrunnen …
	</p>
{/if}

<div class="sokelinje">
	<SearchIcon class="sok-ikon" aria-hidden="true" />
	<Input
		id="prosjekt-soek"
		bind:value={sok.tekst}
		placeholder="Søk i prosjekter (navn eller år)"
		aria-label="Søk i prosjekter"
	/>
	{#if sok.tekst.length > 0}
		<button
			class="tomm-soek"
			type="button"
			aria-label="Tøm søk"
			title="Tøm søk"
			onclick={() => {
				sok.tekst = '';
				document.getElementById('prosjekt-soek')?.focus();
			}}
		>
			<XIcon aria-hidden="true" />
		</button>
	{/if}
</div>

{#if data.projects.length === 0 && data.treOppdateres}
	<p class="laster-prosjekter" role="status" transition:fade={{ duration: 150 }}>
		Laster prosjekter fra biblioteket …
	</p>
{:else}
	{#if data.indekserer}
		<p class="laster-prosjekter" role="status" transition:fade={{ duration: 150 }}>
			Indekserer biblioteket — nye prosjekter vises fortløpende …
		</p>
	{/if}
	{#if data.projects.length === 0}
		<p>Ingen prosjekter i biblioteket ennå. <a href="/">Importer noen bilder</a>.</p>
	{:else if filtrert.length === 0}
		<p class="tomt" transition:fade={{ duration: 150 }}>Ingen prosjekter matcher «{sok.tekst}».</p>
	{:else}
	{#each grupper as gruppe, gruppeIndex (gruppe.aar)}
		<div class="gruppe-innpakning" in:fade={{ duration: 180 }} out:fade={{ duration: 140 }}>
			<ArsGruppe
				aar={gruppe.aar}
				antall={gruppe.prosjekter.length}
				tvungenApen={sokAktiv}
				defaultApen={gruppeIndex === 0}
			>
				{#each gruppe.prosjekter as project (project.href)}
					<a
						class="prosjektlenke"
						href={project.href}
						animate:flip={{ duration: 200 }}
						onpointerenter={() => prefetchSidecarSjekk(project.href)}
						onfocus={() => prefetchSidecarSjekk(project.href)}
					>
						<span class="navn">{project.name}</span>
						<span class="antall"
							>{project.imageCount} {project.imageCount === 1 ? 'bilde' : 'bilder'}</span
						>
					</a>
				{/each}
			</ArsGruppe>
		</div>
	{/each}
	{/if}
{/if}

<style>
	.tre-oppdateres {
		margin: 0 0 0.5rem;
		font-size: 0.8rem;
		opacity: 0.65;
	}

	.laster-prosjekter {
		margin: 2rem 0;
		font-size: 0.9rem;
		opacity: 0.75;
	}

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

	.tomm-soek {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2rem;
		height: 2rem;
		flex: none;
		border: none;
		border-radius: 0.5rem;
		background: transparent;
		color: inherit;
		cursor: pointer;
		opacity: 0.65;
	}

	.tomm-soek:hover {
		opacity: 1;
		background: color-mix(in oklab, currentColor 8%, transparent);
	}

	.tomm-soek :global(svg) {
		width: 1rem;
		height: 1rem;
	}

	.sokelinje :global([data-slot='input']) {
		padding-inline-start: 2rem;
	}

	.gruppe-innpakning {
		margin-block-end: 0.25rem;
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
