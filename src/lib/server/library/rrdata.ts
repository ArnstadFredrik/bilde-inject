import { open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { clampRating, type ImageMeta } from './xmp';

/**
 * RapidRAW .rrdata-sidecar (JSON ved siden av bildet, f.eks. IMG_2231.NEF.rrdata).
 * Inneholder rating, flag ('pick' | 'reject' | null), tags og redigeringsdata.
 * Leses som reservemeta når bildet mangler XMP-sidecar — bibliotekets egne
 * XMP-filer har alltid forrang.
 */
export async function readRrdata(imagePath: string): Promise<ImageMeta | null> {
	try {
		const raw = await readFile(`${imagePath}.rrdata`, 'utf8');
		const data = JSON.parse(raw) as { rating?: unknown; flag?: unknown; tags?: unknown };
		const harInfo =
			typeof data.rating === 'number' ||
			typeof data.flag === 'string' ||
			Array.isArray(data.tags);
		if (!harInfo) return null;
		// RapidRAWs «reject» tilsvarer appens avvis-flagg (rating −1 + pick −1).
		const avvis = data.flag === 'reject';
		return {
			rating: avvis ? -1 : typeof data.rating === 'number' ? clampRating(data.rating) : 0,
			flag: data.flag === 'pick',
			tags: Array.isArray(data.tags)
				? data.tags.filter((tag): tag is string => typeof tag === 'string')
				: []
		};
	} catch {
		// Manglende .rrdata eller ugyldig JSON = ingen reservemeta.
		return null;
	}
}

/** Felt som merker .rrdata-filer appen har skrevet (RapidRAW ignorerer ukjente felt). */
const STEMPEL = 'bilde-inject';

interface RrdataInnhold {
	version?: number;
	rating?: number;
	flag?: string | null;
	tags?: unknown;
	adjustments?: Record<string, unknown>;
	exif?: Record<string, unknown>;
	kilde?: string;
}

/**
 * Skriver RapidRAWs .rrdata-sidecar ved siden av bildet slik at rating/flagg
 * fra appen synker i RapidRAW.
 *
 * Eksisterende .rrdata oppdateres KUN når appen selv har skrevet den (stempel)
 * og RapidRAW ikke har lagt redigeringsdata i den (tomme adjustments) — da er
 * det appens egen fil, og rating/flagg/tags oppdateres kirurgisk som i XMP-en.
 * RapidRAWs egne filer (uten stempel eller med adjustments) røres aldri.
 * Nye filer skrives med wx; kollisjon får unikt suffiks.
 */
export async function skrivRrdata(imagePath: string, meta: ImageMeta): Promise<string | null> {
	const rating = clampRating(meta.rating);
	// Appens rating −1 (avvis) = RapidRAWs flag 'reject' (ingen negativ rating der).
	const flag = rating === -1 ? 'reject' : meta.flag ? 'pick' : null;
	const data = {
		version: 1,
		rating: rating === -1 ? 0 : rating,
		flag,
		tags: Array.isArray(meta.tags) ? meta.tags : [],
		adjustments: {},
		exif: {},
		kilde: STEMPEL
	};

	const target = `${imagePath}.rrdata`;
	const eksisterende = await readFile(target, 'utf8').catch(() => null);
	if (eksisterende !== null) {
		// Finnes fra før: oppdater kun appens egne, urørte filer.
		let gammel: RrdataInnhold;
		try {
			gammel = JSON.parse(eksisterende) as RrdataInnhold;
		} catch {
			return null; // Ugyldig JSON — ikke rør en fremmed fil.
		}
		const appensEgen = gammel.kilde === STEMPEL;
		const urort = !gammel.adjustments || Object.keys(gammel.adjustments).length === 0;
		if (!appensEgen || !urort) return null;
		const oppdatert = JSON.stringify(
			{ ...gammel, rating: data.rating, flag: data.flag, tags: data.tags, kilde: STEMPEL },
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
	await handle.writeFile(JSON.stringify(data, null, 2), 'utf8');
	await handle.close();
	return target;
}
