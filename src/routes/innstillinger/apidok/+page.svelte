<script lang="ts">
	import { Kort } from '@arnstadfredrik/bilde-ui';

	/**
	 * API-dokumentasjon for maskin-klienter (fuji-transfer m.fl.).
	 * Pekeren til den fulle referansen i repoet er docs/api.md.
	 */
	interface Endepunkt {
		metode: 'GET' | 'POST';
		sti: string;
		beskrivelse: string;
		noter?: string[];
		eksempel?: string;
	}

	const endepunkter: Endepunkt[] = [
		{
			metode: 'POST',
			sti: '/api/import/hash-sjekk',
			beskrivelse:
				'Sjekk opptil 1000 hasher mot biblioteket før opplasting — kun treffene er med i svaret.',
			eksempel: `curl -X POST http://localhost:3000/api/import/hash-sjekk \\
  -H 'content-type: application/json' \\
  -d '{"hashes": ["96a848…fc27"]}'`
		},
		{
			metode: 'POST',
			sti: '/api/import/fil',
			beskrivelse:
				'Last opp én fil (må vite hash på forhånd, ellers ingen opplesing) — avvises som duplikat uten skriving hvis innholdet finnes.',
			noter: [
				'Felt: hash (64 hex), år, prosjekt, subfolder, fil',
				'Svar har hash-feltet og import-status'
			]
		},
		{
			metode: 'GET',
			sti: '/api/prosjekter',
			beskrivelse: 'Liste over alle prosjekter med antall bilder og duplikat-grupper.'
		},
		{
			metode: 'GET',
			sti: '/api/duplikater',
			beskrivelse: 'Alle innholdsgrupper (samme hash) med steder og preview-URL.'
		},
		{
			metode: 'GET',
			sti: '/prosjekt/<år>/<prosjekt>/bilder',
			beskrivelse: 'Alle bilder i prosjektet som NDJSON (én JSON-per-linje).',
			noter: [
				'meta_endret_ms — når meta sist ble endret gjennom appen eller maskin-API (nyeste endring vinner i synk-konflikten)',
				'hash — innholds-hashen (SHA-256) som meta kan oppdateres via',
				'duplikatAv — subfolder/fil hvis samme innhold finnes andre steder'
			]
		},
		{
			metode: 'POST',
			sti: '/prosjekt/<år>/<prosjekt>/meta',
			beskrivelse:
				'Oppdater rating/flagg/tags/rotasjon på et bilde. Enten med filnavn, eller (anbefalt) med hash — da spares 30+ MB-opplasting av et bilde som allerede ligger på serveren.',
			noter: [
				'Body: { hash | file+subfolder, rating (−1…5, −1 = avvist), flag, tags, rotasjon (0/90/180/270), endretTid }',
				'Siste-vinner: endretTid (epoch ms) — en ELDRE endring avvises med {"ok": false, "overskrevet": true, "endretMs": …} så en maskin som ikke har hentet ferske endringer ikke overskriver en nyere web-app-endring'
			],
			eksempel: `curl -X POST http://localhost:3000/prosjekt/2026/Familiebilder%20Julen%202026/meta \\
  -H 'content-type: application/json' \\
  -d '{"hash": "96a848…fc27", "rating": 2, "flag": true, "tags": ["jul"], "endretTid": 1735480100000}'`
		},
		{
			metode: 'POST',
			sti: '/prosjekt/<år>/<prosjekt>/roter',
			beskrivelse: 'Roterer visningsrotasjonen med et delta (mod 360).',
			eksempel: `curl -X POST http://localhost:3000/prosjekt/2026/Prosjekt/roter \\
  -H 'content-type: application/json' \\
  -d '{"file": "DSCF1756.RAF", "subfolder": "raw", "delta": 90}'`
		}
	];
</script>

<div class="apidok">
	<Kort tittel="Maskin-API">
		<div class="intro">
			<p>
				HTTP-API for programatiske klienter som laster opp og vedlikeholder
				biblioteket uten UI — f.eks.
				<a href="https://github.com/ArnstadFredrik/fuji-transfer" target="_blank" rel="noreferrer"
					>fuji-transfer</a
				> på Mac. Ingen sesjon eller pålogging; appen er selvhostet bak din egen
				gateway. Alt er identifisert med <strong>SHA-256 av hele filen</strong>
				(64 små hex-tegn) — samme innhold gir samme hash uansett filnavn.
			</p>
			<p class="full-ref">
				Full referanse (curl-eksempler, feilkoder, hash-kontraktens detaljer):
				<code>docs/api.md</code> i repoet.
			</p>
		</div>
	</Kort>

	{#each endepunkter as e (e.sti + e.metode)}
		<Kort tittel={`${e.metode} ${e.sti}`}>
			<div class="ep">
				<span class="metode" data-metode={e.metode}>{e.metode}</span>
				<p>{e.beskrivelse}</p>
				{#if e.noter}
					<ul>
						{#each e.noter as n (n)}
							<li>{n}</li>
						{/each}
					</ul>
				{/if}
				{#if e.eksempel}
					<pre><code>{e.eksempel}</code></pre>
				{/if}
			</div>
		</Kort>
	{/each}
</div>

<style>
	.apidok {
		display: grid;
		gap: 1rem;
	}

	.intro p {
		margin: 0 0 0.6rem;
		max-width: 65ch;
		color: var(--ui-muted-foreground);
	}

	.intro .full-ref {
		margin: 0;
		font-size: 0.85rem;
	}

	.intro a {
		color: inherit;
	}

	.ep {
		display: grid;
		gap: 0.5rem;
	}

	.ep p {
		margin: 0;
		max-width: 70ch;
	}

	.metode {
		display: inline-block;
		width: 3.2rem;
		padding: 0.15rem 0.4rem;
		border-radius: 0.4rem;
		font-size: 0.75rem;
		font-weight: 600;
		text-align: center;
		background: var(--ui-muted);
		color: var(--ui-foreground);
	}

	.metode[data-metode='POST'] {
		background: var(--ui-accent);
		color: var(--ui-accent-foreground);
	}

	.ep ul {
		margin: 0;
		padding-left: 1.1rem;
		color: var(--ui-muted-foreground);
		font-size: 0.85rem;
	}

	.ep li {
		margin-bottom: 0.25rem;
	}

	.ep pre {
		margin: 0;
		padding: 0.6rem 0.8rem;
		background: var(--ui-muted);
		border-radius: 0.5rem;
		overflow-x: auto;
		font-size: 0.8rem;
	}
</style>
