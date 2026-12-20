<script lang="ts">
	import { LoaderCircleIcon, PlusIcon, XIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Input } from '@ui-sdk/svelte/input';

	let {
		ar,
		navn,
		beskrivelse: initialBeskrivelse,
		prosjektTagger
	}: {
		ar: string;
		navn: string;
		beskrivelse: string;
		prosjektTagger: string[];
	} = $props();

	// Props er initialverdier: panelet remountes ved navigasjon til et annet
	// prosjekt, så det er trygt å kopiere dem inn i lokal tilstand.
	// svelte-ignore state_referenced_locally
	let beskrivelse = $state(initialBeskrivelse);
	let lagrerBeskrivelse = $state(false);
	let beskrivelseLagret = $state(false);

	let nyTag = $state('');
	let jobberTag = $state('');
	let tagMelding = $state('');
	// svelte-ignore state_referenced_locally
	let tagger = $state([...prosjektTagger]);

	const baseUrl = $derived(`/prosjekt/${ar}/${encodeURIComponent(navn)}`);

	async function lagreBeskrivelse() {
		if (lagrerBeskrivelse) return;
		lagrerBeskrivelse = true;
		beskrivelseLagret = false;
		try {
			const response = await fetch(`${baseUrl}/prosjektdata`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ beskrivelse })
			});
			if (!response.ok) {
				const problem = (await response.json().catch(() => null)) as { message?: string } | null;
				throw new Error(problem?.message ?? `Lagring feilet (${response.status})`);
			}
			beskrivelseLagret = true;
		} finally {
			lagrerBeskrivelse = false;
		}
	}

	async function settTag(tag: string, operasjon: 'legg-til' | 'fjern') {
		if (jobberTag || !tag) return;
		jobberTag = tag;
		tagMelding = '';
		try {
			const response = await fetch(`${baseUrl}/prosjektdata`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ tag, operasjon })
			});
			const data = (await response.json().catch(() => null)) as
				| { message?: string; oppdatert?: number; feilet?: number }
				| null;
			if (!response.ok) throw new Error(data?.message ?? `Feilet (${response.status})`);
			if (operasjon === 'legg-til') {
				if (!tagger.includes(tag)) tagger = [...tagger, tag].sort((a, b) => a.localeCompare(b, 'nb'));
				nyTag = '';
			} else {
				tagger = tagger.filter((t) => t !== tag);
			}
			tagMelding = `«${tag}» ${operasjon === 'legg-til' ? 'lagt til på' : 'fjernet fra'} ${data?.oppdatert ?? 0} bilder${data?.feilet ? ` (${data.feilet} feilet)` : ''}.`;
		} catch (e) {
			tagMelding = (e as Error).message;
		} finally {
			jobberTag = '';
		}
	}
</script>

<section class="prosjekt-panel" aria-label="Prosjektinnstillinger">
	<div class="rad">
		<Input
			placeholder="Beskrivelse av prosjektet (vises her, lagres i prosjekt.json)"
			aria-label="Prosjektbeskrivelse"
			bind:value={beskrivelse}
		/>
		<Button type="button" onclick={lagreBeskrivelse} disabled={lagrerBeskrivelse}>
			{#if lagrerBeskrivelse}<LoaderCircleIcon class="spin" aria-hidden="true" />{:else}Lagre beskrivelse{/if}
		</Button>
		{#if beskrivelseLagret}<span class="ok">Lagret</span>{/if}
	</div>

	<div class="rad">
		<Input
			placeholder="Tag som skal på alle bildene"
			aria-label="Ny prosjekttag"
			bind:value={nyTag}
			onkeydown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					void settTag(nyTag.trim(), 'legg-til');
				}
			}}
		/>
		<Button type="button" onclick={() => void settTag(nyTag.trim(), 'legg-til')} disabled={jobberTag !== '' || !nyTag.trim()}>
			<PlusIcon aria-hidden="true" />
			På alle ({beskrivelse ? '' : ''}alle bilder)
		</Button>
		{#if tagger.length > 0}
			<span class="chips">
				{#each tagger as tag (tag)}
					<span class="chip">
						{tag}
						<button
							type="button"
							aria-label={`Fjern ${tag} fra alle bilder`}
							onclick={() => void settTag(tag, 'fjern')}
							disabled={jobberTag !== ''}
						>
							<XIcon aria-hidden="true" />
						</button>
					</span>
				{/each}
			</span>
		{/if}
	</div>

	{#if jobberTag}
		<p class="status" role="status">
			<LoaderCircleIcon class="spin" aria-hidden="true" />
			{jobberTag === nyTag.trim() ? 'Legger taggen på alle bilder …' : `Fjerner «${jobberTag}» fra alle bilder …`}
		</p>
	{:else if tagMelding}
		<p class="status" role="status">{tagMelding}</p>
	{/if}
</section>

<style>
	.prosjekt-panel {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin-block-end: 1.25rem;
		padding: 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
	}

	.rad {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.rad :global([data-slot='input']) {
		flex: 1 1 18rem;
	}

	.ok {
		color: light-dark(#15803d, #4ade80);
		font-size: 0.85rem;
	}

	.chips {
		display: flex;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.chip {
		display: inline-flex;
		gap: 0.25rem;
		align-items: center;
		padding: 0.15rem 0.5rem;
		border: 1px solid var(--ui-border);
		border-radius: 999px;
		font-size: 0.8rem;
	}

	.chip button {
		display: inline-flex;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0.1rem;
		border-radius: 999px;
	}

	.chip button:hover {
		background: var(--ui-muted);
	}

	.chip :global(svg) {
		width: 0.7rem;
		height: 0.7rem;
	}

	.status {
		margin: 0;
		font-size: 0.85rem;
		opacity: 0.8;
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
	}

	:global(svg.spin) {
		width: 0.85rem;
		height: 0.85rem;
		animation: roter 1.2s linear infinite;
	}
</style>
