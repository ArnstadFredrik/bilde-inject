import { invalidateAll } from '$app/navigation';
import type { AarModus, FilFremdrift, FilStatus } from '@arnstadfredrik/bilde-ui';
import { hentSamtidige } from './opplastingsinnstillinger.svelte';

// FilStatus/FilFremdrift eies nå av den felles ui-pakken (samme type brukes
// i fuji-transfer) — re-eksporteres her så appens eksisterende importer
// fortsetter å virke.
export type { FilStatus, FilFremdrift } from '@arnstadfredrik/bilde-ui';

export type JobbFase = 'stager' | 'venter-aar' | 'fullforer' | 'ferdig';

export type { AarModus } from '@arnstadfredrik/bilde-ui';

// FilFremdrift er også re-eksportert fra pakken (se over) — her brukes
// typen importert fra pakken i resten av modulen.

export interface ImportResultat {
	aar: number;
	prosjekt: string;
	lagretAntall: number;
	hoppetOver: Array<{ name: string; reason: string }>;
	duplikater: Array<{ name: string; finnesAllerede: string }>;
	previewHoppetOver: Array<{ image: string; reason: string }>;
}

export interface ImportJobb {
	id: string;
	prosjektnavn: string;
	/**
	 * Mål-år ved import inn i et eksisterende prosjekt (null = nytt
	 * prosjekt, år avgjøres av EXIF/år-valget som før).
	 */
	maalAar: number | null;
	filer: string[];
	fremdrift: Record<string, FilFremdrift>;
	busy: boolean;
	fase: JobbFase;
	/** Antall filer som lastes opp til serveren akkurat nå (0 = ingen). */
	senderAntall: number;
	/** Filnavn på bildet som behandles akkurat nå (settes av 'leser'-hendelsen). */
	aktivFil: string | null;
	/** Distinkte EXIF-år funnet under staging (sortert). */
	aarFunnet: number[];
	/** Fase-tellere for fremdriftsvisning. */
	stagetAntall: number;
	/** Byte-total for staging-opplastingen (for tidsestimat). */
	totalByte: number;
	/** Byte lastet opp hittil (fullførte filer + filer under opplasting). */
	opplastetByte: number;
	/** Tidspunkt første opplasting startet (epoch ms), eller null. */
	opplastStart: number | null;
	/**
	 * Fartsprøver for hele opplastingsjobben: {tid, opplastetByte} per
	 * fremdriftshendelse, nyest sist. ETA for HELE jobben regnes ut av
	 * siste ~5 sekunder av disse (enkeltfilenes fremdrift mater vinduet).
	 */
	fartProever: Array<{ tid: number; byte: number }>;
	exifAntall: number;
	xmpAntall: number;
	previewAntall: number;
	ferdige: number;
	resultat: ImportResultat | null;
	feil: string;
}

const AKTIV: ReadonlySet<FilStatus> = new Set(['opplaster', 'leser', 'lagret', 'xmp', 'preview']);

/**
 * Lesbar feil fra et feilsvar: prøv JSON {message}, fall tilbake til
 * HTTP-kode + en snutt av svarteksten (f.eks. SvelteKits CSRF-blokkmelding)
 * i stedet for en kryptisk «JSON Parse error: Unexpected identifier».
 */
function feilTekst(status: number, bodyTekst: string): string {
	try {
		const problem = JSON.parse(bodyTekst || '{}') as { message?: string };
		if (problem.message) return problem.message;
	} catch {
		// Ikke JSON — bruk svarteksten direkte.
	}
	const snippet = bodyTekst.trim().slice(0, 100);
	if (snippet.startsWith('Cross-site')) {
		return `Tjeneren blokkerte forespørselen (403, CSRF). Oppdater siden og prøv igjen — hvis det vedvarer må ORIGIN i containeren matche adressen du åpner appen på.`;
	}
	return snippet ? `Staging feilet (${status}): ${snippet}` : `Staging feilet (${status})`;
}

/**
 * Jobb-id uten crypto.randomUUID: den finnes bare i secure contexts
 * (https/localhost), og iOS Safari over http://<lan-ip> mangler den —
 * da krasjet startImport rett etter at klar-listen var tømt, og
 * draweren forsvant uten at importen startet.
 */
function nyJobbId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
		// UUID v4-format av tilfeldige bytes — getRandomValues finnes også
		// i ikke-sikre kontekster.
		const b = crypto.getRandomValues(new Uint8Array(16));
		b[6] = (b[6] & 0x0f) | 0x40;
		b[8] = (b[8] & 0x3f) | 0x80;
		const hex = [...b].map((x) => x.toString(16).padStart(2, '0'));
		return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
	}
	return `jobb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Nåværende importjobb, eller null. Modul-nivå $state: tilstanden lever ved siden
 * av komponentene, så opplastingen fortsetter når brukeren navigerer til andre
 * sider (SvelteKits klient-router holder appen i live).
 */
let jobb = $state<ImportJobb | null>(null);

/**
 * Filer valgt i dropsonen som ennå ikke er startet (vises i draweren
 * som «klar til import» før prosjektnavn + start).
 */
let klareFiler = $state<File[]>([]);

export function settKlareFiler(filer: File[]): void {
	klareFiler = filer;
}

export function hentKlareFiler(): File[] {
	return klareFiler;
}

export function hentImportJobb(): ImportJobb | null {
	return jobb;
}

/** Fjerner en fullført/feilet jobb fra visningen. */
export function avsluttImportJobb(): void {
	if (!jobb?.busy) jobb = null;
	klareFiler = [];
}

/** Avbryter en jobb som venter på år-valg; stagede filer ryddes av serveren. */
export function avbrytImport(): void {
	if (!jobb || jobb.fase !== 'venter-aar') return;
	for (const [navn, rad] of Object.entries(jobb.fremdrift)) {
		if (rad.status === 'kø' || rad.status === 'opplaster') {
			jobb.fremdrift[navn] = { status: 'feilet', detalj: 'avbrutt' };
		}
	}
	jobb.busy = false;
	jobb.fase = 'ferdig';
	jobb.feil = 'Importen ble avbrutt.';
}

/**
 * Starter en import i bakgrunnen og returnerer umiddelbart. Fase 1 stager
 * filene på serveren (én POST per fil, EXIF-år leses der) — deretter spørres
 * brukeren om års-strukturen bare hvis bunken spenner over flere år.
 *
 * `maalAar` settes ved import inn i et EKSISTERENDE prosjekt: da brukes
 * prosjektets år (modus fast) og år-valget hoppes over — filene havner i
 * samme prosjektmappe med kollisjonssikre navn, ingenting overskrives.
 */
export function startImport(files: File[], prosjektnavn: string, maalAar?: number): void {
	if (jobb?.busy) return;
	klareFiler = []; // draweren viser jobb-statusen fra nå av
	const id = nyJobbId();
	const filnavn = files.map((file) => file.name);
	jobb = {
		id,
		prosjektnavn,
		maalAar: typeof maalAar === 'number' ? maalAar : null,
		filer: filnavn,
		fremdrift: Object.fromEntries(filnavn.map((navn) => [navn, { status: 'kø' as const }])),
		busy: true,
		fase: 'stager',
		senderAntall: 0,
		aktivFil: null,
		aarFunnet: [],
		stagetAntall: 0,
		totalByte: files.reduce((sum, file) => sum + file.size, 0),
		opplastetByte: 0,
		opplastStart: null,
		fartProever: [],
		exifAntall: 0,
		xmpAntall: 0,
		previewAntall: 0,
		ferdige: 0,
		resultat: null,
		feil: ''
	};
	void kjorStaging(files, prosjektnavn, filnavn);
}

/**
 * Opplasting med XHR i stedet for fetch: XHR gir ekte opplastingsprosent
 * (upload.onprogress), noe fetch ikke tilbyr for multipart-bodies.
 */
function postMedFremdrift(
	url: string,
	body: FormData,
	paaFremdrift: (prosent: number, lastetByte: number) => void
): Promise<{ status: number; bodyTekst: string }> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open('POST', url);
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) {
				paaFremdrift(
					Math.min(100, Math.round((e.loaded / e.total) * 100)),
					e.loaded
				);
			}
		};
		xhr.onload = () => resolve({ status: xhr.status, bodyTekst: xhr.responseText });
		xhr.onerror = () => reject(new Error('Nettverksfeil under opplasting'));
		xhr.onabort = () => reject(new Error('Opplasting avbrutt'));
		xhr.send(body);
	});
}

/** Antall fartsprøver som beholdes i vinduet (ca. 5 s ved hyppige hendelser). */
const MAKS_FARTPROEVER = 40;

async function kjorStaging(files: File[], prosjektnavn: string, filnavn: string[]): Promise<void> {
	if (!jobb) return;
	let stagedOk = 0;
	// Byte fra filer som er ferdig opplastet (vellykket eller ikke) — ETA
	// skal ikke telle dem med som gjenstående.
	let ferdigByte = 0;
	// Lastet byte per fil som er under opplasting akkurat nå.
	const aktive = new Map<string, number>();
	let nesteIndex = 0;

	function sumAktive(): number {
		let sum = 0;
		for (const lastet of aktive.values()) sum += lastet;
		return sum;
	}

	/** Registrerer en fartsprøve for hele jobben (kalles per fremdriftshendelse). */
	function fartsproeve(): void {
		if (!jobb) return;
		jobb.fartProever.push({ tid: Date.now(), byte: jobb.opplastetByte });
		if (jobb.fartProever.length > MAKS_FARTPROEVER) {
			jobb.fartProever = jobb.fartProever.slice(-MAKS_FARTPROEVER);
		}
	}

	async function lastOppEn(file: File): Promise<void> {
		if (!jobb) return;
		jobb.senderAntall += 1;
		if (!jobb.opplastStart) jobb.opplastStart = Date.now();
		jobb.fremdrift[file.name] = { status: 'opplaster', opplastet: 0 };
		try {
			const body = new FormData();
			body.set('jobb', jobb.id);
			body.set('navn', file.name);
			body.append('fil', file);
			const { status, bodyTekst } = await postMedFremdrift(
				'/import/stage',
				body,
				(prosent, lastet) => {
					if (!jobb) return;
					jobb.fremdrift[file.name] = { status: 'opplaster', opplastet: prosent };
					aktive.set(file.name, lastet);
					jobb.opplastetByte = ferdigByte + sumAktive();
					fartsproeve();
				}
			);
			if (status < 200 || status >= 300) {
				throw new Error(feilTekst(status, bodyTekst));
			}
			const info = JSON.parse(bodyTekst) as { aar: number | null; duplikat?: string | null };
			stagedOk += 1;
			jobb.stagetAntall += 1;
			// Duplikat kjent allerede ved opplasting: varsles i køen med en
			// gang — fullføringen avviser den siden (serveren har siste ord).
			const duplikat = info.duplikat || '';
			jobb.fremdrift[file.name] = {
				status: duplikat ? 'duplikat' : 'staget',
				detalj: duplikat ? `finnes i ${duplikat}` : String(info.aar ?? 'ukjent år')
			};
			if (info.aar !== null && !jobb.aarFunnet.includes(info.aar)) {
				jobb.aarFunnet = [...jobb.aarFunnet, info.aar].sort((a, b) => a - b);
			}
		} catch (e) {
			if (jobb) {
				jobb.fremdrift[file.name] = { status: 'feilet', detalj: (e as Error).message };
			}
		} finally {
			aktive.delete(file.name);
			ferdigByte += file.size;
			if (jobb) {
				jobb.senderAntall = Math.max(0, jobb.senderAntall - 1);
				jobb.opplastetByte = ferdigByte + sumAktive();
			}
		}
	}

	// Arbeiderpool: antallet styres av innstillingen (tannhjulet i
	// draweren), og leses ved jobbstart — endring midt i en pågående jobb
	// gjelder fra neste import.
	const antallArbeidere = Math.min(hentSamtidige(), files.length);
	await Promise.all(
		Array.from({ length: antallArbeidere }, async () => {
			for (;;) {
				if (!jobb || nesteIndex >= files.length) return;
				const file = files[nesteIndex];
				nesteIndex += 1;
				await lastOppEn(file);
			}
		})
	);

	if (!jobb) return;

	if (stagedOk === 0) {
		jobb.busy = false;
		jobb.fase = 'ferdig';
		jobb.feil = 'Ingen filer kunne stages — se detaljer.';
		return;
	}
	// Import inn i et eksisterende prosjekt: prosjektets år gjelder, EXIF-
	// årene og år-valget hoppes over.
	if (jobb.maalAar !== null) {
		jobb.fase = 'venter-aar';
		jobb.senderAntall = 0;
		startFullforing({ modus: 'fast', aar: jobb.maalAar });
		return;
	}
	// Flerårs-bunter: brukeren velger struktur før noe lander i biblioteket.
	if (jobb.aarFunnet.length > 1) {
		jobb.fase = 'venter-aar';
		jobb.senderAntall = 0;
		return;
	}
	// Auto-videre ved 0 eller 1 år: fasen må først til venter-aar, siden
	// startFullforing krever den (ellers henger importen i «stager» for godt).
	jobb.fase = 'venter-aar';
	jobb.senderAntall = 0;
	const aar = jobb.aarFunnet[0];
	startFullforing({ modus: aar === undefined ? 'exif' : 'fast', aar });
}

/** Fullfører en jobb som venter på år-valg. */
export function startFullforing(valg: { modus: AarModus; aar?: number }): void {
	if (!jobb || jobb.fase !== 'venter-aar') return;
	jobb.fase = 'fullforer';
	void kjorFullforing(valg);
}

async function kjorFullforing(valg: { modus: AarModus; aar?: number }): Promise<void> {
	if (!jobb) return;
	const oppdater = (fil: string, status: FilStatus, detalj?: string) => {
		if (!jobb) return;
		const forrige = jobb.fremdrift[fil];
		// Sluttstatuser kan komme to ganger (preview + ferdig-hendelsen):
		// tell bare første gang. «staget» er opplasting ferdig, ikke en
		// import-sluttstatus — den skal ikke blokkere første telling.
		const varAlleredeSlutt =
			forrige &&
			!AKTIV.has(forrige.status) &&
			forrige.status !== 'kø' &&
			forrige.status !== 'staget' &&
			// stage-duplikat er ikke en slutstatus — fullføringens duplikat-
			// hendelse er det, og den skal telle én gang (deretter «ferdig»).
			forrige.status !== 'duplikat';
		jobb.fremdrift[fil] = { status, detalj: detalj ?? forrige?.detalj };
		if (!varAlleredeSlutt && !AKTIV.has(status) && status !== 'kø') jobb.ferdige += 1;
	};

	let sisteInvalidering = 0;
	function invaliderJevnt() {
		if (!jobb) return;
		const naa = Date.now();
		if (naa - sisteInvalidering > 3000) {
			sisteInvalidering = naa;
			void invalidateAll();
		}
	}

	// Watchdog: en død keep-alive-forbindelse kan svelge POST-en i det stille
	// (serveren mottar den aldri, fetch henger for alltid). Abort etter 30 s
	// uten data, og prøv én gang til hvis ingen hendelser er mottatt.
	const STALL_MS = 30_000;
	let hendelserMottatt = 0;

	function handleEvent(event: any) {
		if (!jobb) return;
		hendelserMottatt += 1;
		switch (event.type) {
			case 'start':
				break;
			case 'leser':
				if (jobb) {
					jobb.aktivFil = event.fil;
					jobb.exifAntall += 1;
				}
				oppdater(event.fil, 'leser', event.kind === 'raw' ? 'RAW' : 'bilde');
				break;
			case 'lagret':
				oppdater(event.fil, 'lagret', event.mappe);
				break;
			case 'xmp':
				if (jobb) jobb.xmpAntall += 1;
				oppdater(event.fil, 'xmp');
				break;
			case 'preview':
				if (jobb) jobb.previewAntall += 1;
				if (event.ok) oppdater(event.fil, 'ferdig');
				else oppdater(event.fil, 'ferdig', `uten preview: ${event.aarsak}`);
				break;
			case 'hoppet-over':
				oppdater(event.fil, 'hoppet-over', event.aarsak);
				break;
			case 'duplikat':
				oppdater(event.fil, 'duplikat', `finnes i ${event.finnesAllerede}`);
				break;
			case 'feil':
				if (event.fil) oppdater(event.fil, 'feilet', event.aarsak);
				else jobb.feil = event.aarsak;
				break;
			case 'ferdig':
				oppdater(event.fil, 'ferdig');
				// Prosjektet opprettes så snart første fil er inne — da kan
				// gjennomgangen starte mens resten importeres.
				if (!jobb.resultat) {
					jobb.resultat = {
						aar: event.aar,
						prosjekt: event.prosjekt,
						lagretAntall: 0,
						hoppetOver: [],
						duplikater: [],
						previewHoppetOver: []
					};
				}
				invaliderJevnt();
				break;
			case 'fullfort':
				if (jobb.resultat) {
					jobb.resultat.lagretAntall = event.lagretAntall;
					jobb.resultat.hoppetOver = event.hoppetOver;
					jobb.resultat.duplikater = event.duplikater ?? [];
					jobb.resultat.previewHoppetOver = event.previewHoppetOver;
				}
				break;
		}
	}

	for (let forsøk = 1; forsøk <= 2; forsøk++) {
		const abort = new AbortController();
		let vekkerklokke: ReturnType<typeof setTimeout> | undefined;
		const nullstillVekkerklokke = () => {
			clearTimeout(vekkerklokke);
			vekkerklokke = setTimeout(() => abort.abort(), STALL_MS);
		};
		try {
			nullstillVekkerklokke();
			const response = await fetch('/import/fullfor', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					jobb: jobb.id,
					prosjektNavn: jobb.prosjektnavn,
					modus: valg.modus,
					aar: valg.aar
				}),
				signal: abort.signal
			});
			nullstillVekkerklokke();
			if (!response.ok || !response.body) {
				const problem = (await response.json().catch(() => null)) as { message?: string } | null;
				throw new Error(
					problem?.message ??
						(response.status === 403
							? 'Tjeneren avviste fullføringen (403) — ORIGIN i containeren må matche adressen du åpner appen på.'
							: `Fullføring feilet (${response.status})`)
				);
			}
			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			for (;;) {
				const { done, value } = await reader.read();
				nullstillVekkerklokke();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				let linjeslutt: number;
				while ((linjeslutt = buffer.indexOf('\n')) >= 0) {
					const linje = buffer.slice(0, linjeslutt).trim();
					buffer = buffer.slice(linjeslutt + 1);
					if (linje) handleEvent(JSON.parse(linje));
				}
			}
			break;
		} catch (e) {
			clearTimeout(vekkerklokke);
			const varStall = (e as Error).name === 'AbortError';
			// Retry er bare trygt hvis serveren aldri startet behandlingen
			// (ingen hendelser mottatt) — ellers kan filer bli dobbelt-importert.
			if (hendelserMottatt > 0 || forsøk === 2) {
				if (jobb) {
					jobb.feil = varStall
						? 'Mistet kontakten med tjeneren under import — last siden på nytt for å se hva som ble lagret.'
						: (e as Error).message;
				}
				break;
			}
			console.warn(`[bilde-inject] fullfor: svar uteble (${forsøk}. forsøk), prøver igjen`);
		}
	}

	if (jobb) {
		jobb.busy = false;
		jobb.fase = 'ferdig';
		for (const [navn, rad] of Object.entries(jobb.fremdrift)) {
			if (rad.status === 'kø' || AKTIV.has(rad.status)) {
				jobb.fremdrift[navn] = { status: 'feilet', detalj: rad.detalj ?? 'avbrutt' };
			}
		}
	}
	void invalidateAll();
}
