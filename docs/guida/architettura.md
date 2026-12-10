# Architettura

Come è fatto il sistema e dove sta ogni cosa. Le ragioni delle scelte sono negli [ADR](../adr/); qui c'è il "come", aggiornato a ogni tappa.

## Stato attuale

Un progetto Expo con le fondamenta del backend (Supabase in Docker in locale, con tabelle di ruoli, profili, salone e appuntamenti, permessi e test) e il login con schermate segnaposto. La grafica arriva con il design system; ogni tappa aggiorna questa pagina. Backend in [backend](backend.md), login in [accesso](accesso.md).

## Visione d'insieme

```
App iOS / Android / sito web  (un solo progetto Expo, TypeScript)
        │  HTTPS
        ▼
Cloudflare (HTTPS, cache, limiti) ─ tunnel ─▶ API Supabase  (VPS in UE, nessuna porta aperta)
        │
        ▼
Postgres + Auth + Storage + funzioni server  (rete privata, mai esposti)
```

- **App e sito** condividono codice, schermate e design system. Le rotte sono file in `src/app/` (Expo Router).
- **Supabase self-hosted** fornisce database, login (email con codice, Google, Apple), file e funzioni server. Le regole di accesso stanno nel database (RLS), non solo nell'app.
- **Dati di dominio** (barbieri, servizi, durate, prezzi, orari) sono tabelle modificabili dal gestionale, mai valori nel codice.
- **Build e store** passano da EAS di Expo.

## Struttura delle cartelle

| Cartella / file   | Contenuto                                                                                                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`        | schermate e layout (ogni file è una rotta; niente altro qui); `(sviluppo)/` contiene le rotte che esistono solo in sviluppo, come il catalogo                                                            |
| `src/lib/`        | codice non visivo: client Supabase, tipi del database, logica di accesso ([accesso](accesso.md))                                                                                                         |
| `src/components/` | componenti del design system, uno per cartella, e il catalogo ([design system](design-system.md#i-componenti-nel-codice)); `segnaposto.tsx` resta finché le schermate della tappa 1 non lo sostituiscono |
| `src/types/`      | dichiarazioni di tipo per librerie esterne (es. `className` per le icone Phosphor)                                                                                                                       |
| `src/theme/`      | tema del design system, letto da `design/tokens.json` ([design system](design-system.md#il-tema-nel-codice))                                                                                             |
| `src/__tests__/`  | test dell'app                                                                                                                                                                                            |
| `assets/`         | immagini incluse nell'app (icone, splash)                                                                                                                                                                |
| `design/`         | prototipi e branding                                                                                                                                                                                     |
| `supabase/`       | backend: configurazione locale, migrazioni SQL, test dei permessi ([backend](backend.md))                                                                                                                |
| `infra/`          | backend di produzione: compose, regole del tunnel, script di migrazioni, backup e ripristino ([messa in produzione](produzione.md))                                                                      |
| `scripts/`        | controlli usati da hook e CI (test in `scripts/__tests__/`) e `supabase.js`, che lancia la CLI di Supabase                                                                                               |
| `.claude/hooks/`  | guardrail per gli agenti                                                                                                                                                                                 |
| `.claude/skills/` | skill di terzi con versione bloccata ([`../skill.md`](../skill.md))                                                                                                                                      |
| `.github/`        | workflow di CI e ruleset di `main`                                                                                                                                                                       |
| `docs/`           | guida, ADR, specifiche, piani, decisioni aperte                                                                                                                                                          |
| `jest.setup.js`   | impostazioni comuni dei test (Gesture Handler, Reanimated) ([design system](design-system.md#test-dei-componenti))                                                                                       |
| `app.config.ts`   | configurazione Expo (nome, icone, plugin, font inclusi), con i colori presi da `design/tokens.json`                                                                                                      |

Le cartelle per componenti, design system e accesso ai dati nascono con la tappa che le usa, e vengono aggiunte qui.
