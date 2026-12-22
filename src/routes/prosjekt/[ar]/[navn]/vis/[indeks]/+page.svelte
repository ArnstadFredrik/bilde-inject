<script lang="ts">
	import { goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { ChevronLeftIcon, ChevronRightIcon, CircleXIcon, FlagIcon, RotateCcwIcon, RotateCwIcon, XIcon } from '@lucide/svelte';
	import { StarIcon } from '@lucide/svelte';
	import type { LibraryImage } from '#lib/server/library/scan';
	import { haptikk } from '#lib/client/haptikk';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Rute-parametre kan være undefined i typene — de finnes alltid her.
	const ar = $derived(page.params.ar ?? '');
	const navn = $derived(page.params.navn ?? '');

	// Filtrer-parametre fra prosjekt-siden (query) — samme semantikk der.
	let minRating = $state(0);
	let visAvviste = $state(false);
	let flagModus = $state<'alle' | 'flagget' | 'uflagget'>('alle');
	let tagFilter = $state<string[]>([]);
	let kunRaw = $state(true);
	// Indeks i den filtrerte lista.
	let indeks = $state(0);
	let initialisert = $state(false);
	// Stjerner som én knapp + drop-up (mobil bunnlinje).
	let stjerneApen = $state(false);

	$effect(() => {
		if (initialisert) return;
		const q = new URLSearchParams(location.search);
		minRating = Number(q.get('min') ?? 0) || 0;
		const fm = q.get('fm');
		flagModus = fm === 'flagget' || fm === 'uflagget' ? fm : 'alle';
		visAvviste = q.get('av') === '1';
		tagFilter = (q.get('tags') ?? '').split(',').filter(Boolean);
		kunRaw = q.get('raw') !== 'alle';
		const sti = location.pathname.split('/').filter(Boolean);
		indeks = Number(sti.at(-1)) || 0;
		initialisert = true;
	});

	// Lokal kopi: persist oppdaterer direkte uten å skanne hele biblioteket.
	let images = $state<LibraryImage[]>([]);
	$effect(() => {
		void data.prosjekt.then((r) => {
			if (r.ok) images = r.images;
		});
	});

	const visible = $derived(
		images.filter((image) => {
			if (kunRaw && !image.raw) return false;
			if (image.rating === -1) return visAvviste && tagFilter.every((tag) => image.tags.includes(tag));
			if (image.rating < minRating) return false;
			if (flagModus === 'flagget' && !image.flag) return false;
			if (flagModus === 'uflagget' && image.flag) return false;
			return tagFilter.every((tag) => image.tags.includes(tag));
		})
	);
	const current = $derived(visible[Math.min(indeks, visible.length - 1)] ?? null);

	function step(delta: number) {
		const neste = indeks + delta;
		if (neste < 0 || neste >= visible.length) return;
		indeks = neste;
		haptikk('light');
		stjerneApen = false;
		nullstillZoom();
		oppdaterUrl();
	}

	function oppdaterUrl() {
		const url = `/prosjekt/${ar}/${encodeURIComponent(navn)}/vis/${indeks}${queryStreng()}`;
		replaceState(url, {});
	}

	function queryStreng(): string {
		const q = new URLSearchParams();
		if (minRating) q.set('min', String(minRating));
		if (flagModus !== 'alle') q.set('fm', flagModus);
		if (visAvviste) q.set('av', '1');
		if (tagFilter.length) q.set('tags', tagFilter.join(','));
		const s = q.toString();
		return s ? `?${s}` : '';
	}

	function tilbake() {
		// Send med sist viste indeks så grid-et scroller dit ved lukking
		stjerneApen = false;
		void goto(`/prosjekt/${ar}/${encodeURIComponent(navn)}?vis=${indeks}`);
	}

	// Manglende webp → on-demand embedded preview fra RAW-filen (exiftool).
	// mappe= forteller tjeneren hvor bildet bor (skanningen vet det).
	const previewUrl = (image: LibraryImage) =>
		image.preview
			? `/prosjekt/${ar}/${encodeURIComponent(navn)}/preview/${encodeURIComponent(image.preview)}`
			: `/prosjekt/${ar}/${encodeURIComponent(navn)}/preview-embedded/${encodeURIComponent(image.file)}?mappe=${encodeURIComponent(image.subfolder)}`;

	// Samme persist som prosjekt-siden: optimistisk, rollback ved feil.
	let saveError = $state('');
	async function persist(image: LibraryImage, rating: number, tags: string[], flag = image.flag) {
		const before = { rating: image.rating, tags: [...image.tags], flag: image.flag };
		image.rating = rating;
		image.tags = tags;
		image.flag = flag;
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
		}
	}

	// Avvis og flagg uten auto-navigering — på mobil navigerer brukeren selv.
	function toggleAvvis(image: LibraryImage) {
		haptikk('medium');
		void persist(image, image.rating === -1 ? 0 : -1, image.tags, false);
	}
	function toggleBehold(image: LibraryImage) {
		const setter = !image.flag;
		void persist(image, image.rating === -1 ? 0 : image.rating, image.tags, setter);
		return setter;
	}

	// Sveip: høyre/venstre = neste/forrige. Terskel skiller mot vertikal rulling.
	// Pinch-zoom: 2 fingre skalerer og panorerer; zoomet bilde panoreres med én
	// finger, og sveip er deaktivert til zoomen er tilbakestilt.
	let skala = $state(1);
	let panX = $state(0);
	let panY = $state(0);
	let pinchAktiv = $state(false);
	let pinchStartAvstand = 0;
	let pinchStartSkala = 1;
	let pinchMidtX = 0;
	let pinchMidtY = 0;
	let forrigeX = 0;
	let forrigeY = 0;
	const zoomet = $derived(skala > 1.01);

	function avstand(t: TouchList): number {
		const dx = t[0].clientX - t[1].clientX;
		const dy = t[0].clientY - t[1].clientY;
		return Math.hypot(dx, dy);
	}

	function klemPan() {
		const maksX = ((skala - 1) * innerWidth) / 2;
		const maksY = ((skala - 1) * innerHeight) / 2;
		panX = Math.max(-maksX, Math.min(maksX, panX));
		panY = Math.max(-maksY, Math.min(maksY, panY));
	}

	function nullstillZoom() {
		skala = 1;
		panX = 0;
		panY = 0;
		pinchAktiv = false;
	}

	function iOverlay(target: EventTarget | null): boolean {
		return target instanceof HTMLElement && !!target.closest('.bunn, .topp');
	}

	let startXPunkt = 0;
	let startYPunkt = 0;
	let sisteTapTid = 0;
	let sisteTapX = 0;
	let sisteTapY = 0;
	function touchStart(event: TouchEvent) {
		if (iOverlay(event.target)) return;
		if (event.touches.length === 2) {
			pinchAktiv = true;
			pinchStartAvstand = avstand(event.touches) || 1;
			pinchStartSkala = skala;
			pinchMidtX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
			pinchMidtY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
		}
		forrigeX = event.touches[0].clientX;
		forrigeY = event.touches[0].clientY;
		startXPunkt = forrigeX;
		startYPunkt = forrigeY;
	}
	function touchFlytt(event: TouchEvent) {
		if (iOverlay(event.target)) return;
		if (pinchAktiv && event.touches.length === 2) {
			const d = avstand(event.touches) || 1;
			skala = Math.max(1, Math.min(5, pinchStartSkala * (d / pinchStartAvstand)));
			const midtX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
			const midtY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
			panX += midtX - pinchMidtX;
			panY += midtY - pinchMidtY;
			pinchMidtX = midtX;
			pinchMidtY = midtY;
			klemPan();
		} else if (event.touches.length === 1 && zoomet) {
			// Zoomet: én finger panorerer bildet i stedet for å sveipe
			const x = event.touches[0].clientX;
			const y = event.touches[0].clientY;
			panX += x - forrigeX;
			panY += y - forrigeY;
			forrigeX = x;
			forrigeY = y;
			klemPan();
		} else if (event.touches.length === 1) {
			forrigeX = event.touches[0].clientX;
			forrigeY = event.touches[0].clientY;
		}
	}
	function touchSlutt(event: TouchEvent) {
		if (iOverlay(event.target)) return;
		if (event.touches.length === 0) {
			const varPinch = pinchAktiv;
			pinchAktiv = false;
			if (skala <= 1.01) nullstillZoom();
			if (varPinch || zoomet) return; // aldri sveip rett etter/under pinch
		}
		if (zoomet || pinchAktiv) return;
		const x = event.changedTouches[0].clientX;
		const y = event.changedTouches[0].clientY;
		const dx = x - startXPunkt;
		const dy = y - startYPunkt;
		// Dobbelttrykk på bildet flagger det (som hjerte i sosiale apper).
		// Kandidaten må være et EKTE trykk: total bevegelse under 15 px —
		// raske sveip registreres aldri som trykk og flagger aldri.
		const bevegelse = Math.hypot(x - startXPunkt, y - startYPunkt);
		const naa = Date.now();
		if (bevegelse < 15 && naa - sisteTapTid < 350 && Math.hypot(x - sisteTapX, y - sisteTapY) < 40) {
			sisteTapTid = 0;
			if (current && toggleBehold(current)) {
				visFlaggAnimasjon();
				haptikk('success');
			}
			return;
		}
		if (bevegelse < 15) {
			sisteTapTid = naa;
			sisteTapX = x;
			sisteTapY = y;
		}
		if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
			step(dx < 0 ? 1 : -1);
			return;
		}
		// Sveip nedover lukker visningen (tilbake til grid-et)
		if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) {
			haptikk('soft');
			void tilbake();
		}
	}

	// Hjerte-idiomet: flagg-ikonet poper midt på bildet ved dobbelttrykk
	let flaggAnimasjon = $state(false);
	let flaggAnimasjonTimer: ReturnType<typeof setTimeout> | undefined;
	function visFlaggAnimasjon() {
		flaggAnimasjon = true;
		clearTimeout(flaggAnimasjonTimer);
		flaggAnimasjonTimer = setTimeout(() => (flaggAnimasjon = false), 650);
	}

	// Forhåndshent nabo-bildene så sveip føles umiddelbart
	$effect(() => {
		if (!zoomet) {
			for (const nabo of [visible[indeks + 1], visible[indeks - 1]]) {
				const url = nabo ? previewUrl(nabo) : null;
				if (url) {
					const img = new Image();
					img.src = url;
				}
			}
		}
	});
	function dobbeltklikk() {
		nullstillZoom();
	}

	// Visningsrotasjon (db-persistert, ±90° per trykk) — ingen XMP-redigering.
	let bildeElement: HTMLImageElement | null = $state(null);

	function passendeStorrelse(): void {
		// CSS max-width/max-height begrenser boksen FØR rotasjon, så 90/270
		// ville flyte utenfor. Beregn eksplisitt bredde/høyde slik at den
		// ROTERTE boksen passer: bytt ledd når rotasjon er 90/270.
		const img = bildeElement;
		if (!img || !img.naturalWidth) return;
		const omrade = img.parentElement;
		if (!omrade) return;
		const natW = img.naturalWidth;
		const natH = img.naturalHeight;
		const byttet = ((current?.rotasjon ?? 0) % 180) !== 0;
		const effW = byttet ? natH : natW;
		const effH = byttet ? natW : natH;
		const s = Math.min(omrade.clientWidth / effW, omrade.clientHeight / effH, 1);
		img.style.width = `${Math.round(natW * s)}px`;
		img.style.height = `${Math.round(natH * s)}px`;
	}

	$effect(() => {
		// Når rotasjon eller bilde endres: kalkuler passerende storrelse.
		void current?.rotasjon;
		void current?.file;
		passendeStorrelse();
	});

	async function roter(delta: -90 | 90) {
		if (!current) return;
		haptikk('selection');
		current.rotasjon = (((current.rotasjon ?? 0) + delta) % 360 + 360) % 360;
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
			// db-innstillingen mislyktes — lokal rotasjon beholdes for sesjonen.
		}
	}
</script>

<svelte:head><title>{navn} · bilde {indeks + 1}</title></svelte:head>

<!-- Drop-up lukkes ved trykk utenfor stjerne-knappen -->
<svelte:window
	onpointerdown={(e) => { if (!(e.target instanceof Element) || !e.target.closest('.rating-wrapper')) stjerneApen = false; }}
	onkeydown={(e) => {
		if (e.key === 'Escape') stjerneApen = false;
		else if (e.key === 'r') void roter(90); // med klokken
		else if (e.key === 'R') void roter(-90); // mot klokken
	}}
/>

{#if current}
	<div class="visning">
		<header class="topp">
			<button type="button" class="ikonknapp" aria-label="Tilbake til prosjektet" onclick={tilbake}>
				<XIcon aria-hidden="true" />
			</button>
			<span class="posisjon">{indeks + 1} / {visible.length}</span>
			<span class="filnavn">{current.file}</span>
			<button
				type="button"
				class="ikonknapp"
				aria-label="Roter mot klokken"
				onclick={() => void roter(-90)}
			>
				<RotateCcwIcon aria-hidden="true" />
			</button>
			<button
				type="button"
				class="ikonknapp"
				aria-label="Roter med klokken"
				onclick={() => void roter(90)}
			>
				<RotateCwIcon aria-hidden="true" />
			</button>
		</header>

		<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_element_interactions -->
		<div
			class="bildeomrade"
			ontouchstart={touchStart}
			ontouchmove={touchFlytt}
			ontouchend={touchSlutt}
			ontouchcancel={touchSlutt}
			ondblclick={dobbeltklikk}
		>
			{#if previewUrl(current)}
				<img
					bind:this={bildeElement}
					src={previewUrl(current)!}
					alt={current.file}
					onload={passendeStorrelse}
					style="transform: rotate({current.rotasjon ?? 0}deg) translate({panX}px, {panY}px) scale({skala});"
				/>
			{:else}
				<span class="ingen-preview">Ingen preview for {current.file}</span>
			{/if}
			{#if flaggAnimasjon}
				<span class="flagg-burst" aria-hidden="true">
					<FlagIcon aria-hidden="true" />
				</span>
			{/if}

			<nav class="bunn" aria-label="Bildehandlinger">
				<button
					type="button"
					class="ikonknapp"
					aria-label="Forrige bilde"
					disabled={indeks === 0}
					onclick={() => step(-1)}
				>
					<ChevronLeftIcon aria-hidden="true" />
				</button>
				<div class="rating-wrapper">
					<button
						type="button"
						class="ikonknapp stjerner"
						aria-label={current.rating > 0 ? `Vurdering ${current.rating} av 5 stjerner — endre` : 'Vurdering — velg stjerner'}
						aria-expanded={stjerneApen}
						aria-haspopup="menu"
						onclick={() => (stjerneApen = !stjerneApen)}
					>
						<StarIcon aria-hidden="true" />
						<span class="stjerner-antall">{current.rating === -1 ? 0 : current.rating}</span>
					</button>
					{#if stjerneApen}
						<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
						<div class="drop-up" role="menu" aria-label="Velg antall stjerner">
							{#each [5, 4, 3, 2, 1, 0] as n (n)}
								<button
									type="button"
									role="menuitemradio"
									aria-checked={(current.rating === -1 ? 0 : current.rating) === n}
									class="drop-valg"
									onclick={() => {
										haptikk('selection');
										stjerneApen = false;
										void persist(current, n, current.tags);
									}}
								>
									<span class="drop-stjerner" aria-hidden="true">{n > 0 ? '★'.repeat(n) : '–'}</span>
									<span class="drop-tekst">{n === 0 ? 'Nullstill' : `${n} stjerner`}</span>
								</button>
							{/each}
						</div>
					{/if}
				</div>
				<button
					type="button"
					class="ikonknapp flagg"
					aria-pressed={current.flag}
					aria-label={current.flag ? 'Fjern flagg' : 'Flagg bildet'}
					onclick={() => {
						haptikk('success');
						toggleBehold(current);
					}}
				>
					<FlagIcon aria-hidden="true" />
				</button>
				<button
					type="button"
					class="ikonknapp avvis"
					aria-pressed={current.rating === -1}
					aria-label={current.rating === -1 ? 'Angre avvisning' : 'Avvis bildet'}
					onclick={() => toggleAvvis(current)}
				>
					<CircleXIcon aria-hidden="true" />
				</button>
				<button
					type="button"
					class="ikonknapp"
					aria-label="Neste bilde"
					disabled={indeks >= visible.length - 1}
					onclick={() => step(1)}
				>
					<ChevronRightIcon aria-hidden="true" />
				</button>
			</nav>
		</div>

		{#if saveError}
			<p class="feil" role="alert">{saveError}</p>
		{/if}
	</div>
{:else if images.length === 0}
	<div class="visning tom" role="status">
		<p>Laster prosjektet …</p>
	</div>
{:else}
	<div class="visning tom">
		<p>Ingen bilder passer filteret.</p>
		<button type="button" onclick={tilbake}>Tilbake til prosjektet</button>
	</div>
{/if}

<style>
	.visning {
		position: fixed;
		inset: 0;
		display: flex;
		flex-direction: column;
		background: #000;
		color: #fff;
		z-index: 50;
	}

	.topp {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 0.6rem 0.75rem;
		background: rgba(0, 0, 0, 0.55);
		position: absolute;
		inset-inline: 0;
		inset-block-start: 0;
		z-index: 2;
	}

	.posisjon {
		font-variant-numeric: tabular-nums;
		font-size: 0.85rem;
		white-space: nowrap;
	}

	.filnavn {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
		opacity: 0.85;
		/* Skyv roter-knappene (flyttet hit fra bunnlinjen) mot høyre */
		margin-inline-end: auto;
	}

	.rating-wrapper {
		position: relative;
		display: inline-flex;
	}

	.stjerner {
		gap: 0.15rem;
		padding-inline: 0.55rem;
		width: auto;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		font-size: 0.95rem;
	}

	.stjerner :global(svg) {
		width: 1rem;
		height: 1rem;
		fill: currentColor;
		color: #e2a336;
	}

	.stjerner[aria-expanded='true'] {
		background: rgba(255, 255, 255, 0.25);
	}

	/* Drop-up: sentrert midt på skjermen, over bunnlinjen — knappen sitter
	   varierende, så fixed mot viewporten er den eneste stabile forankringen */
	.drop-up {
		position: fixed;
		inset-block-end: calc(4.3rem + env(safe-area-inset-bottom));
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		min-width: 10rem;
		padding: 0.25rem;
		border-radius: 0.6rem;
		background: rgba(20, 20, 20, 0.95);
		box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5);
		z-index: 3;
	}

	.drop-valg {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		padding: 0.5rem 0.6rem;
		border: none;
		border-radius: 0.4rem;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
		text-align: left;
		white-space: nowrap;
	}

	.drop-valg:hover,
	.drop-valg[aria-checked='true'] {
		background: rgba(255, 255, 255, 0.15);
	}

	.drop-stjerner {
		color: #e2a336;
		letter-spacing: 0.1rem;
		min-width: 5.5rem;
	}

	.drop-tekst {
		font-size: 0.85rem;
		opacity: 0.85;
	}

	.ikonknapp {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.5rem;
		height: 2.5rem;
		border: none;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.12);
		color: inherit;
		cursor: pointer;
		flex: none;
	}

	.ikonknapp:disabled {
		opacity: 0.35;
	}

	.ikonknapp:active {
		background: rgba(255, 255, 255, 0.25);
	}

	.ikonknapp :global(svg) {
		width: 1.25rem;
		height: 1.25rem;
	}

	.ikonknapp.flagg[aria-pressed='true'] {
		background: light-dark(#15803d, #4ade80);
		color: #000;
	}

	.ikonknapp.avvis[aria-pressed='true'] {
		background: light-dark(#b91c1c, #f87171);
		color: #000;
	}

	.bildeomrade {
		flex: 1;
		display: grid;
		place-items: center;
		min-height: 0;
		position: relative;
		/* Appen håndterer alle berøringer selv: pinch = zoom, én finger =
		   sveip/pan — nettleserens egne bevegelser er avslått. */
		touch-action: none;
		overflow: hidden;
	}

	.bildeomrade img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		will-change: transform;
	}

	/* Flagg-burst ved dobbelttrykk (hjerte-idiomet) */
	.flagg-burst {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
		z-index: 2;
		animation: burst 0.65s ease-out forwards;
	}

	.flagg-burst :global(svg) {
		width: 5rem;
		height: 5rem;
		color: light-dark(#15803d, #4ade80);
		filter: drop-shadow(0 2px 12px rgba(0, 0, 0, 0.5));
		fill: currentColor;
	}

	@keyframes burst {
		0% {
			transform: scale(0.4);
			opacity: 0;
		}
		35% {
			transform: scale(1.25);
			opacity: 1;
		}
		70% {
			transform: scale(1);
			opacity: 1;
		}
		100% {
			transform: scale(1.05);
			opacity: 0;
		}
	}

	.ingen-preview {
		opacity: 0.7;
	}

	/* Overlay nede i bildet: navigasjon + flagg + avvis + rating.
	   Godt med luft mellom avvis og neste — lett å trykke feil på mobil. */
	.bunn {
		position: absolute;
		inset-inline: 0;
		inset-block-end: 0;
		display: flex;
		gap: 0.65rem;
		align-items: center;
		justify-content: center;
		padding: 0.6rem 0.4rem calc(0.6rem + env(safe-area-inset-bottom));
		background: linear-gradient(to top, rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0));
		z-index: 2;
	}

	.bunn :global(button[aria-label='Neste bilde']) {
		margin-inline-start: 0.35rem;
	}

	.feil {
		position: absolute;
		inset-block-start: 3rem;
		inset-inline: 0;
		text-align: center;
		color: #f87171;
		margin: 0;
	}
</style>
