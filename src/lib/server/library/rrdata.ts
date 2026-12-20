import { open, readFile } from 'node:fs/promises';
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

/**
 * Skriver RapidRAWs .rrdata-sidecar ved siden av bildet slik at rating/flagg
 * fra appen synker i RapidRAW. Eksisterende .rrdata røres ALDRI (wx) — den kan
 * inneholde RapidRAWs redigeringsdata, og den som eier den er RapidRAW selv:
 * brukerens rating i slike tilfeller lever videre i XMP-sidecaren.
 * Kollisjon får unikt suffiks (samme regel som XMP-sidecaren).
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
		exif: {}
	};

	let target = `${imagePath}.rrdata`;
	const handle = await open(target, 'wx').catch(async (error) => {
		if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
		// Finnes fra før (RapidRAWs redigeringsdata) — aldri rør. XMP har ratingen.
		return null;
	});
	if (!handle) return null;
	try {
		await handle.writeFile(JSON.stringify(data, null, 2), 'utf8');
	} catch {
		// Navnekollisjon i øyeblikket mellom wx og skriv — unikt suffiks.
		target = `${imagePath}-${crypto.randomUUID()}.rrdata`;
		const ny = await open(target, 'wx');
		await ny.writeFile(JSON.stringify(data, null, 2), 'utf8');
		await ny.close();
	}
	await handle.close();
	return target;
}
