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
