import { error, json } from '@sveltejs/kit';
import { open, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { erSidecarFil } from '#lib/server/library/scan';
import { resolveProjectDir } from '#lib/server/library/project-access';
import { readSidecar, writeSidecar } from '#lib/server/library/xmp';
import type { RequestHandler } from './$types';

const DATA_FILE = 'prosjekt.json';

interface ProsjektData {
	beskrivelse: string;
}

async function lesProsjektData(projectDir: string): Promise<ProsjektData> {
	const content = await readFile(path.join(projectDir, DATA_FILE), 'utf8').catch(() => null);
	if (content === null) return { beskrivelse: '' };
	try {
		const parsed = JSON.parse(content) as Partial<ProsjektData>;
		return { beskrivelse: typeof parsed.beskrivelse === 'string' ? parsed.beskrivelse : '' };
	} catch {
		return { beskrivelse: '' };
	}
}

/** GET: prosjektets egne metadata (beskrivelse). */
export const GET: RequestHandler = async ({ params }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}
	return json(await lesProsjektData(projectDir));
};

/** POST: lagrer prosjektets beskrivelse i prosjekt.json. */
export const POST: RequestHandler = async ({ params, request }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	const body = (await request.json().catch(() => null)) as { beskrivelse?: unknown } | null;
	if (!body || typeof body.beskrivelse !== 'string') error(400, 'Forventet beskrivelse-tekst');
	if (body.beskrivelse.length > 5000) error(400, 'Beskrivelsen er for lang (maks 5000 tegn)');

	const target = path.join(projectDir, DATA_FILE);
	const ny = JSON.stringify({ beskrivelse: body.beskrivelse }, null, '	') + '\n';
	const finnes = await stat(target).then((info) => info.isFile()).catch(() => false);
	// prosjekt.json er appens egen fil: skrives med wx når ny, vanlig
	// overskriving av vårt eget innhold når den finnes.
	if (finnes) {
		await writeFile(target, ny, 'utf8');
	} else {
		const handle = await open(target, 'wx');
		await handle.writeFile(ny, 'utf8');
		await handle.close();
	}

	// Skriv beskrivelsen til dc:description i ALLE sidecarer i prosjektet
	// (rating/tags/flag urørt), så eksterne verktøy ser den også.
	let oppdatertBilder = 0;
	for (const subfolder of ['raw', 'bilde'] as const) {
		const sourceDir = path.join(projectDir, subfolder);
		for (const file of await readdirSafe(sourceDir)) {
			const imagePath = path.join(sourceDir, file);
			const meta = await readSidecar(imagePath);
			if (!meta) continue; // ingen sidecar — lag ikke sidecar bare for beskrivelsen
			try {
				await writeSidecar(imagePath, {
					rating: meta.rating,
					tags: meta.tags,
					flag: meta.flag,
					beskrivelse: body.beskrivelse
				});
				oppdatertBilder += 1;
			} catch {
				// Ugyldig sidecar-struktur — hopp over, resten fortsetter.
			}
		}
	}

	return json({ ok: true, beskrivelse: body.beskrivelse, oppdatert: oppdatertBilder });
};

/** PUT: legger til eller fjerner en tag på ALLE bilder i prosjektet. */
export const PUT: RequestHandler = async ({ params, request }) => {
	let projectDir: string;
	try {
		projectDir = resolveProjectDir(libraryRoot(), params.ar, params.navn);
	} catch (e) {
		error(404, (e as Error).message);
	}

	const body = (await request.json().catch(() => null)) as
		| { tag?: unknown; operasjon?: unknown }
		| null;
	if (!body) error(400, 'Forventet JSON');
	const tag = typeof body.tag === 'string' ? body.tag.trim() : '';
	if (!tag) error(400, 'Tag mangler');
	if (body.operasjon !== 'legg-til' && body.operasjon !== 'fjern') {
		error(400, 'operasjon må være «legg-til» eller «fjern»');
	}

	let oppdatert = 0;
	let feilet = 0;
	for (const subfolder of ['raw', 'bilde'] as const) {
		const sourceDir = path.join(projectDir, subfolder);
		const entries = await readdirSafe(sourceDir);
		for (const file of entries) {
			const imagePath = path.join(sourceDir, file);
			const meta = await readSidecar(imagePath);
			if (!meta) {
				// Sidecar mangler (f.eks. eksternt lagt bilde) — lag sidecar uten å røre bildet.
				if (body.operasjon === 'legg-til') {
					try {
						await writeSidecar(imagePath, { rating: 0, tags: [tag], flag: false });
						oppdatert += 1;
					} catch {
						feilet += 1;
					}
				}
				continue;
			}
			const tags =
				body.operasjon === 'legg-til'
					? meta.tags.includes(tag)
						? meta.tags
						: [...meta.tags, tag]
					: meta.tags.filter((t) => t !== tag);
			if (tags.length === meta.tags.length && body.operasjon === 'fjern') continue;
			try {
				await writeSidecar(imagePath, { rating: meta.rating, tags, flag: meta.flag });
				oppdatert += 1;
			} catch {
				feilet += 1;
			}
		}
	}
	return json({ ok: true, oppdatert, feilet, tag, operasjon: body.operasjon });
}

async function readdirSafe(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
	return entries.filter((e) => e.isFile() && !erSidecarFil(e.name)).map((e) => e.name);
}
