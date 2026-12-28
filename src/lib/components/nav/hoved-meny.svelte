<script lang="ts">
	import JobberKnapp from '#lib/components/status/jobber-knapp.svelte';
	import { page } from '$app/state';
	import { HovedMeny, type MenyPunkt } from '@arnstadfredrik/bilde-ui';
	import { FolderOpenIcon, SettingsIcon, UploadIcon } from '@lucide/svelte';

	const punkter: MenyPunkt[] = [
		{ nokkel: 'import', tekst: 'Importer', ikon: UploadIcon, href: '/' },
		{ nokkel: 'prosjekter', tekst: 'Prosjekter', ikon: FolderOpenIcon, href: '/prosjekter' },
		{ nokkel: 'innstillinger', tekst: 'Innstillinger', ikon: SettingsIcon, href: '/innstillinger' }
	];

	function erAktiv(nokkel: string): boolean {
		const sti = page.url.pathname;
		if (nokkel === 'import') return sti === '/';
		// Prosjekt-detaljsider (/prosjekt/…) hører under «Prosjekter»
		if (nokkel === 'prosjekter') return sti.startsWith('/prosjekt');
		return sti.startsWith(`/${nokkel}`);
	}
</script>

<HovedMeny {punkter} {erAktiv}>
	{#snippet hoyre()}
		<JobberKnapp />
	{/snippet}
</HovedMeny>
