# @arnstadfredrik/bilde-ui

Felles presentasjonslag for **bilde-inject** (web-app) og **fuji-transfer**
(Mac/Tauri) — målet er at begge appene ser helt like ut.

**Prinsipp:** komponentene tar props og kaller callbacks. App-eid tilstand
(butikker, API-kall, ruter) holdes UTENFOR pakken — det er det som gjør at
samme UI kan tjene en SvelteKit-webapp og en Tauri-fanedesktop-app.

Konvensjonene (hvordan komponentene bygges og stiles) står i
bilde-inject/AGENTS.md; layout-/stil-fremgangsmåten i Hermes-skillen sin
`references/layout-stil.md`.

## Innhold

| Eksport | Hva |
| :--- | :--- |
| `tema.css` | **Felles basis-stiler**: tema-tokens (`--ui-radius`, font), `body`/`main`-rammeverket (46rem), `.stack`/`.row`, dropsonens `data-slot`-regler, touch-tilpasninger. Importeres ÉN gang per app, etter `@ui-sdk/core/web.css`. |
| `ArSGruppe` | Års-gruppe med åpne/lukk-snippet |
| `Filterbar` | Min-rating/stjerner/flagg/avvis-filter (haptikk inkludert) |
| `StatusIkon`, `StatusListe`, `STATUS_TEKST` | Importstatus-rader (gul duplikat, grønn staget, …) |
| `StatKort` | Lite statistikk-kort (label/value) |
| `AarValg` | År-strukturvalg ved flerårs-import |
| `HovedMeny` | Generisk toppmeny: punkter + `erAktiv` + valgfri `onVelg`/`href` + `hoyre`-snippet |
| `haptikk` | Avhengighetsfri vibrasjons-stub |
| `FilStatus`, `FilFremdrift`, `AarModus` | Delte typer for importflyten |

## Veikart (runde 3+)

1. **Import-drawer** (størst igjen): bilde-injects versjon har
   cockpit-modus (navn/eksisterende prosjekt/samtidighet/ETA), fuji sin er
   enklere med Tauri-dropp. Slå sammen til ÉN drawer med valgfrie deler
   (cockpitt-snippet), lik skall-styling og felles status-visning.
2. **Galleri + storvisning**: preview-grid (`auto-fill/minmax`-reglene) og
   lysbildevisning. Krever at prosjekt-visning splittes i presentasjon
   (pakken) og dataflyt (appen).
3. **Toast/merke-system**: generisk prosess-toast med rute-relevans er
   app-koblet i dag; kan generiseres med en `relevans`-callback.
4. Evt. felles tomroms/typo-hjelpere hvis appene viser seg å trenge mer
   enn `tema.css` gir.

## Versjonering

- Bump `ui/package.json` + tag en `v*`-release i bilde-inject-repoet →
  release.yml publiserer til GitHub Packages (automatisk).
- fuji-transfer holder avhengigheten `^<major.minor>` og oppdaterer lock
  (krever NPM_TOKEN, se fuji-transfer/AGENTS.md).
- **Verifiser publiseringen med `+ @arnstadfredrik/bilde-ui@<versjon>` i
  byggeloggen** — grønn jobb er ikke bevis (private-flagg og ENEEDAUTH
  ga stille/grønne feil i v0.7.1–v0.7.3).
