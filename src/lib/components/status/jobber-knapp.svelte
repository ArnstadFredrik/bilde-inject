<script lang="ts">
	import { JobbMeny, type JobbMenyRad } from '@arnstadfredrik/bilde-ui';
	import { hentProsesser, type Prosess } from '#lib/client/prosesser.svelte';

	/**
	 * Jobb-ikon i menylinjen: samler ALLE bakgrunnsprosesser (også dem som
	 * ikke får toast fordi de ikke er aktuelle for ruten brukeren står i).
	 * Visningen kommer fra ui-pakken (JobbMeny); her mappes bare appens
	 * prosesser til rader.
	 */
	const prosesser = $derived(hentProsesser());
	const kjorende = $derived(prosesser.filter((p) => p.status === 'kjoerer'));
	const fullforte = $derived(prosesser.filter((p) => p.status !== 'kjoerer'));

	const rader = $derived<JobbMenyRad[]>([
		...kjorende.map(prosessRad),
		...fullforte.map(prosessRad)
	]);

	function prosessRad(p: Prosess): JobbMenyRad {
		return {
			id: p.id,
			tittel: p.tittel,
			detalj: p.detalj,
			status: p.status === 'kjoerer' ? 'kjoerer' : p.status === 'feil' ? 'feil' : 'ferdig'
		};
	}
</script>

<JobbMeny jobber={rader} />
