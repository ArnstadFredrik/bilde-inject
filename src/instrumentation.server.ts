/**
 * Kjøres ved serveroppstart (SvelteKit instrumentation, før første
 * request). Hvis prosjekt-treet/statistikken ikke finnes i SQLite-cachen
 * fra før — f.eks. første oppstart med ny database eller etter sletting
 * av volumet — planlegges generering i bakgrunnskøen umiddelbart, slik
 * at den første /prosjekter-lastingen ikke må beregne det synkront.
 *
 * NB: adapter-node importerer denne filen som ren sideeffekt (uten å
 * kalle init()), så logikken kjøres på toppnivå med en
 * dobbeltkjøringsvakt; `init()` eksporteres likevel for andre adaptere
 * som følger instrumentation-kontrakten.
 */

let igangsatt = ((globalThis as Record<string, unknown>).__bildeInjectOppstartsvarm ??=
	false) as boolean;

async function varm(): Promise<void> {
	// Dynamiske imports: å importere modulene registrerer samtidig
	// bakgrunnsjobbene deres i jobbkoen.
	const [{ initDb, lesCache }, { planlegg }] = await Promise.all([
		import('#lib/server/library/settings'),
		import('#lib/server/library/jobbko')
	]);
	await import('#lib/server/library/tre-cache'); // registrerer 'prosjekt-tre'
	await import('#lib/server/library/stats-cache'); // registrerer 'statistikk'
	await import('#lib/server/library/sidecar-vakt'); // registrerer 'sidecar-vakt'
	const { planleggBibliotekIndeks, tømXmpKoVedOppstart, planleggMetaSynk } = await import(
		'#lib/server/library/bilde-indeks'
	); // registrerer 'bilde-indeks' + 'xmp-skriv' + 'meta-synk'

	initDb();
	if (!lesCache('bibliotekStats')) planlegg('statistikk', 0);
	// Bilde-indeksen er inkrementell og bygger underveis treet fra db
	// (progressivt, per prosjekt) — det trengs derfor ikke en separat
	// 'prosjekt-tre'-kjøring ved oppstart (den ville gått hele biblioteket
	// på nytt). Hvis noe feiler, planlegger hentTre() jobben ved behov.
	planleggBibliotekIndeks(1_000);
	tømXmpKoVedOppstart();
	// Synk xmp/rrdata med app-tilstanden (db) — backfiller rrdata for gamle
	// prosjekter og skriver nullstillinger/endringer som bare lå i db.
	// Forsinket slik at xmp-ko-tømmingen får tømt først.
	planleggMetaSynk(10_000);
	// Sidecar-vakten henter RapidRAW-endringer fra disken inn i db-en;
	// starter etter meta-synken har etablert baseline (første runde
	// registrerer mtimene, deretter bare inkrementelt).
	const { startSidecarVakt } = await import('#lib/server/library/sidecar-vakt');
	startSidecarVakt(30_000);
}

export function init(): Promise<void> {
	if (igangsatt) return Promise.resolve();
	igangsatt = true;
	return varm().catch((e) => {
		// Oppstartsvarming er best effort — /prosjekter beregner synkront
		// hvis cachen mangler, og hentTre() prøver igjen ved neste last.
		console.error('instrumentation: oppstartsvarming feilet', e);
	});
}

// Versjonslinje i oppstartsloggen så det er lett å se hvilken versjon som
// kjører i containeren (`docker logs bilde-import | head`).
void (async () => {
	const { APP_VERSJON } = await import('#lib/versjon');
	const { libraryRoot } = await import('#lib/server/library/config');
	console.log(`Bilde Inject v${APP_VERSJON} — bibliotek: ${libraryRoot()}`);
})();

void init();
