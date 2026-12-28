import path from 'node:path';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dateTaken } from './exiftool';
import { finnesHashBeskrivelse, sha256Fil } from './hash';
import { classify, sanitizeFilename } from './paths';
import type { IncomingFilePath } from './inject';

export interface StageFileInfo {
	/** Originalt filnavn. */
	navn: string;
	kind: 'raw' | 'bilde';
	/** EXIF-år lest ved staging, eller null. */
	aar: number | null;
	/** SHA-256 av filinnholdet (duplikatdeteksjon). */
	hash: string;
	/** Hvor innholdet finnes fra før, hvis det er et duplikat ('' = nytt bilde). */
	duplikat: string;
}

export interface StagedJob {
	id: string;
	dir: string;
	filer: Map<string, StageFileInfo & { filnavn: string }>;
	opprettet: number;
}

/** Staging- jobber i minnet; filene ligger på tmp (utenfor biblioteket). */
const jobber = new Map<string, StagedJob>();

const MAX_ALDER_MS = 24 * 60 * 60 * 1000;
const STAGING_PREFIX = 'bilde-inject-staging-';

/**
 * Rydder staging-mapper fra jobber som aldri ble fullført: mappen i tmp
 * slettes når den er eldre enn 24 timer (tmp er ikke biblioteket, så
 * invarianten om aldri-å-slette gjelder ikke her).
 */
async function sweepGamle(): Promise<void> {
	const tmp = tmpdir();
	const entries = await readdir(tmp).catch(() => []);
	for (const entry of entries) {
		if (!entry.startsWith(STAGING_PREFIX)) continue;
		const full = path.join(tmp, entry);
		const info = await stat(full).catch(() => null);
		if (info && Date.now() - info.mtimeMs > MAX_ALDER_MS) {
			await rm(full, { recursive: true, force: true });
		}
	}
	for (const [id, job] of jobber) {
		if (Date.now() - job.opprettet > MAX_ALDER_MS) jobber.delete(id);
	}
}

function jobDir(id: string): string {
	return path.join(tmpdir(), `${STAGING_PREFIX}${id}`);
}

function validerId(id: string): string {
	if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) throw new Error('Ugyldig jobb-id');
	return id;
}

export function finnJobb(id: string): StagedJob | undefined {
	return jobber.get(validerId(id));
}

/** Pågående opprettelser (single-flight): parallelle stage-kall deler én jobb. */
const opprettelser = new Map<string, Promise<StagedJob>>();

async function opprettJobb(id: string): Promise<StagedJob> {
	// Pågående opprettelse først: den som venter på promise-en får også med
	// seg mkdir — jobber-registreringen skjer synkront, men mappen finnes
	// ikke fysisk før opprettelsen er ferdig.
	const pågår = opprettelser.get(id);
	if (pågår) return pågår;
	const eksisterende = jobber.get(id);
	if (eksisterende) return eksisterende;
	// Opprett deterministisk mappe under tmpdir med id i navnet.
	const dir = path.join(tmpdir(), `${STAGING_PREFIX}${id}`);
	const job: StagedJob = { id, dir, filer: new Map(), opprettet: Date.now() };
	const promise = (async () => {
		// Registrer i Map-en SYNKRONT (første await), så parallelle kall
		// ikke rekker å opprette hver sin jobb og overskrive hverandre.
		jobber.set(id, job);
		try {
			await sweepGamle();
			await mkdir(dir, { recursive: true });
		} catch (e) {
			jobber.delete(id);
			throw e;
		} finally {
			opprettelser.delete(id);
		}
		return job;
	})();
	opprettelser.set(id, promise);
	return promise;
}

/** Stager én fil for en jobb: lagres på tmp, EXIF-år leses, returneres som info.
 * `klientHash` (valgfri): SHA-256 hex klienten har beregnet lokalt — da
 * hopper serveren over egen hash-beregning og bruker denne direkte. */
export async function stageFil(
	jobId: string,
	navn: string,
	data: Buffer,
	klientHash?: string
): Promise<StageFileInfo> {
	const id = validerId(jobId);
	const job = await opprettJobb(id);
	const kind = classify(navn);
	if (kind === 'other') throw new Error(`${navn}: ikke et støttet bildeformat`);
	const mappe: StageFileInfo['kind'] = kind === 'raw' ? 'raw' : 'bilde';
	const safe = sanitizeFilename(navn) || 'bilde';
	// Kollisjonssikring hvis to filer heter det samme
	const eksisterende = [...job.filer.keys()];
	let filnavn = safe;
	let attempt = 1;
	while (eksisterende.includes(filnavn)) {
		const ext = path.extname(safe);
		const base = ext ? safe.slice(0, -ext.length) : safe;
		filnavn = `${base}-${attempt}${ext}`;
		attempt += 1;
	}
	const target = path.join(job.dir, filnavn);
	await writeFile(target, data, { flag: 'wx', mode: 0o600 });

	let aar: number | null = null;
	try {
		const dato = await dateTaken(target);
		aar = dato?.getFullYear() ?? null;
	} catch {
		aar = null;
	}
	// Innholdsbasert duplikatdeteksjon: hash lagres i jobb-metadata og kan
	// gjenbrukes av fullføringen; treff i biblioteket varsles allerede NÅ,
	// før importen er startet (draweren viser «Duplikat — finnes i …»).
	let hash = '';
	let duplikat = '';
	if (klientHash && /^[0-9a-f]{64}$/.test(klientHash)) {
		hash = klientHash;
	} else {
		// ugyldig/avvikende klient-hash: falt tilbake på egen beregning,
		// som allerede fanger avvik (f.eks. delvis opplasting)
		try {
			hash = await sha256Fil(target);
		} catch {
			hash = '';
		}
	}
	if (hash) {
		try {
			duplikat = finnesHashBeskrivelse(hash);
		} catch {
			duplikat = '';
		}
	}
	const info: StageFileInfo & { filnavn: string } = { navn, kind: mappe, aar, hash, duplikat, filnavn };
	job.filer.set(navn, info);
	return info;
}

/** Stagede filer klar for fullføring, som IncomingFilePath for inject(). Hash-ene gjenbrukes. */
export function hentStagedeFiler(id: string): Array<IncomingFilePath & { aar: number | null; hash?: string }> {
	const job = finnJobb(id);
	if (!job) throw new Error('Finner ikke staging-jobben');
	return [...job.filer.values()].map((f) => ({
		name: f.navn,
		path: path.join(job.dir, f.filnavn),
		aar: f.aar,
		...(f.hash ? { hash: f.hash } : {})
	}));
}

/** Fjerner en staging-jobb (mappen på tmp + minne). */
export async function ryddJobb(id: string): Promise<void> {
	const job = jobber.get(validerId(id));
	if (!job) return;
	jobber.delete(id);
	await rm(job.dir, { recursive: true, force: true });
}

/** Lesehjelper for tester og fullførings-endepunktet. */
export async function lesStagetFil(id: string, navn: string): Promise<Buffer> {
	const job = finnJobb(id);
	if (!job) throw new Error('Finner ikke staging-jobben');
	const info = job.filer.get(navn);
	if (!info) throw new Error(`Finner ikke ${navn} i staging`);
	return readFile(path.join(job.dir, info.filnavn));
}
