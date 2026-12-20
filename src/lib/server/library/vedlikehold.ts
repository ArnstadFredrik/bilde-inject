import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { classify } from './paths';
import { erSidecarFil } from './scan';
import { resolveInsideProject } from './project-access';
import { erEkskludert, hentEkskluderMatchere } from './settings';
import { generatePreview, PREVIEW_DIR } from './preview';
import { sidecarPath, writeSidecar } from './xmp';
import { readRrdata } from './rrdata';

/** Samler bildefiler rekursivt — samme regler som skanningen (scan.ts). */
async function samleBilder(
	projectDir: string,
	relDir: string,
	ut: Array<{ navn: string; mappe: string }>,
	ekskluder: Array<(navn: string) => boolean>
): Promise<void> {
	const absDir = relDir ? path.join(projectDir, relDir) : projectDir;
	const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
	for (const entry of entries) {
		if (entry.isDirectory()) {
			if (entry.name.startsWith('.') || entry.name === PREVIEW_DIR) continue;
			if (erEkskludert(entry.name, ekskluder)) continue;
			await samleBilder(projectDir, relDir ? `${relDir}/${entry.name}` : entry.name, ut, ekskluder);
		} else if (
			entry.isFile() &&
			!erSidecarFil(entry.name) &&
			!entry.name.startsWith('.') &&
			!erEkskludert(entry.name, ekskluder) &&
			classify(entry.name) !== 'other'
		) {
			ut.push({ navn: entry.name, mappe: relDir });
		}
	}
}

export interface VedlikeholdEvent {
	type: 'start' | 'fil' | 'fullfort';
	navn?: string;
	mappe?: string;
	utfall?: 'preview-laget' | 'preview-fantes' | 'hoppet-over';
	sidecar?: 'ny' | 'gjenbrukt';
	aarsak?: string;
	total?: number;
	previewsLaget?: number;
	previewsFantes?: number;
	sidecarerNy?: number;
	sidecarerGjenbrukt?: number;
	hoppetOver?: Array<{ image: string; reason: string }>;
}

export interface VedlikeholdResultat {
	total: number;
	previewsLaget: number;
	previewsFantes: number;
	sidecarerNy: number;
	sidecarerGjenbrukt: number;
	hoppetOver: Array<{ image: string; reason: string }>;
}

/**
 * Vedlikehold av et eksisterende prosjekt: sikrer at hvert bilde har
 * XMP-sidecar og webp-preview. Eksisterende sidecarer gjenbrukes urørt
 * (rating/tags fra eksterne redigeringsprogrammer får leve), manglende
 * lages med rating 0. Eksisterende previews røres aldri, og kilden
 * dekodes ikke for dem — bare det som mangler genereres.
 */
export async function vedlikeholdProsjekt(
	projectDir: string,
	onEvent?: (event: VedlikeholdEvent) => void
): Promise<VedlikeholdResultat> {
	const ekskluder = await hentEkskluderMatchere();
	const bildeFiler: Array<{ navn: string; mappe: string }> = [];
	await samleBilder(projectDir, '', bildeFiler, ekskluder);

	onEvent?.({ type: 'start', total: bildeFiler.length });

	const resultat: VedlikeholdResultat = {
		total: bildeFiler.length,
		previewsLaget: 0,
		previewsFantes: 0,
		sidecarerNy: 0,
		sidecarerGjenbrukt: 0,
		hoppetOver: []
	};

	for (const { navn, mappe } of bildeFiler) {
		const bildePath = resolveInsideProject(projectDir, mappe, navn);
		let sidecar: 'ny' | 'gjenbrukt';
		const sidecarFinnes = await stat(sidecarPath(bildePath))
			.then((info) => info.isFile())
			.catch(() => false);
		if (sidecarFinnes) {
			sidecar = 'gjenbrukt';
		} else {
			// Prosjekt lagt direkte i biblioteket: .rrdata (RapidRAW) kan ha
			// rating/flag/tags — seed den nye sidecaren fra den, ellers 0.
			const rr = await readRrdata(bildePath);
			await writeSidecar(bildePath, rr ?? { rating: 0, tags: [] });
			sidecar = 'ny';
		}
		if (sidecar === 'ny') resultat.sidecarerNy += 1;
		else resultat.sidecarerGjenbrukt += 1;

		const outcome = await generatePreview(projectDir, mappe, navn);
		let utfall: 'preview-laget' | 'preview-fantes' | 'hoppet-over';
		if (outcome.reason) {
			utfall = 'hoppet-over';
			resultat.hoppetOver.push({ image: navn, reason: outcome.reason });
		} else if (outcome.created) {
			utfall = 'preview-laget';
			resultat.previewsLaget += 1;
		} else {
			utfall = 'preview-fantes';
			resultat.previewsFantes += 1;
		}
		onEvent?.({ type: 'fil', navn, mappe, utfall, sidecar });
	}

	onEvent?.({
		type: 'fullfort',
		total: resultat.total,
		previewsLaget: resultat.previewsLaget,
		previewsFantes: resultat.previewsFantes,
		sidecarerNy: resultat.sidecarerNy,
		sidecarerGjenbrukt: resultat.sidecarerGjenbrukt,
		hoppetOver: resultat.hoppetOver
	});
	return resultat;
}
