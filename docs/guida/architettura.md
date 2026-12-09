# Architettura

Come è fatto il sistema e dove sta ogni cosa. Le ragioni delle scelte sono negli [ADR](../adr/); qui c'è il "come", aggiornato a ogni tappa.

## Stato attuale

Solo lo scheletro: un progetto Expo con una schermata segnaposto. Backend, login e funzionalità arrivano nelle prossime tappe; ogni tappa aggiorna questa pagina.

## Visione d'insieme

```
App iOS / Android / sito web  (un solo progetto Expo, TypeScript)
        │  HTTPS
        ▼
API Supabase dietro reverse proxy  (VPS in UE)
        │
        ▼
Postgres + Auth + Storage + funzioni server  (rete privata, mai esposti)
```

- **App e sito** condividono codice, schermate e design system. Le rotte sono file in `src/app/` (Expo Router).
- **Supabase self-hosted** fornisce database, login (email con codice, Google, Apple), file e funzioni server. Le regole di accesso stanno nel database (RLS), non solo nell'app.
- **Dati di dominio** (barbieri, servizi, durate, prezzi, orari) sono tabelle modificabili dal gestionale, mai valori nel codice.
- **Build e store** passano da EAS di Expo.

## Struttura delle cartelle

| Cartella / file   | Contenuto                                                             |
| ----------------- | --------------------------------------------------------------------- |
| `src/app/`        | schermate e layout (ogni file è una rotta; niente altro qui)          |
| `src/__tests__/`  | test dell'app                                                         |
| `assets/`         | immagini incluse nell'app (icone, splash)                             |
| `design/`         | prototipi e branding                                                  |
| `scripts/`        | controlli usati da hook e CI, con i loro test in `scripts/__tests__/` |
| `.claude/hooks/`  | guardrail per gli agenti                                              |
| `.claude/skills/` | skill di terzi con versione bloccata ([`../skill.md`](../skill.md))   |
| `.github/`        | workflow di CI e ruleset di `main`                                    |
| `docs/`           | guida, ADR, specifiche, piani, decisioni aperte                       |
| `app.json`        | configurazione Expo (nome, icone, plugin)                             |

Le cartelle per componenti, design system, accesso ai dati e backend (`supabase/`) nascono con la tappa che le usa, e vengono aggiunte qui.
