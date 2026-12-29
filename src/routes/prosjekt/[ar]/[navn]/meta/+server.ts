import { error, json } from '@sveltejs/kit';
import { libraryRoot } from '#lib/server/library/config';
import { resolveInsideProject, resolveProjectDir } from '#lib/server/library/project-access';
import { oppdaterBildeMeta, settRotasjon } from '#lib/server/library/bilde-indeks';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import type { RequestHandler } from './$types';

interface MetaBody {
	file?: unknown;
	subfolder?: unknown;
	rating?: unknown;
	tags?: unknown;
	flag?: unknown;
	rotasjon?: unknown;
	/** Klientens endringstid (epoch ms) — siste-vinner-konflikten. */
	endretTid?: unknown;
}

/** Oppdaterer rating, flagg og tags for ett bilde via sidecaren (xmp.ts). */
export const POST: RequestHandler = async ({ params, request }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	const body = (await request.json().catch(() => null)) as MetaBody | null;
	if (!body) error(400, 'Forventet JSON');

	const { file, subfolder } = body;
	if (typeof file !== 'string' || typeof subfolder !== 'string') {
		error(400, 'file og subfolder må være tekst');
	}
	const rating = body.rating;
	if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < -1 || rating > 5) {
		error(400, 'Rating må være −1 (avvis) eller et heltall 0–5');
	}
	const tags = body.tags;
	if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
		error(400, 'Tags må være en liste av tekster');
	}
	const flag = body.flag === true;
	// Valgfri endringstid fra klienten (siste-vinner): eldre endring
	// avvises med serverens gjeldende meta, så en maskin som ikke har
    // hentet ferske endringer ikke overskriver en nyere web-app-endring.
	const endretTid = body.endretTid;
	if (endretTid !== undefined && (typeof endretTid !== 'number' || endretTid < 0)) {
		error(400, 'endretTid må være et ikke-negativt tall (epoch ms)');
	}
	// Valgfri visningsrotasjon (fuji-transfer sender sin sesjonsrotasjon)
	const rotasjon = body.rotasjon;
	if (
		rotasjon !== undefined &&
		(typeof rotasjon !== 'number' || ![0, 90, 180, 270].includes(rotasjon))
	) {
		error(400, 'rotasjon må være 0, 90, 180 eller 270');
	}

	let imagePath: string;
	try {
		imagePath = resolveInsideProject(projectDir, subfolder, file);
	} catch (e) {
		error(400, (e as Error).message);
	}
	// Sørg for at sidecar-katalogen er gyldig (resolvet) før db-skriven:
	void imagePath;

	try {
		// Skriv gjennom db: UI-et ser endringen øyeblikkelig, XMP-sidecaren
		// på disk tømmes de-Bouncet i bakgrunnen (xmp_ko → xmp-skriv-jobben).
		const resultat = oppdaterBildeMeta(
			Number(params.ar),
			String(params.navn),
			subfolder,
			file,
			{ rating, flag, tags: tags as string[] },
			endretTid as number | undefined
		);
		if (resultat.endretMs > (endretTid ?? Number.MAX_SAFE_INTEGER)) {
			// Serveren har en NYERE endring — klienten får den i stedet.
			return json({ ok: false, overskrevet: true, endretMs: resultat.endretMs });
		}
		if (rotasjon !== undefined) {
			settRotasjon(
				Number(params.ar),
				String(params.navn),
				subfolder,
				file,
				rotasjon as number
			);
		}
		// Rating/flagg endrer statistikk-fordelingen (leses fra sidecarer).
		statistikkUgyldig(5_000);
	} catch (e) {
		error(400, (e as Error).message);
	}
	return json({ ok: true, file, subfolder, rating, flag, tags, rotasjon: rotasjon ?? null });
};
