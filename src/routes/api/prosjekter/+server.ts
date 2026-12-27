import { json, type RequestHandler } from '@sveltejs/kit';
import { hentTre } from '#lib/server/library/tre-cache';

/**
 * Lett prosjektliste for import-drawerens «eksisterende prosjekt»-valg.
 * Leses fra SQLite-tre-cachen (millisekunder) — samme kilde som
 * prosjekt-oversikten.
 */
export const GET: RequestHandler = async () => {
	const { tre } = await hentTre();
	return json({
		projects: tre.projects.map((p) => ({
			year: p.year,
			name: p.name,
			imageCount: p.imageCount
		}))
	});
};
