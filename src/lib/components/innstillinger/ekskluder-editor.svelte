<script lang="ts">
	/**
	 * Redigering av ekskluderingsglobsene — lagres i SQLite via
	 * /innstillinger/api og påvirker skanning, vedlikehold og statistikk.
	 */
	let { globs: initialGlobs }: { globs: string[] } = $props();

	// svelte-ignore state_referenced_locally
	let globs = $state<string[]>([...initialGlobs]);
	let nyGlob = $state('');
	let endret = $state('');
	let lagrer = $state(false);

	async function lagre(liste: string[]) {
		if (lagrer) return;
		lagrer = true;
		try {
			const response = await fetch('/innstillinger/api', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ekskluderGlobs: liste })
			});
			const data = (await response.json().catch(() => null)) as
				| { message?: string; ekskluderGlobs?: string[] }
				| null;
			if (!response.ok) {
				endret = data?.message ?? 'Lagring feilet';
				return;
			}
			globs = data?.ekskluderGlobs ?? liste;
			endret = 'Ekskluderingslisten er lagret — gjelder fra neste skanning.';
		} finally {
			lagrer = false;
		}
	}

	function leggTilGlob() {
		const g = nyGlob.trim();
		if (!g || globs.includes(g)) return;
		void lagre([...globs, g]);
		nyGlob = '';
	}

	function fjernGlob(index: number) {
		void lagre(globs.filter((_, i) => i !== index));
	}
</script>

<p>
	Mønstre (glob, <code>*</code> = vilkårlig) for mapper og filer som skal holdes utenfor appen —
	f.eks. ferdig redigerte eksporter. Gjelder alle undermapper i hvert prosjekt.
</p>

<ul class="ekskluder-liste">
	{#each globs as glob, i (glob)}
		<li>
			<code>{glob}</code>
			<button type="button" aria-label={`Fjern ${glob}`} onclick={() => fjernGlob(i)}>×</button>
		</li>
	{/each}
</ul>

<div class="ekskluder-rad">
	<input
		type="text"
		bind:value={nyGlob}
		placeholder="f.eks. ekspor* eller utkast"
		aria-label="Nytt ekskluderingsmønster"
	/>
	<button type="button" onclick={leggTilGlob} disabled={lagrer || !nyGlob.trim()}>Legg til</button>
</div>

{#if endret}
	<p class="status" role="status">{endret}</p>
{/if}

<style>
	.ekskluder-liste {
		list-style: none;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.ekskluder-liste li {
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
		border: 1px solid rgba(127, 127, 127, 0.4);
		border-radius: 999px;
		padding: 0.2rem 0.6rem;
	}

	.ekskluder-liste button {
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0 0.2rem;
		border-radius: 999px;
	}

	.ekskluder-liste button:hover {
		background: var(--ui-muted);
	}

	.ekskluder-rad {
		display: flex;
		gap: 0.5rem;
		margin-block-start: 0.75rem;
		max-width: 26rem;
	}

	.ekskluder-rad input {
		flex: 1;
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--ui-border);
		border-radius: 0.375rem;
		background: transparent;
		color: inherit;
	}

	.status {
		color: light-dark(#15803d, #4ade80);
		font-size: 0.9rem;
	}
</style>
