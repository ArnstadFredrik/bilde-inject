import { error, json, type RequestHandler } from '@sveltejs/kit';
import path from 'node:path';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { libraryRoot } from '#lib/server/library/config';
import { inject } from '#lib/server/library/inject';
import { sha256Fil } from '#lib/server/library/hash';
import { sanitizeProjectName } from '#lib/server/library/paths';
import { writeSidecar } from '#lib/server/library/xmp';
import { generatePreview } from '#lib/server/library/preview';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import { treUgyldig } from '#lib/server/library/tre-cache';
import { planleggBibliotekIndeks } from '#lib/server/library/bilde-indeks';
import { debugLog, feilLog } from '#lib/server/library/log';

/**
 * Import av ÉN fil direkte inn i et prosjekt — for klienter som laster
 * opp fortløpende (fuji-transfer). Prosjektet opprettes ved behov;
 * eksisterende prosjekt fylles på (copyUnique gir kollisjonssuffiks).
 *
 * multipart:
 *  - prosjekt (påkrevd) — prosjektnavn
 *  - aar (valgfri) — overstyr år (ellers EXIF-dato, fallback nå)
 *  - fil (påkrevd) — RAF/JPEG/…
 *  - hash (valgfri) — klient-SHA256 (64 hex)
 *  - meta (valgfri) — JSON {rating, flag, tags} fra klientens sidecar;
 *    ellers skrives en tom sidecar (rating 0)
 *
 * JSON-svar: { ok, aar, prosjekt, lagretSom, mappe, preview }
 */
export const POST: RequestHandler = async ({ request }) => {
	const startTid = Date.now();
	const form = await request.formData().catch(() => null);
	if (!form) error(400, 'Forventet multipart/form-data');

	const prosjekt = String(form.get('prosjekt') ?? '').trim();
	if (!prosjekt) error(400, 'Prosjektnavn mangler');
	if (!sanitizeProjectName(prosjekt)) error(400, 'Ugyldig prosjektnavn');

	const aarRaa = form.get('aar');
	let aarOverride: number | undefined;
	if (aarRaa !== null && String(aarRaa).trim() !== '') {
		const n = Number(aarRaa);
		if (!Number.isInteger(n) || n < 1900) error(400, 'Ugyldig år');
		aarOverride = n;
	}

	const fil = form.get('fil');
	if (!(fil instanceof File) || fil.size === 0) error(400, 'Ingen fil i opplastingen');

	// Sidecarer er ALDRI bilder — en klient som pusher .xmp/.rrdata som fil
	// har en feil i pending-listen; avvis tydelig (tidligere 500 på inject).
	if (/\.(xmp|rrdata)$/i.test(fil.name)) {
		error(400, 'Sidecar-filer (.xmp/.rrdata) skal ikke lastes opp som bilder');
	}

	// Valgfri klient-meta (fra sidecaren): {rating, flag, tags} — skrives inn
	// i sidecaren ved import i stedet for tom sidecar. Ugyldig JSON = 400
	// (ikke 500). rating −1…5, flag bool, tags strengliste.
	const metaRaa = String(form.get('meta') ?? '').trim();
	let klientMeta: { rating: number; flag: boolean; tags: string[] } | undefined;
	if (metaRaa) {
		try {
			const m = JSON.parse(metaRaa) as {
				rating?: unknown;
				flag?: unknown;
				tags?: unknown;
			};
			const rating = Number(m.rating ?? 0);
			if (!Number.isInteger(rating) || rating < -1 || rating > 5) {
				error(400, 'Ugyldig meta: rating må være −1 eller 0–5');
			}
			if (m.tags !== undefined && !Array.isArray(m.tags)) {
				error(400, 'Ugyldig meta: tags må være en liste');
			}
			klientMeta = {
				rating,
				flag: m.flag === true,
				tags: Array.isArray(m.tags) ? m.tags.map(String) : []
			};
		} catch {
			error(400, 'Ugyldig meta: må være gyldig JSON');
		}
	}

	// Valgfri klient-beregnet SHA-256 (hex): pre-upload-sjekk og/eller
	// hopping over serverens egen hash-beregning. Valideres UTENFOR try:
	// error() inni try-blokken blir fanget av catch-all (HttpError arver
	// ikke Error i Kit 3) og skulle blitt 500.
	const klientHash = String(form.get('hash') ?? '').trim().toLowerCase();
	if (klientHash && !/^[0-9a-f]{64}$/.test(klientHash)) {
		error(400, 'Ugyldig hash-format (forventet 64 hex-tegn)');
	}

	const staging = await mkdtemp(path.join(tmpdir(), 'bilde-inject-api-'));
	try {
		const stagingPath = path.join(staging, sanitizeFilename(fil.name));
		await writeFile(stagingPath, Buffer.from(await fil.arrayBuffer()), { flag: 'wx' });

		// Innholdsbasert duplikatdeteksjon: hash sendes inn i inject(), som
		// avviser kjente innhold uten å skrive — og registrerer nye hash-er.
		let hash: string | undefined = klientHash || undefined;
		if (!hash) {
			try {
				hash = await sha256Fil(stagingPath);
			} catch {
				hash = undefined; // avvises da av injeksjonens egen beregning
			}
		}

		const result = await inject(
			[{ name: fil.name, path: stagingPath, ...(hash ? { hash } : {}) }],
			prosjekt,
			{ root: libraryRoot(), aarOverride }
		);

		// Duplikat: ikke en feil — klienten trenger beskjed om at filen IKKE
		// ble lastet opp, og hvor den finnes fra før.
		if (result.duplicates.length > 0) {
			const dup = result.duplicates[0];
			debugLog(`api/import/fil: duplikat avvist`, { fil: fil.name, finnesAllerede: dup.finnesAllerede });
			return json({ ok: true, duplikat: true, duplikatAv: dup.finnesAllerede, fil: fil.name });
		}

		if (result.stored.length === 0) {
			const aarsak = result.skipped[0]?.reason ?? 'ikke et støttet bildeformat';
			error(400, `Hoppet over: ${aarsak}`);
		}

		const stored = result.stored[0];
		const imagePath = path.join(result.projectDir, stored.subfolder, stored.stored);

		let preview: { ok: boolean; aarsak?: string } = { ok: true };
		try {
			await writeSidecar(imagePath, klientMeta ?? { rating: 0, tags: [] });
		} catch (e) {
			feilLog(`api/import/fil: xmp feilet for ${stored.original}`, e);
		}
		try {
			const outcome = await generatePreview(result.projectDir, stored.subfolder, stored.stored);
			if (outcome.reason) preview = { ok: false, aarsak: outcome.reason };
		} catch (e) {
			preview = { ok: false, aarsak: (e as Error).message };
		}

		// Strukturen endret seg: oppdater tre, statistikk og bilde-indeks
		treUgyldig();
		statistikkUgyldig(2_000);
		planleggBibliotekIndeks(3_000);

		debugLog(`api/import/fil: lagret ${stored.original} i ${result.projectDir}`, {
			ms: Date.now() - startTid
		});

		return json({
			ok: true,
			duplikat: false,
			aar: result.year,
			prosjekt: result.projectName,
			lagretSom: stored.stored,
			mappe: stored.subfolder,
			hash: hash ?? null,
			preview
		});
	} catch (e) {
		if (e instanceof Error && 'status' in (e as object)) throw e;
		feilLog(`api/import/fil: feilet for ${fil.name}`, e);
		error(500, (e as Error).message ?? 'Import feilet');
	} finally {
		await rm(staging, { recursive: true, force: true }).catch(() => undefined);
	}
};

function sanitizeFilename(name: string): string {
	return path.basename(name).replace(/[/\\]/g, '_');
}
