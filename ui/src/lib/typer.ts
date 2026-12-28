/**
 * Status på én fil i en import-bunke — delt av web-appens og
 * fuji-transfers importflyt. Nye statuser må treffes i status-tekst,
 * status-ikon og status-liste (se pakke-dokumentasjonen i repoet).
 */
export type FilStatus =
	| 'kø'
	| 'opplaster'
	| 'staget'
	| 'leser'
	| 'lagret'
	| 'xmp'
	| 'preview'
	| 'ferdig'
	| 'feilet'
	| 'hoppet-over'
	| 'duplikat';

export interface FilFremdrift {
	status: FilStatus;
	detalj?: string;
	/** Prosent lastet opp (0-100) mens status er «opplaster». */
	opplastet?: number;
}

/** År-modus ved fullføring av import: EXIF-år per fil, eller alt i ett fast år. */
export type AarModus = 'exif' | 'fast';
