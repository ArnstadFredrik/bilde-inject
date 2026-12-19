import { invalidateAll } from '$app/navigation';

export type FilStatus =
	| 'kø'
	| 'opplaster'
	| 'leser'
	| 'lagret'
	| 'xmp'
	| 'preview'
	| 'ferdig'
	| 'feilet'
	| 'hoppet-over';

export interface FilFremdrift {
	status: FilStatus;
	detalj?: string;
}

export interface ImportResultat {
	aar: number;
	prosjekt: string;
	lagretAntall: number;
	hoppetOver: Array<{ name: string; reason: string }>;
	previewHoppetOver: Array<{ image: string; reason: string }>;
}

export interface ImportJobb {
	prosjektnavn: string;
	filer: string[];
	fremdrift: Record<string, FilFremdrift>;
	busy: boolean;
	/** True mens en fil lastes opp til serveren. */
	sender: boolean;
	/** Indeks på filen som lastes opp nå. */
	senderIndex: number;
	ferdige: number;
	resultat: ImportResultat | null;
	feil: string;
}

const AKTIV: ReadonlySet<FilStatus> = new Set(['opplaster', 'leser', 'lagret', 'xmp', 'preview']);

/**
 * Nåværende importjobb, eller null. Modul-nivå $state: tilstanden lever ved siden
 * av komponentene, så opplastingen fortsetter når brukeren navigerer til andre
 * sider (SvelteKits klient-router holder appen i live).
 */
let jobb = $state<ImportJobb | null>(null);

export function hentImportJobb(): ImportJobb | null {
	return jobb;
}

/** Fjerner en fullført/feilet jobb fra visningen. */
export function avsluttImportJobb(): void {
	if (!jobb?.busy) jobb = null;
}

/**
 * Starter en import i bakgrunnen og returnerer umiddelbart. Filene sendes
 * én og én — en hel mappe på 100 GB kan aldri over i én multipart-request
 * (body-limit og minne), og per-fil-opplasting tåler at enkeltfiler feiler.
 */
export function startImport(files: File[], prosjektnavn: string): void {
	if (jobb?.busy) return;
	const filnavn = files.map((file) => file.name);
	jobb = {
		prosjektnavn,
		filer: filnavn,
		fremdrift: Object.fromEntries(filnavn.map((navn) => [navn, { status: 'kø' as const }])),
		busy: true,
		sender: false,
		senderIndex: -1,
		ferdige: 0,
		resultat: null,
		feil: ''
	};
	void kjorImport(files, prosjektnavn, filnavn);
}

async function kjorImport(files: File[], prosjektnavn: string, filnavn: string[]): Promise<void> {
	if (!jobb) return;
	const oppdater = (fil: string, status: FilStatus, detalj?: string) => {
		if (!jobb) return;
		const forrige = jobb.fremdrift[fil];
		jobb.fremdrift[fil] = { status, detalj: detalj ?? forrige?.detalj };
		if (!AKTIV.has(status) && status !== 'kø') jobb.ferdige += 1;
	};

	function handleEvent(event: any) {
		if (!jobb) return;
		switch (event.type) {
			case 'start':
				break;
			case 'leser':
				oppdater(event.fil, 'leser', event.kind === 'raw' ? 'RAW' : 'bilde');
				break;
			case 'lagret':
				oppdater(event.fil, 'lagret', event.mappe);
				break;
			case 'xmp':
				oppdater(event.fil, 'xmp');
				break;
			case 'preview':
				if (event.ok) oppdater(event.fil, 'ferdig');
				else oppdater(event.fil, 'ferdig', `uten preview: ${event.aarsak}`);
				break;
			case 'hoppet-over':
				oppdater(event.fil, 'hoppet-over', event.aarsak);
				break;
			case 'feil':
				if (event.fil) oppdater(event.fil, 'feilet', event.aarsak);
				else jobb.feil = event.aarsak;
				break;
			case 'ferdig': {
				// Ett kall = én fil; resultatet akkumuleres over hele jobben.
				const forrige = jobb.resultat;
				jobb.resultat = {
					aar: forrige?.aar ?? event.aar,
					prosjekt: event.prosjekt,
					lagretAntall: (forrige?.lagretAntall ?? 0) + event.lagretAntall,
					hoppetOver: [...(forrige?.hoppetOver ?? []), ...event.hoppetOver],
					previewHoppetOver: [...(forrige?.previewHoppetOver ?? []), ...event.previewHoppetOver]
				};
				break;
			}
		}
	}

	let feilede = 0;
	for (const [index, file] of files.entries()) {
		if (!jobb) return;
		jobb.sender = true;
		jobb.senderIndex = index;
		oppdater(file.name, 'opplaster');
		try {
			const body = new FormData();
			body.set('prosjektnavn', prosjektnavn);
			body.append('filer', file);
			const response = await fetch('/import', { method: 'POST', body });
			jobb.sender = false;

			if ((response.headers.get('content-type') ?? '').includes('application/json')) {
				const data = await response.json();
				throw new Error(data.error ?? data.message ?? 'Importen feilet');
			}
			if (!response.ok || !response.body) throw new Error(`Importen feilet (${response.status})`);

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
					if (linje) handleEvent(JSON.parse(linje));
				}
			}
		} catch (e) {
			jobb.sender = false;
			feilede += 1;
			oppdater(file.name, 'feilet', (e as Error).message);
		}
	}

	if (!jobb) return;
	jobb.busy = false;
	jobb.sender = false;
	// Filene som aldri fikk sluttstatus (f.eks. ved oppkoblingstap) markeres.
	for (const navn of filnavn) {
		const rad = jobb.fremdrift[navn];
		if (rad && (rad.status === 'kø' || AKTIV.has(rad.status))) {
			jobb.fremdrift[navn] = { status: 'feilet', detalj: rad.detalj ?? 'avbrutt' };
			feilede += 1;
		}
	}
	if (feilede > 0) {
		jobb.feil = `${feilede} av ${filnavn.length} filer feilet — se detaljer.`;
	}
	// Én oppdatering av server-data til slutt, ikke per fil.
	void invalidateAll();
}
