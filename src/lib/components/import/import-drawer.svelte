<script lang="ts">
	import { goto } from '$app/navigation';
	import { LoaderCircleIcon, ChevronUpIcon, ChevronDownIcon, XIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Progress, ProgressTrack, ProgressValue, ProgressLabel, ProgressIndicator } from '@ui-sdk/svelte/progress';
	import StatusListe from '#lib/components/status/status-liste.svelte';
	import AarValg from '#lib/components/import/aar-valg.svelte';
	import {
		avsluttImportJobb,
		hentImportJobb,
		hentKlareFiler,
		startFullforing,
		avbrytImport
	} from '#lib/client/importjobb.svelte';

	const jobb = $derived(hentImportJobb());
	// Filer valgt i dropsonen som ennå ikke er startet.
	const klare = $derived(hentKlareFiler());
	const klarStorrelse = $derived(klare.reduce((sum, f) => sum + f.size, 0));
	// Draweren er eneste sted fillisten bor — vises på alle sider, også import.
	const vis = $derived(
		(!!jobb && (jobb.busy || !!jobb.resultat || !!jobb.feil)) || klare.length > 0
	);
	let minimer = $state(false);

	function formatBytes(bytes: number): string {
		if (bytes === 0) return '0 B';
		const enheter = ['B', 'kB', 'MB', 'GB', 'TB'];
		const i = Math.min(enheter.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
		const verdi = bytes / 1024 ** i;
		return `${verdi >= 100 || i === 0 ? Math.round(verdi) : verdi.toFixed(1)} ${enheter[i]}`;
	}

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

	/**
	 * Tidsestimat for staging-opplastingen: gjennomsnittsfart hittil mot
	 * gjenstående byte. Vises ikke før det er grunnlag for et anslag
	 * (litt data + litt tid) — ellers blir det bare støy.
	 */
	const opplastingEta = $derived.by(() => {
		if (!jobb || jobb.fase !== 'stager' || jobb.senderAntall === 0 || !jobb.opplastStart) return null;
		const bruktMs = Date.now() - jobb.opplastStart;
		if (jobb.opplastetByte < 512 * 1024 || bruktMs < 2_000) return null;
		const fartBytePerS = jobb.opplastetByte / (bruktMs / 1000);
		if (fartBytePerS <= 0) return null;
		const gjenstaarMs = ((jobb.totalByte - jobb.opplastetByte) / fartBytePerS) * 1000;
		return formaterTid(gjenstaarMs);
	});

	/** Kompakt norsk tidsformat: «ca. 40 s», «ca. 2 min», «ca. 1 t 5 min». */
	function formaterTid(ms: number): string {
		if (ms < 0) ms = 0;
		const sekunder = Math.round(ms / 1000);
		if (sekunder < 60) return `ca. ${Math.max(5, sekunder)} s`;
		const minutter = Math.round(sekunder / 60);
		if (minutter < 60) return `ca. ${minutter} min`;
		const timer = Math.floor(minutter / 60);
		const rest = minutter % 60;
		return rest > 0 ? `ca. ${timer} t ${rest} min` : `ca. ${timer} t`;
	}
</script>

{#if vis}
	{#snippet innhold()}
		{#if !jobb && klare.length > 0}
			<!-- Filer valgt, importen ikke startet: vis dem som «kø» -->
			<StatusListe
				filer={klare.map((f) => f.name)}
				fremdrift={{}}
				busy={false}
				ariaLabel="Filer klare til import"
			/>
		{:else if jobb}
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
				<p class="resultat">
					{jobb.resultat.lagretAntall} bilder lagret i
					<a href="/prosjekt/{jobb.resultat.aar}/{encodeURIComponent(jobb.resultat.prosjekt)}"
						>{jobb.resultat.aar}/{jobb.resultat.prosjekt}</a
					>
				</p>
			{/if}
		{/if}
	{/snippet}

	<aside class="drawer" data-fase={jobb?.fase ?? 'klar'} aria-label="Importstatus">
		<!-- Hodet ligger utenfor rullefeltet og står fast: total progressbar
		     og fase-tellere er synlige mens fillisten ruller under. -->
		<header class="hode">
			<div class="hode-rad">
				{#if jobb?.busy}
					<LoaderCircleIcon class="spin" aria-hidden="true" />
				{:else if !jobb && klare.length > 0}
					<span class="klar-prikke" aria-hidden="true"></span>
				{/if}
				<span class="tittel">
					{#if !jobb}
						{klare.length} {klare.length === 1 ? 'fil' : 'filer'} klare til import ·
						{formatBytes(klarStorrelse)}
					{:else if jobb.fase === 'venter-aar'}
						Velg år-struktur
					{:else if jobb.busy && jobb.fase === 'stager'}
						{#if jobb.senderAntall > 0}
							<!-- Kort tittel mens filene laster opp, så ETA-en ikke
							     blir ellipset bort i den 24 rem smale draweren. -->
							Laster opp {jobb.senderAntall} {jobb.senderAntall === 1 ? 'fil' : 'filer'}
							{#if opplastingEta}
								<span class="eta">· {opplastingEta} igjen</span>
							{/if}
						{:else}
							Stager bilder — {jobb.stagetAntall}/{jobb.filer.length} staget
						{/if}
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
					{#if (!jobb || !jobb.busy) && !jobb?.feil}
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

			{#if !minimer && !jobb && klare.length > 0}
					<div class="statusfelt">
						<p class="klar-hint">
							Skriv inn prosjektnavn og trykk «Importer prosjekt» for å starte.
						</p>
					</div>
			{:else if !minimer && jobb && (jobb.busy || jobb.fase === 'ferdig')}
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
						<div class="ferdig-rad">
							<p class="ferdigtekst">✓ Alt ferdig — {jobb.resultat.lagretAntall} bilder lagret.</p>
							<!-- Prosjektmappen er klar: rett inn i utvelgelsen, fra headingen -->
							<Button type="button" onclick={() =>
								goto(`/prosjekt/${jobb.resultat!.aar}/${encodeURIComponent(jobb.resultat!.prosjekt)}`)}>
								Vis prosjekt
							</Button>
						</div>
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

	/* Tidsestimat i topplinja: tabular-sifre så ikke tallet «hopper». */
	.tittel :global(.eta) {
		font-weight: 400;
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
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

	.ferdig-rad {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.ferdig-rad :global(button) {
		height: 1.9rem;
		font-size: 0.8rem;
		padding-inline: 0.7rem;
	}

	.ferdigtekst {
		margin: 0;
		font-size: 0.8rem;
		color: light-dark(#15803d, #4ade80);
	}

	.klar-prikke {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 999px;
		background: var(--ui-primary);
		flex: none;
	}

	.klar-hint {
		margin: 0;
		font-size: 0.8rem;
		opacity: 0.8;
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

	.resultat {
		margin: 0;
		font-size: 0.85rem;
	}
</style>
