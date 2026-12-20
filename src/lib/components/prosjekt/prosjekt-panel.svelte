<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { LoaderCircleIcon, PlusIcon, SlidersHorizontalIcon, XIcon } from '@lucide/svelte';
	import {
		Dialog,
		DialogBackdrop,
		DialogContent,
		DialogTitle
	} from '@ui-sdk/svelte/dialog';
	import { Button } from '@ui-sdk/svelte/button';
	import { Input } from '@ui-sdk/svelte/input';

	let {
		ar,
		navn,
		beskrivelse: initialBeskrivelse,
		prosjektTagger: prosjektTaggerP
	}: {
		ar: string;
		navn: string;
		beskrivelse: string;
		prosjektTagger: Promise<string[]>;
	} = $props();

	let open = $state(false);

	// Props er initialverdier: panelet remountes ved navigasjon til et annet
	// prosjekt, så det er trygt å kopiere dem inn i lokal tilstand.
	// svelte-ignore state_referenced_locally
	let beskrivelse = $state(initialBeskrivelse);
	let lagrerBeskrivelse = $state(false);
	let beskrivelseMelding = $state('');

	// Prosjekt-taggene kommer fra sidecar-skanningen (strømmet promise).
	let tagger = $state<string[]>([]);
	$effect(() => {
		void prosjektTaggerP.then((t) => {
			tagger = t;
		});
	});
	let nyTag = $state('');
	let jobberTag = $state('');
	let tagMelding = $state('');

	const baseUrl = $derived(`/prosjekt/${ar}/${encodeURIComponent(navn)}`);

	async function lagreBeskrivelse() {
		if (lagrerBeskrivelse) return;
		lagrerBeskrivelse = true;
		beskrivelseMelding = '';
		try {
			const response = await fetch(`${baseUrl}/prosjektdata`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ beskrivelse })
			});
			const data = (await response.json().catch(() => null)) as
				| { message?: string; oppdatert?: number }
				| null;
			if (!response.ok) {
				throw new Error(data?.message ?? `Lagring feilet (${response.status})`);
			}
			beskrivelseMelding = `Beskrivelse skrevet til ${data?.oppdatert ?? 0} bilder (dc:description).`;
			void invalidateAll();
		} catch (e) {
			beskrivelseMelding = (e as Error).message;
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
			// Grid-et og tag-filteret må se de nye taggene.
			void invalidateAll();
		} catch (e) {
			tagMelding = (e as Error).message;
		} finally {
			jobberTag = '';
		}
	}
</script>

<Button
	class="utloser"
	aria-label="Prosjektinnstillinger (beskrivelse og tagger)"
	onclick={() => (open = true)}
>
	<SlidersHorizontalIcon aria-hidden="true" />
</Button>

<Dialog bind:open>
	<DialogBackdrop />
	<DialogContent class="prosjekt-modal" aria-labelledby="prosjekt-modal-tittel">
		<header class="hode">
			<DialogTitle class="tittel">Prosjektinnstillinger</DialogTitle>
			<button type="button" class="lukk" aria-label="Lukk" onclick={() => (open = false)}>
				<XIcon aria-hidden="true" />
			</button>
		</header>

		<div class="felt">
			<span class="leder" id="beskrivelse-leder">Beskrivelse</span>
			<div class="rad">
				<Input
					placeholder="Beskrivelse av prosjektet (lagres i prosjekt.json)"
					aria-label="Prosjektbeskrivelse"
					bind:value={beskrivelse}
				/>
				<Button type="button" onclick={lagreBeskrivelse} disabled={lagrerBeskrivelse}>
					{#if lagrerBeskrivelse}<LoaderCircleIcon class="spin" aria-hidden="true" />{:else}Lagre{/if}
				</Button>
			</div>
			{#if beskrivelseMelding}<span class="status">{beskrivelseMelding}</span>{/if}
		</div>

		<div class="felt">
			<span class="leder" id="tagger-leder">Tagger for hele prosjektet</span>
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
				<Button
					type="button"
					onclick={() => void settTag(nyTag.trim(), 'legg-til')}
					disabled={jobberTag !== '' || !nyTag.trim()}
				>
					<PlusIcon aria-hidden="true" />
					På alle bilder
				</Button>
			</div>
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
			{#if jobberTag}
				<p class="status" role="status">
					<LoaderCircleIcon class="spin" aria-hidden="true" />
					{jobberTag === nyTag.trim() ? 'Legger taggen på alle bilder …' : `Fjerner «${jobberTag}» fra alle bilder …`}
				</p>
			{:else if tagMelding}
				<p class="status" role="status">{tagMelding}</p>
			{/if}
		</div>
	</DialogContent>
</Dialog>

<style>
	/* class havner på Buttonens rot via rest-props, derfor :global */
	:global(button.utloser) {
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
	}

	:global(button.utloser svg) {
		width: 1.1rem;
		height: 1.1rem;
	}

	:global([data-slot='dialog-content'].prosjekt-modal) {
		max-width: 34rem;
		width: calc(100vw - 2rem);
	}

	.hode {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.hode :global([data-slot='dialog-title'].tittel) {
		font-size: 1.1rem;
		margin: 0;
	}

	.lukk {
		display: inline-flex;
		margin-inline-start: auto;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0.25rem;
		border-radius: 0.375rem;
	}

	.lukk:hover {
		background: var(--ui-muted);
	}

	.lukk :global(svg) {
		width: 1rem;
		height: 1rem;
	}

	.felt {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.leder {
		font-weight: 600;
	}

	.rad {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.rad :global([data-slot='input']) {
		flex: 1 1 14rem;
	}

	.status {
		margin: 0;
		font-size: 0.85rem;
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
	}

	.status:last-child {
		color: light-dark(#15803d, #4ade80);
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
