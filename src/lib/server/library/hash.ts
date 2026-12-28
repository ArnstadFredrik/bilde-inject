import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { dbInstans } from './settings';

/**
 * Innholdsbasert duplikatdeteksjon: SHA-256 av HELE filen. Samme bilde gir
 * samme hash uansett filnavn; en redigert kopi gir ny hash (korrekt — det
 * er et nytt bilde). Strømmes i 1 MB-biter så store RAF-filer ikke fyller
 * minnet.
 */
export async function sha256Fil(sti: string): Promise<string> {
	const hash = createHash('sha256');
	await new Promise<void>((resolve, reject) => {
		const stream = createReadStream(sti, { highWaterMark: 1024 * 1024 });
		stream.on('data', (chunk) => hash.update(chunk));
		stream.on('error', reject);
		stream.on('end', () => resolve());
	});
	return hash.digest('hex');
}

/** Hvor finnes denne hashen fra før? NULL = ikke sett i biblioteket. */
export function finnesHashAllerede(hash: string): { prosjekt: string; subfolder: string; fil: string } | null {
	if (!hash) return null;
	const rad = dbInstans()
		.prepare('SELECT prosjekt, subfolder, fil FROM bilde WHERE hash = ? LIMIT 1')
		.get(hash) as { prosjekt: string; subfolder: string; fil: string } | undefined;
	return rad ?? null;
}

/** Menneskevennlig sted der bildet finnes: «2024/Sommer (bilde/x.jpg)». */
export function finnesHashBeskrivelse(hash: string): string {
	const treff = finnesHashAllerede(hash);
	if (!treff) return '';
	return `${treff.prosjekt} (${treff.subfolder}/${treff.fil})`;
}

/**
 * Antall bilder PER PROSJEKT som også finnes et annet sted i biblioteket
 * (duplikat-flagg). Én spørring; nøkkel «<år>/<navn>».
 */
export function duplikatAntallPerProsjekt(): Map<string, number> {
	const rader = dbInstans()
		.prepare(
			`SELECT a.prosjekt AS prosjekt, COUNT(DISTINCT a.rowid) AS antall
			 FROM bilde a
			 JOIN bilde b ON a.hash = b.hash AND b.rowid != a.rowid
			 WHERE a.hash IS NOT NULL
			 GROUP BY a.prosjekt`
		)
		.all() as Array<{ prosjekt: string; antall: number }>;
	return new Map(rader.map((r) => [r.prosjekt, r.antall]));
}

/**
 * Registrerer hash på bilde-raden (oppretter en minimal rad hvis indeksen
 * ikke har rukket). Kalles rett etter at en ny fil er lagret i biblioteket,
 * så et umiddelbart ny-import-forsøk av samme innhold fanges opp.
 */
export function registrerHash(prosjekt: string, subfolder: string, fil: string, hash: string): void {
	if (!hash) return;
	dbInstans()
		.prepare(
			`INSERT INTO bilde (prosjekt, subfolder, fil, raw, mtime_ms, hash)
			 VALUES (?, ?, ?, 0, 0, ?)
			 ON CONFLICT(prosjekt, subfolder, fil) DO UPDATE SET hash = excluded.hash`
		)
		.run(prosjekt, subfolder, fil, hash);
}

/**
 * Duplikat-flagg for ett prosjekt: bilder hvis hash også finnes et annet
 * sted i biblioteket (annet prosjekt, eller annen fil i samme prosjekt).
 * Nøkkel: «<subfolder>/<fil>» → hvor det også finnes.
 */
export function duplikatFlaggForProsjekt(prosjekt: string): Map<string, string> {
	const treff = dbInstans()
		.prepare(
			`SELECT a.subfolder AS subfolder, a.fil AS fil,
			        (b.prosjekt || ' (' || b.subfolder || '/' || b.fil || ')') AS annen
			 FROM bilde a
			 JOIN bilde b
			   ON a.hash = b.hash
			  AND b.rowid != a.rowid
			 WHERE a.hash IS NOT NULL AND a.prosjekt = ?
			 GROUP BY a.rowid`
		)
		.all(prosjekt) as Array<{ subfolder: string; fil: string; annen: string }>;
	const flagg = new Map<string, string>();
	for (const rad of treff) flagg.set(`${rad.subfolder}/${rad.fil}`, rad.annen);
	return flagg;
}

/** Én duplikatgruppe: samme innhold (hash) lagret flere steder. */
export interface DuplikatBilde {
	prosjekt: string;
	ar: number;
	navn: string;
	subfolder: string;
	fil: string;
	preview: string | null;
	raw: boolean;
	/** Visnings-URL for previewet (null hvis det mangler). */
	previewUrl: string | null;
}

export interface DuplikatGruppe {
	hash: string;
	bilder: DuplikatBilde[];
}

/**
 * ALLE duplikatgruppene i biblioteket — samme innhold på flere steder
 * (typisk importert før duplikatdeteksjonen kom i v0.7.0). Les-only:
 * oversikten peker videre til prosjektene; appen sletter aldri.
 */
export function hentDuplikatGrupper(): DuplikatGruppe[] {
	const db = dbInstans();
	const hasher = db
		.prepare(
			`SELECT hash FROM bilde WHERE hash IS NOT NULL
			 GROUP BY hash HAVING COUNT(*) > 1
			 ORDER BY MIN(mtime_ms) DESC`
		)
		.all() as Array<{ hash: string }>;
	const alle = db
		.prepare(
			`SELECT prosjekt, subfolder, fil, preview, raw FROM bilde WHERE hash = ?
			 ORDER BY prosjekt, subfolder, fil`
		);
	const grupper: DuplikatGruppe[] = [];
	for (const { hash } of hasher) {
		const rader = alle.all(hash) as Array<{
			prosjekt: string;
			subfolder: string;
			fil: string;
			preview: string | null;
			raw: number;
		}>;
		const bilder: DuplikatBilde[] = rader.map((r) => {
			const [arStr, ...navnDeler] = r.prosjekt.split('/');
			const navn = navnDeler.join('/');
			return {
				prosjekt: r.prosjekt,
				ar: Number(arStr),
				navn,
				subfolder: r.subfolder,
				fil: r.fil,
				preview: r.preview,
				raw: r.raw === 1,
				previewUrl: r.preview
					? `/prosjekt/${arStr}/${encodeURIComponent(navn)}/preview/${r.preview}`
					: null
			};
		});
		grupper.push({ hash, bilder });
	}
	return grupper;
}
