# Controlli automatici

Cosa viene controllato, quando e da cosa, così non serve leggere script e workflow per capirlo. Le regole di lavoro che questi controlli fanno rispettare sono in [`../flusso-git.md`](../flusso-git.md).

## A ogni commit (sul computer)

Gli hook git sono gestiti da Husky e si attivano con `npm ci`.

| Hook         | Cosa fa                                                                                     | File                                                 |
| ------------ | ------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `pre-commit` | formatta e controlla con ESLint i file toccati (lint-staged), poi typecheck e test completi | `.husky/pre-commit`, `lint-staged` in `package.json` |

### Il lint del design system

ESLint (`scripts/eslint-design.js`, inclusa in `eslint.config.js`) vieta in `src/`, fuori dal tema e dai test: colori scritti a mano (`#…`, `rgb(…)`, `hsl(…)`), `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, numeri diversi da 0 per spazi (`margin…`, `padding…`, `gap`), raggi (`border…Radius`) e durate (`duration`, `delay`), opacità tra 0 e 1 (`opacity: 0.4`: gli stati stanno in `tema.opacita`), `accessibilityState` (non arriva al sito) e l'import di `phosphor-react-native` fuori dal componente `Icona`. Il valore giusto arriva dal tema ([design system](design-system.md#il-tema-nel-codice)). Un'eccezione vera si scrive sulla riga, con il motivo dopo `--`:

```tsx
// eslint-disable-next-line no-restricted-syntax -- colori ufficiali del marchio Google
```

Un test (`scripts/__tests__/eslint-design.test.js`) prova ogni regola su esempi e controlla che ogni `eslint-disable` in `src/` abbia il motivo.
| `commit-msg` | rifiuta il messaggio se contiene attribuzioni a strumenti di IA | `.husky/commit-msg` → `scripts/check-attribution.js` |
| `pre-push` | formato di tutta la repo (sistema e ferma il push), `npm run verify` se il branch tocca codice, controlli del database se tocca `supabase/` con lo stack acceso; dettagli in [`../flusso-git.md`](../flusso-git.md#prima-di-ogni-push) | `.husky/pre-push` → `scripts/controllo-push.js` |

## A ogni PR (su GitHub)

| Controllo                      | Cosa fa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Obbligatorio  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **CI ok**                      | riassume la CI: passa solo se i job necessari sono passati e almeno uno tra Verify e Controllo leggero ha girato. Gira sempre, anche quando l'esecuzione è annullata (un controllo obbligatorio saltato GitHub lo conta come superato). Se l'annullamento viene da un push più recente passa senza avviso falso e conta l'esecuzione sul commit nuovo; se un job è annullato sull'ultimo commit fallisce e la CI va rilanciata                                                                                                                                         | sì            |
| Cosa è cambiato                | decide tra CI completa e leggera (`scripts/ci-changes.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | tramite CI ok |
| Verify                         | `npm audit` (nessuna vulnerabilità alta in produzione), `expo-doctor`, `npm run verify`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | tramite CI ok |
| Database                       | riserva le porte del Supabase locale (54320-54329) perché Linux non le dia a caso ad altre connessioni, avvia Postgres, applica tutte le migrazioni da zero, esegue i test pgTAP (`npm run db:test`) i controlli di Supabase (`npm run db:controlli`) e la prova di robustezza (`npm run db:stress`)                                                                                                                                                                                                                                                                   | tramite CI ok |
| Aspetto                        | detector di `unslop-anything` (versione della skill in `.claude/skills/`) su `src/`: blocca i segnali di interfaccia generica o "fatta dall'IA" di livello `noticeable` o più; i `minor` compaiono nel log. Il risultato in SARIF resta tra gli allegati dell'esecuzione. Le eccezioni stanno in `.unslop-anything/config.json`: oggi solo il catalogo dei componenti (`src/components/catalogo`), pagina di sviluppo con elenchi corti e fissi che il detector scambierebbe per liste da virtualizzare. Un'eccezione nuova si aggiunge solo con il motivo scritto qui | tramite CI ok |
| Controllo leggero              | solo formato, per PR di soli documenti, design o skill                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | tramite CI ok |
| Configurazione Renovate valida | valida `renovate.json` quando cambia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | tramite CI ok |
| **Nessuna attribuzione**       | controlla commit, autori, titolo, descrizione e nome del branch; riparte se si modifica la PR                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | sì            |

Il ruleset di `main` (`.github/rulesets/main.json`, attivo su GitHub) richiede questi due controlli, una PR, il branch aggiornato con `main` e solo squash merge; vieta push forzati e cancellazione di `main`.

### Il controllo attribuzioni

`scripts/check-attribution.js` cerca, senza distinguere maiuscole e dopo aver tolto caratteri invisibili: trailer `Co-Authored-By` e `*-Session`, nomi di assistenti e dei loro produttori, link ai loro siti, frasi "Generated with/by". Ammessi i riferimenti ai file dello strumento (`.claude/…`, `CLAUDE.md`). Unica eccezione: la riga che l'integrazione GitHub degli agenti aggiunge da sola in fondo alle descrizioni delle PR (decisione F0-05); non arriva su `main` perché il messaggio di squash si scrive a mano.

### CI completa o leggera

Leggera solo se ogni file cambiato è: Markdown o immagine in `docs/`, documento, immagine o file di design in `design/` (tranne `design/tokens.json` e `design/logo/`, che entrano nell'app e fanno partire la CI completa), file in `.claude/skills/`, oppure un `.md` nella radice. Uno spostamento conta come cancellazione più aggiunta, quindi spostare codice in `docs/` fa partire la CI completa.

## CI senza rossi falsi

La CI deve fallire solo per un errore vero del codice. Analisi delle 41 esecuzioni fallite dall'1 all'11/12/2026: 23 erano il controllo attribuzioni sulla descrizione delle PR, 2 la porta del database già presa sul runner, 5 tempi o corse nella prova di robustezza, 3 un test dipendente dai tempi, 2 i tipi del database non rigenerati; le altre erano errori veri (test pgTAP, detector dell'aspetto, migrazioni). Per ognuna c'è ora una correzione alla radice:

| Causa                                                                 | Correzione                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| download di npm, delle immagini Docker o di `npx` falliti per la rete | `scripts/riprova-infra.js` rilancia il comando (3 tentativi, attesa crescente) **solo** se l'uscita mostra un problema d'ambiente: rete, limiti del registro, porta occupata. Un errore SQL, un test o un controllo fallito non si rilancia mai. npm stesso riprova i download (`npm_config_fetch_retries`) |
| porta 54322 occupata all'avvio di Supabase                            | porte 54320-54329 riservate con `sysctl` nel job Database; in più l'avvio si rilancia, fermando prima lo stack a metà                                                                                                                                                                                       |
| `npm audit` ed `expo-doctor` cambiano esito senza che cambi la repo   | fermano la PR solo se la PR cambia `package.json` o `package-lock.json` (uscita `dipendenze` di `scripts/ci-changes.js`); altrimenti scrivono un avviso nel riepilogo dell'esecuzione                                                                                                                       |
| formato, lint, tipi del database dimenticati                          | hook `pre-push` (sopra): lo stesso errore si ferma sul computer, prima del push                                                                                                                                                                                                                             |
| attribuzione nella descrizione della PR                               | l'hook degli agenti ferma la creazione della PR (vedi sotto)                                                                                                                                                                                                                                                |
| esecuzioni sostituite da un push più recente                          | `concurrency` con `cancel-in-progress`: l'esecuzione vecchia risulta annullata, non fallita, e CI ok non manda avvisi                                                                                                                                                                                       |

Non si rilanciano mai i test: un test che a volte fallisce si corregge (sezione sotto).

## Test stabili

Un test che passa o fallisce a caso fa arrivare avvisi di CI rossa falsi e nasconde quelli veri. Le regole, nate dai test corretti il 10 e l'11/12/2026:

- **mai controllare uno stato di caricamento con una risposta finta già pronta**: una promessa già risolta può finire prima del primo controllo. La risposta si dà a mano dal test, dopo il controllo (esempio in `src/__tests__/accesso/provider.test.ts`);
- **mai aspettare un tempo fisso** (`setTimeout` di qualche millisecondo) prima di controllare che qualcosa _non_ succeda: su una CI lenta il controllo arriva troppo presto e passa senza provare nulla. Si aspetta un segnale vero della fine dell'operazione, per esempio il pulsante che torna libero (`not.toBeBusy()`, esempio in `src/__tests__/profilo/schermata.test.tsx`), e si prova a rompere il codice per vedere che il test se ne accorge.
- **ogni test parte pulito, in qualunque ordine**: in `package.json` Jest ha `restoreMocks`, che rimette a posto ogni `jest.spyOn` dopo ogni test. Attenzione alle funzioni che il preset di jest-expo finge già (per esempio `AppState.addEventListener`): `jest.spyOn` restituisce quella condivisa, con chiamate e risposte dei test prima, e va azzerata a mano (`mockReset`) in un `beforeEach` (esempio in `src/__tests__/navigazione/dati.test.tsx`). Lo stesso per una risposta cambiata in un test (`mockResolvedValue`): si rimette quella di partenza nel `beforeEach`. Per scoprire i test che dipendono dall'ordine: `npx jest --randomize` qualche volta (la CI gira in ordine fisso, per non avere esiti a caso);
- **nella prova di robustezza, le invarianti devono valere sempre**: se la corsa tra sessioni può dare legittimamente esiti diversi, si fissano prima della corsa i dati che decidono il risultato (esempio: i 6 orari tra cui scelgono i 30 clienti in `scripts/stress-prenotazione.js`), e i tempi si misurano con mediana e margine (`scripts/stress-tempi.js`).

## Per gli agenti

`.claude/hooks/block-dangerous-git.js` gira prima di ogni comando di shell di un agente e blocca i comandi git distruttivi o che saltano i controlli (elenco in [`../flusso-git.md`](../flusso-git.md)). È una rete di sicurezza: il blocco definitivo resta il ruleset su GitHub.

`.claude/hooks/controlla-descrizione-pr.js` gira allo stesso momento e, se il comando apre o modifica una PR con `gh api …/pulls`, controlla titolo e descrizione (scritti nel comando, in un file `body=@…` o nel JSON di `--input`) con le stesse regole del job **Nessuna attribuzione**. Nato l'11/12/2026: 5 delle 7 CI fallite del giorno erano PR aperte con il commento invisibile della piattaforma in cima alla descrizione, corrette subito dopo, ma con l'email di CI fallita già partita.

Nello stesso file, `.claude/settings.json` elenca i comandi che gli agenti lanciano senza chiedere conferma (squash merge, letture dall'API GitHub, push sui branch di lavoro, controlli npm) e quelli sempre vietati; la tabella è in [`../flusso-git.md`](../flusso-git.md#permessi-degli-agenti).

## Dipendenze

Renovate (app GitHub installata sulla repo) apre le PR di aggiornamento il lunedì mattina e tiene la "Dependency Dashboard" (issue #3). Gruppi e regole di automerge sono in [`../flusso-git.md`](../flusso-git.md).
