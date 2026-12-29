# Bilde Inject — maskin-API

For programatiske klienter som laster opp bilder uten UI, f.eks.
[fuji-transfer](https://github.com/ArnstadFredrik/fuji-transfer) på Mac.
Alt er HTTP mot appens base-URL; ingen sesjon eller pålogging — appen er
selvhostet bak din egen gateway.

Alle eksempler bruker `curl` mot `http://localhost:3000`.

## Hash-kontrakten (duplikatdeteksjon)

Et bilde identifiseres innholdsbasert med **SHA-256 over hele filen, byte
for byte** — ingenting annet:

- Hele filen fra første til siste byte (RAF/JPEG/… som lagt ut av kameraet)
- **Ingen** normalisering: ingen EXIF-rotasjon, ingen metadata-stripping,
  ingen chunking/OMD-formater — rå bytes, `sha256(fileData)`
- Output: 64 **små** hex-tegn (`[0-9a-f]{64}`)

Rust (`sha2`-cruet — fuji-transfer):

```rust
use sha2::{Digest, Sha256};

let mut hasher = Sha256::new();
hasher.update(std::fs::read(&path)?);
let hash: String = hasher.finalize().into_iter()
    .map(|b| format!("{b:02x}")).collect();
```

Shell-motstykke (verifiser implementasjonen din mot dette):

```sh
sha256sum bilde.RAF   # → de 64 første tegnene er hash-en
```

Samme innhold gir alltid samme hash — uansett filnavn. En redigert kopi
har derimot ny hash og importeres som et nytt bilde (intensjonen).

## Flyten med pre-upload-sjekk (anbefalt)

1. **Hash lokalt**: beregn SHA-256 per bilde på klienten.
2. **Sjekk hva som finnes**: `POST /api/import/hash-sjekk` med alle
   hash-ene — duplikatene trenger aldri lastes opp.
3. **Last opp resten**: `POST /api/import/fil` per fil (gjerne med `hash`
   feltet, så serveren slipper å hash-e på nytt).
4. Eller: **`GET /api/prosjekter`** for å la brukeren velge eksisterende
   prosjekt først.

Svaret fra hash-sjekken er et øyeblikksbilde; `POST /api/import/fil`
avviser uansett duplikater på nytt ved opplastingen, så et kappløp er
trygt.

## Endepunkter

### `POST /api/import/hash-sjekk`

Hvilke bilder finnes i biblioteket fra før? Send opptil 1000 hasher per
kall.

```sh
curl -X POST http://localhost:3000/api/import/hash-sjekk \
  -H 'content-type: application/json' \
  -d '{"hashes": ["96a848…fc27", "ea4b2c…9d01"]}'
```

Svar — **kun treffene** er med; en hash som ikke står i `duplikater` er ny:

```json
{
  "duplikater": {
    "96a848…fc27": "2026/Dup-test (bilde/dup.jpg)"
  }
}
```

Stedsformatet er `"<år>/<prosjekt> (<subfolder>/<fil>)"`.

Feil: `400` ved tomt `hashes`, flere enn 1000, eller hash som ikke matcher
`^[0-9a-f]{64}$`.

### `POST /api/import/fil`

ÉN fil direkte inn i et prosjekt. Oppretter prosjektet ved behov;
eksisterende prosjekt fylles på.

Multipart-felter:

| Felt       | Påkrevd | Beskrivelse                                             |
| :--------- | :------ | :------------------------------------------------------ |
| `prosjekt` | ja      | Prosjektnavn (saniteres; tomt/`..` avvises)             |
| `fil`      | ja      | Selve bildefilen (RAF/JPEG/PNG/HEIC/…) — `.xmp`/`.rrdata` avvises med 400 (sidecarer skal aldri lastes opp som bilder) |
| `aar`      | nei     | Årstall som overstyrer EXIF-dato (f.eks. `2026`)        |
| `hash`     | nei     | Klient-beregnet SHA-256 (hex) — hopper server-hashing   |
| `meta`     | nei     | JSON `{"rating": -1..5, "flag": bool, "tags": ["…"]}` fra klientens sidecar — skrives inn i sidecaren ved import; ellers tom sidecar (rating 0) |

```sh
curl -X POST http://localhost:3000/api/import/fil \
  -F 'prosjekt=Høsttur 2026' \
  -F "hash=$HASH" \
  -F 'fil=@DSCF0001.RAF'
```

Nytt bilde (HTTP 200):

```json
{
  "ok": true,
  "duplikat": false,
  "aar": 2026,
  "prosjekt": "Høsttur 2026",
  "lagretSom": "DSCF0001.RAF",
  "mappe": "raw",
  "hash": "96a848…fc27",
  "preview": { "ok": true }
}
```

Duplikat (HTTP 200 — **ikke en feil**; ingenting er skrevet):

```json
{
  "ok": true,
  "duplikat": true,
  "duplikatAv": "2026/Dup-test (bilde/dup.jpg)",
  "fil": "DSCF0001.RAF"
}
```

Semantikk:

- RAW-filer lander i `raw/`, øvrige i `bilde/` (samt `.xmp`-sidecar og
  webp-preview genereres automatisk).
- Ulikt innhold med samme filnavn gir kollisjonssuffiks (`-1`, `-2`, …) —
  aldri overskriving.
- `hash`-feltet er et løfte fra klienten: serveren verifiserer det ikke
  mot innholdet. En feil hash registreres som bildets identitet og gir
  falske duplikater senere — hash riktig, eller utelatt feltet.
- Feil: `400` ved ugyldige navn/år/hash-format, `400` «Hoppet over: …»
  hvis filen ikke er et støttet bildeformat.

### `GET /api/prosjekter`

Alle prosjekter i biblioteket:

```json
{
  "projects": [
    { "year": 2026, "name": "Høsttur 2026", "imageCount": 42, "duplikater": 3 }
  ]
}
```

Fra tre-cachen — raskt; `imageCount` fylles asynkront av bakgrunnsjobben.
`duplikater` = antall bilder i prosjektet som også finnes et annet sted i
biblioteket (0 = ingen kjente duplikater; krever at bildene er hashet).

### `GET /api/duplikater`

Alle duplikatgruppene i biblioteket — samme innhold (SHA-256) på flere
steder. Read-only oversikt; appen sletter aldri i biblioteket.

```json
{
  "grupper": [
    {
      "hash": "96a848…fc27",
      "bilder": [
        {
          "prosjekt": "2026/Høsttur 2026",
          "ar": 2026,
          "navn": "Høsttur 2026",
          "subfolder": "bilde",
          "fil": "IMG_0001.jpg",
          "preview": "IMG_0001.jpg.webp",
          "raw": false,
          "previewUrl": "/prosjekt/2026/H%C3%B8sttur%202026/preview/IMG_0001.jpg.webp"
        }
      ]
    }
  ]
}
```

`previewUrl` er relativ til appens base-URL (HTTP-GET gir webp-previewen).
Bilder som ikke er hashet ennå dekkes ikke — de fylls av
«Hasher bilder»-jobben på serveren.

## Vurderingsmeta og synkronisering

Maskin-klienter (fuji-transfer) holder vurderinger (rating/flagg/tags) i
lokal sidecar (`.xmp` + `.rrdata`) og synkroniserer mot serveren:

### `GET /prosjekt/<år>/<prosjekt>/bilder`

Strømmer alle registrerte bilder i prosjektet som **NDJSON** (én
JSON-per-linje, i index-rekkefølge):

```json
{
  "file": "DSCF1756.RAF", "subfolder": "raw", "raw": true,
  "rating": 0, "flag": true, "tags": [],
  "rotasjon": 0, "mtime_ms": 1735400000000,
  "meta_endret_ms": 1735480000000,
  "hash": "96a848…fc27",
  "preview": "/prosjekt/2026/…/preview/DSCF1756.webp",
  "duplikatAv": null
}
```

- `meta_endret_ms` — når meta sist ble endret gjennom appen eller maskin-API
  (klienten sammenligner med sin sidecar-mtime; **nyeste endring vinner**)
- `hash` — innholds-hash; bruk den til hash-basert meta-oppdatering (nedenfor)
- `duplikatAv` — `"subfolder/fil"` hvis samme innhold finnes andre steder

### `POST /prosjekt/<år>/<prosjekt>/meta`

Oppdaterer rating/flagg/tags (og valgfri rotasjon). **Enten med filnavn,
eller — anbefalt — med innholds-hash** så et bilde som allerede ligger på
serveren ikke lastes opp på nytt (spart: 30+ MB per flagg/rating):

```sh
curl -X POST http://localhost:3000/prosjekt/2026/Familiebilder%20Julen%202026/meta \
  -H 'content-type: application/json' \
  -d '{"hash": "96a848…fc27", "rating": 2, "flag": true, "tags": ["jul"],
       "rotasjon": 90, "endretTid": 1735480100000}'
```

- `hash` (64 hex) **eller** `file` + `subfolder` — minst én er påkrevd
- `rating` −1 til 5 (−1 = avvist), `flag` boolean, `tags` streng-liste
- `rotasjon` valgfri: `0 | 90 | 180 | 270`
- `endretTid` valgfri (epoch ms): klientens endringstid i
  **siste-vinner-konflikten** — en ELDRE endring avvises med
  `200 {"ok": false, "overskrevet": true, "endretMs": <serverens tid>}`
  så en maskin som ikke har hentet ferske endringer ikke overskriver en
  nyere web-app-endring

Svar ved vellykket oppdatering:
`200 {"ok": true, "file": "…", "subfolder": "…", "rating": …, "flag": …, "tags": […], "rotasjon": …}`.

### `POST /prosjekt/<år>/<prosjekt>/roter`

Roterer visningsrotasjonen med et delta (legges til mod 360):

```sh
curl -X POST http://localhost:3000/prosjekt/2026/Familiebilder%20Julen%202026/roter \
  -H 'content-type: application/json' -d '{"file": "DSCF1756.RAF", "subfolder": "raw", "delta": 90}'
```

## Web-UI-flyten (for referanse)

Nettleseren bruker samme duplikatdeteksjon via to andre endepunkter
(`POST /import/stage` med valgfri `hash` + `POST /import/fullfor`), men
maskinklienter bør holde seg til `/api/*` over — de er stabil kontrakt.
Fullføringen strømmer NDJSON-hendelser (`leser`/`lagret`/`xmp`/`preview`/
`duplikat`/`ferdig`/`feil`); dokumentert i koden i
`src/routes/import/fullfor/+server.ts`.

## Versjoner

- v0.9.6: siste-vinner-konflikten — `POST /meta` tar valgfri `endretTid`
  (eldre endringer avvises) og valgfri `rotasjon`; db-kolonne
  `meta_endret_ms`; `GET /bilder`-strømmen har `meta_endret_ms` + `hash`;
  `POST /meta` kan oppdatere via **hash** i stedet for filnavn (ingen
  30+ MB-opplasting for å flagge/rate et bilde som ligger på serveren).
- v0.9.5: `hash`-felt på `/api/import/fil`-responsen (første publiserte).
- v0.8.1: `duplikater`-felt i `GET /api/prosjekter` + nytt
  `GET /api/duplikater` (alle innholdsgrupper med steder og preview-URL).
- v0.7.0: hash-sjekk + `hash`-felt på opplastingsendepunktene;
  duplikatdeteksjon (avvisning uten skriving) på alle importveier.
- v0.6.1: CORS for desktop-klienter (fuji-transfer) mot prosjekt-API-et.
- v0.6.0: `GET /api/prosjekter`, `POST /api/import/fil` (enkeltfil-import),
  `imageCount` i prosjekt-treet.
- v0.5.x: første maskin-API-grunnlag.
