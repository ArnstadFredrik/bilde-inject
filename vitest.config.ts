import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
	plugins: [svelte()],
	// Kun vitest: svelte må resolvis til klient-bygget (index-client), ellers
	// nekter `mount` å montere komponenter i testene.
	resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
	test: {
		include: ['src/**/*.test.ts'],
		setupFiles: ['tests/setup.ts'],
		// jsdom for alle tester: svelte-komponenter må kompiles for klient,
		// og node-API-ene (fs, child_process) virker likevel i vitest jsdom.
		environment: 'jsdom',
		server: {
			deps: {
				// svelte må transformeres (ikke externaliseres) — ellers lander
				// `mount` på server-bygget og komponenter nekter å montere.
				inline: [/svelte/, /@testing-library/]
			}
		}
	}
});
