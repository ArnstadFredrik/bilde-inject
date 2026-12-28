# AGENTS.md — Bilde Inject

SvelteKit-app (Svelte 5 runes, TypeScript) som injiserer bildeopplastinger inn i et
bind-mountet bildebibliotek, og lar brukeren flagge, rate og tagge bildene via
webp-previews — med integrasjon videre til RapidRAW Web for redigering.
Deployes med Docker (adapter-node).

Les `IDEA.md`, `GOAL.md` og `PLAN.md` før du gjør endringer.

## ui-sdk

Ui-komponenter bygges med **ui-sdk**. Før du bruker ui-sdk: følg ui-sdk-skillen
hvis den er installert, og les `node_modules/@ui-sdk/svelte/docs/llms.txt`.
For å bygge en ny komponent: søk i
`node_modules/@ui-sdk/svelte/docs/core.md` etter heading, og les `rendering.md`
som ligger ved siden av.

Installert: `@ui-sdk/svelte` + `@ui-sdk/core`. Stilen importeres én gang i
`src/routes/+layout.svelte` (`import '@ui-sdk/core/web.css'`). Prosjektet bruker
ikke Tailwind — ikke legg på `@layer`-triks.

**Alt som bygges skal bygges som komponenter** etter shadcn/ui-sdk-mønsteret
(`src/lib/components/`, én mappe per komponent, rotdel + deler, `data-slot`
på elementer, stiler fra state-attributter): hele appen skal ha ett
helhetlig stiluttrykk, og kodebasen skal være gjenbrukbar. Ikke skriv
side-spesifikke UI-blokker inline i en rute når det lar seg gjenbruke —
trekk det ut som komponent som komponerer ui-sdk-deler, med navngitte
kontroller (aria-label/label-del) og scoped stiler i komponenten.

**Regel for gjenbrukbare komponenter (viktig):** enhver presentasjons-
komponent som kan tjene BEGGE appene (bilde-inject og fuji-transfer) —
alt i importflyten, prosjektvisning, meny, status, kort, merker —
bygges i **`ui/src/lib/` i den felles pakken `@arnstadfredrik/bilde-ui`**
og importeres derfra, aldri som lokal kopi i en app. App-eide komponenter
(`src/lib/components/`) er kun for det som er spesifikt for én app.
Dette gjelder også fremover: nye delkomponenter starter i pakken.
Se `ui/README.md` for innhold og veikart.

## Layout og stil

- Fundamentet er ui-sdk `web.css` + **`@arnstadfredrik/bilde-ui/tema.css`**
  (felles basis-stiler, importeres rett etter web.css): semantiske
  fargevariabler (`--ui-background`, `--ui-border`, `--ui-primary`, …)
  og `light-dark()` for lys/mørk — **aldri rå hex-farger eller egne
  media queries for tema**. `--ui-radius: 0.5rem` og systemfonten i
  `:root` er hele app-identiteten.
- Side-rammeverket i `+layout.svelte`: sticky header, og **`main` er
  46rem bred, sentrert** — alt innhold forholder seg til denne bredden;
  `body { overflow-x: clip }` holder viewporten i ro.
- Mellomrom: bruk `.stack` (kolonne, 1rem gap) og `.row` (flex-wrap,
  0.75rem gap) fra `app.css` før ny layout-CSS skrives.
- Stiler bor scoped i komponenten; ui-sdk-deler styres via
  `[data-slot='…']`-selektorer. Popover/Dialog/Drawer-renderes i top
  layer og krever `:global(...)` (samme for lucide-ikon-klasser).
- Faste lag: drawer/toast `position: fixed` i høyre kant (fullbredde på
  mobil); galleri-grid `repeat(auto-fill, minmax(min(13rem, 100%), 1fr))`
  med hardt 2-kolonne-fallback; header `z-index: 10`.
- Touch: `@media (hover: none) and (pointer: coarse)` skjuler
  tastatursnarveier. Mobilen er førsteklasses mål — test gjerne med
  CDP-device-emulering før UI-commit.

## Sikkerhetsinvariant (høyeste prioritet)

Bildebiblioteket mountes inn i containeren og tilhører brukeren. Koden i
`src/lib/server/library/` **skriver bare nye filer og mapper**:

- Aldri `fs.rm`, `fs.unlink`, `rmdir` eller `rmSync` mot biblioteket.
- Aldri overskrive: bruk alltid skrivemodus med «fail hvis finnes»
  (`wx`-flagg / `COPYFILE_EXCL`). Ved navnekollisjon får den nye filen et
  suffiks som gjør den unik (`navn-1.jpg`, `navn-2.jpg`, …) — den
  eksisterende filen forblir urørt. Dette gjelder OGSÅ import inn i
  eksisterende prosjektmapper.
- Aldri skrive utenfor `/<bibliotek>/<år>/<prosjekt>/` for det aktuelle
  prosjektet (unntaket under er app-eide sidecarer, se «Meta-synk»).
- Sidecarer (`.xmp`/`.rrdata`) som tilhører et importert bilde oppdateres
  KIRURGISK (rating/flag/tags) — aldri hele filen, aldri bildefilene.
- Verifiser invarianten i tester OG i E2E: sha256 av et eksisterende bilde
  før og etter en import med kolliderende filnavn — originalen skal være
  byte-identisk, den nye skal hete `<navn>-1.jpg`.

## Import-flyten

Siden `/` er en REN DROPSONE (dra/lim/velg filer → `settKlareFiler`).
Prosjektnavn, valg av eksisterende prosjekt og startknappen bor i
**import-draweren** (`src/lib/components/import/import-drawer.svelte`),
som er global (mountet i `+layout.svelte`) og følger filene på tvers av
navigering.

- `src/lib/client/importjobb.svelte.ts` — modul-nivå `$state`: importjobben
  overlever navigering. Faser: stager (parallell arbeiderpool, XHR med
  prosentfremdrift) → venter-aar (kun flerårs-bunter) → fullforer
  (NDJSON-strøm) → ferdig. ETA på HELE jobben: glidende ~5 s fartsvindu.
- Import inn i eksisterende prosjekt: `startImport(files, navn, maalAar)`
  hopper år-valget og fullfører med `{modus: 'fast', aar: maalAar}`.
- Prosjektlisten til drawerens velger: `GET /api/prosjekter` (tre-cachen).
- Sortering i prosjektmappen (fast, delegert av Fredrik): RAW i `raw/`,
  øvrige i `bilde/`, opprinnelige filnavn, kollisjonssuffix på duplikater.
- **Duplikatdeteksjon:** SHA-256 av HELE filinnholdet (`hash.ts`) per bilde.
  Staging svarer `duplikat: "<år>/<prosjekt>" | null` (varsel i draweren før
  start); fullføringen avviser duplikater uten å skrive (hendelse
  `duplikat`, gul statusrad); `POST /api/import/fil` svarer
  `{ok, duplikat: true, duplikatAv}` UTEN å importere. Hash lagres i
  `bilde.hash` (indeksert) umiddelbart etter lagring — eksisterende
  bibliotek backfylles av indeks-jobben. Samme innhold to ganger i én
  bunke avvises som «samme import». Redigerte kopier har ny hash og
  importeres normalt.
- Ny `FilStatus` må treffes fire steder: `STATUS_TEKST` (TS-Record),
  `status-ikon.svelte` (uten egen gren faller den til feil-ikon),
  `data-status`-styling i `status-liste.svelte`, og tellingen i
  `kjorFullforing`.

## Bakgrunnsprosesser og toasts

Alle prosesser melder seg inn i den globale stacken
(`src/lib/client/prosesser.svelte.ts`, modul-`$state`), men toast vises
BARE for det som er relevant for ruten brukeren står i; alt annet samles
bak jobb-ikonet i menylinjen (`jobber-knapp.svelte`). Feil toastes alltid.
Prosjekt-scopede jobber (id-er `meta-synk:`/`sidecar-vakt:`/`indeks:`/
`previews:<ar>/<navn>`) er bare aktuelle mens prosjektet er åpent.

## RapidRAW Web-integrasjonen

`src/lib/server/library/rapidraw.ts` + Innstillinger → RapidRAW
(URL, MCP-token, biblioteksti slik RapidRAW ser den, f.eks. `/photos`).
`POST /prosjekt/[ar]/[navn]/rediger` velger prosjektets **første FLAGGEDE
bildet** (Fredrik bruker flagg før stjerner; ellers høyest ratede) og svarer
umiddelbart med URL-en som klienten åpner — photo.select via MCP fyres som
stille sideoppdrag og virker bare når appens server kan nå RapidRAW direkte
(RapidRAW bak gateway/Pangolin: knappen sender brukeren dit uansett, uten
test). Knappen vises når URL + biblioteksti er lagret; token er valgfritt.
Token renses ved lagring/lesing (`rensToken`: anførselstegn og
«Bearer»-prefiks fjernes — RapidRAW krever nøyaktig tegn-for-tegn).
MCP-klienten er JSON-RPC 2.0 POST `<url>/mcp` med Bearer.

## Meta-synk og sidecarer (db vinner)

Rating/flag/tags bor i SQLite (`bilde`-tabellen) og synkroniseres til
`.xmp` + `.rrdata`-sidecarer; «db vinner» betyr at håndskrevne sidecarer
blir overskrevet ved neste synk — flagg/rating i tester MÅ settes gjennom
appens meta-API (`POST /prosjekt/[ar]/[navn]/meta` med
`{file, subfolder, rating, flag, tags}`), aldri ved å redigere filer på
disken. RapidRAWs endringer trekkes inn av `sidecar-vakt.ts`
(`bilde.sidecar_mtime_ms` er den inkrementelle pekeren).

## Konvensjoner

- Norske commit-meldinger med ekte UTF-8-tegn (aldri `\\u00f8`-escapes).
- **Maskin-API-kontrakten dokumenteres i `docs/api.md`** (og lenkes fra
  README): endringer i `/api/*`-endepunktene MÅ oppdateres der —
  fuji-transfer bygger mot den filen.
- **Felles ui-pakke (`ui/` → `@arnstadfredrik/bilde-ui`)**: presentasjons-
  komponenter som skal være like i bilde-inject og fuji-transfer bor i
  `ui/src/lib/` (props + callbacks, aldri app-eid tilstand) og
  konsumeres via `@arnstadfredrik/bilde-ui`. Endrer du en komponent der:
  bygg med `npm run build:ui` (kjøres automatisk i precheck/pretest/
  prebuild), bump versjonen i `ui/package.json`, og tag en release —
  release.yml publiserer pakken til GitHub Packages. fuji-transfer
  installerer den med NPM_TOKEN (read:packages).
- Kvalitetsport før commit: `npm run check && npm test && npm run build`.
- Docker daemon finnes ikke på utviklingsverten: verifiser bygg lokalt med
  `npm run build` + `node build/index.js`; bildebygg verifiseres i CI
  (GitHub Actions) ved tag. Dev-server mot testbibliotek:
  `LIBRARY_ROOT=<tmp> EXIFTOOL_PATH=<sti> npm run dev -- --port 52xx`.
- Bildebiblioteket er aldri en del av repoet; bare en tom mappe mountes i
  `compose.yml` (personlige overstyringer i gitignored
  `compose.override.yml`).
- Mobilen er førsteklasses mål: se fallgruvene under om popups, tabeller
  og kort-ruter.

## Svelte 5 / Kit 3-fallgruver

- Alias er `#lib/…` (subpath-imports i package.json). Kit 3 har FJERNT
  `$lib` i Vite (`module_removed_lib`); `svelte.config.js` avvises —
  konfigurasjonen bor i `vite.config.ts` via `sveltekit({...})`.
- `tsc`/svelte-check løser ikke `#lib/…` uten `paths` i `tsconfig.json`
  (`"#lib": ["./src/lib/index.ts"], "#lib/*": ["./src/lib/*"]`).
- Server-biblioteker (`#lib/server/…`) kan ALDRI importeres fra en
  universal `load` (`+page.ts`) — vite-plugin-sveltekit-guard stopper
  bygget. Bruk `+page.server.ts`; kun `import type` i `.svelte`-filer.
- **Modul-`$state` kan ikke eksporteres og reassignes**
  (`state_invalid_export`, byggefeil): wrap verdien i et `$state`-objekt
  bak lese-/skrivefunksjoner (se `opplastingsinnstillinger.svelte.ts`).
- `$effect` kjører ikke på serveren: tilstand initialisert tom og fylt i
  `$effect` gir tom SSR. Initialiser `$state` direkte fra `data`-props og
  demp `state_referenced_locally`-advarselen med
  `// svelte-ignore state_referenced_locally` når et effect synkroniserer
  ved navigering.
- Popover/Dialog-innhold renderes i top layer: scoped CSS treffer ikke —
  bruk `:global(...)` for slikt innhold (se import-drawer og jobber-knapp).
- Lucide-ikon-klasser (`class="snurr"`) på komponenter får ikke med seg
  scoped-hash: stylen med `:global(.klasse)`. `class:`-direktivet virker
  heller ikke på komponenter — bruk betinget klassestreng.
- `{@const}` er avviklet i runes-mode; bruk snippets
  (`{#snippet rad(x)} … {/snippet}` + `{@render}`) for hjelpevariabler.
- **Engangs-hentinger i `$effect`: bruk en VANLIG variabel som vakt, aldri
  `$state` som effect-en selv skriver** (drawerens /api/prosjekter-henting
  ga `effect_update_depth_exceeded`: reaktiv vakt + catch som nullstilte
  vakten = evig løkke). Ved feil: la en tilstands­endring (modus-veksling)
  trigge nytt forsøk.

## Struktur

```
src/routes/
  +page.svelte            importsiden: REN dropsonen
  import/                 stage + fullfor-endepunkter (NDJSON-strøm)
  api/prosjekter/         lett prosjektliste (tre-cache) til drawer-velgeren
  prosjekt/[ar]/[navn]/   utvalgelse: galleri, meta-endepunkt, rediger-endepunkt
  innstillinger/          statistikk, previews, ekskludering, RapidRAW, jobber
src/lib/client/          modul-$state-butikker: importjobb, prosesser,
                          opplastingsinnstillinger (overlever navigering)
src/lib/server/library/  bibliotek-IO: inject (år/prosjekt/raw|bilde),
                          staging (tmp, single-flight), xmp, rrdata,
                          preview (webp), scan, settings (SQLite),
                          bilde-indeks, jobbko (single-flight + utforNå),
                          sidecar-vakt, tre-cache, rapidraw (MCP-klient)
src/lib/components/
  import/                 import-drawer (cockpitet), år-valg
  prosjekt/              prosjektvisning, filterbar, rediger-knapp, meta-synk
  status/                status-liste/-ikon, prosess-toasts, jobber-knapp
  nav/                   hovedmeny (med jobb-ikon)
```
