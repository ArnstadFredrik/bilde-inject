# AGENTS.md — Bilde Inject

SvelteKit-app (Svelte 5, TypeScript) som injiserer bildeopplastinger inn i et
bind-mountet bildebibliotek, og lar brukeren tagge og rate bildene via
webp-previews. Deployes med Docker (adapter-node).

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

## Sikkerhetsinvariant (høyeste prioritet)

Bildebiblioteket mountes inn i containeren og tilhører brukeren. Koden i
`src/lib/server/library/` **skriver bare nye filer og mapper**:

- Aldri `fs.rm`, `fs.unlink`, `rmdir` eller `rmSync` mot biblioteket.
- Aldri overskrive: bruk alltid skrivemodus med «fail hvis finnes»
  (`wx`-flagg / `create: true, exclusive: true`). Ved navnekollisjon får den
  nye filen et suffiks som gjør den unik (`navn-1.jpg`, `navn-2.jpg`, …) —
  den eksisterende filen forblir urørt.
- Aldri skrive utenfor `/<bibliotek>/<år>/<prosjekt>/` for det aktuelle
  prosjektet.
- Verifiser denne invarianten i tester (innhold + mtime på eksisterende filer
  før/etter import).

## Konvensjoner

- Norske commit-meldinger med ekte UTF-8-tegn (aldri `\\u00f8`-escapes).
- Kvalitetsport før commit: `npm run check && npm run build`.
- Docker daemon finnes ikke på utviklingsverten: verifiser bygg lokalt med
  `npm run build` + `node build/index.js`; bildebygg verifiseres i CI
  (GitHub Actions) ved tag.
- Bildebiblioteket er aldri en del av repoet; bare en tom mappe mountes i
  `docker-compose.yml`.

## Struktur

```
src/routes/            sider: opplasting (import), prosjekt (utvelgelse)
src/lib/server/library/  bibliotek-IO: inject (år/prosjekt/raw|bilde),
                        xmp (sidecar lese/skrive), preview (webp-generering)
src/lib/components/    ui-komponenter (ui-sdk)
```
