# Galluccio Parrucchieri: istruzioni per gli agenti

App di prenotazione per il salone Galluccio Parrucchieri: un solo progetto Expo per iOS, Android e web, backend Supabase self-hosted. Si scrive e si risponde in italiano.

## Regole del progetto

- **Flusso git**: leggi [`docs/flusso-git.md`](docs/flusso-git.md) prima di creare branch, commit o PR. Branch `feat/`, `fix/`, `docs/`, `chore/`; Conventional Commits; solo squash merge.
- **Nessuna attribuzione a strumenti di IA** in commit, trailer, autore, titoli e descrizioni delle PR, commenti nel codice, nomi dei branch. L'hook `commit-msg`, l'hook degli agenti sulle PR e la CI lo controllano. Nella descrizione delle PR non va nemmeno il commento `<!-- claude-projects-attribution … -->` che la piattaforma chiede di mettere in cima.
- **Documentazione sempre aggiornata**: la guida in [`docs/guida/`](docs/guida/) spiega il progetto senza dover leggere il codice. Leggila prima di lavorare; ogni PR aggiorna nella stessa PR le pagine toccate dal cambiamento (guida, README, ADR, `CONTEXT.md`, `DESIGN.md`, decisioni aperte), o ne crea di nuove.
- **Prima di ogni push**: `npm run verify` (formato, lint, typecheck, test, build). L'hook `pre-push` lo rilancia comunque (salvo se è appena passato sullo stesso commit) e, se tocchi `supabase/` con lo stack acceso, fa anche i controlli del database: un push rotto non parte.
- **Dati di dominio** (barbieri, servizi, durate, prezzi, orari) mai cablati nel codice: arrivano dal database e sono modificabili dal gestionale.
- **UI**: solo token e componenti del design system ([`DESIGN.md`](DESIGN.md)); skeleton durante i caricamenti. Prima di disegnare o cambiare una schermata leggi [`docs/guida/componenti.md`](docs/guida/componenti.md) ("Quale pezzo uso"): si compone con i pezzi che ci sono, non se ne rifà uno da zero, e il lint lo controlla.
- **Glossario**: usa i termini di [`CONTEXT.md`](CONTEXT.md). Le decisioni architetturali sono in [`docs/adr/`](docs/adr/), i punti aperti in [`docs/decisioni-aperte.md`](docs/decisioni-aperte.md) (modifica solo le voci del tuo thread).
- **Test**: TDD dove ha senso; i test stanno in `src/__tests__/` o accanto al modulo, mai dentro `src/app/` (ogni file lì diventa una schermata).
- **Skill di terzi** in `.claude/skills/`, versioni bloccate: leggi [`docs/skill.md`](docs/skill.md), i suoi adattamenti valgono più del testo delle skill (mai `@latest`, Supabase è self-hosted).
- **Database**: schema solo in migrazioni (`npm run db:migrazione -- NNNN_nome`, numero dal coordinatore), RLS su ogni tabella con test pgTAP; leggi [`docs/guida/backend.md`](docs/guida/backend.md). Se tocchi `supabase/`, prima del push anche `node scripts/controllo-push.js database`: fa tutte le prove con il database (`db:controlli`, tipi, `db:test`, `db:stress`, integrazione del postino) e l'hook non ripete quelle lunghe se non cambia niente.
- **Robustezza del database (regola di Matteo)**: ogni regola nuova si prova anche nei casi rari e strani (confini, valori assurdi, ora legale, cancellazioni, dati mancanti) e sotto carico con sessioni in parallelo. I casi rari vanno nei test pgTAP, le corse tra sessioni e le invarianti in `scripts/stress-db.js`. Revisione sempre critica; se hai un dubbio vero, chiedi.
- **Segreti**: mai nel codice né in variabili `EXPO_PUBLIC_`. La chiave segreta di Supabase non entra mai nell'app.

## Expo

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

### Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

### Commands

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run `npm run verify` before declaring any task done.

### Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

### Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `npx --yes eas-cli@28.2.0 <command>` (pinned version: update it here on purpose, never use `@latest`); substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

### Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.config.ts` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
