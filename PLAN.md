1|# PLAN.md — Bilde Inject

> **Status 19. des 2026:** Fase 0–4 ferdig — CI (check + test + build) og
> ghcr-image ved `v*` er på plass og grønne. Gjenstår: deploy på hjemmeserver/NAS.
2|
3|## Fase 0 — Fundament (ferdig/igang)
4|
5|- [x] SvelteKit-prosjekt (minimal, TypeScript, Svelte 5.57)
6|- [x] ui-sdk installert (`@ui-sdk/svelte` + `@ui-sdk/core`), web.css koblet inn
7|- [x] AGENTS.md / IDEA.md / GOAL.md / PLAN.md
8|- [x] Docker: Dockerfile (node-slim, adapter-node, multi-stage) +
9|      docker-compose.yml med bind-mount av bildebiblioteket
10|- [x] Beslutninger fra spørsmål (under) inn i GOAL.md
11|
12|## Fase 1 — Bibliotek-kjerne (server)
13|
14|`src/lib/server/library/` — ren Node-kode, testbar uten nettleser:
15|
16|- [x] `inject.ts`: `inject(files, projectName)` → skriver til
17|      `<bibliotek>/<år>/<prosjekt>/raw/` og `.../bilde/`. År = **EXIF-dato**
18|      (DateTimeOriginal,året bildet ble tatt) med opplastingsår som fallback
19|      når EXIF mangler. Eksisterende filer røres aldri (se
20|      AGENTS.md-invarianten).
21|- [x] `xmp.ts`: skriv .xmp-sidecar per bilde i importen (basismal), og oppdater
22|      rating (0–5) + tags i sidecar-filer ved utvelgelse.
23|- [x] `preview.ts`: generer webp-previews til `<prosjekt>/.preview/`.
24|      JPEG/PNG: sharp (libvips) direkte. **RAF (Fujifilm)**: hent ut den
25|      innebygde JPEG-previewen (exiftool `-JpgFromRaw` eller libraw) og
26|      konverter til webp.
27|- [x] `scan.ts`: list prosjekter (år/prosjekt) og previews i et prosjekt.
28|- [x] Enhetstester på invarianten: eksisterende filer uendret (innhold + mtime)
29|      etter import med navnekollisjoner.
30|
31|## Fase 2 — Opplastingssiden
32|
33|- [x] `/` (eller `/import`): ui-sdk-skjema med filvelger (multi-select,
34|      RAW+JPEG+annet), prosjektnavn-felt, år vises (overstyrbart?), fremdrift
35|      under opplasting.
36|- [x] Server-endpoint som strømmer filene via `inject.ts`, skriver xmp og
37|      kicker preview-generering (jobb-kø i prosessen, siden én bruker).
38|- [x] Routing videre til prosjekt-siden når importen er ferdig.
39|
40|## Fase 3 — Utvelgelsessiden
41|
42|- [x] `/prosjekt/[ar]/[navn]`: laster previews fra `.preview/` (webp),
43|      galleri-grid + lysbilde-storvisning.
44|- [x] Rating 0–5 (stjerner, tastatur 0–5) og tagging (frie tags) per bilde;
45|      lagres i .xmp via `xmp.ts`.
46|- [x] Filtrering på rating/tags, og oversikt over hva som skal videre til
47|      ekstern redigering.
48|
49|## Fase 4 — Docker-deploy
50|
51|- [x] Bytt adapter-auto → adapter-node, `ORIGIN`/`PORT` satt i compose.
52|- [x] Dockerfile: multi-stage (bygg → node-slim runtime), **amd64** (mål:
53|      hjemmeserver/NAS). Multilib-avhengigheter: sharp (libvips) og exiftool
54|      installeres i runtime-imaget.
55|- [x] docker-compose.yml:
56|      ```yaml
57|      services:
58|        bilde-inject:
59|          image: ghcr.io/arnstadfredrik/bilde-inject   # CI-bygd, evt. build: .
60|          ports: ["3000:3000"]
61|          volumes:
62|            - /sti/til/bildebibliotek:/library:rw      # appen skriver kun nye filer
63|          environment:
64|            - LIBRARY_ROOT=/library
65|      ```
- [x] GitHub Actions: ci.yml (check + test + build på push), release.yml
      bygger og pusher ghcr-image ved tag `v*` (verifisert grønn).
68|
69|## Beslutninger (avklart med Fredrik, des 2026)
70|
71|1. **Deploy**: hjemmeserver/NAS, **amd64**.
72|2. **RAW-format**: **Fujifilm RAF** (preview via innebygd JPEG → webp).
73|3. **År**: EXIF-dato (DateTimeOriginal) for RAF/JPEG med EXIF; opplastingsår
74|   som fallback.
75|4. **XMP**: standardkonform (`xmp:Rating` 0–5 + `dc:subject` for tags) —
76|   Lesbart av Lightroom, Capture One, darktable m.fl.