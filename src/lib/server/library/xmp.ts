import { open, readFile, stat, writeFile } from 'node:fs/promises';

export interface ImageMeta {
	/** −1 = avvis, 0–5 = stjerner. */
	rating: number;
	tags: string[];
	/** Plukkflagg (xmpDM:pick=1) — uavhengig av stjernene. */
	flag?: boolean;
	/**
	 * Prosjektbeskrivelse (dc:description, LangAlt x-default).
	 * undefined = la eksisterende beskrivelse i sidecaren stå urørt;
	 * tom streng = fjern den.
	 */
	beskrivelse?: string;
}

/** Normaliserer tags: trimmet, uten tomme. */
function normalizeTags(tags: string[]): string[] {
	return tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0);
}

const BOM = '\uFEFF';

export function sidecarPath(imagePath: string): string {
	return `${imagePath}.xmp`;
}

function escapeXml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

function unescapeXml(value: string): string {
	return value
		.replaceAll('&quot;', '"')
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&amp;', '&');
}

function bagXml(tags: string[]): string {
	const normalized = normalizeTags(tags);
	if (normalized.length === 0) return '<rdf:Bag/>';
	const items = normalized.map((tag) => `  <rdf:li>${escapeXml(tag)}</rdf:li>`).join('');
	return `<rdf:Bag>${items}</rdf:Bag>`;
}

export function sidecarTemplate(meta: ImageMeta, now: Date): string {
	const rating = clampRating(meta.rating);
	const flag = meta.flag ?? false;
	return `${BOM}<?xpacket begin="${BOM}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Bilde Inject">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"
    xmlns:lr="http://ns.adobe.com/lightroom/1.0/"
   xmp:Rating="${rating}"
   xmp:MetadataDate="${now.toISOString()}"
   xmpDM:pick="${pickForMeta(rating, flag)}">
${beskrivelseElement(meta.beskrivelse)}   <dc:subject>
    ${bagXml(meta.tags)}
   </dc:subject>
   <lr:hierarchicalSubject>
    ${bagXml(meta.tags)}
   </lr:hierarchicalSubject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>
`;
}

/** dc:description (LangAlt) for prosjektbeskrivelsen, eller tom streng hvis udefinert. */
function beskrivelseElement(beskrivelse: string | undefined): string {
	if (beskrivelse === undefined) return '';
	return `   <dc:description>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">${escapeXml(beskrivelse)}</rdf:li>
    </rdf:Alt>
   </dc:description>
`;
}

/**
 * xmpDM:pick er Adobes Dynamic Media-plukkflagg (samme konvensjon som
 * RapidRAW og digiKam leser): 1 = plukket, −1 = avvist, 0 = hverken eller.
 * Avvis (rating −1) vinner over flagget; flagget er uavhengig av stjernene.
 */
function pickForMeta(rating: number, flag: boolean): number {
	if (rating === -1) return -1;
	return flag ? 1 : 0;
}

export function clampRating(rating: number): number {
	if (!Number.isInteger(rating) || rating < -1 || rating > 5) {
		throw new Error(`Rating må være −1 (avvis) eller et heltall 0–5, fikk ${rating}`);
	}
	return rating;
}

/**
 * Oppretter eller oppdaterer sidecaren til et bilde. Oppretter aldri noe hvis
 * selve bildefilen mangler, og nye sidecarer skrives med wx (aldri overskriv).
 * Eksisterende sidecar oppdateres kirurgisk (rating/tags) — resten av XMP-en
 * (f.eks. redigeringsdata skrevet av Lightroom) får lov å leve i fred.
 */
export async function writeSidecar(imagePath: string, meta: ImageMeta): Promise<string> {
	const rating = clampRating(meta.rating);
	const target = sidecarPath(imagePath);
	const image = await stat(imagePath).catch(() => null);
	if (!image || !image.isFile()) {
		throw new Error(`Finner ikke bildefilen ${imagePath} — sidecar nekter å skrive`);
	}
	const handle = await open(target, 'wx').catch((error) => {
		if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
		throw error;
	});
	const normalized: ImageMeta = {
		rating,
		tags: normalizeTags(meta.tags),
		flag: meta.flag ?? false,
		beskrivelse: meta.beskrivelse
	};
	if (handle) {
		const template = sidecarTemplate(normalized, new Date());
		await handle.writeFile(template, 'utf8');
		await handle.close();
		return target;
	}
	const existing = await readFile(target, 'utf8');
	const updated = applyMeta(existing, normalized, imagePath);
	await writeFile(target, updated, 'utf8');
	return target;
}

/** Erstatter kun xmp:Rating, xmpDM:pick og dc:subject i en eksisterende XMP-pakke. */
export function applyMeta(xmp: string, meta: ImageMeta, source: string): string {
	const rating = clampRating(meta.rating);
	const flag = meta.flag ?? false;
	let result = xmp;

	// Selvlukkende <rdf:Description …/> (Lightroom-stil for tomme pakker)
	// foldes ut til et par, ellers har elementbarn (dc:subject osv.) ingen
	// plass og de senere greinene kaster «ukjent XMP-struktur».
	result = result.replace(/(<rdf:Description\b[^>]*?)\s*\/>/g, '$1></rdf:Description>');

	if (/xmp:Rating="-?[0-9]"/.test(result)) {
		result = result.replace(/xmp:Rating="-?[0-9]"/, `xmp:Rating="${rating}"`);
	} else if (/<xmp:Rating\b[^>]*>\s*-?[0-9]\s*<\/xmp:Rating>/.test(result)) {
		result = result.replace(
			/<xmp:Rating\b[^>]*>\s*-?[0-9]\s*<\/xmp:Rating>/,
			`<xmp:Rating>${rating}</xmp:Rating>`
		);
	} else if (/<rdf:Description\b[^>]*>/.test(result)) {
		result = result.replace(/<rdf:Description\b([^>]*?)\/?>/, `<rdf:Description$1 xmp:Rating="${rating}">`);
	} else {
		throw new Error(`Kan ikke sette rating i sidecar for ${source}: ukjent XMP-struktur`);
	}

	// Hold xmpDM:pick i sync (Adobe Dynamic Media-konvensjon, lest av bl.a.
	// RapidRAW og digiKam): avvis → −1, flagg → 1, ellers 0. RapidRAW kan
	// skrive pick på nytt og etterlate gamle forekomster (ulovlig XML med
	// duplikat-attributt), så alle eksisterende fjernes og nøyaktig én settes
	// inn rett etter xmp:Rating — eller i rdf:Description-taggen hvis Rating
	// er i elementform.
	const pick = pickForMeta(rating, flag);
	result = result.replace(/\s?xmpDM:pick="-?[0-9]"/g, '');
	if (/xmp:Rating="-?[0-9]"/.test(result)) {
		result = result.replace(/xmp:Rating="-?[0-9]"/, `xmp:Rating="${rating}" xmpDM:pick="${pick}"`);
	} else if (/<rdf:Description\b[^>]*>/.test(result)) {
		result = result.replace(/<rdf:Description\b([^>]*?)\/?>/, `<rdf:Description$1 xmpDM:pick="${pick}">`);
	}

	// Prosjektbeskrivelse (dc:description, LangAlt x-default). undefined =
	// urørt (per-bilde-beskrivelser fra andre verktøy får leve); tom streng =
	// fjernes; ellers settes/erstattes den.
	if (meta.beskrivelse !== undefined) {
		if (meta.beskrivelse === '') {
			// Fjern både element- og attributtform
			result = result.replace(/\s*<dc:description>[\s\S]*?<\/dc:description>/, '');
			result = result.replace(/\s*dc:description="[^"]*"/, '');
		} else {
			const element = beskrivelseElement(meta.beskrivelse).trimEnd();
			if (/<dc:description>[\s\S]*?<\/dc:description>/.test(result)) {
				result = result.replace(/<dc:description>[\s\S]*?<\/dc:description>/, element);
			} else if (/\sdc:description="[^"]*"/.test(result)) {
				result = result.replace(/\sdc:description="[^"]*"/, '');
				result = result.replace(/(<rdf:Description\b[^>]*>)/, `$1\n${element}`);
			} else if (/<dc:subject>/.test(result)) {
				result = result.replace(/<dc:subject>/, `${element}\n   <dc:subject>`);
			} else if (/<\/rdf:Description>/.test(result)) {
				result = result.replace(/<\/rdf:Description>/, `${element}\n  </rdf:Description>`);
			}
		}
	}

	// Navnerommet MÅ være deklarert på rdf:Description, ellers er attributtet
	// et uprefikset og ugyldig navn (gamle sidecarer mangler deklarasjonen)
	// og verktøy som RapidRAW ignorerer flagget.
	if (/xmpDM:pick="/.test(result) && !/xmlns:xmpDM=/.test(result)) {
		result = result.replace(
			/<rdf:Description\b([^>]*?)\/?>/,
			'<rdf:Description$1 xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/">'
		);
	}

	const subject = `<dc:subject>\n    ${bagXml(meta.tags)}\n   </dc:subject>`;
	if (/<dc:subject>[\s\S]*?<\/dc:subject>/.test(result)) {
		result = result.replace(/<dc:subject>[\s\S]*?<\/dc:subject>/, subject);
	} else if (/<\/rdf:Description>/.test(result)) {
		result = result.replace(/<\/rdf:Description>/, `${subject}\n  </rdf:Description>`);
	} else {
		throw new Error(`Kan ikke sette tags i sidecar for ${source}: ukjent XMP-struktur`);
	}

	// lr:hierarchicalSubject (Lightroom/RapidRAW) holdes i sync med
	// dc:subject — RapidRAW leser/viser hierarkitaggene der, og en gammel
	// Bag ville ellers vise tags som er fjernet i appen.
	const hierarki = `<lr:hierarchicalSubject>\n    ${bagXml(meta.tags)}\n   </lr:hierarchicalSubject>`;
	if (/<lr:hierarchicalSubject>[\s\S]*?<\/lr:hierarchicalSubject>/.test(result)) {
		result = result.replace(/<lr:hierarchicalSubject>[\s\S]*?<\/lr:hierarchicalSubject>/, hierarki);
	} else {
		result = result.replace(/(<dc:subject>[\s\S]*?<\/dc:subject>)/, `$1\n   ${hierarki}`);
	}
	if (!/xmlns:lr=/.test(result)) {
		result = result.replace(
			/<rdf:Description\b([^>]*?)>/,
			'<rdf:Description$1\n    xmlns:lr="http://ns.adobe.com/lightroom/1.0/"\n  >'
		);
	}
	return result;
}

/** Leser rating, flagg og tags fra sidecaren, eller null hvis den ikke finnes. */
export async function readSidecar(imagePath: string): Promise<ImageMeta | null> {
	const content = await readFile(sidecarPath(imagePath), 'utf8').catch(() => null);
	if (content === null) return null;

	let rating = 0;
	const attrMatch = content.match(/xmp:Rating="(-?[0-9])"/);
	const elementMatch = content.match(/<xmp:Rating\b[^>]*>\s*(-?[0-9])\s*<\/xmp:Rating>/);
	if (attrMatch) rating = Number(attrMatch[1]);
	else if (elementMatch) rating = Number(elementMatch[1]);

	// xmpDM:pick (Adobe Dynamic Media / RapidRAW / digiKam-konvensjon):
	// 1 = plukket, −1 = avvist. Plukkflagget gjelder ikke for avviste bilder;
	// pick=−1 betyr avvist selv om Rating sier stjerner.
	let flag = false;
	const pickMatch = content.match(/xmpDM:pick="(-?[0-9])"/);
	if (pickMatch) {
		const pick = Number(pickMatch[1]);
		if (pick === -1) rating = -1;
		else if (pick === 1 && rating !== -1) flag = true;
	}

	const tags: string[] = [];
	const sett = new Set<string>();
	const leggTil = (verdi: string) => {
		const ren = unescapeXml(verdi.trim());
		if (!ren) return;
		const nokkel = ren.toLowerCase();
		if (sett.has(nokkel)) return;
		sett.add(nokkel);
		tags.push(ren);
	};
	// dc:subject (flatt) og lr:hierarchicalSubject (hierarki, «|»-skilt) leses
	// begge — RapidRAW skriver hierarkitaggene kun i den sistnevnte.
	const subject = content.match(/<dc:subject>([\s\S]*?)<\/dc:subject>/);
	if (subject) {
		for (const item of subject[1].matchAll(/<rdf:li>([\s\S]*?)<\/rdf:li>/g)) {
			leggTil(item[1]);
		}
	}
	const hierarki = content.match(/<lr:hierarchicalSubject>([\s\S]*?)<\/lr:hierarchicalSubject>/);
	if (hierarki) {
		for (const item of hierarki[1].matchAll(/<rdf:li>([\s\S]*?)<\/rdf:li>/g)) {
			leggTil(item[1]);
		}
	}
	return { rating, tags, flag };
}

/**
 * Sammenligner to meta-tilstander: rating/flagg nøyaktig, tags som
 * case-insensitivt sett (rekkefølge er uten betydning — ulik rekkefølge
 * skal ikke gi en onødvendig skriv/mtime-bump).
 */
export function sammeMeta(
	a: { rating: number; flag?: boolean; tags: string[] },
	b: { rating: number; flag: boolean; tags: string[] }
): boolean {
	if (a.rating !== b.rating || a.flag !== b.flag) return false;
	if (a.tags.length !== b.tags.length) return false;
	const bNokler = new Set(b.tags.map((t) => t.toLowerCase()));
	return a.tags.every((tag) => bNokler.has(tag.toLowerCase()));
}
