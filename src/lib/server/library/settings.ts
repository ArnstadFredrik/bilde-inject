import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Innstillinger lagres i en liten SQLite-database (node:sqlite, ingen
 * ekstern avhengighet). Stien styres med SETTINGS_DB (compose mounter et
 * volum på /app/data slik at innstillingene overlever restart).
 */
const DB_STI = resolve(process.env.SETTINGS_DB ?? 'data/innstillinger.db');

let db: DatabaseSync | null = null;

/** Delt db-instans (bilde-indeks m.fl. bruker samme SQLite-fil). */
export function dbInstans(): DatabaseSync {
	if (!db) {
		mkdirSync(dirname(DB_STI), { recursive: true });
		db = new DatabaseSync(DB_STI);
		db.exec('CREATE TABLE IF NOT EXISTS innstilling (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL)');
		db.exec('CREATE TABLE IF NOT EXISTS cache (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL, tid INTEGER NOT NULL)');
		db.exec(`CREATE TABLE IF NOT EXISTS bilde (
			prosjekt TEXT NOT NULL,
			subfolder TEXT NOT NULL,
			fil TEXT NOT NULL,
			raw INTEGER NOT NULL DEFAULT 0,
			mtime_ms INTEGER NOT NULL DEFAULT 0,
			preview TEXT,
			rating INTEGER NOT NULL DEFAULT 0,
			flag INTEGER NOT NULL DEFAULT 0,
			tags TEXT NOT NULL DEFAULT '[]',
			rotasjon INTEGER NOT NULL DEFAULT 0,
			sidecar_mtime_ms INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (prosjekt, subfolder, fil)
		)`);
		// Migrering for db-er opprettet før rotasjon-kolonnen.
		try {
			db.exec('ALTER TABLE bilde ADD COLUMN rotasjon INTEGER NOT NULL DEFAULT 0');
		} catch {
			// Kolonnen finnes fra før.
		}
		// … og før sidecar_mtime_ms (sidecar-vaktens inkrementelle peker).
		try {
			db.exec('ALTER TABLE bilde ADD COLUMN sidecar_mtime_ms INTEGER NOT NULL DEFAULT 0');
		} catch {
			// Kolonnen finnes fra før.
		}
		// … og før hash (duplikatdeteksjon — SHA-256 av filinnholdet).
		try {
			db.exec('ALTER TABLE bilde ADD COLUMN hash TEXT');
			db.exec('CREATE INDEX IF NOT EXISTS bilde_hash ON bilde(hash)');
		} catch {
			// Kolonnen finnes fra før.
		}
		// … og før meta_endret_ms (siste-vinner-konflikten mot klienter:
		// når meta sist ble endret gjennom appen / maskin-API).
		try {
			db.exec('ALTER TABLE bilde ADD COLUMN meta_endret_ms INTEGER NOT NULL DEFAULT 0');
		} catch {
			// Kolonnen finnes fra før.
		}
		// Migreringsfase: bilder endret FR v0.9.6 har meta_endret_ms = 0,
		// men sidecar-vakten har sidecar_mtime_ms (sidecar-filens mtime) —
		// det er den beste kjente endringstiden. Idempotent og billig.
		db.exec(
			'UPDATE bilde SET meta_endret_ms = sidecar_mtime_ms WHERE meta_endret_ms = 0 AND sidecar_mtime_ms > 0'
		);
		db.exec(`CREATE TABLE IF NOT EXISTS indeks (
			prosjekt TEXT PRIMARY KEY,
			fingeravtrykk TEXT NOT NULL,
			tid INTEGER NOT NULL
		)`);
		db.exec(`CREATE TABLE IF NOT EXISTS xmp_ko (
			prosjekt TEXT NOT NULL,
			subfolder TEXT NOT NULL,
			fil TEXT NOT NULL,
			rating INTEGER NOT NULL,
			flag INTEGER NOT NULL,
			tags TEXT NOT NULL,
			PRIMARY KEY (prosjekt, subfolder, fil)
		)`);
	}
	return db;
}

function lesVerdi(nokkel: string): string | null {
	const rad = dbInstans().prepare('SELECT verdi FROM innstilling WHERE nokkel = ?').get(nokkel) as
		| { verdi: string }
		| undefined;
	return rad?.verdi ?? null;
}

function skrivVerdi(nokkel: string, verdi: string): void {
	dbInstans()
		.prepare(
			'INSERT INTO innstilling (nokkel, verdi) VALUES (?, ?) ON CONFLICT(nokkel) DO UPDATE SET verdi = excluded.verdi'
		)
		.run(nokkel, verdi);
}

/** Cache for tunge beregninger (f.eks. bibliotek-statistikk) i samme db. */
export interface CacheRad {
	verdi: string;
	tid: number;
}

export function lesCache(nokkel: string): CacheRad | null {
	const rad = dbInstans()
		.prepare('SELECT verdi, tid FROM cache WHERE nokkel = ?')
		.get(nokkel) as { verdi: string; tid: number } | undefined;
	return rad ?? null;
}

export function skrivCache(nokkel: string, verdi: string): void {
	dbInstans()
		.prepare(
			'INSERT INTO cache (nokkel, verdi, tid) VALUES (?, ?, ?) ON CONFLICT(nokkel) DO UPDATE SET verdi = excluded.verdi, tid = excluded.tid'
		)
		.run(nokkel, verdi, Date.now());
}

// Tabellen opprettes sammen med resten.
export function initDb(): void {
	dbInstans().exec(
		'CREATE TABLE IF NOT EXISTS cache (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL, tid INTEGER NOT NULL)'
	);
}

/** Standard ekskluderinger: eksporterte/ferdig redigerte bilder sorteres ut. */
export const STANDARD_EKSKLUDER = ['export', 'eksport', 'ferdig*'];

export async function hentEkskluderGlobs(): Promise<string[]> {
	try {
		const raw = lesVerdi('ekskluderGlobs');
		if (!raw) return [...STANDARD_EKSKLUDER];
		const list = JSON.parse(raw) as unknown;
		if (!Array.isArray(list)) return [...STANDARD_EKSKLUDER];
		return list.filter((g): g is string => typeof g === 'string' && g.trim() !== '');
	} catch {
		return [...STANDARD_EKSKLUDER];
	}
}

export async function lagreEkskluderGlobs(globs: string[]): Promise<void> {
	skrivVerdi('ekskluderGlobs', JSON.stringify(globs));
}

/** Enkel glob-matcher: * = hva som helst, ? = ett tegn, ellers bokstavelig (ikke store/små). */
export function globMatcher(glob: string): (navn: string) => boolean {
	const regex = new RegExp(
		`^${glob
			.trim()
			.toLowerCase()
			.replace(/[.+^${}()|[\]\\]/g, '\\$&')
			.replace(/\*/g, '.*')
			.replace(/\?/g, '.')}$`
	);
	return (navn: string) => regex.test(navn.toLowerCase());
}

export async function hentEkskluderMatchere(): Promise<Array<(navn: string) => boolean>> {
	const globs = await hentEkskluderGlobs();
	return globs.map(globMatcher);
}

/** Sann hvis mappen/filnavnet matcher en av ekskluderingsglobbene. */
export function erEkskludert(navn: string, matchere: Array<(navn: string) => boolean>): boolean {
	return matchere.some((matcher) => matcher(navn));
}
