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

## A ogni PR (su GitHub)

| Controllo                      | Cosa fa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Obbligatorio  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **CI ok**                      | riassume la CI: passa solo se i job necessari sono passati e almeno uno tra Verify e Controllo leggero ha girato. Se l'esecuzione è annullata perché un push più recente la sostituisce, CI ok non gira (niente avviso di CI fallita falso): l'esito vero arriva dall'esecuzione sul commit nuovo. Si unisce solo con CI ok **passato** sull'ultimo commit, mai saltato                                                                                                                                                                                                | sì            |
| Cosa è cambiato                | decide tra CI completa e leggera (`scripts/ci-changes.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | tramite CI ok |
| Verify                         | `npm audit` (nessuna vulnerabilità alta in produzione), `expo-doctor`, `npm run verify`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | tramite CI ok |
| Database                       | avvia Postgres, applica tutte le migrazioni da zero, esegue i test pgTAP (`npm run db:test`) i controlli di Supabase (`npm run db:controlli`) e la prova di robustezza (`npm run db:stress`)                                                                                                                                                                                                                                                                                                                                                                           | tramite CI ok |
| Aspetto                        | detector di `unslop-anything` (versione della skill in `.claude/skills/`) su `src/`: blocca i segnali di interfaccia generica o "fatta dall'IA" di livello `noticeable` o più; i `minor` compaiono nel log. Il risultato in SARIF resta tra gli allegati dell'esecuzione. Le eccezioni stanno in `.unslop-anything/config.json`: oggi solo il catalogo dei componenti (`src/components/catalogo`), pagina di sviluppo con elenchi corti e fissi che il detector scambierebbe per liste da virtualizzare. Un'eccezione nuova si aggiunge solo con il motivo scritto qui | tramite CI ok |
| Schermate                      | esporta il sito con un backend finto e lo fotografa con Playwright a sei grandezze (telefono piccolo 320, telefono 390, telefono grande 430, tablet 820, computer 1440, zoom al 200%) in tutti gli stati (visitatore, cliente, caricamento, errore, moduli con gli errori). Fallisce se un elemento esce di lato dallo schermo, una parola di un titolo si spezza o la pagina lancia un errore; segnala come avvisi aree toccabili sotto i 44 punti e testi tagliati. Le immagini e `rapporto.json` restano tra gli allegati dell'esecuzione (14 giorni)               | tramite CI ok |
| Controllo leggero              | solo formato, per PR di soli documenti, design o skill                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | tramite CI ok |
| Configurazione Renovate valida | valida `renovate.json` quando cambia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | tramite CI ok |
| **Nessuna attribuzione**       | controlla commit, autori, titolo, descrizione e nome del branch; riparte se si modifica la PR                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | sì            |

Il ruleset di `main` (`.github/rulesets/main.json`, attivo su GitHub) richiede questi due controlli, una PR, il branch aggiornato con `main` e solo squash merge; vieta push forzati e cancellazione di `main`.

### Il controllo attribuzioni

`scripts/check-attribution.js` cerca, senza distinguere maiuscole e dopo aver tolto caratteri invisibili: trailer `Co-Authored-By` e `*-Session`, nomi di assistenti e dei loro produttori, link ai loro siti, frasi "Generated with/by". Ammessi i riferimenti ai file dello strumento (`.claude/…`, `CLAUDE.md`). Unica eccezione: la riga che l'integrazione GitHub degli agenti aggiunge da sola in fondo alle descrizioni delle PR (decisione F0-05); non arriva su `main` perché il messaggio di squash si scrive a mano.

### CI completa o leggera

Leggera solo se ogni file cambiato è: Markdown o immagine in `docs/`, documento, immagine o file di design in `design/` (tranne `design/tokens.json` e `design/logo/`, che entrano nell'app e fanno partire la CI completa), file in `.claude/skills/`, oppure un `.md` nella radice. Uno spostamento conta come cancellazione più aggiunta, quindi spostare codice in `docs/` fa partire la CI completa.

### Schermate e leggibilità

`npm run schermate` (`scripts/schermate.js`) è la prova ripetibile di leggibilità e impaginazione, nata nella revisione finale della tappa 1, quando a 320 px titoli e riquadri uscivano dallo schermo.

- **Come funziona**: esporta il sito in `dist-schermate/` con un indirizzo del backend che nessuno ascolta, lo serve con un piccolo server Node e intercetta con Playwright ogni chiamata al backend, rispondendo con i dati di prova scritti nello script (salone, barbieri, un appuntamento, il profilo di Marco Rossi). Orologio fisso a mercoledì 9 dicembre 2026 alle 9:41 e animazioni ridotte: ogni giro dà le stesse immagini, senza Docker e senza segreti.
- **Cosa controlla**: riflusso (WCAG 1.4.10: nulla esce di lato o resta tagliato da un contenitore, salvo gli elenchi che scorrono in orizzontale, le decorazioni nascoste ai lettori di schermo e gli skeleton), parole dei titoli spezzate a metà su due righe ("CONTROLL / A") ed errori della pagina come errori; aree toccabili sotto i 44 punti (esclusi i link nel testo e i controlli dentro una riga toccabile più grande) e testi tagliati con i puntini come avvisi.
- **Uscita**: `schermate/<grandezza>/<schermata>.png` e `schermate/rapporto.json`; con un errore il comando esce con 1.
- **Opzioni**: `--solo telefono-piccolo,computer` per alcune grandezze, `--senza-export` per riusare l'export. L'export parte sempre senza la cache di Metro, che con più copie della repo sullo stesso computer può riportare le schermate di un'altra copia.
- **Prova che funziona**: sul codice di `main` prima delle correzioni della revisione finale trova 9 errori a 320 px (titoli tagliati nella Home e nel benvenuto, "Controlla" e "password" spezzate); dopo, 0 su 138 schermate.
- **Schermate nuove**: chi aggiunge una schermata o uno stato la aggiunge all'elenco nello script, con le risposte finte che le servono (una tabella non prevista risponde con un elenco vuoto).

## Test stabili

Un test che passa o fallisce a caso fa arrivare avvisi di CI rossa falsi e nasconde quelli veri. Due regole, nate dai test corretti il 10/12/2026:

- **mai controllare uno stato di caricamento con una risposta finta già pronta**: una promessa già risolta può finire prima del primo controllo. La risposta si dà a mano dal test, dopo il controllo (esempio in `src/__tests__/accesso/provider.test.ts`);
- **mai aspettare un tempo fisso** (`setTimeout` di qualche millisecondo) prima di controllare che qualcosa _non_ succeda: su una CI lenta il controllo arriva troppo presto e passa senza provare nulla. Si aspetta un segnale vero della fine dell'operazione, per esempio il pulsante che torna libero (`not.toBeBusy()`, esempio in `src/__tests__/profilo/schermata.test.tsx`), e si prova a rompere il codice per vedere che il test se ne accorge.

## Per gli agenti

`.claude/hooks/block-dangerous-git.js` gira prima di ogni comando di shell di un agente e blocca i comandi git distruttivi o che saltano i controlli (elenco in [`../flusso-git.md`](../flusso-git.md)). È una rete di sicurezza: il blocco definitivo resta il ruleset su GitHub.

Nello stesso file, `.claude/settings.json` elenca i comandi che gli agenti lanciano senza chiedere conferma (squash merge, letture dall'API GitHub, push sui branch di lavoro, controlli npm) e quelli sempre vietati; la tabella è in [`../flusso-git.md`](../flusso-git.md#permessi-degli-agenti).

## Dipendenze

Renovate (app GitHub installata sulla repo) apre le PR di aggiornamento il lunedì mattina e tiene la "Dependency Dashboard" (issue #3). Gruppi e regole di automerge sono in [`../flusso-git.md`](../flusso-git.md).
