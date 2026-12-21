<script lang="ts">
	import { goto } from '$app/navigation';
	import { ChevronLeftIcon, ChevronRightIcon, CircleXIcon, FlagIcon, LoaderCircleIcon, RotateCcwIcon, RotateCwIcon, StarIcon, XIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import {
		Dialog,
		DialogBackdrop,
		DialogClose,
		DialogContent,
		DialogTitle
	} from '@ui-sdk/svelte/dialog';
	import { Rating, RatingItem } from '@ui-sdk/svelte/rating';
	import AvvisKnapp from '#lib/components/prosjekt/avvis-knapp.svelte';
	import BeholdKnapp from '#lib/components/prosjekt/behold-knapp.svelte';
	import TagEditor from '#lib/components/prosjekt/tag-editor.svelte';
	import PreviewGenerering from '#lib/components/prosjekt/preview-generering.svelte';
	import FilterBar from '#lib/components/prosjekt/filterbar.svelte';
	import ProsjektPanel from '#lib/components/prosjekt/prosjekt-panel.svelte';
	import MetaSynkKnapp from '#lib/components/prosjekt/meta-synk-knapp.svelte';
	import type { LibraryImage } from '#lib/server/library/scan';
	import { flip } from 'svelte/animate';
	import { fly } from 'svelte/transition';
	import { hentImportJobb } from '#lib/client/importjobb.svelte';

	let {
		ar,
		navn,
		beskrivelse,
		prosjektTagger
	}: {
		ar: number;
		navn: string;
		beskrivelse: string;
		prosjektTagger: Promise<string[]>;
	} = $props();

	// Bildene strømmes fortløpende fra /bilder (NDJSON): hver linje legges inn
	// i grid-et mens skanningen går, med inngangs-animasjon — ingen full
	// omlasting når preview-bygging/importen fortsatt pågår.
	let images = $state<LibraryImage[]>([]);
	let lastefeil = $state<string | null>(null);

	const bildeNokkel = (image: LibraryImage) => `${image.subfolder}/${image.file}`;

	/** Sett inn eller oppdater ett bilde; returnerer true ved endring. */
	function oppdaterBilde(image: LibraryImage): boolean {
		const nokkel = bildeNokkel(image);
		const index = images.findIndex((gammel) => bildeNokkel(gammel) === nokkel);
		if (index === -1) {
			images.push(image);
			return true;
		}
		const gammel = images[index];
		if (
			gammel.preview === image.preview &&
			gammel.rating === image.rating &&
			gammel.flag === image.flag &&
			gammel.tags.join('\u0000') === image.tags.join('\u0000')
		) {
			return false;
		}
		images[index] = image;
		return true;
	}

	const sover = (ms: number) => new Promise((r) => setTimeout(r, ms));

	/** Hent /bilder-strømmen; returnerer antall endringer (nye/oppdaterte). */
	async function hentBilder(): Promise<number> {
		let endringer = 0;
		try {
			const response = await fetch(`/prosjekt/${ar}/${encodeURIComponent(navn)}/bilder`);
			if (!response.ok || !response.body) {
				lastefeil = 'Finner ikke prosjektet — går det å importere eller er navnet feil?';
				return 0;
			}
			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				let linjeSlutt: number;
				while ((linjeSlutt = buffer.indexOf('\n')) !== -1) {
					const linje = buffer.slice(0, linjeSlutt).trim();
					buffer = buffer.slice(linjeSlutt + 1);
					if (!linje) continue;
					const data = JSON.parse(linje) as
						| ({ ferdig?: true; feil?: string } & Partial<LibraryImage>)
						| LibraryImage;
					if ('feil' in data && data.feil) {
						lastefeil = data.feil;
						continue;
					}
					if ('ferdig' in data || !('file' in data)) continue;
					if (oppdaterBilde(data as LibraryImage)) endringer += 1;
				}
			}
		} catch {
			lastefeil = 'Mistet kontakten med tjeneren under lasting av bildene.';
		}
		return endringer;
	}

	/**
	 * Last én gang, og hold på polling mens importen kjører eller det kommer
	 * endringer (nye bilder, ferske previews) — stopper når alt står stille.
	 */
	$effect(() => {
		let avbrutt = false;
		void (async () => {
			await hentBilder();
			let utenEndring = 0;
			while (!avbrutt && utenEndring < 2) {
				await sover(3000);
				if (avbrutt) break;
				const importenKjorer = ['stager', 'venter-aar', 'fullforer'].includes(
					hentImportJobb()?.fase ?? ''
				);
				const endringer = await hentBilder();
				utenEndring = endringer === 0 && !importenKjorer ? utenEndring + 1 : 0;
			}
		})();
		return () => {
			avbrutt = true;
		};
	});

	// Filtrering a la RapidRAW-filterbaren: stjerner = N og opp, flagg/flagg-av
	// velger på plukkflagget, avvis-bryteren viser kun avviste. Ingen valg =
	// alle bilder (unntatt avviste — de vises kun med avvis-bryteren).
	let minRating = $state(0);
	let tagFilter = $state<string[]>([]);
	let flagModus = $state<'alle' | 'flagget' | 'uflagget'>('alle');
	let visAvviste = $state(false);
	/** Bare RAW-bilder er standard: eksporterte/ferdige jpg-er skjules. */
	let kunRaw = $state(true);

	const allTags = $derived(
		[...new Set(images.flatMap((image) => image.tags))].sort((a, b) => a.localeCompare(b, 'nb'))
	);
	const avvisteCount = $derived(images.filter((image) => image.rating === -1).length);
	const valgteCount = $derived(images.filter((image) => image.flag).length);
	const manglendePreviews = $derived(images.filter((image) => !image.preview).length);
	const visible = $derived(
		images.filter((image) => {
			// RAW-utvalget er standard: kun RAW-filer vises før bryteren slås av.
			if (kunRaw && !image.raw) return false;
			if (image.rating === -1) return visAvviste && tagFilter.every((tag) => image.tags.includes(tag));
			// Avvis-bryteren viser KUN avviste bilder
			if (visAvviste) return false;
			if (image.rating < minRating) return false;
			if (flagModus === 'flagget' && !image.flag) return false;
			if (flagModus === 'uflagget' && image.flag) return false;
			return tagFilter.every((tag) => image.tags.includes(tag));
		})
	);
	const selectedCount = $derived(images.filter((image) => image.rating >= 3).length);

	function toggleTagFilter(tag: string) {
		tagFilter = tagFilter.includes(tag) ? tagFilter.filter((t) => t !== tag) : [...tagFilter, tag];
	}

	// Manglende webp → on-demand embedded preview fra RAW-filen (exiftool).
	// mappe= forteller tjeneren hvor bildet bor (skanningen vet det).
	const previewUrl = (image: LibraryImage) =>
		image.preview
			? `/prosjekt/${ar}/${encodeURIComponent(navn)}/preview/${encodeURIComponent(image.preview)}`
			: `/prosjekt/${ar}/${encodeURIComponent(navn)}/preview-embedded/${encodeURIComponent(image.file)}?mappe=${encodeURIComponent(image.subfolder)}`;

	// Storvisning: indeks inn i den filtrerte lista.
	let viewerOpen = $state(false);
	let viewerIndex = $state(0);
	const current = $derived(viewerOpen ? (visible[viewerIndex] ?? null) : null);

	// Lukking: scroll grid-et så det sist viste bildet står ca. midt på skjermen.
	let forrigeOpen = false;
	function scrollTilKort(index: number) {
		document
			.querySelector(`[data-vis-indeks="${index}"]`)
			?.scrollIntoView({ block: 'center' });
	}
	$effect(() => {
		const lukketNaa = forrigeOpen && !viewerOpen;
		forrigeOpen = viewerOpen;
		if (lukketNaa) {
			setTimeout(() => scrollTilKort(viewerIndex), 60);
		}
	});

	// Sidecar-status: bakgrunnen (sidecar-sjekk ved åpning + sidecar-vakten)
	// kan trekke inn RapidRAW-endringer mens brukeren ser på bildene. Liten
	// toast mens jobben går, og galleriet hentes på nytt når endringer
	// er landet. Prosjektet lastes uansett umiddelbart fra db.
	let sidecarToast = $state<'' | 'sjekker' | 'oppdatert'>('');
	let sistSidecarFullfort = $state<number | null>(null);

	$effect(() => {
		let avbrutt = false;
		void (async () => {
			while (!avbrutt) {
				try {
					const st = await fetch(
						`/prosjekt/${ar}/${encodeURIComponent(navn)}/sidecar-sjekk`
					).then((r) => r.json()) as {
						sjekk: { kjorer: boolean; fullfortTid: number | null; endringer: number };
						vakt: { kjorer: boolean; fullfortTid: number | null; endringer: number };
					};
					const kjorer = st.sjekk.kjorer || st.vakt.kjorer;
					const fullfort = Math.max(st.sjekk.fullfortTid ?? 0, st.vakt.fullfortTid ?? 0);
					const endringer = st.sjekk.endringer + st.vakt.endringer;
					if (kjorer) {
						sidecarToast = 'sjekker';
					} else if (sidecarToast === 'sjekker') {
						sidecarToast = '';
					}
					if (sistSidecarFullfort !== null && fullfort > sistSidecarFullfort && endringer > 0) {
						// Nye endringer hentet inn — oppdater galleriet i place.
						await hentBilder();
						sidecarToast = 'oppdatert';
						setTimeout(() => {
							if (sidecarToast === 'oppdatert') sidecarToast = '';
						}, 3000);
					}
					const siste = Math.max(fullfort, sistSidecarFullfort ?? 0);
					sistSidecarFullfort = siste || null;
				} catch {
					// Tapte polls er ufarlige — neste runde prøver igjen.
				}
				await sover(3000);
			}
		})();
		return () => {
			avbrutt = true;
		};
	});

	// Tilbake fra mobil-vis-ruten: ?vis=<indeks> — scroll til bildet og rydd param.
	let lestVisParam = false;
	$effect(() => {
		if (lestVisParam || images.length === 0) return;
		lestVisParam = true;
		const vis = Number(new URLSearchParams(location.search).get('vis'));
		if (vis > 0) {
			setTimeout(() => scrollTilKort(vis), 60);
			const url = new URL(location.href);
			url.searchParams.delete('vis');
			history.replaceState(history.state, '', url.pathname + url.search);
		}
	});

	function openViewer(index: number) {
		viewerIndex = index;
		viewerOpen = true;
	}

	// Touch: storvisning som egen side (full skjerm, sveip). Desktop: modal.
	// Visningsrotasjon (db, ±90°) — ingen XMP-redigering.
	let storBildeElement: HTMLImageElement | null = $state(null);
	let storBredde = $state(0);
	let storHoyde = $state(0);

	function passendeStorrelse(): void {
		// CSS max-begrensninger treffer boksen FØR rotasjon — ved 90/270
		// bytter vi ledd så den ROTERTE boksen passer i .stor-bilde.
		const img = storBildeElement;
		if (!img || !img.naturalWidth) return;
		const omrade = img.parentElement;
		if (!omrade) return;
		const natW = img.naturalWidth;
		const natH = img.naturalHeight;
		const byttet = ((current?.rotasjon ?? 0) % 180) !== 0;
		const effW = byttet ? natH : natW;
		const effH = byttet ? natW : natH;
		const s = Math.min(omrade.clientWidth / effW, omrade.clientHeight / effH, 1);
		storBredde = Math.round(natW * s);
		storHoyde = Math.round(natH * s);
		img.style.maxWidth = 'none';
		img.style.maxHeight = 'none';
	}

	$effect(() => {
		void current?.rotasjon;
		void current?.file;
		passendeStorrelse();
		// Vindu-størrelse endres → kalkuler på nytt.
		window.addEventListener('resize', passendeStorrelse);
		return () => window.removeEventListener('resize', passendeStorrelse);
	});

	async function roter(delta: -90 | 90) {
		if (!current) return;
		current.rotasjon = ((((current.rotasjon ?? 0) + delta) % 360) + 360) % 360;
		try {
			const res = await fetch(`/prosjekt/${ar}/${encodeURIComponent(navn)}/roter`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ file: current.file, subfolder: current.subfolder, delta })
			});
			if (res.ok) {
				const data = (await res.json()) as { rotasjon: number };
				current.rotasjon = data.rotasjon;
			}
		} catch {
			// Lokal rotasjon beholdes for sesjonen hvis db-skrivingen feiler.
		}
	}

	function apneStorvisning(index: number) {
		if (erTouch) {
			const q = new URLSearchParams();
			if (minRating) q.set('min', String(minRating));
			if (flagModus !== 'alle') q.set('fm', flagModus);
			if (visAvviste) q.set('av', '1');
			if (tagFilter.length) q.set('tags', tagFilter.join(','));
			if (!kunRaw) q.set('raw', 'alle');
			const qs = q.toString();
			void goto(
				`/prosjekt/${ar}/${encodeURIComponent(navn)}/vis/${index}${qs ? `?${qs}` : ''}`
			);
		} else {
			openViewer(index);
		}
	}
	function stepViewer(delta: number) {
		const next = viewerIndex + delta;
		if (next >= 0 && next < visible.length) viewerIndex = next;
	}

	// Forhåndshent nabo-bildene i storvisningen så Neste/Forrige er klare
	$effect(() => {
		if (!viewerOpen) return;
		for (const nabo of [visible[viewerIndex + 1], visible[viewerIndex - 1]]) {
			const url = nabo ? previewUrl(nabo) : null;
			if (url) {
				const img = new Image();
				img.src = url;
			}
		}
	});

	// Lagring: optimistisk oppdatering, tilbakerulling ved feil.
	let saveError = $state('');
	let savingCount = $state(0);

	async function persist(image: LibraryImage, rating: number, tags: string[], flag = image.flag) {
		const before = { rating: image.rating, tags: [...image.tags], flag: image.flag };
		image.rating = rating;
		image.tags = tags;
		image.flag = flag;
		savingCount++;
		try {
			const response = await fetch(
				`/prosjekt/${ar}/${encodeURIComponent(navn)}/meta`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ file: image.file, subfolder: image.subfolder, rating, tags, flag })
				}
			);
			if (!response.ok) {
				const problem = (await response.json().catch(() => null)) as { message?: string } | null;
				throw new Error(problem?.message ?? `Lagring feilet (${response.status})`);
			}
			saveError = '';
		} catch (e) {
			image.rating = before.rating;
			image.tags = before.tags;
			image.flag = before.flag;
			saveError = (e as Error).message;
		} finally {
			savingCount--;
		}
	}

	// Tag-redigering skjer i TagEditor-komponenten.

	function isTextField(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		return (
			target.tagName === 'INPUT' ||
			target.tagName === 'TEXTAREA' ||
			target.tagName === 'SELECT' ||
			target.isContentEditable
		);
	}

	function toggleAvvis(image: LibraryImage) {
		// Avvis: rating −1 og pick −1 — flagget fjernes.
		const setter = image.rating !== -1;
		void persist(image, -1, image.tags, false);
		return setter;
	}

	// Behold/velg: sett plukkflagget — stjernene røres ikke. Flagging av et
	// avvist bilde opphever avvisningen (rating tilbake til 0).
	function toggleBehold(image: LibraryImage) {
		const setter = !image.flag;
		const rating = image.rating === -1 ? 0 : image.rating;
		void persist(image, rating, image.tags, setter);
		return setter;
	}

	// Touch-enheter: navigasjon skjer med touch, ikke piler — flag/avvis
	// flytter derfor ikke videre automatisk, og snarveis-hint skjules (CSS).
	const erTouch =
		typeof matchMedia !== 'undefined' &&
		(matchMedia('(hover: none)').matches || matchMedia('(pointer: coarse)').matches);

	// Utvelgelsesflyt: avvis og behold flytter automatisk videre til neste
	// bilde i storvisningen (kun når handlingen SETTER tilstanden, ikke ved
	// angrering, og aldri på touch-enheter). Avviste forblir i grid-et.
	function avvisOgGaaVidere(image: LibraryImage) {
		if (toggleAvvis(image) && !erTouch) stepViewer(1);
	}

	function beholdOgGaaVidere(image: LibraryImage) {
		if (toggleBehold(image) && !erTouch) stepViewer(1);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (!viewerOpen || event.defaultPrevented || isTextField(event.target)) return;
		if (event.key === 'ArrowRight') stepViewer(1);
		else if (event.key === 'ArrowLeft') stepViewer(-1);
		else if (/^[0-5]$/.test(event.key) && current) {
			void persist(current, Number(event.key), current.tags);
		} else if (event.key === 'x' && current) {
			avvisOgGaaVidere(current);
		} else if (event.key === 'v' && current) {
			beholdOgGaaVidere(current);
		} else return;
		event.preventDefault();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<header class="prosjekt-header">
	<nav class="breadcrumb" aria-label="Sti">
		<a href="/prosjekter">Prosjekter</a>
		<span class="skille" aria-hidden="true">/</span>
		<span>{ar}</span>
		<span class="skille" aria-hidden="true">/</span>
		<span aria-current="page">{navn}</span>
	</nav>
	<div class="tittel-rad">
		<h1>{navn}</h1>
		<MetaSynkKnapp ar={String(ar)} navn={navn} />
		<ProsjektPanel
			ar={String(ar)}
			navn={navn}
			beskrivelse={beskrivelse}
			prosjektTagger={prosjektTagger}
		/>
	</div>
	<p class="hint">{ar} · {images.length} bilder</p>
</header>

{#if manglendePreviews > 0}
	<PreviewGenerering ar={String(ar)} navn={navn} manglende={manglendePreviews} />
{/if}

<section class="filter" aria-label="Filtrering">
<div class="filterbar-fastsitter">
	<FilterBar bind:minRating bind:flagModus bind:visAvviste bind:kunRaw />
</div>
{#if avvisteCount > 0 || valgteCount > 0}
	<span class="tellelinje">
		{#if valgteCount > 0}<span class="valgt-teller">⚑ {valgteCount} valgt</span>{/if}
		{#if avvisteCount > 0}<span class="avvist-teller">✗ {avvisteCount} avvist</span>{/if}
	</span>
{/if}
	<div class="filter-tags" role="group" aria-label="Filtrer på tagger">
		{#each allTags as tag (tag)}
			<button
				type="button"
				class="tag-chip"
				aria-pressed={tagFilter.includes(tag)}
				onclick={() => toggleTagFilter(tag)}
			>
				{tag}
			</button>
		{/each}
	</div>
	<p class="hint filtr-status">
		{visible.length} av {images.length} vist
		{#if selectedCount > 0}
			<span class="filtr-videre">
				· {selectedCount} på {minRating >= 3 ? 'filtret' : 'rating ≥ 3'} skal videre til redigering
				{#if minRating < 3}
					<button type="button" class="link-knapp" onclick={() => (minRating = 3)}>Vis kun disse</button>
				{/if}
			</span>
		{/if}
	</p>
</section>

{#if sidecarToast}
	<p class="sidecar-toast" role="status">
		<LoaderCircleIcon class="spin" aria-hidden="true" />
		{sidecarToast === 'sjekker'
			? 'Sjekker etter endringer fra RapidRAW …'
			: 'Endringer fra RapidRAW hentet inn'}
	</p>
{/if}

{#if saveError}
	<p class="feil" role="alert">Kunne ikke lagre: {saveError}</p>
{/if}

{#if lastefeil}
	<p class="feil" role="alert">{lastefeil} <a href="/prosjekter">Tilbake til prosjektene</a>.</p>
{:else if visible.length === 0 && images.length === 0}
	<p class="tomt" role="status">
		<LoaderCircleIcon class="spin" aria-hidden="true" />
		Laster prosjektet …
	</p>
{:else if visible.length === 0}
	<p class="tomt">Ingen bilder passer filteret.</p>
{:else}
	<ul class="galleri">
		{#each visible as image, index (image.subfolder + '/' + image.file)}
			<li
				class="kort"
				data-avvist={image.rating === -1}
				data-valgt={image.flag}
				data-vis-indeks={index}
				animate:flip={{ duration: 250 }}
				in:fly={{ y: 12, duration: 220 }}
			>
				<button
					type="button"
					class="ramme-knapp"
					onclick={() => apneStorvisning(index)}
					aria-label={`Åpne ${image.file} i storvisning`}
				>
					<span class="ramme">
						{#if previewUrl(image)}
							<!-- De første bildene lastes først (fetchpriority), resten asynkront -->
							<img
								src={previewUrl(image)!}
								alt={image.file}
								style="transform: rotate({image.rotasjon ?? 0}deg){(image.rotasjon ?? 0) % 180 !== 0
									? ' scale(1.415)'
									: ''}"
								loading={index < 12 ? 'eager' : 'lazy'}
								fetchpriority={index < 12 ? 'high' : 'auto'}
								onerror={(e) => {
									// Fant ingen embedded preview heller — vis plassholder.
									const ramme = (e.currentTarget as HTMLImageElement).closest('.ramme');
									if (ramme) ramme.classList.add('uten-preview');
									(e.currentTarget as HTMLImageElement).style.display = 'none';
								}}
							/>
						{:else}
							<span class="ingen-preview" aria-hidden="true">Ingen preview</span>
						{/if}
					</span>
					<span class="kort-filnavn">{image.file}</span>
				</button>
				<div class="kort-meta">
					{#if image.rating === -1}
						<span class="avvis-merke"><CircleXIcon aria-hidden="true" /> Avvist</span>
					{:else}
						<Rating
							value={image.rating}
							deselectable
							aria-label={`Gi ${image.file} stjerner`}
							onValueChange={(value) => void persist(image, value ?? 0, image.tags)}
							getValueLabel={(value) => `${value} av 5 stjerner`}
						>
							<RatingItem>
								<StarIcon aria-hidden="true" />
							</RatingItem>
						</Rating>
					{/if}
					{#if image.flag}
						<span class="flagg-merke" title="Valgt (plukkflagg)"><FlagIcon aria-hidden="true" /> Valgt</span>
					{/if}
					{#if image.tags.length > 0}
						<span class="kort-tags">
							{#each image.tags as tag (tag)}
								<span class="tag-chip statisk">{tag}</span>
							{/each}
						</span>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}

<Dialog bind:open={viewerOpen}>
	<DialogBackdrop />
	<DialogContent initialFocus="content" class="storvisning">
		{#if current}
			<div class="storvisning-rad">
				<div class="stor-bilde">
					{#if previewUrl(current)}
						<img
							bind:this={storBildeElement}
							onload={passendeStorrelse}
							src={previewUrl(current)!}
							alt={current.file}
							style="transform: rotate({current.rotasjon ?? 0}deg); width: {storBredde ? `${storBredde}px` : 'auto'}; height: {storHoyde ? `${storHoyde}px` : 'auto'};"
						/>
					{:else}
						<span class="ingen-preview">Ingen preview for {current.file}</span>
					{/if}
				</div>
				<div class="stor-panel">
					<DialogTitle class="stor-tittel">{current.file}</DialogTitle>
					<p class="hint">{current.subfolder} · bilde {viewerIndex + 1} av {visible.length}</p>

					<div class="felt">
						<span class="felt-leder" id="rating-leder">Vurdering</span>
						<Rating
							aria-label="Vurdering"
							value={current.rating}
							deselectable
							onValueChange={(value) => void persist(current, value ?? 0, current.tags)}
						>
							<RatingItem>
								<StarIcon aria-hidden="true" />
							</RatingItem>
							</Rating>
							<span class="hint snarvei-hint">Stjerner, piltaster eller 0–5 på tastaturet</span>
							</div>

					<div class="felt">
						<span class="felt-leder" id="avvis-leder">Avvis / behold</span>
						<div class="valg-knapper">
							<AvvisKnapp avvist={current.rating === -1} onToggle={() => avvisOgGaaVidere(current)} />
							<BeholdKnapp valgt={current.flag} onToggle={() => beholdOgGaaVidere(current)} />
						</div>
						<span class="hint snarvei-hint">x avviser, v flagger — begge går videre til neste bilde. Flagget rører ikke stjernene.</span>
						<span class="hint snarvei-hint">Flagget rører ikke stjernene.</span>
					</div>

					<div class="felt">
						<span class="felt-leder" id="tags-leder">Tags</span>
						<TagEditor tags={current.tags} onAdd={(tag) => void persist(current, current.rating, [...current.tags, tag])} onRemove={(tag) => void persist(current, current.rating, current.tags.filter((t) => t !== tag))} />
					</div>

					<div class="stor-knapper">
						<Button
							type="button"
							variant="outline"
							aria-label="Roter mot klokken"
							title="Roter mot klokken"
							onclick={() => void roter(-90)}
						>
							<RotateCcwIcon aria-hidden="true" />
						</Button>
						<Button
							type="button"
							variant="outline"
							aria-label="Roter med klokken"
							title="Roter med klokken"
							onclick={() => void roter(90)}
						>
							<RotateCwIcon aria-hidden="true" />
						</Button>
						<Button type="button" disabled={viewerIndex === 0} onclick={() => stepViewer(-1)}>
							<ChevronLeftIcon aria-hidden="true" />
							Forrige
						</Button>
						<Button
							type="button"
							disabled={viewerIndex >= visible.length - 1}
							onclick={() => stepViewer(1)}
						>
							Neste
							<ChevronRightIcon aria-hidden="true" />
						</Button>
						<DialogClose aria-label="Lukk storvisning">
							<XIcon aria-hidden="true" />
						</DialogClose>
					</div>
				</div>
			</div>
		{/if}
	</DialogContent>
</Dialog>

<style>
	:global(main:has(.prosjekt-header)) {
		max-width: 96rem;
	}

	.filter {
		/* Samme sentrerte blokk som header og grid — hel layout */
		max-width: 72rem;
		margin-inline: auto;
	}

	:global(.prosjekt-panel) {
		/* Bredde til grid-et, men panel og filter trenger ikke 96 rem —
		   inputs på en halv meter er ukomfortable. */
		max-width: 64rem;
	}

	/* Mobil/touch: filterbaren er fast i bunnen av skjermen */
	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.filterbar-fastsitter {
			position: fixed;
			inset-inline: 0;
			inset-block-end: 0;
			z-index: 30;
			display: flex;
			justify-content: center;
			padding: 0.6rem 0.5rem calc(0.6rem + env(safe-area-inset-bottom));
			background: linear-gradient(to top, var(--ui-background) 55%, transparent);
		}

		:global(main:has(.prosjekt-header)) {
			padding-block-end: 5.5rem;
		}
	}

	.prosjekt-header {
		/* Samme sentrerte blokk som bilde-grid-et */
		max-width: 72rem;
		margin-inline: auto;
		margin-block-end: 1rem;
	}

	.breadcrumb {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.85rem;
		opacity: 0.75;
		margin-block-end: 0.35rem;
	}

	.breadcrumb a {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--ui-border);
	}

	.breadcrumb a:hover {
		color: var(--ui-foreground);
	}

	.breadcrumb [aria-current='page'] {
		font-weight: 600;
		color: var(--ui-foreground);
	}

	.breadcrumb .skille {
		opacity: 0.5;
	}

	.tittel-rad {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.hint {
		opacity: 0.7;
		font-size: 0.9rem;
		margin: 0;
	}

	.filter {
		display: flex;
		gap: 1.25rem;
		align-items: center;
		flex-wrap: wrap;
		padding: 0.75rem 0;
		border-block: 1px solid rgba(127, 127, 127, 0.3);
		margin-block-end: 1.25rem;
	}

	.tellelinje {
		display: flex;
		gap: 0.75rem;
		font-size: 0.85rem;
	}

	.valgt-teller {
		color: light-dark(#15803d, #4ade80);
	}

	.avvist-teller {
		color: light-dark(#b91c1c, #f87171);
	}

	.kort[data-avvist='true'] {
		opacity: 0.55;
	}

	.kort[data-avvist='true'] .ramme {
		outline: 2px solid light-dark(#b91c1c, #f87171);
	}

	.kort[data-valgt='true'] .ramme {
		outline: 2px solid light-dark(#15803d, #4ade80);
	}

	.flagg-merke {
		display: inline-flex;
		gap: 0.25rem;
		align-items: center;
		font-size: 0.8rem;
		color: light-dark(#15803d, #4ade80);
		white-space: nowrap;
	}

	.flagg-merke :global(svg) {
		width: 0.8rem;
		height: 0.8rem;
	}

	.valg-knapper {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.filter-tags {
		display: flex;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.tag-chip {
		display: inline-flex;
		gap: 0.25rem;
		align-items: center;
		padding: 0.125rem 0.5rem;
		border: 1px solid rgba(127, 127, 127, 0.5);
		border-radius: 999px;
		font-size: 0.8rem;
		background: transparent;
		color: inherit;
	}

	.tag-chip[aria-pressed='true'] {
		background: HighlightText;
		border-color: currentcolor;
	}

	.tag-chip.statisk {
		cursor: default;
	}

	.filtr-status {
		margin-inline-start: auto;
	}

	.link-knapp {
		background: none;
		border: none;
		color: inherit;
		text-decoration: underline;
		cursor: pointer;
		font: inherit;
		font-size: 0.9rem;
		padding: 0;
	}

	.galleri {
		list-style: none;
		margin-inline: auto;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr));
		gap: 1rem;
		/* Grid-et er en sentrert blokk — ikke strukket kant-til-kant */
		max-width: 72rem;
		justify-content: center;
	}

	.kort {
		min-width: 0;
	}

	/* Mobil/touch: større fliser (færre kolonner) og litt tettere rutenett */
	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.galleri {
			grid-template-columns: repeat(auto-fill, minmax(min(10rem, 100%), 1fr));
			gap: 0.75rem;
		}

		.kort :global(.kort-filnavn) {
			display: none;
		}
	}

	@media (hover: none) and (pointer: coarse) and (max-width: 34rem) {
		.galleri {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	.kort {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		padding: 0.5rem;
		border: 1px solid rgba(127, 127, 127, 0.3);
		border-radius: 0.5rem;
	}

	.kort:hover {
		border-color: currentcolor;
	}

	.ramme-knapp {
		display: block;
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		width: 100%;
	}

	.kort-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		align-items: center;
		/* Reservert rad: kort uten stjerner får samme høyde som ratede */
		min-height: 1.35rem;
	}

	.ramme {
		display: block;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		border-radius: 0.25rem;
		background: rgba(127, 127, 127, 0.12);
	}

	.ramme img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.ingen-preview {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		opacity: 0.6;
		font-size: 0.85rem;
	}

	/* Plassholder når embedded preview også feilet (img skjules av onerror);
	   klassen settes fra JS, derfor :global-wrapper for scoping */
	:global(.ramme.uten-preview)::after {
		content: 'Ingen preview';
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		opacity: 0.6;
		font-size: 0.85rem;
	}

	.kort-meta :global([data-slot='rating-item'] svg) {
		width: 1rem;
		height: 1rem;
	}

	.kort-meta :global([data-slot='rating']) {
		min-height: 1.35rem;
	}

	.kort-filnavn {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
	}

	.kort-tags {
		display: flex;
		gap: 0.25rem;
		flex-wrap: wrap;
	}

	.feil {
		color: #c62828;
	}

	/* Liten, fast toast — bakgrunnssjekk av sidecarer skal aldri ta plass
	   fra innholdet eller blokkere trykk */
	.sidecar-toast {
		position: fixed;
		inset-block-start: 4rem;
		inset-inline-end: 1rem;
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
		padding: 0.3rem 0.75rem;
		border: 1px solid var(--ui-border);
		border-radius: 999px;
		background: var(--ui-background);
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
		font-size: 0.8rem;
		z-index: 20;
		pointer-events: none;
		margin: 0;
		animation: toast-inn 0.2s ease-out;
	}

	.sidecar-toast :global(svg.spin) {
		width: 0.85rem;
		height: 0.85rem;
		animation: toast-roter 1.2s linear infinite;
	}

	@keyframes toast-inn {
		from {
			opacity: 0;
			transform: translateY(-0.3rem);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes toast-roter {
		to {
			transform: rotate(360deg);
		}
	}

	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.sidecar-toast {
			inset-inline: 1rem;
			justify-content: center;
		}
	}

	.tomt {
		opacity: 0.7;
	}

	:global([data-slot='rating-item']) {
		color: rgba(127, 127, 127, 0.45);
	}

	:global([data-slot='rating-item'][data-filled]) {
		color: #e2a336;
	}

	:global([data-slot='dialog-content'].storvisning) {
		max-width: min(94rem, 96vw);
		width: 94rem;
		max-height: 92vh;
	}

	.storvisning-rad {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18rem;
		gap: 1.25rem;
		min-height: 0;
	}

	.stor-bilde {
		display: grid;
		place-items: center;
		/* Eksplisitt høyde: roterte bilder (90/270) får da et stabilt mål å
		   tilpasses — ellers vokser boksen med bildet og målingen blir 0. */
		height: 78vh;
		background: rgba(127, 127, 127, 0.08);
		border-radius: 0.5rem;
		overflow: hidden;
	}

	.stor-bilde img {
		max-width: 100%;
		max-height: 78vh;
		object-fit: contain;
	}

	.stor-panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}

	:global(.stor-tittel) {
		font-size: 1.1rem;
		overflow-wrap: anywhere;
	}

	.felt {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.felt-leder {
		font-weight: 600;
	}

	.stor-knapper {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-block-start: auto;
	}

	/* Mobil/touch: storvisningen stables (bilde over, panel under), bildet
	   fyller mest mulig, knapper og panel komprimeres. */
	@media (hover: none) and (pointer: coarse), (max-width: 40rem) {
		.storvisning-rad {
			grid-template-columns: 1fr;
			gap: 0.5rem;
		}

		.stor-bilde img {
			max-height: 52vh;
		}

		.stor-panel {
			gap: 0.6rem;
		}

		.stor-knapper :global(button) {
			height: 2.25rem;
			padding-inline: 0.6rem;
			font-size: 0.85rem;
		}

		.stor-knapper :global(button svg) {
			width: 0.9rem;
			height: 0.9rem;
		}

		.stor-knapper :global([data-slot='dialog-close']),
		.stor-knapper :global(button.lukk) {
			margin-inline-start: auto;
		}
	}

	.avvis-merke {
		display: inline-flex;
		gap: 0.25rem;
		align-items: center;
		color: light-dark(#b91c1c, #f87171);
		font-size: 0.85rem;
		font-weight: 600;
	}

	.avvis-merke :global(svg) {
		width: 0.85rem;
		height: 0.85rem;
	}

	@media (max-width: 50rem) {
		.storvisning-rad {
			grid-template-columns: 1fr;
		}

		.stor-bilde img {
			max-height: 55vh;
		}
	}
</style>
