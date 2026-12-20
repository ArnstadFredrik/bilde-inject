import { createWebHaptics } from 'web-haptics/svelte';

/**
 * Haptisk respons for touch-enheter (web-haptics). På ikke-touch-enheter
 * er dette en stille no-op — ingen vibrasjons-API, ingen DOM.
 */
const haptics = createWebHaptics();

const erTouch =
	typeof matchMedia !== 'undefined' &&
	(matchMedia('(hover: none)').matches || matchMedia('(pointer: coarse)').matches);

export type HaptikkPreset =
	| 'success'
	| 'warning'
	| 'error'
	| 'light'
	| 'medium'
	| 'heavy'
	| 'soft'
	| 'rigid'
	| 'selection'
	| 'nudge';

/** Utløs haptisk respons (preset fra web-haptics) — kun på touch-enheter. */
export function haptikk(preset: HaptikkPreset = 'light'): void {
	if (!erTouch) return;
	void haptics.trigger(preset);
}
