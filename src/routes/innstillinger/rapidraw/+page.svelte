<script lang="ts">
	import { ExternalLinkIcon, LoaderCircleIcon, PlugZapIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import type { PageProps } from './$types';
	import type { Koblingstatus } from '#lib/server/library/rapidraw';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	// Skjemaet initialiseres fra data og synkroniseres selv ved navigering.
	let url = $state(data.config.url);
	// svelte-ignore state_referenced_locally
	let token = $state(data.config.token);
	// svelte-ignore state_referenced_locally
	let bibliotekSti = $state(data.config.bibliotekSti);
	let lagrer = $state(false);
	let lagret = $state(false);
	let tester = $state(false);
	let testFeil = $state('');
	let testOk = $state('');
	// svelte-ignore state_referenced_locally
	let kobling = $state<Koblingstatus | null>(data.kobling);

	const kanTeste = $derived(url.trim() !== '' && token.trim() !== '' && bibliotekSti.trim() !== '');

	async function lagre() {
		lagrer = true;
		lagret = false;
		testOk = '';
		testFeil = '';
		try {
			const response = await fetch('/innstillinger/rapidraw/api', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ url, token, bibliotekSti })
			});
			const resultat = (await response.json()) as { message?: string };
			if (!response.ok) throw new Error(resultat.message ?? 'Lagring feilet');
			lagret = true;
			kobling = null;
		} catch (e) {
			testFeil = (e as Error).message;
		} finally {
			lagrer = false;
		}
	}

	async function test() {
		tester = true;
		testOk = '';
		testFeil = '';
		try {
			const response = await fetch('/innstillinger/rapidraw/api', { method: 'POST' });
			const resultat = (await response.json()) as {
				message?: string;
				status?: { tekst: string; editorTab: 'open' | 'none' };
			};
			if (!response.ok) throw new Error(resultat.message ?? 'Testen feilet');
			testOk = resultat.status?.tekst ?? 'Koblet til RapidRAW Web';
			kobling = {
				ok: true,
				tid: Date.now(),
				melding: testOk,
				editorTab: resultat.status?.editorTab
			};
		} catch (e) {
			testFeil = (e as Error).message;
		} finally {
			tester = false;
		}
	}
</script>

<h2>RapidRAW Web — redigeringsintegrasjon</h2>

<p class="ledetekst">
	Fyll inn tilkoblingen til RapidRAW Web og lagre — da vises «Rediger prosjekt»-knappen på alle
	prosjektene. Knappen åpner URL-en i <strong>din</strong> nettleser, så den virker også når RapidRAW
	ligger bak en gateway (Pangolin o.l.) som bare maskinen din kan nå. Token og
	tilkoblingstesten er valgfrie og brukes bare til å åpne utvalgsbildet automatisk i en
	allerede åpen RapidRAW-fane — det krever at <em>appens server</em> kan nå RapidRAW direkte.
</p>

<div class="skjema">
	<Field name="rapidraw-url">
		<FieldLabel>URL til RapidRAW Web</FieldLabel>
		<Input
			bind:value={url}
			type="url"
			placeholder="http://home.lan:8780"
			autocomplete="off"
			inputmode="url"
		/>
		<FieldDescription>Rot-adressen der UI-et åpnes (uten /mcp) — samme URL du bruker i nettleseren.</FieldDescription>
	</Field>

	<Field name="rapidraw-token">
		<FieldLabel>MCP-token</FieldLabel>
		<Input
			bind:value={token}
			type="password"
			placeholder="Token fra rrweb.json"
			autocomplete="off"
			spellcheck="false"
		/>
		<FieldDescription
			>Den nakne verdien av «mcpToken» i rrweb.json (hent med <code>docker exec &lt;container&gt; cat /data/rrweb.json</code>) — uten anførselstegn og uten «Bearer»-prefiks.</FieldDescription
		>
	</Field>

	<Field name="rapidraw-bibliotek">
		<FieldLabel>Bildebiblioteket slik RapidRAW ser det</FieldLabel>
		<Input bind:value={bibliotekSti} placeholder="/photos" autocomplete="off" spellcheck="false" />
		<FieldDescription
			>Stien biblioteket er mountet på i rapidraw-web-containeren (f.eks. <code>/photos</code>). Appens
			egen sti (<code>/library</code>) oversettes automatisk.</FieldDescription
		>
	</Field>

	{#if testFeil}
		<p class="melding feil" role="alert">{testFeil}</p>
		<p class="melding">
			Står RapidRAW bak en gateway (Pangolin o.l.)? Da kan appens server ikke nå det direkte —
			«Rediger prosjekt»-knappen virker uansett (den sender deg til URL-en), men utvalgsbildet
			åpnes ikke automatisk i en åpen fane.
		</p>
	{/if}
	{#if testOk}
		<p class="melding ok" role="status">{testOk}</p>
	{/if}
	{#if lagret}
		<p class="melding" role="status">Innstillingene er lagret — test tilkoblingen.</p>
	{/if}
	{#if kobling && kobling.ok}
		<p class="melding ok">
			Sist testet: {kobling.melding}
			{#if kobling.editorTab === 'none'}
				— ha et RapidRAW-vindu åpent for å landen direkte på bildet.
			{/if}
		</p>
	{/if}

	<div class="knapper">
		<Button onclick={lagre} disabled={lagrer || tester}>
			{#if lagrer}Lagrer …{:else}Lagre innstillinger{/if}
		</Button>
		<Button onclick={test} disabled={lagrer || tester || !kanTeste} title="Valgfri: krever at appens server kan nå RapidRAW direkte">
			{#if tester}<LoaderCircleIcon class="snurr" aria-hidden="true" /> Tester …{:else}<PlugZapIcon aria-hidden="true" /> Test tilkobling{/if}
		</Button>
		{#if url.trim().startsWith('http')}
			<a class="apne" href={url.trim()} target="_blank" rel="noreferrer">
				Åpne RapidRAW <ExternalLinkIcon aria-hidden="true" />
			</a>
		{/if}
	</div>
</div>

<style>
	.ledetekst {
		max-width: 42rem;
	}

	.skjema {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		max-width: 30rem;
	}

	.melding {
		font-size: 0.85rem;
	}

	.melding.ok {
		color: light-dark(#15803d, #4ade80);
	}

	.melding.feil {
		color: light-dark(#b91c1c, #f87171);
	}

	.knapper {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.apne {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.85rem;
		color: inherit;
	}

	:global(.snurr) {
		animation: snurr 1.1s linear infinite;
	}

	@keyframes snurr {
		to {
			transform: rotate(360deg);
		}
	}
</style>
