<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1>Prosjekter</h1>

{#if data.projects.length === 0}
	<p>Ingen prosjekter i biblioteket ennå. <a href="/">Importer noen bilder</a>.</p>
{:else}
	<ul class="prosjektliste">
		{#each data.projects as project (project.href)}
			<li>
				<a href={project.href}>
					<span class="navn">{project.name}</span>
					<span class="ar">{project.year}</span>
					<span class="antall"
						>{project.imageCount} {project.imageCount === 1 ? 'bilde' : 'bilder'}</span
					>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.prosjektliste {
		list-style: none;
		padding: 0;
		display: grid;
		gap: 0.75rem;
	}

	.prosjektliste a {
		display: flex;
		gap: 1rem;
		align-items: baseline;
		padding: 0.75rem 1rem;
		border: 1px solid rgba(127, 127, 127, 0.35);
		border-radius: 0.5rem;
		color: inherit;
		text-decoration: none;
	}

	.prosjektliste a:hover {
		background: rgba(127, 127, 127, 0.1);
	}

	.navn {
		font-weight: 600;
	}

	.ar {
		color: rgba(127, 127, 127, 0.9);
	}

	.antall {
		margin-inline-start: auto;
		opacity: 0.7;
	}
</style>
