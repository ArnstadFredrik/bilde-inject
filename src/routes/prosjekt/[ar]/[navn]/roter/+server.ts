import { error, json, type RequestHandler } from '@sveltejs/kit';
import { roterBilde } from '#lib/server/library/bilde-indeks';
import { libraryRoot } from '#lib/server/library/config';
import { resolveInsideProject, resolveProjectDir } from '#lib/server/library/project-access';

interface RoterBody {
	file?: unknown;
	subfolder?: unknown;
	delta?: unknown;
}

/**
 * Roterer et bilde ±90° (visningsrotasjon, lagret i db — ingen XMP-skriv).
 */
export const POST: RequestHandler = async ({ params, request }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), String(params.ar), String(params.navn));
	} catch (e) {
		error(404, (e as Error).message);
	}

	const body = (await request.json().catch(() => null)) as RoterBody | null;
	if (!body) error(400, 'Forventet JSON');
	const { file, subfolder, delta } = body;
	if (typeof file !== 'string' || typeof subfolder !== 'string') {
		error(400, 'file og subfolder må være tekst');
	}
	if (delta !== 90 && delta !== -90) {
		error(400, 'delta må være 90 eller -90');
	}

	try {
		// Validerer at stien er inni prosjektet (samme garanti som meta).
		resolveInsideProject(projectDir, subfolder, file);
	} catch (e) {
		error(400, (e as Error).message);
	}

	const rotasjon = roterBilde(Number(params.ar), String(params.navn), subfolder, file, delta);
	return json({ ok: true, file, subfolder, rotasjon });
};
