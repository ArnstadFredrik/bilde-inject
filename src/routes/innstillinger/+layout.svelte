<script lang="ts">
	import { page } from '$app/state';
	import {
		ChartColumnIcon,
		CodeXmlIcon,
		CopyIcon,
		FilterIcon,
		ImageIcon,
		ListIcon,
		WandSparklesIcon
	} from '@lucide/svelte';
	import { InnstillingerSkall, type Innstillingsside } from '@arnstadfredrik/bilde-ui';
	import { APP_VERSJON } from '#lib/versjon';
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();

	const sider: Innstillingsside[] = [
		{ nokkel: 'statistikk', tekst: 'Statistikk', ikon: ChartColumnIcon, href: '/innstillinger/statistikk' },
		{ nokkel: 'previews', tekst: 'Previews', ikon: ImageIcon, href: '/innstillinger/previews' },
		{ nokkel: 'ekskludering', tekst: 'Ekskludering', ikon: FilterIcon, href: '/innstillinger/ekskludering' },
		{ nokkel: 'duplikater', tekst: 'Duplikater', ikon: CopyIcon, href: '/innstillinger/duplikater' },
		{ nokkel: 'rapidraw', tekst: 'RapidRAW', ikon: WandSparklesIcon, href: '/innstillinger/rapidraw' },
		{ nokkel: 'jobber', tekst: 'Jobber', ikon: ListIcon, href: '/innstillinger/jobber' },
		{ nokkel: 'apidok', tekst: 'API', ikon: CodeXmlIcon, href: '/innstillinger/apidok' }
	];

	const aktivNokkel = $derived(
		sider.find((s) => page.url.pathname === s.href)?.nokkel ?? sider[0].nokkel
	);
</script>

<InnstillingerSkall {sider} {aktivNokkel} versjon={APP_VERSJON}>
	{@render children()}
</InnstillingerSkall>
