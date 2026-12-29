<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Dropzone for import (tema.css gir uttrykket via
	 * `[data-slot='file-input-dropzone']`): klikk åpner kilde (appens
	 * filvelger/Tauri-dialog via `onAapne`), HTML5-dropp fanges her og
	 * leveres som `File[]`; Tauri-drag (webview drag-drop) styres fra
	 * appen med `dragOver`-propen. `data-drag-accept`/`data-drag-over`
	 * er tema.css' to drag-markører.
	 */
	let {
		deaktivert = false,
		dragOver = false,
		onAapne,
		onFiler,
		children
	}: {
		deaktivert?: boolean;
		/** Ekstern drag-tilstand (Tauri webview drag-drop). */
		dragOver?: boolean;
		/** Klikk (velg filer/mappe) — appen eier dialogen. */
		onAapne?: () => void;
		/** HTML5-dropp: leveres som File-array. */
		onFiler?: (files: File[]) => void;
		children: Snippet;
	} = $props();

	// Dragenter/leave med teller (nested elementer) så dropsonen lyser
	// mens filer holdes over den.
	let dragNiva = $state(0);
	const drarInternt = $derived(dragNiva > 0);

	function filtrerBilder(liste: FileList | File[]): File[] {
		return [...liste];
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_static_element_interactions -->
<div
	class="dropson"
	data-slot="file-input-dropzone"
	data-drag-accept={drarInternt ? '' : undefined}
	data-drag-over={dragOver ? '' : undefined}
	data-deaktivert={deaktivert ? '' : undefined}
	role="button"
	tabindex={deaktivert ? -1 : 0}
	aria-disabled={deaktivert}
	ondragenter={() => (dragNiva += 1)}
	ondragleave={() => (dragNiva = Math.max(0, dragNiva - 1))}
	ondragover={(h) => h.preventDefault()}
	ondrop={(h) => {
		dragNiva = 0;
		if (deaktivert) return;
		h.preventDefault();
		if (h.dataTransfer && onFiler) onFiler(filtrerBilder(h.dataTransfer.files));
	}}
	onclick={() => {
		if (!deaktivert) onAapne?.();
	}}
	onkeydown={(h) => {
		if (!deaktivert && (h.key === 'Enter' || h.key === ' ')) onAapne?.();
	}}
>
	{@render children()}
</div>

<style>
	.dropson {
		cursor: pointer;
	}

	.dropson[data-deaktivert] {
		cursor: default;
		opacity: 0.6;
	}
</style>
