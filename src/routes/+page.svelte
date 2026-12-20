<script lang="ts">
	import { UploadIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { FileInput, FileInputDropzone, FileInputTrigger, formatFileSize } from '@ui-sdk/svelte/file-input';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { hentImportJobb, settKlareFiler, startImport } from '#lib/client/importjobb.svelte';

	const RAW_AND_IMAGES = ['.raf', '.cr3', '.cr2', '.nef', '.arw', '.dng', '.rw2', '.orf', 'image/*'];

	let files = $state<File[]>([]);
	let projectName = $state('');
	let serverError = $state('');

	const jobb = $derived(hentImportJobb());
	const underveis = $derived(!!jobb?.busy);
	const totalSize = $derived(files.reduce((sum, file) => sum + file.size, 0));

	// Draweren viser valgte filer umiddelbart som «klar til import».
	$effect(() => {
		settKlareFiler([...files]);
	});

	// Drag-tilstand: dragenter/dragleave med teller (nested elements), slik at
	// dropsonen lyser mens filer holdes over den — brukerens intensjon er tydelig.
	let dragNiva = $state(0);
	const drarOver = $derived(dragNiva > 0);

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (underveis || files.length === 0 || !projectName.trim()) return;
		serverError = '';
		// Blir på siden: draweren viser status per bilde og følger med på andre sider.
		startImport(files, projectName.trim());
	}
</script>

<h1>Importer bilder</h1>

<form class="stack" onsubmit={submit}>
	<div class="rad-rad">
		<Field name="prosjektnavn" class="prosjektfelt">
			<FieldLabel>Prosjektnavn</FieldLabel>
			<Input
				bind:value={projectName}
				required
				autocomplete="off"
				autocapitalize="sentences"
				placeholder="F.eks. Høsttur på fjellet"
				disabled={underveis}
				onValueChange={() => (serverError = '')}
			/>
		</Field>
		<div class="handlinger">
			<Button type="submit" disabled={underveis || files.length === 0}>
				{underveis ? 'Importerer …' : 'Importer prosjekt'}
			</Button>
		</div>
	</div>
	<FieldDescription>
		Prosjektet lagres under året bildene ble tatt (EXIF-dato), i en mappe med prosjektnavnet.
	</FieldDescription>
	{#if serverError}
		<FieldError>{serverError}</FieldError>
	{/if}

	<Field name="filer">
		<FieldLabel>Bilder</FieldLabel>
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
					<p>Dra og slipp RAW og bilder her — eller velg fra disk.</p>
					<p class="drop-hint">
						{#if drarOver}
							Slipp for å legge til
						{:else if files.length > 0}
							Statusen vises i import-panelet nede i hjørnet
						{:else}
							Fillisten og statusen vises i import-panelet når du starter
						{/if}
					</p>
					<FileInputTrigger>Velg filer</FileInputTrigger>
				</FileInputDropzone>
			</FileInput>
		</div>
	</Field>
</form>

<style>
	.dropwrapper {
		width: 100%;
	}

	/* Dropsonen dekker hele main-bredde og svarer på drag */
	.dropwrapper :global([data-slot='file-input']) {
		max-width: none;
	}

	.dropwrapper :global([data-slot='file-input-dropzone']) {
		width: 100%;
		min-height: 14rem;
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

	.rad-rad {
		display: flex;
		gap: 1rem;
		align-items: flex-end;
		flex-wrap: wrap;
	}

	.rad-rad :global(.prosjektfelt) {
		flex: 1 1 16rem;
	}

	.handlinger {
		flex: none;
	}
</style>
