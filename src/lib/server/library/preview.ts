import path from 'node:path';
import { mkdir, open, readdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { exiftool } from './exiftool';
import { classify } from './paths';

export const PREVIEW_DIR = '.preview';
const MAX_EDGE = 1600;
const WEBP_QUALITY = 82;

export interface PreviewOutcome {
	image: string;
	subfolder: 'raw' | 'bilde';
	preview: string;
	created: boolean;
}

export interface PreviewSkipped {
	image: string;
	subfolder: 'raw' | 'bilde';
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
	const previewDir = path.join(projectDir, PREVIEW_DIR);
	await mkdir(previewDir, { recursive: true });

	const generated: PreviewOutcome[] = [];
	const skipped: PreviewSkipped[] = [];

	for (const subfolder of ['raw', 'bilde'] as const) {
		const sourceDir = path.join(projectDir, subfolder);
		const entries = await readdir(sourceDir).catch(() => [] as string[]);
		for (const entry of entries.sort()) {
			if (entry.endsWith('.xmp')) continue;
			const source = path.join(sourceDir, entry);
			const previewName = `${entry}.webp`;
			const target = path.join(previewDir, previewName);

			let webp: Buffer;
			try {
				const pixels = await decodePixels(source, entry);
				if (!pixels) {
					skipped.push({ image: entry, subfolder, reason: 'fant ingen innebygd JPEG å lage preview av' });
					continue;
				}
				webp = await sharp(pixels)
					.rotate()
					.resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
					.webp({ quality: WEBP_QUALITY })
					.toBuffer();
			} catch (error) {
				skipped.push({ image: entry, subfolder, reason: (error as Error).message });
				continue;
			}

			const handle = await open(target, 'wx').catch((error) => {
				if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
				throw error;
			});
			if (!handle) {
				generated.push({ image: entry, subfolder, preview: previewName, created: false });
				continue;
			}
			await handle.writeFile(webp);
			await handle.close();
			generated.push({ image: entry, subfolder, preview: previewName, created: true });
		}
	}
	return { generated, skipped };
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
