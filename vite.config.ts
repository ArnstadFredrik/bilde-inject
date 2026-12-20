import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
			// App-versjon bakes inn ved bygging (package.json) — kan overstyres
			// av APP_VERSJON-env (release.yml setter den til tag-navnet).
			// NB: || ikke ?? — Dockerfile kan sette APP_VERSJON til tom streng
			// når ARG mangler (lokal build), og '' er ikke nullish.
			define: {
				__APP_VERSJON__: JSON.stringify(process.env.APP_VERSJON || pkg.version)
			},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Appen brukes fra flere origins (localhost og LAN-IP fra mobil).
			// SvelteKits CSRF-origin-sjekk blokkerte da alle multipart-POSTs
			// fra mobilen («Cross-site POST form submissions are forbidden»).
			// Wildcard slår av sjekken — dette er en self-hosted LAN-app, og
			// biblioteket er uansett skrivebeskyttet (kun nye filer, wx).
			csrf: { trustedOrigins: ['*'] },

			// Adapteren kjøres med adapter-node: server bygges til build/ og kjøres
			// med `node build` (Docker/deploy), se Dockerfile og docker-compose.yml.
			adapter: adapter()
		})
	]
});
