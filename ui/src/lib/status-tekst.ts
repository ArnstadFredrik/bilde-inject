import type { FilStatus } from '#lib/client/importjobb.svelte';

/** Norsk status-tekst per filstatus, delt av status-liste og import-siden. */
export const STATUS_TEKST: Record<FilStatus, string> = {
	kø: '',
	opplaster: 'Laster opp',
	staget: 'Lastet opp',
	leser: 'Leser EXIF',
	lagret: 'Lagret',
	xmp: 'Skriver XMP',
	preview: 'Lager preview',
	ferdig: 'Ferdig',
	feilet: 'Feilet',
	'hoppet-over': 'Hoppet over',
	duplikat: 'Duplikat'
};
