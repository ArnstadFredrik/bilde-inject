<script lang="ts">
	import { UploadIcon } from '@lucide/svelte';
	import { FileInput, FileInputDropzone, FileInputTrigger, formatFileSize } from '@ui-sdk/svelte/file-input';
	import { hentImportJobb, settKlareFiler } from '#lib/client/importjobb.svelte';

	const RAW_AND_IMAGES = ['.raf', '.cr3', '.cr2', '.nef', '.arw', '.dng', '.rw2', '.orf', 'image/*'];

	let files = $state<File[]>([]);

	const jobb = $derived(hentImportJobb());
	const underveis = $derived(!!jobb?.busy);
	const totalSize = $derived(files.reduce((sum, file) => sum + file.size, 0));

	// Draweren er import-cockpitet: valgte filer går rett dit, og
	// prosjektnavn + start skjer der (vises på alle sider).
	$effect(() => {
		settKlareFiler([...files]);
	});

	// Drag-tilstand: dragenter/dragleave med teller (nested elements), slik at
	// dropsonen lyser mens filer holdes over den — brukerens intensjon er tydelig.
	let dragNiva = $state(0);
	const drarOver = $derived(dragNiva > 0);
</script>

<h1>Importer bilder</h1>

<p class="sidetekst">
	Dra bilder hit — navnet på prosjektet, valg av eksisterende prosjekt og selve importen
	gjøres i panelet nede i hjørnet, som følger med deg på alle sider.
</p>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_static_element_interactions -->
<div
	class="dropwrapper {drarOver ? 'drar-over' : ''}"
	ondragenter={() => (dragNiva += 1)}
	ondragleave={() => (dragNiva = Math.max(0, dragNiva - 1))}
	ondragover={(e) => e.preventDefault()}
	ondrop={() => (dragNiva = 0)}
>
	<FileInput multiple accept={RAW_AND_IMAGES} bind:value={files} disabled={underveis}>
		<FileInputDropzone>
			<UploadIcon class="drop-ikon" aria-hidden="true" />
			{#if files.length > 0}
				<p class="klar-merke">
					✓ {files.length} {files.length === 1 ? 'fil' : 'filer'} lagt til · {formatFileSize(totalSize)}
				</p>
			{/if}
			<p>Dra og slipp RAW og bilder her — eller lim dem inn / velg fra disk.</p>
			<p class="drop-hint">
				{#if drarOver}
					Slipp for å legge til
				{:else if files.length > 0}
					Fortsett i panelet nede i hjørnet: gi prosjektet et navn (eller velg et
					eksisterende) og trykk Importer.
				{:else}
					RAW-filene havner i prosjektets <code>raw</code>-mappe, øvrige i
					<code>bilde</code> — ingenting som allerede ligger i biblioteket blir noensinne overskrevet.
				{/if}
			</p>
			<FileInputTrigger>Velg filer</FileInputTrigger>
		</FileInputDropzone>
	</FileInput>
</div>

<style>
	.sidetekst {
		max-width: 46rem;
		margin-block-end: 1.25rem;
	}

	.dropwrapper {
		width: 100%;
	}

	/* Dropsonen dekker hele main-bredde og svarer på drag */
	.dropwrapper :global([data-slot='file-input']) {
		max-width: none;
	}

	.dropwrapper :global([data-slot='file-input-dropzone']) {
		width: 100%;
		min-height: 18rem;
		justify-content: center;
		transition:
			border-color 0.15s ease,
			background 0.15s ease,
			transform 0.15s ease;
	}

	.dropwrapper :global(.drop-ikon) {
		width: 2.5rem;
		height: 2.5rem;
		opacity: 0.6;
		transition: transform 0.2s ease;
	}

	.drop-hint {
		font-size: 0.85rem;
		opacity: 0.8;
		margin: 0;
	}

	.klar-merke {
		margin: 0;
		font-weight: 600;
		color: light-dark(#15803d, #4ade80);
	}

	.dropwrapper.drar-over :global([data-slot='file-input-dropzone']) {
		border-color: var(--ui-primary);
		border-style: solid;
		background: color-mix(in srgb, var(--ui-primary) 8%, transparent);
		transform: scale(1.01);
	}

	.dropwrapper.drar-over :global(.drop-ikon) {
		opacity: 1;
		color: var(--ui-primary);
		transform: translateY(-0.3rem) scale(1.15);
		animation: svae 1.2s ease-in-out infinite;
	}

	@keyframes svae {
		0%,
		100% {
			transform: translateY(-0.3rem) scale(1.15);
		}
		50% {
			transform: translateY(-0.55rem) scale(1.15);
		}
	}
</style>
