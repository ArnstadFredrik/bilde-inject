import { readFile } from 'node:fs/promises';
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
