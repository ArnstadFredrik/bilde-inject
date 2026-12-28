/** Konfig for @sveltejs/package (svelte-package) — biblioteket er ikke en app. */
export default {
	packageOptions: {
		// Eksporter .svelte-kildefilene i dist — forbrukerens vite-plugin-svelte
		// kompilerer dem (vanlig mønster for Svelte 5-biblioteker).
		exports: (filepath) => {
			if (filepath.startsWith('lib/')) return `./${filepath}`;
			return false;
		}
	}
};
