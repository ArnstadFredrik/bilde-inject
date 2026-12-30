# Bilde Inject

Selvhostet webapp for å få bilder fra kamera og inn i et velordnet
bildebibliotek — og videre inn i redigeringsarbeidsflyten. Appen tar imot
opplastinger, sorterer dem i biblioteket, skriver XMP-sidecarer, genererer
webp-previews, og lar deg bla, tagge og rate bildene før de skal redigeres
eksternt (Lightroom, Capture One, RapidRAW, darktable m.fl.).

**Bilde Inject er en injektor, ikke et bibliotek-styringssystem**: den skriver
kun nye filer og mapper inn i biblioteket ditt — eksisterende filer blir
aldri overskrevet eller slettet. Sidecarer (`.xmp`/`.rrdata`) som hører til et
importert bilde oppdateres kirurgisk; selve bildefilene røres aldri.

## Flyt

1. **Importer** (`/`): dra inn RAW + JPEG, gi prosjektet et navn.
2. Filene lagres under `<bibliotek>/<år>/<prosjekt>/` — år fra EXIF-dato —
   med `raw/` for RAW-filer, `bilde/` for øvrige formater, `.preview/` for
   webp-previews, og `.xmp`-sidecar per bilde.
3. **Velg ut** (`/prosjekt/...`): bla gjennom previews, rate 0–5 stjerner og
   tagg bildene. Rating og tags lagres i XMP (`xmp:Rating` + `dc:subject`)
   slik at redigeringsprogrammet ser dem — og i RapidRAW-sidecarer
   (`.rrdata`) der slike finnes.
4. Åpne prosjektet i redigeringsprogrammet og fortsett med utvalget.

## Kjør med Docker

```sh
docker compose up -d
```

Sett bind-mounten i `compose.yml` til bildebiblioteket ditt på verten
(default `./bibliotek`), og `ORIGIN` til URL-en appen besøkes på. Imaget
bygges av CI ved tag `v*` (`ghcr.io/arnstadfredrik/bilde-inject`), eller
bygg lokalt med `build: .`.

## Utvikling

```sh
npm install
npm run dev          # dev-server; sett LIBRARY_ROOT + EXIFTOOL_PATH
npm run check        # svelte-check
npm test             # vitest
npm run build        # produksjonsbygg (adapter-node → build/)
node build/index.js  # kjør serveren (PORT, ORIGIN, LIBRARY_ROOT)
```

Miljøvariabler:

| Variabel        | Betydning                                   | Default    |
| :-------------- | :------------------------------------------ | :--------- |
| `LIBRARY_ROOT`  | Rot i bildebiblioteket (bind-mountet)       | `/library` |
| `EXIFTOOL_PATH` | Sti til exiftool hvis den ikke er på PATH   | `exiftool` |
| `ORIGIN`        | URL-en appen besøkes på                     | —          |
| `PORT`          | Port serveren lytter på                     | `3000`     |
| `SETTINGS_DB`   | Sti til SQLite-database for innstillinger   | minne      |

## Tilhrende apper

Sammen med denne appen hrer:

- **[fuji-transfer](https://github.com/ArnstadFredrik/fuji-transfer)** — macOS-desktop-app som importerer fra Fujifilm-kamera (WiFi/USB) og synkroniserer biblioteket og vurderingene mot denne serveren.
- **[@arnstadfredrik/bilde-ui](https://github.com/ArnstadFredrik/bilde-inject/tree/main/ui#readme)** — den felles ui-pakken som begge appene bygger p (samme galleri, kort, menyer).

## Maskin-API

Klienter uten UI (f.eks. fuji-transfer på Mac) laster opp bilder direkte —
med innholdsbasert duplikatdeteksjon (SHA-256) og pre-upload-sjekk:
se **[docs/api.md](docs/api.md)** for hele kontrakten, inkludert
hash-algoritmen.
