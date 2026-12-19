<script lang="ts">
	import { UploadIcon, XIcon } from '@lucide/svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import {
		FileInput,
		FileInputDropzone,
		FileInputItem,
		FileInputItemRemove,
		FileInputList,
		FileInputTrigger,
		formatFileSize
	} from '@ui-sdk/svelte/file-input';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import ImportJobbPanel from '#lib/components/import/import-jobb-panel.svelte';
	import StatusIkon from '#lib/components/status/status-ikon.svelte';
	import { STATUS_TEKST } from '#lib/components/status/status-tekst';
	import { hentImportJobb, startImport } from '#lib/client/importjobb.svelte';

	const RAW_AND_IMAGES = ['.raf', '.cr3', '.cr2', '.nef', '.arw', '.dng', '.rw2', '.orf', 'image/*'];

	let files = $state<File[]>([]);
	let projectName = $state('');
	let serverError = $state('');

	const jobb = $derived(hentImportJobb());
	const underveis = $derived(!!jobb?.busy);
	const totalSize = $derived(files.reduce((sum, file) => sum + file.size, 0));

	function radFor(navn: string) {
		return jobb?.fremdrift[navn];
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (underveis || files.length === 0 || !projectName.trim()) return;
		serverError = '';
		// Blir på siden: fillisten oppdateres med status per bilde underveis,
		// og draweren følger med på andre sider.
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
		<FileInput multiple accept={RAW_AND_IMAGES} bind:value={files} disabled={underveis}>
			<FileInputDropzone>
				<UploadIcon aria-hidden="true" />
				<p>Dra og slipp RAW og bilder her — eller velg fra disk.</p>
				<FileInputTrigger>Velg filer</FileInputTrigger>
			</FileInputDropzone>
			<FileInputList aria-label="Filer som skal importeres">
				<FileInputItem>
					{#snippet children({ file })}
						<StatusIkon fremdrift={radFor(file.name)} busy={underveis} />
						<span>{file.name}</span>
						<span data-slot="hint">
							{#if radFor(file.name)?.detalj}
								{radFor(file.name)!.detalj}
							{:else}
								{formatFileSize(file.size)}
							{/if}
						</span>
						{#if radFor(file.name)}
							<span class="status" data-status={radFor(file.name)!.status}>
								{STATUS_TEKST[radFor(file.name)!.status]}
							</span>
						{/if}
						{#if radFor(file.name)?.status === 'opplaster' && typeof radFor(file.name)!.opplastet === 'number'}
							<span
								class="opplastingsbar"
								role="progressbar"
								aria-valuenow={radFor(file.name)!.opplastet}
								aria-valuemin="0"
								aria-valuemax="100"
								aria-label={`Laster opp ${file.name}`}
							>
								<span class="fyll" style="width: {radFor(file.name)!.opplastet}%"></span>
							</span>
							<span class="prosent">{radFor(file.name)!.opplastet} %</span>
						{/if}
						<FileInputItemRemove>
							<XIcon aria-hidden="true" />
						</FileInputItemRemove>
					{/snippet}
				</FileInputItem>
			</FileInputList>
		</FileInput>
		{#if files.length > 0 && !underveis}
			<FieldDescription
				>{files.length} {files.length === 1 ? 'fil' : 'filer'}, {formatFileSize(totalSize)} klare for
				import. Importen kjører i bakgrunnen — du kan navigere mens den pågår.</FieldDescription
			>
		{/if}
	</Field>
</form>

<ImportJobbPanel />

<style>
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

	.opplastingsbar {
		flex: 1 1 100%;
		height: 0.3rem;
		border-radius: 999px;
		background: var(--ui-muted);
		overflow: hidden;
		display: block;
	}

	.opplastingsbar .fyll {
		display: block;
		height: 100%;
		background: var(--ui-primary);
		transition: width 0.2s ease;
	}

	.prosent {
		font-size: 0.75rem;
		opacity: 0.7;
		margin-inline-start: auto;
		font-variant-numeric: tabular-nums;
	}
</style>
