import path from 'node:path';
import { mkdir, open, readdir, readFile, stat } from 'node:fs/promises';
import sharp from 'sharp';
import { exiftool } from './exiftool';
import { classify } from './paths';
import { resolveInsideProject } from './project-access';

export const PREVIEW_DIR = '.preview';
/** Største kant i webp-previews; bildet skaleres ned til å passe inne i denne. */
export const PREVIEW_MAX_EDGE = 1600;
/** Webp-kvalitet (0-100) for previews. */
export const PREVIEW_QUALITY = 82;

export interface PreviewOutcome {
	image: string;
	subfolder: string;
	preview: string;
	created: boolean;
}

export interface PreviewSkipped {
	image: string;
	subfolder: string;
	reason: string;
}

export interface PreviewResult {
	generated: PreviewOutcome[];
	skipped: PreviewSkipped[];
}

/**
 * Genererer webp-previews for alle bilder i raw/ og bilde/ under et prosjekt.
 * Eksisterende previews røres aldri — ettered av .preview-filnavn = kildefilnavn.
 */
export async function generatePreviews(projectDir: string): Promise<PreviewResult> {
	await mkdir(path.join(projectDir, PREVIEW_DIR), { recursive: true });

	const generated: PreviewOutcome[] = [];
	const skipped: PreviewSkipped[] = [];

	for (const subfolder of ['raw', 'bilde'] as const) {
		const sourceDir = path.join(projectDir, subfolder);
		const entries = await readdir(sourceDir).catch(() => [] as string[]);
		for (const entry of entries.sort()) {
			if (entry.endsWith('.xmp')) continue;
			const outcome = await generatePreview(projectDir, subfolder, entry);
			if (outcome.reason) {
				skipped.push({ image: entry, subfolder, reason: outcome.reason });
			} else {
				generated.push(outcome);
			}
		}
	}
	return { generated, skipped };
}

/**
 * Genererer webp-preview for én fil i et prosjekt. Returnerer outcome med
 * created=false hvis previewen allerede finnes, og skipped som { created: false, reason }
 * hvis det ikke lot seg gjøre. Skriver aldri over en eksisterende preview (wx).
 */
export async function generatePreview(
	projectDir: string,
	subfolder: string,
	entry: string
): Promise<PreviewOutcome & { reason?: string }> {
	const previewDir = path.join(projectDir, PREVIEW_DIR);
	await mkdir(previewDir, { recursive: true });
	const source = resolveInsideProject(projectDir, subfolder, entry);
	const previewName = `${entry}.webp`;
	const target = path.join(previewDir, previewName);

	// Tidlig exit: eksisterende preview røres aldri, og da skal heller ikke
	// kilden dekodes (dyrt på store biblioteker).
	const finnes = await stat(target)
		.then((info) => info.isFile())
		.catch(() => false);
	if (finnes) {
		return { image: entry, subfolder, preview: previewName, created: false };
	}

	let webp: Buffer;
	try {
		const pixels = await decodePixels(source, entry);
		if (!pixels) {
			return { image: entry, subfolder, preview: previewName, created: false, reason: 'fant ingen innebygd JPEG å lage preview av' };
		}
		webp = await sharp(pixels)
			.rotate()
			.resize({ width: PREVIEW_MAX_EDGE, height: PREVIEW_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
			.webp({ quality: PREVIEW_QUALITY })
			.toBuffer();
	} catch (error) {
		return { image: entry, subfolder, preview: previewName, created: false, reason: (error as Error).message };
	}

	const handle = await open(target, 'wx').catch((error) => {
		if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
		throw error;
	});
	if (!handle) {
		return { image: entry, subfolder, preview: previewName, created: false };
	}
	await handle.writeFile(webp);
	await handle.close();
	return { image: entry, subfolder, preview: previewName, created: true };
}

async function decodePixels(source: string, name: string): Promise<Buffer | null> {
	if (classify(name) === 'raw') {
		const jpg = await exiftool(['-b', '-JpgFromRaw', source]);
		if (jpg.stdout.length > 0) return jpg.stdout;
		const alt = await exiftool(['-b', '-PreviewImage', source]);
		return alt.stdout.length > 0 ? alt.stdout : null;
	}
	return readFile(source);
}
