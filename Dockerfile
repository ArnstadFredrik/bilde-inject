# syntax=docker/dockerfile:1

# --- Byggesteg: installer avhengigheter og bygg SvelteKit-serveren ---
FROM node:24-slim AS build
WORKDIR /app

# Versjon fra release-tag (faller tilbake til package.json utenfor CI).
ARG APP_VERSJON
# Uten verdi (lokal build) må env variabelen IKKE settes til tom streng —
# da overskriver den package.json-versjonen i vite define ('' ?? → '').
ENV APP_VERSJON=${APP_VERSJON:-}

COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY . .
RUN npm run build

# Kast ut devDependencies (kun runtime trengs i produksjonsimaget)
RUN npm prune --omit=dev

# --- Kjøresteg: node-slim + exiftool; sharp bruker medfølgende libvips ---
FROM node:24-slim
WORKDIR /app

# exiftool (libimage-exiftool-perl) trengs for EXIF-lesing av RAF/JPEG.
# sharp ships en ferdigbygd libvips-binærpakke (buntet i npm-pakken), så
# systemets libvips og build-avhengigheter er ikke nødvendig i runtime.
RUN apt-get update \
&& apt-get install -y --no-install-recommends libimage-exiftool-perl libheif-examples \
	&& rm -rf /var/lib/apt/lists/*

# Innstillinger (SQLite) skal overleve restart: data-mappen eies av node-brukeren.
RUN mkdir -p /app/data && chown node:node /app/data
ENV NODE_ENV=production \
	PORT=3000 \
	ORIGIN=http://localhost:3000 \
	LIBRARY_ROOT=/library \
	SETTINGS_DB=/app/data/innstillinger.db

COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./

# Kjør som den innebygde «node»-brukeren (uid 1000) — nye filer i det
# bind-mountede biblioteket eies da av uid 1000 på verten.
USER node

EXPOSE 3000
CMD ["node", "build/index.js"]
