<script lang="ts">
	import { CopyIcon } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally — initieres fra load-data,
	// $effect holder seg fersk ved navigering
	let grupper = $state(data.grupper);
	$effect(() => {
		grupper = data.grupper;
	});

	const antallKopier = $derived(grupper.reduce((sum, g) => sum + g.bilder.length, 0));
</script>

<h2>Duplikater</h2>

{#if grupper.length === 0}
	<p class="tom">
		✓ Ingen duplikater i biblioteket — hvert bildeinnhold ligger bare ett sted.
		Merk: kun bilder som er hashet dekkes; «Hasher bilder»-jobben
		(<a href="/innstillinger/jobber">Innstillinger → Jobber</a>) fyller resten.
	</p>
{:else}
	<p class="oppsummering">
		{grupper.length} {grupper.length === 1 ? 'innholdsgruppe' : 'innholdsgrupper'} med
		{antallKopier} {antallKopier === 1 ? 'kopi' : 'kopier'} totalt. Oversikten peker
		videre til prosjektene — appen sletter aldri i biblioteket.
	</p>

	<ul class="grupper">
		{#each grupper as gruppe (gruppe.hash)}
			<li class="gruppe">
				<p class="gruppe-hode">
					<CopyIcon aria-hidden="true" />
					{gruppe.bilder.length} steder
					<span class="hash" title={gruppe.hash}>{gruppe.hash.slice(0, 12)}…</span>
				</p>
				<ul class="kopier">
					{#each gruppe.bilder as bilde (bilde.prosjekt + '/' + bilde.subfolder + '/' + bilde.fil)}
						<li class="kopi">
							{#if bilde.previewUrl}
								<img
									src={bilde.previewUrl}
									alt=""
									loading="lazy"
									width="120"
								/>
							{:else}
								<span class="mangler-preview">{bilde.raw ? 'RAW' : 'uten preview'}</span>
							{/if}
							<div class="kopi-info">
								<a href={`/prosjekt/${bilde.ar}/${encodeURIComponent(bilde.navn)}`}>
									{bilde.ar}/{bilde.navn}
								</a>
								<span class="sti">{bilde.subfolder}/{bilde.fil}</span>
							</div>
						</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ul>
{/if}

<style>
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}

	.tom,
	.oppsummering {
		max-width: 42rem;
		font-size: 0.9rem;
		line-height: 1.5;
	}

	.grupper {
		list-style: none;
		margin: 1rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.gruppe {
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		background: var(--ui-card);
		padding: 0.75rem;
	}

	.gruppe-hode {
		margin: 0 0 0.5rem;
		display: flex;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.85rem;
		font-weight: 600;
	}

	.gruppe-hode :global(svg) {
		width: 0.95rem;
		height: 0.95rem;
		color: light-dark(#b45309, #fbbf24);
	}

	.hash {
		margin-inline-start: auto;
		font-weight: 400;
		opacity: 0.55;
		font-family: monospace;
		font-size: 0.75rem;
	}

	.kopier {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr));
		gap: 0.6rem;
	}

	.kopi {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		padding: 0.4rem;
		min-width: 0;
	}

	.kopi img {
		width: 3.5rem;
		height: 3.5rem;
		object-fit: cover;
		border-radius: 0.375rem;
		flex: none;
	}

	.mangler-preview {
		width: 3.5rem;
		height: 3.5rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 0.375rem;
		background: var(--ui-muted);
		color: var(--ui-muted-foreground);
		font-size: 0.7rem;
		flex: none;
	}

	.kopi-info {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
		font-size: 0.8rem;
	}

	.kopi-info a {
		font-weight: 500;
		text-decoration: none;
		color: var(--ui-foreground);
	}

	.kopi-info a:hover {
		text-decoration: underline;
	}

	.sti {
		opacity: 0.7;
		overflow-wrap: anywhere;
		font-size: 0.75rem;
	}
</style>
