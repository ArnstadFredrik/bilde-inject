<script lang="ts">
	import { goto } from '$app/navigation';
	import { FileIcon, UploadIcon, XIcon } from '@lucide/svelte';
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

	const RAW_AND_IMAGES = ['.raf', '.cr3', '.cr2', '.nef', '.arw', '.dng', '.rw2', '.orf', 'image/*'];

	interface ImportResult {
		ok: boolean;
		year: number;
		projectName: string;
		storedCount: number;
		skipped: Array<{ name: string; reason: string }>;
		previewSkipped: Array<{ image: string; subfolder: string; reason: string }>;
	}

	let files = $state<File[]>([]);
	let projectName = $state('');
	let busy = $state(false);
	let serverError = $state('');
	let result = $state<ImportResult | null>(null);

	const totalSize = $derived(files.reduce((sum, file) => sum + file.size, 0));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || files.length === 0 || !projectName.trim()) return;
		busy = true;
		serverError = '';
		try {
			const body = new FormData();
			body.set('prosjektnavn', projectName.trim());
			for (const file of files) body.append('filer', file);
			const response = await fetch('/import', { method: 'POST', body });
			const data = (await response.json()) as ImportResult & { error?: string };
			if (!response.ok || !data.ok) throw new Error(data.error ?? 'Importen feilet');
			if (data.skipped.length > 0 || data.previewSkipped.length > 0) {
				result = data;
			} else {
				await goto(`/prosjekt/${data.year}/${encodeURIComponent(data.projectName)}`);
			}
		} catch (e) {
			serverError = (e as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<h1>Importer bilder</h1>

<form class="stack" onsubmit={submit}>
	<Field name="prosjektnavn">
		<FieldLabel>Prosjektnavn</FieldLabel>
		<Input
			bind:value={projectName}
			required
			autocomplete="off"
			autocapitalize="sentences"
			placeholder="F.eks. Høsttur på fjellet"
			onValueChange={() => (serverError = '')}
		/>
		<FieldDescription
			>Prosjektet lagres under året bildene ble tatt (EXIF-dato), i en mappe med dette navnet.</FieldDescription
		>
		{#if serverError}
			<FieldError>{serverError}</FieldError>
		{/if}
	</Field>

	<Field name="filer">
		<FieldLabel>Bilder</FieldLabel>
		<FileInput multiple accept={RAW_AND_IMAGES} bind:value={files} disabled={busy}>
			<FileInputDropzone>
				<UploadIcon aria-hidden="true" />
				<p>Dra og slipp RAW og bilder her</p>
				<p data-slot="hint">Eller lim dem inn / velg fra disk. RAF, JPG, PNG m.fl.</p>
				<FileInputTrigger>Velg filer</FileInputTrigger>
			</FileInputDropzone>
			<FileInputList aria-label="Filer som skal importeres">
				<FileInputItem>
					{#snippet children({ file })}
						<FileIcon aria-hidden="true" />
						<span>{file.name}</span>
						<span data-slot="hint">{formatFileSize(file.size)}</span>
						<FileInputItemRemove>
							<XIcon aria-hidden="true" />
						</FileInputItemRemove>
					{/snippet}
				</FileInputItem>
			</FileInputList>
		</FileInput>
		{#if files.length > 0}
			<FieldDescription
				>{files.length} {files.length === 1 ? 'fil' : 'filer'}, {formatFileSize(totalSize)} klare for
				import.</FieldDescription
			>
		{/if}
	</Field>

	<div class="row">
		<Button type="submit" disabled={busy || files.length === 0}>
			{busy ? 'Importerer …' : 'Importer prosjekt'}
		</Button>
		{#if busy}
			<span data-slot="hint">Kopierer filer, skriver XMP og lager previews — dette kan ta litt tid.</span>
		{/if}
	</div>
</form>

{#if result}
	<section aria-labelledby="importresultat-tittel">
		<h2 id="importresultat-tittel">Importen er ferdig</h2>
		<p>
			{result.storedCount} bilder lagret i
			<a href="/prosjekt/{result.year}/{encodeURIComponent(result.projectName)}"
				>{result.year}/{result.projectName}</a
			>.
		</p>
		{#if result.skipped.length > 0}
			<h3>Hoppet over</h3>
			<ul>
				{#each result.skipped as skip (skip.name)}
					<li>{skip.name}: {skip.reason}</li>
				{/each}
			</ul>
		{/if}
		{#if result.previewSkipped.length > 0}
			<h3>Ingen preview generert for</h3>
			<ul>
				{#each result.previewSkipped as skip (skip.image)}
					<li>{skip.image}: {skip.reason}</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
