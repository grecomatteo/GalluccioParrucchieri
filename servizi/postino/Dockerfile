# Immagine del postino (ADR 0005). Node esegue il TypeScript direttamente (type stripping):
# niente passo di build, niente sorgenti compilati da tenere allineati.
# Node bloccato per versione e per digest (indice multi-architettura: amd64 e arm64), così una
# ripubblicazione dello stesso tag non cambia la base senza una PR; li aggiorna Renovate insieme.

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS dipendenze
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dipendenze /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY risorse ./risorse
# Utente senza privilegi dell'immagine ufficiale; il compose aggiunge file system in sola lettura.
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD ["node", "src/salute.ts"]
CMD ["node", "src/main.ts"]
