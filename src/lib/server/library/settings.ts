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

function dbInstans(): DatabaseSync {
	if (!db) {
		mkdirSync(dirname(DB_STI), { recursive: true });
		db = new DatabaseSync(DB_STI);
		db.exec('CREATE TABLE IF NOT EXISTS innstilling (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL)');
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
