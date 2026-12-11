# Architettura

Come è fatto il sistema e dove sta ogni cosa. Le ragioni delle scelte sono negli [ADR](../adr/); qui c'è il "come", aggiornato a ogni tappa.

## Stato attuale

Un progetto Expo con le fondamenta del backend (Supabase in Docker in locale, con tabelle di ruoli, profili, salone e appuntamenti, permessi e test), il design system nel codice, il menu del cliente e il login con schermate segnaposto (sostituite nella tappa 1). Ogni tappa aggiorna questa pagina. Backend in [backend](backend.md), login in [accesso](accesso.md).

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

| Cartella / file   | Contenuto                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`        | schermate e layout (ogni file è una rotta; niente altro qui); `(sviluppo)/` contiene le rotte che esistono solo in sviluppo, come il catalogo                                                                                                                                                                                                                                                                                                                 |
| `src/lib/`        | codice non visivo: client Supabase, tipi del database, logica di accesso ([accesso](accesso.md)), ritorno dopo l'accesso (`ritorno.ts`), livello dati (`dati/`), pezzi della navigazione del cliente (`navigazione/`), dati del salone (`salone/`) e del profilo (`profilo/`) ([Home](home.md#dati)), prenotazione (`prenotazione/`), appuntamenti del cliente (`appuntamenti/`) e "Aggiungi al calendario" (`calendario/`) ([prenotazione](prenotazione.md)) |
| `src/components/` | componenti del design system, uno per cartella, e il catalogo ([design system](design-system.md#i-componenti-nel-codice))                                                                                                                                                                                                                                                                                                                                     |
| `src/types/`      | dichiarazioni di tipo per librerie esterne (es. `className` per le icone Phosphor)                                                                                                                                                                                                                                                                                                                                                                            |
| `src/theme/`      | tema del design system, letto da `design/tokens.json` ([design system](design-system.md#il-tema-nel-codice))                                                                                                                                                                                                                                                                                                                                                  |
| `src/__tests__/`  | test dell'app; gli aiuti condivisi dai test (per esempio il client Supabase finto) stanno in `src/aiuti-test/`, perché Jest prende ogni file di `src/__tests__/` per un test                                                                                                                                                                                                                                                                                  |
| `assets/`         | immagini incluse nell'app (icone, splash) e, in `assets/marchi/`, i marchi ufficiali di terzi con fonti e regole                                                                                                                                                                                                                                                                                                                                              |
| `public/`         | file che il sito pubblica così come sono (oggi l'anteprima per i social della pagina pubblica, [Home](home.md#pagina-pubblica-sul-sito-sw-02))                                                                                                                                                                                                                                                                                                                |
| `design/`         | prototipi e branding                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `supabase/`       | backend: configurazione locale, migrazioni SQL, test dei permessi ([backend](backend.md))                                                                                                                                                                                                                                                                                                                                                                     |
| `infra/`          | backend di produzione: compose, regole del tunnel, script di migrazioni, backup e ripristino ([messa in produzione](produzione.md))                                                                                                                                                                                                                                                                                                                           |
| `scripts/`        | controlli usati da hook e CI (test in `scripts/__tests__/`), `supabase.js`, che lancia la CLI di Supabase, e i generatori del logo (`logo-svg.js`) e delle icone (`icone-app.js`)                                                                                                                                                                                                                                                                             |
| `.claude/hooks/`  | guardrail per gli agenti                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `.claude/skills/` | skill di terzi con versione bloccata ([`../skill.md`](../skill.md))                                                                                                                                                                                                                                                                                                                                                                                           |
| `.github/`        | workflow di CI e ruleset di `main`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `docs/`           | guida, ADR, specifiche, piani, decisioni aperte                                                                                                                                                                                                                                                                                                                                                                                                               |
| `jest.setup.js`   | impostazioni comuni dei test (Gesture Handler, Reanimated) ([design system](design-system.md#test-dei-componenti))                                                                                                                                                                                                                                                                                                                                            |
| `app.config.ts`   | configurazione Expo (nome, icone, plugin, font inclusi), con i colori presi da `design/tokens.json`                                                                                                                                                                                                                                                                                                                                                           |

Le cartelle per componenti, design system e accesso ai dati nascono con la tappa che le usa, e vengono aggiunte qui.

## Rotte

Ogni file di `src/app/` è una pagina (Expo Router); sul sito ogni rotta diventa un indirizzo.

```
_layout.tsx               pila principale; monta sessione e livello dati; ErrorBoundary con "Riprova"
(cliente)/_layout.tsx     schede del cliente con la Barra del menu: Home · Prenota · Carta · Profilo
  index.tsx               Home (/), aperta a tutti ([Home](home.md)); è anche la pagina pubblica del sito
  prenota/                passi della prenotazione: servizio (/prenota), barbiere e orario (/prenota/orario), conferma (/prenota/confermato); richiede l'accesso ([prenotazione](prenotazione.md))
  carta.tsx               "Arriva con la prossima versione"; richiede l'accesso
  profilo/                profilo (/profilo) e dati personali (/profilo/dati); richiede l'accesso
accesso/…                 benvenuto, email, registrazione, codice, password
informativa.tsx           /informativa, pubblica
termini.tsx               /termini, pubblica
(sviluppo)/catalogo.tsx   catalogo dei componenti, solo in sviluppo
```

- **Menu del cliente** (`src/lib/navigazione/menu-cliente.tsx`): le schede usano `Tabs` di `expo-router/js-tabs` con la `BarraMenu` del design system al posto della barra di sistema, senza animazione al cambio di scheda. Sotto i 900 punti la `BarraMenu` galleggia in basso, larga al massimo 560 (`larghezza.menu-in-basso`); da 900 punti (`useMenuInAlto()`) il navigatore mette in alto la `BarraAlta`, con il marchio che porta alla Home e, per chi non è entrato, "Accedi" (decisione SW-01). Le schermate del cliente usano `ColonnaCliente`: tutta la larghezza sul telefono, al massimo 720 nella fascia media, 1200 su schermo largo; con `tipo="lettura"` al massimo 640. Lascia in fondo lo spazio del menu (`useSpazioSottoIlMenu()`), che su schermo largo non copre nulla. Sotto i 900 punti, nella scheda Prenota il menu in basso non si mostra: i passi hanno il loro piede e la freccia per uscire ([prenotazione](prenotazione.md#le-schermate-passi-1-2-e-3)).
- **Schede che chiedono l'accesso**: Prenota, Carta e Profilo restano visibili. Dal menu, chi non è entrato va al benvenuto; chi arriva da un indirizzo (per esempio `/carta` sul sito) o con "indietro" passa dalla guardia `RichiedeAccesso`, che mostra lo skeleton mentre legge la sessione salvata e poi lo manda al benvenuto. La guardia ricontrolla ogni volta che la scheda torna in vista, perché le schede restano montate. Chi esce mentre è su una di queste schede torna alla Home. Il ritorno dopo l'accesso è spiegato in [accesso](accesso.md#ritorno-dopo-laccesso).
- **Informativa e termini** sono alla radice, fuori dal menu e senza guardia: la registrazione li apre prima che l'account esista, e sul sito sono l'indirizzo web dell'informativa chiesto da App Store e Google Play. Oggi il testo è provvisorio e lo dice in cima (ST-09): non va usato come informativa nella scheda degli store. Aperte da un collegamento sono l'unica pagina della pila: al posto di "indietro" c'è un pulsante verso la Home.
- Dal SDK 58 un navigatore a schede mostra solo le schermate dichiarate nel suo `_layout.tsx`: una scheda nuova va aggiunta anche lì.
- **Schermata di riserva**: `src/app/_layout.tsx` esporta `ErrorBoundary`, che mostra `ErroreApp` ("Qualcosa si è inceppato.", "Riprova") se una schermata si rompe mentre si disegna. Sul sito capita anche quando la rete cade e un pezzo della pagina (ogni rotta è un file a parte) non si scarica: lì "Riprova" ricarica la pagina. Senza, restava una pagina vuota senza via d'uscita.
- **Niente `/_sitemap`**: il plugin `expo-router` in `app.config.ts` ha `sitemap: false`, così né il sito né l'app mostrano la pagina di Expo Router con l'elenco di tutte le rotte.

## Livello dati

Le schermate leggono i dati con TanStack Query (`@tanstack/react-query`), con un solo client in `src/lib/dati/`, montato da `DatiProvider` in `src/app/_layout.tsx`.

| Regola                                                                                                                                                                                                                                                                | Dove                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Un dato letto resta fresco 5 minuti: cambiando schermata non si rilegge                                                                                                                                                                                               | `durataFreschezza` in `src/lib/dati/client.ts`    |
| Due nuovi tentativi, poi la sezione mostra l'errore con "Riprova"                                                                                                                                                                                                     | `retry: 2`                                        |
| Ogni risposta di Auth e del database aggiorna lo scarto tra l'ora del server e quella del telefono (intestazione `Date`), usato per contare i giorni del salone ([prenotazione](prenotazione.md#dati-e-cache))                                                        | `src/lib/orologio.ts`                             |
| Le richieste ad Auth e al database hanno un tempo massimo di 20 secondi (gli invii di foto no): una rete "appesa" diventa "Connessione assente o lenta", mai un caricamento senza fine. I nuovi tentativi interni di PostgREST sono spenti (li fa già TanStack Query) | `src/lib/tempo-massimo.ts`, `src/lib/supabase.ts` |
| Al ritorno in primo piano si rileggono i dati più vecchi di 5 minuti: sul telefono con `AppState`, sul sito con la visibilità della pagina                                                                                                                            | `collegaPrimoPiano()`                             |
| Quando un account esce o al suo posto ne entra un altro, le letture non in uso si tolgono e quelle in uso tornano allo stato iniziale (le schermate mostrano lo skeleton) e si rileggono. Chi entra da visitatore tiene i dati pubblici già letti                     | `DatiProvider`                                    |

Regola per chi aggiunge una lettura: **ogni dato personale ha l'id dell'account nella chiave** (`['profilo', idUtente]`), così un account non legge mai la voce di un altro, nemmeno nell'attimo prima che la cache si svuoti. I dati pubblici del salone non ce l'hanno.

Ogni gruppo di dati ha le sue funzioni di lettura nella sua cartella (`src/lib/salone/`, `src/lib/profilo/`, `src/lib/prenotazione/`, `src/lib/appuntamenti/`) e usa questo client; la cache è condivisa, così Home e profilo leggono i dati del salone una volta sola. Le letture del salone, le loro chiavi e le regole su fuso, contatti e foto sono in [Home](home.md#dati).
