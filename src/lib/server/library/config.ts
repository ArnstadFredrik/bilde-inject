/** Roten til bildebiblioteket som containeren har bind-mountet. */
export function libraryRoot(): string {
	return process.env.LIBRARY_ROOT || '/library';
}
