// see https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	// Bakt inn ved bygging — se vite.config.ts `define` og src/lib/versjon.ts.
	const __APP_VERSJON__: string;
}

export {};
