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
		// Exiftool-spawns kan overstige vitests standard 5 s på belastede
		// delte verter; og parallelle filer (hver med egne exiftool-kall)
		// overbelaster verten — seriekjør og gi god tid.
		testTimeout: 20_000,
		hookTimeout: 20_000,
		fileParallelism: false,
		// node som globalt miljø: server-testene (scan/vedlikehold/stats/settings
		// …) importerer node:sqlite, som ikke kan bundles i jsdom/client-miljøet
		// («Cannot bundle Node.js built-in node:sqlite» i CI). Komponenttester
		// som trenger DOM setter selv // @vitest-environment jsdom.
		environment: 'node',
		server: {
			deps: {
				// svelte må transformeres (ikke externaliseres) — ellers lander
				// `mount` på server-bygget og komponenter nekter å montere.
				inline: [/svelte/, /@testing-library/]
			}
		}
	}
});
