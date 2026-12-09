# Galluccio Parrucchieri

App di prenotazione del salone Galluccio Parrucchieri, per iOS, Android e web, con gestionale per il proprietario, carta fedeltà e notifiche.

**Stato:** Fase 0 completata (repo, CI, regole di lavoro). Nessuna funzionalità ancora: la prossima fase è brainstorming e specifica.

## Stack

- **App e sito:** [Expo](https://expo.dev) SDK 58 con Expo Router e TypeScript, un solo progetto per iOS, Android e web.
- **Backend:** Supabase self-hosted su VPS in UE (Postgres, Auth, API, Storage).
- **Build e store:** EAS di Expo.

Il perché della scelta è in [`docs/adr/0001-stack-expo-supabase-self-hosted.md`](docs/adr/0001-stack-expo-supabase-self-hosted.md).

## Avvio in locale

Requisiti: Node.js 24 (vedi `.nvmrc`; va bene anche 22.13 o successivo) e npm.

```bash
npm ci            # installa le dipendenze esatte del lockfile
npm run web       # apre l'app nel browser
npm run android   # emulatore Android o telefono con Expo Go
npm run ios       # solo su Mac; da Windows si usa un iPhone reale o il simulatore in cloud di Expo
```

## Comandi

| Comando             | Cosa fa                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `npm run verify`    | formato, lint, typecheck, test e build: da lanciare prima di ogni push |
| `npm run lint`      | ESLint, zero warning ammessi                                           |
| `npm run typecheck` | TypeScript in modalità strict                                          |
| `npm test`          | test con Jest e React Native Testing Library                           |
| `npm run build`     | export Expo per iOS, Android e web in `dist/`                          |
| `npm run format`    | formatta tutto con Prettier                                            |

## Struttura

```
src/app/            schermate (Expo Router: ogni file è una rotta)
src/__tests__/      test
assets/             immagini usate dall'app (icone, splash)
design/             prototipi e branding
docs/adr/           decisioni architetturali
docs/spec/          specifiche per tappa
docs/piano/         piani di implementazione per tappa
docs/flusso-git.md  regole di branch, commit, PR, CI e merge
docs/decisioni-aperte.md  punti ancora da decidere
CONTEXT.md          glossario del dominio
DESIGN.md           design system
scripts/            controlli usati da hook e CI
```

## Come si lavora

Branch, commit, PR, CI e merge seguono [`docs/flusso-git.md`](docs/flusso-git.md). In breve: un branch per lavoro, PR con CI verde, solo squash merge su `main`. Gli hook git (Husky) controllano formato, lint, tipi e test a ogni commit.

## Configurazione di GitHub

Da fare una volta sola dal proprietario della repo, perché richiede i permessi di amministratore.

1. **Merge:** Settings → General → Pull Requests: lascia attivo solo "Allow squash merging" (con "Default to pull request title and description"), disattiva "Allow merge commits" e "Allow rebase merging", attiva "Always suggest updating pull request branches", "Allow auto-merge" e "Automatically delete head branches".
2. **Protezione di `main`:** Settings → Rules → Rulesets → New ruleset → Import a ruleset, scegli [`.github/rulesets/main.json`](.github/rulesets/main.json), poi Create.
3. **Renovate:** installa l'app [Renovate](https://github.com/apps/renovate) solo su questa repo. Trova già `renovate.json` e parte da solo il lunedì mattina.
