# Galluccio Parrucchieri

App di prenotazione del salone Galluccio Parrucchieri, per iOS, Android e web, con gestionale per il proprietario, carta fedeltà e notifiche.

**Stato:** versione **0.5.1**, correzioni dopo la prova della **0.5.0** (tappa 5, avvisi e contenuti), chiusa il 26/12/2026: il salone manda avvisi solo a chi li ha accesi, pubblica le foto dei lavori e la vetrina dei prodotti, vede i suoi numeri e ritrova gli appuntamenti nel calendario del telefono. Serve una build nuova dell'app. Restano da provare su telefoni veri le notifiche, la fotocamera e la fluidità su un Android economico; i video dei lavori arrivano dopo la messa online. Prima, la **0.4.0** (tappa 4), carta fedeltà e clienti; la **0.3.0** (tappa 3), agenda e gestionale del salone, con le correzioni della **0.3.1**; la **0.2.0** (tappa 2): prenotazione, appuntamenti del cliente, notifiche ed email; la **0.1.0** (tappa 1): design system, accesso, Home del salone, profilo. Prossima: **1.0.0** (tappa 6, pubblicazione). Cosa c'è in ogni versione: [`CHANGELOG.md`](CHANGELOG.md); tutte le versioni previste: [piano](docs/piano/README.md#versioni). Per provarla: [guida di prova della 0.5.1](docs/guida/prova-tappa-5.md).

Per capire come funziona tutto senza leggere il codice: [guida al progetto](docs/guida/README.md).

## Stack

- **App e sito:** [Expo](https://expo.dev) SDK 58 con Expo Router e TypeScript, un solo progetto per iOS, Android e web.
- **Backend:** Supabase self-hosted su VPS in UE (Postgres, Auth, API, Storage), tutto in Docker, più il **postino** (`servizi/postino/`, Node e TypeScript) che spedisce notifiche push con Expo ed email con Sweego ([notifiche](docs/guida/notifiche.md)). In locale si avvia con `npm run db:avvia` ([backend](docs/guida/backend.md)); in produzione con il compose di `infra/`, dietro Cloudflare Tunnel ([messa in produzione](docs/guida/produzione.md)).
- **Build e store:** EAS di Expo.

Il perché della scelta è in [`docs/adr/0001-stack-expo-supabase-self-hosted.md`](docs/adr/0001-stack-expo-supabase-self-hosted.md).

## Avvio rapido

```bash
npm ci          # dipendenze esatte del lockfile e hook git
npm run web     # app nel browser
npm run verify  # formato, lint, tipi, test e build: prima di ogni push
```

Requisiti, Android, iOS da Windows e problemi noti: [sviluppo locale](docs/guida/sviluppo-locale.md).

## Struttura

```
src/app/            schermate (Expo Router: ogni file è una rotta)
src/components/     componenti del design system e delle schermate
src/lib/            logica senza interfaccia: accesso, dati del salone, profilo, prenotazione,
                    appuntamenti, notifiche, calendario
src/theme/          token del design system nel codice (colori, testo, spazi)
src/__tests__/      test
assets/             immagini e font usati dall'app
design/             token del design system, logo, schermate di riferimento
docs/guida/         guida al progetto (da tenere sempre aggiornata)
docs/adr/           decisioni architetturali
docs/spec/          specifiche per tappa
docs/piano/         piani di implementazione per tappa
docs/flusso-git.md  regole di branch, commit, PR, CI e merge
docs/decisioni-aperte.md  punti ancora da decidere
CHANGELOG.md        novità di ogni versione, in parole semplici
CONTEXT.md          glossario del dominio
DESIGN.md           design system
supabase/           backend: migrazioni SQL, test dei permessi, configurazione locale
servizi/postino/    servizio che spedisce notifiche push ed email dalla coda del database
infra/              backend di produzione: compose Docker, tunnel, backup e ripristino
scripts/            controlli usati da hook e CI, prove di robustezza, wrapper della CLI di Supabase
```

## Come si lavora

Branch, commit, PR, CI e merge seguono [`docs/flusso-git.md`](docs/flusso-git.md). In breve: un branch per lavoro, PR con CI verde, solo squash merge su `main`. Gli hook git (Husky) controllano formato, lint, tipi e test a ogni commit.

## Configurazione di GitHub

Da fare una volta sola dal proprietario della repo, perché richiede i permessi di amministratore.

1. **Merge:** Settings → General → Pull Requests: lascia attivo solo "Allow squash merging" (con "Default to pull request title and description"), disattiva "Allow merge commits" e "Allow rebase merging", attiva "Always suggest updating pull request branches", "Allow auto-merge" e "Automatically delete head branches".
2. **Protezione di `main`:** Settings → Rules → Rulesets → New ruleset → Import a ruleset, scegli [`.github/rulesets/main.json`](.github/rulesets/main.json), poi Create.
3. **Renovate:** installa l'app [Renovate](https://github.com/apps/renovate) solo su questa repo. Trova già `renovate.json` e parte da solo il lunedì mattina.
