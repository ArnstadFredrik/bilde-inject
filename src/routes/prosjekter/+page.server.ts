import { libraryRoot } from '#lib/server/library/config';
import { listProjects, listYears } from '#lib/server/library/scan';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const root = libraryRoot();
	const years = await listYears(root);
	const projects = (
		await Promise.all(
			years.map(async (year) => {
				const list = await listProjects(root, year);
				return list.map((project) => ({ ...project, href: `/prosjekt/${year}/${encodeURIComponent(project.name)}` }));
			})
		)
	).flat();
	return { years, projects };
};
