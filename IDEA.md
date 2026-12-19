# IDEA.md — Bilde Inject

## Visjon

Bilde Inject er en selvhostet webapp for å få bilder fra kamera og inn i et
velordnet bildebibliotek — og videre inn i en redigeringsarbeidsflyt. Appen tar
imot en opplasting, gir den et prosjektnavn, sorterer filene på riktig sted i
biblioteket, og gir deg et raskt utvelgelsesgrensesnitt hvor du tagger og
rater bildene før de skal redigeres eksternt (Lightroom, Capture One, RawTherapee
e.l.).

Appen er en **injektor**, ikke et bibliotek-styringssystem: den skriver nye filer
inn i biblioteket ditt, men rører aldri det som allerede ligger der.

## Hvorfor

- Manuell import av RAW + JPEG fra minnekort er kjedelig og utsatt for rot.
- Utvelgelse («hvilke bilder skal jeg redigere?») skjer i dag i
  redigeringsprogrammet, som er tungt å åpne bare for å kaste bort 80 % av
  bildene.
- Metadata (rating, tags) bør leve i åpne .xmp-sidecar-filer, ikke i en
  programdatabase — da følger de med bildene uansett redigeringsverktøy.

## Kjerneflyt

1. **Opplasting**: Bruker velger filer (RAW + JPEG + andre formater) og gir
   prosjektet et navn.
2. **Injeksjon**: Appen lagrer filene i bildebiblioteket:
   `/<bibliotek>/<år>/<prosjektnavn>/` med `raw/` for RAW-filer og `bilde/`
   for øvrige bildeformater. Det skrives en .xmp-sidecar til hvert bilde, og
   det genereres webp-previews i en `.preview/`-mappe.
3. **Utvelgelse**: Prosjektet åpnes i appen. Previews lastes inn, brukeren
   blar gjennom, tagger og rater 0–5. Rating og tags skrives tilbake til
   .xmp-filene slik at redigeringsprogrammet ser dem.
4. **Videre**: Bildene med rating/tags hentes opp i det eksterne
   redigeringsprogrammet til neste runde.

## Hardt krav (invariant)

- Bildebiblioteket er brukerens eget. Appen **skriver bare nye filer og mapper**
  — den overskriver eller sletter **aldri** eksisterende filer eller mapper i
  biblioteket. Ved navnekollisjon får den nye filen et unikt navn; den gamle
  blir liggende urørt.
