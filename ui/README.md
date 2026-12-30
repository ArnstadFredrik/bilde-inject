# @arnstadfredrik/bilde-ui

Felles presentasjonslag for **[bilde-inject](https://github.com/ArnstadFredrik/bilde-inject)**
(selvhostet web-app) og **[fuji-transfer](https://github.com/ArnstadFredrik/fuji-transfer)**
(macOS/Tauri) — målet er at begge appene ser helt like ut.

**Prinsipp:** komponentene tar props og kaller callbacks. App-eid tilstand
(butikker, API-kall, ruter) holdes UTENFOR pakken — det er det som gjør at
samme UI kan tjene en SvelteKit-webapp og en Tauri-fanedesktop-app.

## Installasjon

```sh
npm install @arnstadfredrik/bilde-ui
```

Pakken publiseres til GitHub Packages ved hver `v*`-tag i
bilde-inject-repoet. Importer basis-stilene ÉN gang per app, etter
`@ui-sdk/core/web.css`:

```ts
import '@ui-sdk/core/web.css';
import '@arnstadfredrik/bilde-ui/tema.css';
```

## Innhold

| Eksport | Hva |
| :--- | :--- |
| `tema.css` | **Felles basis-stiler**: tema-tokens (`--ui-radius`, font), `body`/`main`-rammeverket, `.stack`/`.row`, touch-tilpasninger. Importeres ÉN gang per app, etter `@ui-sdk/core/web.css` |
| `BildeGrid`, `BildeKort` | Prosjektgalleri (4:3-kort, filnavn, status-merker, rotasjon) |
| `StorVisningSkall` | Lysbildevisning med panel-område og rotasjon |
| `BildeRating` | 0–5 stjerner + avvist (−1), skriver tilbake via callback |
| `Filterbar` | Min-rating/stjerner/flagg/avvis-filter (haptikk inkludert) |
| `InnstillingerSkall` | Fanebasert innstillingsside (sider + aktiv + innhold) |
| `Drawer`, `Dropzone`, `FremdriftRad` | Importflyten: sideboks, dra-og-slipp, per-fil fremdrift |
| `JobbMeny` | Dropdown over aktive jobber (header) |
| `Toast`, `ToastStabel` | Prosess-varsler |
| `HovedMeny` | Generisk toppmeny: punkter + `erAktiv` + valgfri `onVelg`/`href` + `hoyre`-snippet |
| `Kort`, `Merke`, `Tomt` | Generiske byggeklosser |
| `Breadcrumbs` | Sti-sporing (`Brotebit`) |
| `StatusIkon`, `StatusListe`, `STATUS_TEKST` | Importstatus-rader |
| `StatKort`, `ArSGruppe`, `AarValg` | Statistikk-kort, års-gruppe, år-valg |
| `haptikk` | Avhengighetsfri vibrasjons-stub |

## Versjonering

- Bump `ui/package.json` + tag en `v*`-release i bilde-inject-repoet →
  `release.yml` publiserer til GitHub Packages (automatisk).
- **Verifiser publiseringen med `+ @arnstadfredrik/bilde-ui@<versjon>` i
  byggeloggen** — grønn jobb er ikke bevis.

## Lisens

MIT — se [LICENSE](../LICENSE) i bilde-inject-repoet.
