import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Adapteren kjøres med adapter-node: server bygges til build/ og kjøres
			// med `node build` (Docker/deploy), se Dockerfile og docker-compose.yml.
			adapter: adapter()
		})
	]
});
