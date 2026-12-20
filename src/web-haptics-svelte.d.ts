// web-haptics mangler typer for ./svelte-undertreet — deklarer fabrikken.
declare module 'web-haptics/svelte' {
	export interface WebHapticsInstance {
		trigger(input?: unknown, options?: { intensity?: number }): Promise<void>;
		cancel(): void;
		destroy(): void;
		setDebug(debug: boolean): void;
		isSupported: boolean;
	}
	export function createWebHaptics(options?: { debug?: boolean; showSwitch?: boolean }): WebHapticsInstance;
}
