import { json, type RequestHandler } from '@sveltejs/kit';
import { hentTre } from '#lib/server/library/tre-cache';
import { duplikatAntallPerProsjekt } from '#lib/server/library/hash';

/**
 * Lett prosjektliste for import-drawerens «eksisterende prosjekt»-valg.
 * Leses fra SQLite-tre-cachen (millisekunder) — samme kilde som
 * prosjekt-oversikten. `duplikater` = antall bilder i prosjektet som
 * også finnes et annet sted i biblioteket (0 = ingen kjente).
 */
export const GET: RequestHandler = async () => {
	const { tre } = await hentTre();
	const duplikater = duplikatAntallPerProsjekt();
	return json({
		projects: tre.projects.map((p) => ({
			year: p.year,
			name: p.name,
			imageCount: p.imageCount,
			duplikater: duplikater.get(`${p.year}/${p.name}`) ?? 0
		}))
	});
};
