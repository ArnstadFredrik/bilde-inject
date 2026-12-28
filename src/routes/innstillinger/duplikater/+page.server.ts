import { hentDuplikatGrupper } from '#lib/server/library/hash';
import type { PageServerLoad } from './$types';

/**
 * Duplikat-oversikten: samme innhold (SHA-256) lagret flere steder i
 * biblioteket — typisk importert før duplikatdeteksjonen kom i v0.7.0.
 * Les-only: appen viser og peker videre til prosjektene; den sletter
 * aldri i biblioteket (sikkerhetsinvarianten).
 */
export const load: PageServerLoad = async () => {
	return { grupper: hentDuplikatGrupper() };
};
