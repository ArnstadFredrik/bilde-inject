# GOAL.md — Bilde Inject

## Mål

En SvelteKit-app, pakket i Docker, som tar bildene fra kamera til bibliotek til
utvelgelse — uten å kunne ødelegge noe som allerede finnes i biblioteket.

## MVP-krav

1. **Opplastingsside** med filvelger (multi-select, RAW + JPEG/PNG/etc.) og
   felt for prosjektnavn.
2. **Lagring i biblioteket**:
   - Prosjektmappe under riktig år: `/<bibliotek>/<år>/<prosjektnavn>/`
   - RAW-filer → `raw/`, øvrige bildeformater → `bilde/`
   - .xmp-sidecar skrives til hvert bilde i importen
   - webp-previews genereres i `.preview/` etter import
3. **Prosjekt-/utvelgelsesside**:
   - Laster previews fra `.preview/`
   - Bla gjennom bilder (galleri + stor visning)
   - Tagge bilder (frie tags)
   - Rate 0–5 per bilde
   - Rating og tags lagres i .xmp-filene
4. **Docker-deploy**: container med bildebiblioteket bind-mountet inn.

## Ikke-i-MVP (senere)

- Sletting/moving av bilder i biblioteket (skal heller aldri bli en del av
  appens kjerneflyt)
- Selv redigering av bilder i appen
- Flere brukere / innlogging (antatt én bruker på hjemmenett)
- Eksport/eksportruter

## Suksesskriterier

- En opplasting på 50 RAW + 50 JPEG havner riktig sortert, med xmp og previews,
  i løpet av minutter.
- Etterpå kan jeg åpne prosjektet, bla, tagge og rate, og se rating/tags i det
  eksterne redigeringsprogrammet.
- Ingen eksisterende filer i biblioteket er endret eller slettet — verifisert
  med test som sjekker fil-innhold/mtider før og etter en import.
