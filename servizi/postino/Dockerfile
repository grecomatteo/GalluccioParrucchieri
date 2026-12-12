# Immagine del postino (ADR 0005). Node esegue il TypeScript direttamente (type stripping):
# niente passo di build, niente sorgenti compilati da tenere allineati.
# Versione di Node bloccata come le altre immagini del compose; la aggiorna Renovate.

FROM node:24.24.0-alpine AS dipendenze
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24.24.0-alpine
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
