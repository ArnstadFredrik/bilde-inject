<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Button } from '@ui-sdk/svelte/button';
	import { Progress, ProgressTrack, ProgressValue, ProgressLabel, ProgressIndicator } from '@ui-sdk/svelte/progress';
	import { detaljProsess, fullforProsess, startProsess, stansProsess } from '#lib/client/prosesser.svelte';

	let {
		ar,
		navn,
		manglende
	}: {
		ar: string;
		navn: string;
		manglende: number;
	} = $props();

	// svelte-ignore state_referenced_locally
	const PROSESS_ID = `previews:${ar}/${navn}`;

	let kjoerer = $state(false);
	let ferdige = $state(0);
	// manglende er prop: totallet settes ved start og oppdateres av 'start'-hendelsen
	// svelte-ignore state_referenced_locally
	let total = $state(manglende);
	let sammendrag = $state('');

	async function generer() {
		if (kjoerer) return;
		kjoerer = true;
		ferdige = 0;
		total = manglende;
		sammendrag = '';
		startProsess(PROSESS_ID, 'Genererer previews …');
		try {
			const response = await fetch(`/prosjekt/${ar}/${encodeURIComponent(navn)}/previews`, {
				method: 'POST'
			});
			if (!response.ok || !response.body) {
				const problem = (await response.json().catch(() => null)) as { message?: string } | null;
				throw new Error(problem?.message ?? `Generering feilet (${response.status})`);
			}
			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				let linjeslutt: number;
				while ((linjeslutt = buffer.indexOf('\n')) >= 0) {
					const linje = buffer.slice(0, linjeslutt).trim();
					buffer = buffer.slice(linjeslutt + 1);
					if (!linje) continue;
					const event = JSON.parse(linje);
					if (event.type === 'start') {
						total = event.total;
						detaljProsess(PROSESS_ID, `0/${total} bilder`);
					}
					else if (event.type === 'fil') {
						ferdige += 1;
						detaljProsess(PROSESS_ID, `${ferdige}/${total} bilder`);
					}
					else if (event.type === 'fullfort') {
						fullforProsess(
							PROSESS_ID,
							'Previews generert',
							`${event.previewsLaget} laget, ${event.previewsFantes} fantes fra før, ${event.sidecarerNy} nye XMP-filer`,
							true
						);
					} else if (event.type === 'feil') {
						fullforProsess(PROSESS_ID, 'Preview-generering feilet', event.aarsak, false);
					}
				}
			}
		} catch (e) {
			sammendrag = (e as Error).message;
			fullforProsess(PROSESS_ID, 'Preview-generering feilet', sammendrag, false);
		} finally {
			kjoerer = false;
			// (Ferdig/feil-pillen i toast-stacken fjerner seg selv etter kort tid.)
			// Prosjekt-siden må se de nye previewene og sidecarerne.
			void invalidateAll();
		}
	}
</script>

<section class="vedlikehold">
	{#if kjoerer}
		<Progress value={ferdige} max={total}>
			<ProgressLabel>Behandlete bilder</ProgressLabel>
			<ProgressValue />
			<ProgressTrack>
				<ProgressIndicator />
			</ProgressTrack>
		</Progress>
		<p data-slot="hint">{ferdige} av {total} behandlet …</p>
	{:else}
		<Button onclick={generer}>Generer previews for de som mangler ({manglende})</Button>
	{/if}
	{#if sammendrag}
		<p data-slot="hint">{sammendrag}</p>
	{/if}
</section>

<style>
	.vedlikehold {
		margin-block-end: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.vedlikehold :global([data-slot='hint']) {
		margin: 0;
		font-size: 0.85rem;
		opacity: 0.75;
	}
</style>
