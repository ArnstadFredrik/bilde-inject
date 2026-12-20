import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Landingssidene er under sidemenyen — statistikk er startpunktet. */
export const load: PageServerLoad = async () => {
	redirect(307, '/innstillinger/statistikk');
};
