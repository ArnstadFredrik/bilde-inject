import { open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { clampRating, type ImageMeta } from './xmp';

/**
 * RapidRAW .rrdata-sidecar (JSON ved siden av bildet, f.eks. IMG_2231.NEF.rrdata).
 * Inneholder rating, flag ('pick' | 'reject' | null), tags og redigeringsdata.
 * Leses som reservemeta når bildet mangler XMP-sidecar — bibliotekets egne
 * XMP-filer har alltid forrang.
 */

/**
 * Normaliserer RapidRAWs tag-formater til appens flate tags:
 * - `tags`-feltet er flate strenger med «user:»-prefiks (brukertagger) og
 *   «color:»-prefiks (fargemerkelapper — hoppes over, det er ikke tags).
 * - `keywords`-feltet er hierarkipaths der nivåene skilles med «|»
 *   (samme konvensjon som Lightrooms hierarchicalSubject).
 * Dedupliserer case-insensitivt og bevarer første skrivemåte.
 */
function normaliserTags(raw: unknown): string[] {
	const ut: string[] = [];
	const sett = new Set<string>();
	const leggTil = (tag: string) => {
		const ren = tag.trim();
		if (!ren) return;
		if (ren.startsWith('color:')) return;
		const utenPrefiks = ren.startsWith('user:') ? ren.slice('user:'.length) : ren;
		if (!utenPrefiks) return;
		const nokkel = utenPrefiks.toLowerCase();
		if (sett.has(nokkel)) return;
		sett.add(nokkel);
		ut.push(utenPrefiks);
	};
	if (!Array.isArray(raw)) return ut;
	for (const element of raw) {
		if (typeof element === 'string') {
			leggTil(element);
		} else if (Array.isArray(element)) {
			const sti = element.filter((d): d is string => typeof d === 'string').join('|');
			if (sti) leggTil(sti);
		}
	}
	return ut;
}

/** RapidRAWs user-tag-konvensjon: flate strenger med «user:»-prefiks. */
function rrdataTags(tags: string[]): string[] {
	return tags.map((tag) => `user:${tag}`);
}

/** RapidRAWs keywords-konvensjon: hierarkipaths, ett nivå per tag («|»). */
function rrdataKeywords(tags: string[]): string[][] {
	return tags.map((tag) => tag.split('|'));
}

export async function readRrdata(imagePath: string): Promise<ImageMeta | null> {
	return (await lesRrdata(imagePath)).meta;
}

export interface RrdataLesning {
	/** Normalisert rating/flag/tags, eller null hvis filen mangler/er ugyldig. */
	meta: ImageMeta | null;
	/** True når filen er skrevet av appen («kilde»-stempelet). */
	stemplet: boolean;
}

/** Leser .rrdata med stempel-markør — synken trenger å vite hvem som eier filen. */
export async function lesRrdata(imagePath: string): Promise<RrdataLesning> {
	try {
		const raw = await readFile(`${imagePath}.rrdata`, 'utf8');
		const data = JSON.parse(raw) as {
			rating?: unknown;
			flag?: unknown;
			tags?: unknown;
			keywords?: unknown;
			kilde?: unknown;
		};
		const harInfo =
			typeof data.rating === 'number' ||
			typeof data.flag === 'string' ||
			Array.isArray(data.tags) ||
			Array.isArray(data.keywords);
		if (!harInfo) return { meta: null, stemplet: false };
		// RapidRAWs «reject» tilsvarer appens avvis-flagg (rating −1 + pick −1).
		const avvis = data.flag === 'reject';
		// tags-feltet (flat, med prefikser) har forrang; keywords er fallback.
		const tags = normaliserTags(data.tags);
		const keywords = normaliserTags(data.keywords);
		return {
			meta: {
				rating: avvis ? -1 : typeof data.rating === 'number' ? clampRating(data.rating) : 0,
				flag: data.flag === 'pick',
				tags: tags.length > 0 ? tags : keywords
			},
			stemplet: data.kilde === 'bilde-inject'
		};
	} catch {
		// Manglende .rrdata eller ugyldig JSON = ingen reservemeta.
		return { meta: null, stemplet: false };
	}
}

/** Felt som merker .rrdata-filer appen har skrevet (RapidRAW ignorerer ukjente felt). */
const STEMPEL = 'bilde-inject';

interface RrdataInnhold {
	version?: number;
	rating?: number;
	flag?: string | null;
	tags?: unknown;
	keywords?: unknown;
	adjustments?: Record<string, unknown>;
	exif?: Record<string, unknown>;
	kilde?: string;
}

/**
 * Skriver RapidRAWs .rrdata-sidecar ved siden av bildet slik at rating/flagg
 * fra appen synker i RapidRAW.
 *
 * Tre tilfeller:
 * - Ny fil: skrives komplett med stempel.
 * - App-stempledt fil: rating/flag/tags/keywords oppdateres (i RapidRAWs
 *   tag-konvensjon), mens RapidRAWs adjustments/exif bevares ordrett — den
 *   bevarer våre felt omvendt (verifisert e2e).
 * - RapidRAWs egne filer (uten stempel): KUN rating og flagg oppdateres,
 *   alt annet (tags, keywords, adjustments, exif) røres ikke — appen skal
 *   aldri stryke data den ikke eier.
 * Ugyldig JSON nektles alltid. Nye filer skrives med wx.
 */
export async function skrivRrdata(imagePath: string, meta: ImageMeta): Promise<string | null> {
	const rating = clampRating(meta.rating);
	// Appens rating −1 (avvis) = RapidRAWs flag 'reject' (ingen negativ rating der).
	const flag = rating === -1 ? 'reject' : meta.flag ? 'pick' : null;
	const tags = Array.isArray(meta.tags) ? meta.tags : [];

	const target = `${imagePath}.rrdata`;
	const eksisterende = await readFile(target, 'utf8').catch(() => null);
	if (eksisterende !== null) {
		let gammel: RrdataInnhold;
		try {
			gammel = JSON.parse(eksisterende) as RrdataInnhold;
		} catch {
			return null; // Ugyldig JSON — ikke rør en fremmed fil.
		}
		if (gammel.kilde === STEMPEL) {
			const oppdatert = JSON.stringify(
				{
					...gammel,
					rating: rating === -1 ? 0 : rating,
					flag,
					tags: rrdataTags(tags),
					keywords: rrdataKeywords(tags),
					kilde: STEMPEL
				},
				null,
				2
			);
			await writeFile(target, oppdatert, 'utf8');
			return target;
		}
		// RapidRAWs egen fil: kirurgisk rating/flagg, ingenting annet røres.
		const oppdatert = JSON.stringify(
			{ ...gammel, rating: rating === -1 ? 0 : rating, flag },
			null,
			2
		);
		await writeFile(target, oppdatert, 'utf8');
		return target;
	}

	const handle = await open(target, 'wx').catch((error) => {
		if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
		return null;
	});
	if (!handle) return null;
	await handle.writeFile(
		JSON.stringify(
			{
				version: 1,
				rating: rating === -1 ? 0 : rating,
				flag,
				tags: rrdataTags(tags),
				keywords: rrdataKeywords(tags),
				adjustments: {},
				exif: {},
				kilde: STEMPEL
			},
			null,
			2
		),
		'utf8'
	);
	await handle.close();
	return target;
}
