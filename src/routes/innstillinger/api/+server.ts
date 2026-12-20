import { json, type RequestHandler } from '@sveltejs/kit';
import { hentEkskluderGlobs, lagreEkskluderGlobs } from '#lib/server/library/settings';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import { treUgyldig } from '#lib/server/library/tre-cache';
import { planleggBibliotekIndeks } from '#lib/server/library/bilde-indeks';

/** Innstillinger (lagret i SQLite). For øyeblikket: ekskluderingsglobber. */
export const GET: RequestHandler = async () => {
	return json({ ekskluderGlobs: await hentEkskluderGlobs() });
};

interface InnstillingerBody {
	ekskluderGlobs?: unknown;
}

export const PUT: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as InnstillingerBody | null;
	if (!body || !Array.isArray(body.ekskluderGlobs)) {
		return json({ message: 'Forventet { ekskluderGlobs: string[] }' }, { status: 400 });
	}
	const globs = body.ekskluderGlobs.filter((g): g is string => typeof g === 'string');
	await lagreEkskluderGlobs(globs.map((g) => g.trim()).filter((g) => g !== ''));
	// Ekskluderingslisten endrer tre, statistikk og bilde-indeks:
	treUgyldig();
	statistikkUgyldig();
	planleggBibliotekIndeks(1_000, true);
	return json({ ok: true, ekskluderGlobs: await hentEkskluderGlobs() });
};
