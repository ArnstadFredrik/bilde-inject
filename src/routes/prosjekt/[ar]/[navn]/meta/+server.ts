import { error, json } from '@sveltejs/kit';
import { libraryRoot } from '#lib/server/library/config';
import { resolveInsideProject, resolveProjectDir } from '#lib/server/library/project-access';
import { oppdaterBildeMeta, settRotasjon, finnBildeMedHash } from '#lib/server/library/bilde-indeks';
import { statistikkUgyldig } from '#lib/server/library/stats-cache';
import type { RequestHandler } from './$types';

interface MetaBody {
	/** Enten file+subfolder ELLER hash (bildet finnes i prosjektet fra før). */
	file?: unknown;
	subfolder?: unknown;
	hash?: unknown;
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

	const { file, subfolder, hash } = body;
	// Hash-variant (billig): finn bildet i prosjektet via innholds-hash —
	// ingen 30+ MB-opplasting for å flagge/rate et bilde som allerede er
	// på serveren. File/subfolder-varianten beholdes for bakoverkompat.
	if (typeof hash === 'string' && file === undefined) {
		if (!/^[0-9a-f]{64}$/.test(hash)) {
			error(400, 'Ugyldig hash-format (forventet 64 hex-tegn)');
		}
		const funnet = finnBildeMedHash(Number(params.ar), String(params.navn), hash);
		if (!funnet) {
			error(404, 'Ingen fil i prosjektet har denne hash-en');
		}
		void subfolder;
	}
	else if (typeof file !== 'string' || typeof subfolder !== 'string') {
		error(400, 'enten hash, eller file og subfolder må være satt');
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

	let subfolderNa = subfolder;
	let fileNa = file;
	if (typeof hash === 'string' && hash && file === undefined) {
		const funnet = finnBildeMedHash(Number(params.ar), String(params.navn), hash);
		if (!funnet) {
			error(404, 'Ingen fil i prosjektet har denne hash-en');
		}
		subfolderNa = funnet.subfolder;
		fileNa = funnet.fil;
	}
	if (typeof fileNa !== 'string' || typeof subfolderNa !== 'string') {
		error(400, 'enten hash, eller file og subfolder må være satt');
	}
	let imagePath: string;
	try {
		imagePath = resolveInsideProject(projectDir, subfolderNa, fileNa);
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
			subfolderNa,
			fileNa,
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
				subfolderNa,
				fileNa,
				rotasjon as number
			);
		}
		// Rating/flagg endrer statistikk-fordelingen (leses fra sidecarer).
		statistikkUgyldig(5_000);
	} catch (e) {
		error(400, (e as Error).message);
	}
	return json({ ok: true, file: fileNa, subfolder: subfolderNa, rating, flag, tags, rotasjon: rotasjon ?? null });
};
