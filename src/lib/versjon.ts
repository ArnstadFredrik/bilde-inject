/**
 * App-versjon, bakt inn ved bygging (package.json via vite `define`).
 * Release-bygget i CI overstyrer med tag-navnet (APP_VERSJON build-arg),
 * så imaget viser alltid den kjørende taggen.
 */
export const APP_VERSJON: string =
	typeof __APP_VERSJON__ === 'string' ? __APP_VERSJON__ : 'ukjent';
