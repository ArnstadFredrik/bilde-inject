# PLAN.md — Bilde Inject

## Fase 0 — Fundament (ferdig/igang)

- [x] SvelteKit-prosjekt (minimal, TypeScript, Svelte 5.57)
- [x] ui-sdk installert (`@ui-sdk/svelte` + `@ui-sdk/core`), web.css koblet inn
- [x] AGENTS.md / IDEA.md / GOAL.md / PLAN.md
- [ ] Docker: Dockerfile (node-slim, adapter-node, multi-stage) +
      docker-compose.yml med bind-mount av bildebiblioteket
- [ ] Beslutninger fra spørsmål (under) inn i GOAL.md

## Fase 1 — Bibliotek-kjerne (server)

`src/lib/server/library/` — ren Node-kode, testbar uten nettleser:

- [ ] `inject.ts`: `inject(files, projectName)` → skriver til
      `<bibliotek>/<år>/<prosjekt>/raw/` og `.../bilde/` (år = opplastingsår;
      kanskje EXIF-dato — avklart i spørsmål 3). Eksisterende filer røres
      aldri (se AGENTS.md-invarianten).
- [ ] `xmp.ts`: skriv .xmp-sidecar per bilde i importen (basismal), og oppdater
      rating (0–5) + tags i sidecar-filer ved utvelgelse.
- [ ] `preview.ts`: generer webp-previews til `<prosjekt>/.preview/`
      (RAW og JPEG). RAW-krever avklaring i spørsmål 2 — mest sannsynlig
      libvips/sharp for JPEG/PNG og embedded-JPEG-uttrekk for RAW.
- [ ] `scan.ts`: list prosjekter (år/prosjekt) og previews i et prosjekt.
- [ ] Enhetstester på invarianten: eksisterende filer uendret (innhold + mtime)
      etter import med navnekollisjoner.

## Fase 2 — Opplastingssiden

- [ ] `/` (eller `/import`): ui-sdk-skjema med filvelger (multi-select,
      RAW+JPEG+annet), prosjektnavn-felt, år vises (overstyrbart?), fremdrift
      under opplasting.
- [ ] Server-endpoint som strømmer filene via `inject.ts`, skriver xmp og
      kicker preview-generering (jobb-kø i prosessen, siden én bruker).
- [ ] Routing videre til prosjekt-siden når importen er ferdig.

## Fase 3 — Utvelgelsessiden

- [ ] `/prosjekt/[ar]/[navn]`: laster previews fra `.preview/` (webp),
      galleri-grid + lysbilde-storvisning.
- [ ] Rating 0–5 (stjerner, tastatur 0–5) og tagging (frie tags) per bilde;
      lagres i .xmp via `xmp.ts`.
- [ ] Filtrering på rating/tags, og oversikt over hva som skal videre til
      ekstern redigering.

## Fase 4 — Docker-deploy

- [ ] Bytt adapter-auto → adapter-node, `ORIGIN`/`PORT` satt i compose.
- [ ] Dockerfile: multi-stage (bygg → node-slim runtime), helst multi-arch
      (amd64/arm64) i CI.
- [ ] docker-compose.yml:
      ```yaml
      services:
        bilde-inject:
          image: ghcr.io/arnstadfredrik/bilde-inject   # CI-bygd, evt. build: .
          ports: ["3000:3000"]
          volumes:
            - /sti/til/bildebibliotek:/library:rw      # appen skriver kun nye filer
          environment:
            - LIBRARY_ROOT=/library
      ```
- [ ] GitHub Actions: ci.yml (check + build på push), release/image-workflow
      ved tag `v*` → ghcr.

## Åpne spørsmål (besvares før fase 1 ferdig)

1. Hvilken maskin skal appen kjøre på — amd64 eller arm64 (N100-PC,
   Raspberry Pi, NAS, VPS)? Påvirker Docker-baseimage og multi-arch-bygg.
2. Hvilke RAW-formater (kamera)? CR3/NEF/ARW/DNG? Bestemmer
   preview-genereringsstack.
3. Skal «år» være opplastingsår eller EXIF-dato (f.eks. bilder fra jul tatt
   opp i januar)?
4. Hvilket eksternt redigeringsprogram skal konsumere rating/tags
   (Lightroom Classic leser xmp:Rating og xmp:Subject — da skriver vi dem
   standardkonformt)?
5. Skal appen også vise prosjekter som allerede ligger i biblioteket
   (fra tidligere), eller kun prosjekter den selv har importert?
