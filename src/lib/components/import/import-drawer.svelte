<script lang="ts">
	import { goto } from '$app/navigation';
	import { LoaderCircleIcon, ChevronUpIcon, ChevronDownIcon, XIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Progress, ProgressTrack, ProgressValue, ProgressLabel, ProgressIndicator } from '@ui-sdk/svelte/progress';
	import StatusListe from '#lib/components/status/status-liste.svelte';
	import AarValg from '#lib/components/import/aar-valg.svelte';
	import { avsluttImportJobb, hentImportJobb, startFullforing, avbrytImport } from '#lib/client/importjobb.svelte';

	const jobb = $derived(hentImportJobb());
	// Draweren er eneste sted fillisten bor — vises på alle sider, også import.
	const vis = $derived(!!jobb && (jobb.busy || !!jobb.resultat || !!jobb.feil));
	let minimer = $state(false);

	// Totalfremdrift per fase: staging teller stagete filer, fullføring teller
	// fullt importerte (kopi + XMP + preview) filer.
	const totalVerdi = $derived.by(() => {
		if (!jobb) return 0;
		return jobb.fase === 'stager' ? jobb.stagetAntall : jobb.ferdige;
	});
	const totalTekst = $derived.by(() => {
		if (!jobb) return '';
		if (jobb.fase === 'stager') return `Staget ${jobb.stagetAntall}/${jobb.filer.length}`;
		if (jobb.fase === 'venter-aar') return `${jobb.stagetAntall}/${jobb.filer.length} staget`;
		return `Importert ${jobb.ferdige}/${jobb.filer.length}`;
	});
	const faseDetaljer = $derived.by(() => {
		if (!jobb) return [] as string[];
		const detaljer: string[] = [];
		if (jobb.fase !== 'stager') {
			detaljer.push(`EXIF ${jobb.exifAntall}/${jobb.filer.length}`);
			detaljer.push(`Previews ${jobb.previewAntall}/${jobb.filer.length}`);
		}
		return detaljer;
	});
</script>

{#if vis && jobb}
	{#snippet innhold()}
		{#if jobb.feil}
			<p class="feil" role="alert">{jobb.feil}</p>
		{/if}

		{#if jobb.fase === 'venter-aar'}
			<AarValg
				aar={jobb.aarFunnet}
				onVelg={(valg) => startFullforing(valg)}
				onAvbryt={avbrytImport}
			/>
		{:else}
			<StatusListe filer={jobb.filer} fremdrift={jobb.fremdrift} busy={jobb.busy} ariaLabel="Importstatus per fil" />
		{/if}

		{#if !jobb.busy && jobb.resultat}
			<div class="resultat-rad">
				<p class="resultat">
					{jobb.resultat.lagretAntall} bilder lagret i
					<a href="/prosjekt/{jobb.resultat.aar}/{encodeURIComponent(jobb.resultat.prosjekt)}"
						>{jobb.resultat.aar}/{jobb.resultat.prosjekt}</a
					>
				</p>
				<!-- Prosjektmappen er klar: rett inn i utvelgelsen -->
				<Button
					type="button"
					onclick={() =>
						goto(`/prosjekt/${jobb.resultat!.aar}/${encodeURIComponent(jobb.resultat!.prosjekt)}`)}
				>
					Vis prosjekt
				</Button>
			</div>
		{/if}
	{/snippet}

	<aside class="drawer" data-fase={jobb.fase} aria-label="Importstatus">
		<!-- Hodet ligger utenfor rullefeltet og står fast: total progressbar
		     og fase-tellere er synlige mens fillisten ruller under. -->
		<header class="hode">
			<div class="hode-rad">
				{#if jobb.busy}
					<LoaderCircleIcon class="spin" aria-hidden="true" />
				{/if}
				<span class="tittel">
					{#if jobb.fase === 'venter-aar'}
						Velg år-struktur
					{:else if jobb.busy && jobb.fase === 'stager'}
						Stager bilder — {jobb.sender
							? `laster opp fil ${jobb.aktivIndex + 1}/${jobb.filer.length}`
							: `${jobb.stagetAntall}/${jobb.filer.length} staget`}
					{:else if jobb.busy}
						Importerer «{jobb.prosjektnavn}»
						{#if jobb.aktivFil}
							<span class="aktiv-fil">· {jobb.aktivFil}</span>
						{/if}
					{:else if jobb.feil}
						Import feilet
					{:else}
						Import ferdig
					{/if}
				</span>
				<div class="knapper">
					{#if !jobb.busy}
						<button type="button" aria-label="Lukk importstatus" onclick={avsluttImportJobb}>
							<XIcon aria-hidden="true" />
						</button>
					{/if}
					<button
						type="button"
						aria-label={minimer ? 'Vis importstatus' : 'Minimer importstatus'}
						onclick={() => (minimer = !minimer)}
					>
						{#if minimer}
							<ChevronUpIcon aria-hidden="true" />
						{:else}
							<ChevronDownIcon aria-hidden="true" />
						{/if}
					</button>
				</div>
			</div>

			{#if !minimer && (jobb.busy || jobb.fase === 'ferdig')}
				<div class="statusfelt">
					<Progress value={totalVerdi} max={jobb.filer.length}>
						<ProgressLabel>{totalTekst}</ProgressLabel>
						<ProgressValue />
						<ProgressTrack>
							<ProgressIndicator />
						</ProgressTrack>
					</Progress>
					{#if faseDetaljer.length > 0}
						<p class="faseliste">{faseDetaljer.join(' · ')}</p>
					{/if}
					{#if !jobb.busy && !jobb.feil && jobb.resultat}
						<p class="ferdigtekst">✓ Alt ferdig — {jobb.resultat.lagretAntall} bilder lagret.</p>
					{/if}
				</div>
			{/if}
		</header>

		{#if !minimer}
			<div class="kropp">
				{@render innhold()}
			</div>
		{/if}
	</aside>
{/if}

<style>
	.drawer {
		position: fixed;
		inset-block-end: 1rem;
		inset-inline-end: 1rem;
		z-index: 40;
		width: min(24rem, calc(100vw - 2rem));
		max-height: 75vh;
		display: flex;
		flex-direction: column;
		background: var(--ui-background);
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		box-shadow: var(--ui-shadow, 0 4px 16px rgba(0, 0, 0, 0.25));
		overflow: hidden;
	}

	.hode {
		position: sticky;
		inset-block-start: 0;
		flex: none;
		padding: 0.5rem 0.75rem;
		border-block-end: 1px solid var(--ui-border);
		background: var(--ui-background);
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.hode-rad {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.85rem;
		font-weight: 600;
	}

	.hode :global(svg.spin) {
		width: 0.9rem;
		height: 0.9rem;
		animation: roter 1.2s linear infinite;
		flex: none;
	}

	.tittel {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tittel :global(.aktiv-fil) {
		font-weight: 400;
		opacity: 0.7;
	}

	.statusfelt {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.faseliste {
		margin: 0;
		font-size: 0.75rem;
		opacity: 0.75;
		font-variant-numeric: tabular-nums;
	}

	.ferdigtekst {
		margin: 0;
		font-size: 0.8rem;
		color: light-dark(#15803d, #4ade80);
	}

	.knapper {
		margin-inline-start: auto;
		display: flex;
		gap: 0.25rem;
	}

	.knapper button {
		display: inline-flex;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0.15rem;
		border-radius: 0.25rem;
	}

	.knapper button:hover {
		background: var(--ui-muted);
	}

	.knapper :global(svg) {
		width: 0.9rem;
		height: 0.9rem;
	}

	.kropp {
		padding: 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		overflow-y: auto;
	}

	.kropp :global([data-slot='status-liste']) {
		font-size: 0.8rem;
	}

	.feil {
		margin: 0;
		color: light-dark(#b91c1c, #f87171);
	}

	.resultat-rad {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.resultat-rad .resultat {
		flex: 1 1 8rem;
	}

	.resultat {
		margin: 0;
		font-size: 0.85rem;
	}
</style>
