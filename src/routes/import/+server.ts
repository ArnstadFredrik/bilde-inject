import { error, json } from '@sveltejs/kit';
import path from 'node:path';
import { libraryRoot } from '#lib/server/library/config';
import { inject, type IncomingFile } from '#lib/server/library/inject';
import { generatePreviews } from '#lib/server/library/preview';
import { writeSidecar } from '#lib/server/library/xmp';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		error(400, 'Forventet multipart-skjema');
	}

	const projectName = String(form.get('prosjektnavn') ?? '').trim();
	if (!projectName) error(400, 'Prosjektnavn mangler');

	const incoming: IncomingFile[] = [];
	for (const entry of form.getAll('filer')) {
		if (entry instanceof File && entry.size > 0) {
			incoming.push({ name: entry.name, data: Buffer.from(await entry.arrayBuffer()) });
		}
	}
	if (incoming.length === 0) error(400, 'Ingen filer i opplastingen');

	let result;
	try {
		result = await inject(incoming, projectName, { root: libraryRoot() });
	} catch (e) {
		error(400, (e as Error).message);
	}

	for (const stored of result.stored) {
		await writeSidecar(path.join(result.projectDir, stored.subfolder, stored.stored), {
			rating: 0,
			tags: []
		});
	}
	const previews = await generatePreviews(result.projectDir);

	return json({
		ok: true,
		year: result.year,
		projectName: result.projectName,
		storedCount: result.stored.length,
		skipped: result.skipped,
		previewSkipped: previews.skipped
	});
};
