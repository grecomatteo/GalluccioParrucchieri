# Piano della tappa 1: fondamenta e aspetto

Come si costruisce la [specifica della tappa 1](../spec/tappa-1-fondamenta.md): diciassette PR rivedibili (meno di ~500 righe scritte a mano ciascuna) in quattro corsie, più la revisione critica. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: proposta del 10/12/2026, corretta lo stesso giorno dopo la revisione critica del piano (report in `/mnt/project-files/handoff/tappa-1/REVISIONE-piano.md`, cartella condivisa del progetto). Migrazioni riservate alla tappa: blocco **0013–0019** (0013 e 0014 assegnate, il resto su richiesta al coordinatore).

## Come sono divise le PR

Le PR piccole della stessa area, che vanno comunque in sequenza nello stesso thread, sono accorpate (database, navigazione, controlli, chiusura); quelle che supererebbero le ~500 righe sono divise (componenti, accesso, Home, profilo). Se una PR in corso supera il limite, si divide al confine indicato nella sua scheda; se due PR consecutive restano molto sotto, si possono unire, senza mai mescolare refactor e funzionalità.

## Mappa delle aree

Due PR possono andare in parallelo solo se non toccano la stessa area.

| Area             | Cartelle e file                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill            | `.claude/skills/`, `docs/skill.md`                                                                                                                                                                               |
| Tema             | `src/theme/`, `design/tokens.json`, `app.config.ts` (al posto di `app.json`)                                                                                                                                     |
| Controlli        | `eslint.config.js`, `scripts/ci-changes.js`, `.github/`                                                                                                                                                          |
| Componenti       | `src/components/` (tranne `logo/` e `apertura/`), `src/app/(sviluppo)/`, `assets/marchi/`                                                                                                                        |
| Logo e apertura  | `src/components/logo/`, `src/components/apertura/`, `src/lib/avvio/`, `scripts/logo-svg.js`, `design/logo/`, icona dell'app in `assets/`                                                                         |
| Navigazione      | `src/app/(cliente)/_layout.tsx`, `src/app/(cliente)/prenota.tsx`, `src/app/(cliente)/carta.tsx`, `src/app/informativa.tsx`, `src/app/termini.tsx`, `src/lib/ritorno.ts`, `src/lib/dati/`, `src/lib/navigazione/` |
| Accesso          | `src/app/accesso/`, `src/lib/accesso/`                                                                                                                                                                           |
| Dati del salone  | `src/lib/salone/`                                                                                                                                                                                                |
| Home             | `src/app/(cliente)/index.tsx`, `src/components/home/`                                                                                                                                                            |
| Profilo          | `src/app/(cliente)/profilo/`, `src/lib/profilo/`                                                                                                                                                                 |
| Database         | `supabase/`, `scripts/stress-db.js`, `src/lib/database.types.ts`                                                                                                                                                 |
| Prova e rilascio | `eas.json`, `infra/` (solo la parte del sito, d'accordo con il thread della VPS), `docs/guida/prova-tappa-1.md`                                                                                                  |

File condivisi da più PR, sempre in questo ordine (chi viene dopo aggiorna il branch con `main` prima di toccarli):

| File                                | PR che lo toccano, in ordine                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/_layout.tsx`               | 1 (font sul sito, splash tenuta) → 8 (gruppo del cliente, livello dati) → 15 (apertura)                                          |
| `app.config.ts`                     | 1 (lo crea da `app.json`) → 6 (icona dell'app) → 15 (splash) → 17 (identificativi)                                               |
| `package.json`, `package-lock.json` | 1, 5, 6, 8, 14: il lockfile non si corregge a mano; dopo l'aggiornamento con `main` si rilancia `npx expo install` e si committa |
| `src/lib/database.types.ts`         | solo 7 (generato con `npm run db:tipi`)                                                                                          |
| `src/__tests__/accesso/`            | 8 (rotta del profilo spostata) → 9 → 10 → 13                                                                                     |

## Corsie e ordine

```
Corsia A (design system)  1 Tema ─▶ 2 Controlli ─▶ 3 Base ─▶ 4 Contenuto e menu ─▶ 5 Moduli
Corsia B (logo)           prova di fluidità (subito) ─▶ 6 Logo (dopo 1) ·········▶ 15 Apertura (dopo 12)
Corsia C (backend)        0 Skill ─▶ 7 Database ─▶ 11 Dati del salone (dopo 8) ─▶ 14 Scarico dei dati (dopo 13)
Corsia D (schermate)      8 Navigazione (dopo 4) ─▶ 9 Accesso 1 (dopo 5) ─▶ 10 Accesso 2
                          12 Home (dopo 4, 6, 11)      13 Profilo (dopo 5, 8, 11)
                                                        ▼
                          16 Revisione critica ─▶ correzioni ─▶ 17 Build e sito di prova, chiusura
```

- **Subito in parallelo**: PR 1 (corsia A), PR 0 e poi 7 (corsia C), la prova di fluidità su un branch di prova (corsia B). Sono aree diverse.
- **La prova di fluidità viene prima di tutto ciò che anima**: è il rischio più grande della tappa. Non ha bisogno del tema (colori presi a mano su un branch che non si unisce); il suo esito decide la tecnica di 6 e 15.
- **Dopo la 4**: la 8 (navigazione) in parallelo alla 5 (moduli): aree diverse.
- **Dopo la 8**: 9 e 10 in sequenza nell'area Accesso; 11 (dati) nel thread del backend; 12 e 13 appena hanno le loro dipendenze, in thread separati.
- **La 15 (apertura)** viene dopo la Home (12), perché finisce sul logo dell'intestazione della Home e aspetta i suoi primi dati.

Thread consigliati, al più quattro attivi insieme:

| Thread                | PR                | Note                                                           |
| --------------------- | ----------------- | -------------------------------------------------------------- |
| Design system         | 1 → 2 → 3 → 4 → 5 |                                                                |
| Logo e apertura       | prova → 6 → 15    | tra 6 e 15 si ferma: la 15 aspetta la 12                       |
| Backend e dati        | 0 → 7 → 11 → 14   | la 11 aspetta la 8, la 14 la 13                                |
| Navigazione e accesso | 8 → 9 → 10        | parte dopo la 4                                                |
| Home, poi profilo     | 12 → 13           | parte quando chiude il thread del design system o dell'accesso |

## Le PR

Per ognuna: titolo della PR (diventa il commit su `main`), area, dipendenze, cosa contiene, come si prova. Tutte aggiornano nella stessa PR la documentazione che toccano; le PR con UI allegano gli screenshot principali (regola 6) e, se cambiano qualcosa rispetto alle anteprime approvate, un prima e dopo per Matteo (regola 5). Le schermate si provano con una build di sviluppo, non con Expo Go (font inclusi e moduli nativi, vedi la specifica).

### 0 · `chore(skill): aggiunge le skill di design, testi e react native della tappa 1`

- **Area:** skill. **Dipende da:** niente. **CI:** leggera.
- Skill indicate dalle istruzioni del progetto per le prime schermate, ognuna riletta (SKILL.md e script) e bloccata su un commit: draftbit/mobile-taste-skill, Impeccable, emilkowalski animate-expo, jakubkrehel make-interface-feel-better, Better Icons (better-auth), erkamyaman/unslop-anything, LottieFiles/motion-design-skill (senza Creator MCP), app-designer (senza la parte SwiftUI), callstackincubator/agent-skills (react-native-best-practices, react-native-testing, agent-device), petergyang no-ai-slop, blader humanizer (come checklist sui testi italiani). Dettagli in `/mnt/project-files/ricerca/skill-consigliate.md`.
- Documentazione: `docs/skill.md` (tabella, adattamenti: niente `@latest`, niente servizi esterni, Supabase self-hosted).

### 1 · `feat(tema): porta i token del design system nel codice`

- **Area:** tema. **Dipende da:** niente. **Migrazione:** no.
- `npx expo install react-native-svg phosphor-react-native @expo-google-fonts/barlow @expo-google-fonts/saira-semi-condensed` (prima verificare `phosphor-react-native` con React 19, New Architecture e sito; se non va, set locale di SVG Phosphor generato da uno script e decisione in `decisioni-aperte.md`).
- `src/theme/`: legge `design/tokens.json` e lo espone tipizzato (`colori`, `testo`, `spazio`, `raggio`, `misura`, `movimento`, `logo`, `larghezza`, `ombra`); converte ciò che React Native non capisce (`em` in punti, `cubic-bezier` in `Easing.bezier`, ombra CSS); risolve i nomi dei font per piattaforma; `useLarghezza()` per le tre fasce; `propsTesto()` con lo stile e il tetto alla crescita del testo solo per i titoli grandi (l'interlinea la fa crescere React Native: decisione T1-07).
- Font dentro l'app con il plugin `expo-font` (iOS e Android, nomi con i pesi), `useFonts` sul sito.
- `app.json` diventa `app.config.ts`, che prende i colori da `design/tokens.json`: `userInterfaceStyle: "dark"`, splash `sfondo-profondo` con immagine trasparente (da Android 12 il sistema mostra comunque un'icona), barra di sistema Android. In `_layout.tsx`: splash tenuta fino ai font sul sito e in app.
- Test: allineamento tema ↔ token (ogni voce usata esiste, colori validi, contrasti della tabella di `DESIGN.md` ricalcolati e ≥ ai minimi), interlinea con scala 1, 1,3 e 2, conversioni.
- Documentazione: `docs/guida/design-system.md` (livello "Tema"), `docs/guida/architettura.md` (cartella `src/theme/`, `app.config.ts`), `DESIGN.md` ("Ancora da fare").

### 2 · `chore(controlli): vieta i valori scritti a mano e controlla l'aspetto in ci`

- **Area:** controlli. **Dipende da:** 1.
- Lint: vieta colori (`#…`, `rgb(…)`), `fontFamily`, `fontSize`, `lineHeight` e numeri letterali per spazi, raggi e durate fuori da `src/theme/`; vieta l'import da `phosphor-react-native` fuori dal componente `Icona`. Eccezioni commentate riga per riga. Test della regola su file di esempio.
- `scripts/ci-changes.js`: `design/tokens.json` e `design/logo/` fanno partire la CI completa (con test).
- Detector di unslop-anything (versione bloccata) in CI, con risultati SARIF; quali regole bloccano lo dice la PR.
- Documentazione: `docs/guida/controlli-automatici.md`, `docs/flusso-git.md` (CI leggera), `docs/guida/design-system.md` ("Controlli").

### 3 · `feat(componenti): aggiunge i componenti di base del design system`

- **Area:** componenti. **Dipende da:** 2.
- Testo, Titolo (punto finale in oro, maiuscolo con `textTransform`), Etichetta, Icona (singole icone Phosphor importate per percorso, nomi ammessi, nome per lo screen reader obbligatorio senza scritta), Pulsante (principale, secondario, pericolo; premuto, disabilitato, in caricamento; altezza minima, non fissa), Skeleton (pulsazione con Reanimated, ferma con "riduci movimento"), Avviso in linea (letto dallo screen reader quando compare).
- Catalogo in `src/app/(sviluppo)/catalogo.tsx`, protetto con `__DEV__` (nelle build di produzione e nell'export del sito non si apre), con test della protezione.
- Test RNTL per ogni stato, nome per lo screen reader, area toccabile ≥ 44, testo a scala 2 senza tagli.
- Screenshot del catalogo sul sito (Playwright) allegati; misura del pacchetto del sito prima e dopo le icone.
- Documentazione: `docs/guida/design-system.md` (componenti nel codice, come se ne aggiunge uno).

### 4 · `feat(componenti): aggiunge card, righe, avatar, pannello e menu`

- **Area:** componenti. **Dipende da:** 3.
- Riga di elenco, Card evidenziata (con skeleton), Tessera a sola icona, Avatar (foto con `expo-image`, iniziali, skeleton), Pannello dal basso (gesto e velo, "riduci movimento"), Barra del menu (pillola galleggiante, voce attiva piena, nomi delle voci).
- Test e screenshot come nella 3. Se supera il limite, il Pannello dal basso passa alla 5. **Esito:** passato alla 5 (la 4 era già oltre le 800 righe con i test).

### 5 · `feat(componenti): aggiunge campi, codice, caselle e pulsanti di accesso`

- **Area:** componenti, `assets/marchi/`. **Dipende da:** 4.
- Pannello dal basso (gesto e velo, "riduci movimento"), spostato dalla 4. **Esito:** la 5 è divisa in due PR: prima pannello, casella e interruttore; poi campi, campo del codice, pulsanti di accesso, tastiera e marchi.
- Campo (errore in testo, password con mostra/nascondi, "Invio" passa al campo dopo), Campo del codice a 6 cifre (incolla, `oneTimeCode`/`one-time-code`), Casella, Interruttore, Pulsante di accesso.
- `npx expo install react-native-keyboard-controller`: il pulsante principale non finisce mai sotto la tastiera (ricetta di `expo-animation`).
- Marchi ufficiali di Apple, Google, WhatsApp e Instagram in `assets/marchi/`, con fonte e regole d'uso in un `README.md` della cartella.
- Test e screenshot come nella 3. `segnaposto.tsx` resta finché 10 e 13 non lo tolgono.

### 6 · `feat(logo): aggiunge il logo vettoriale e l'icona dell'app`

- **Area:** logo e apertura. **Dipende da:** 1 e dall'esito della prova di fluidità. **Decisioni:** T1-03, T1-04.
- **Prova di fluidità (subito, su un branch di prova che non si unisce):** versione minima dell'apertura con le parti più pesanti (forbici con il loro perno, lettere una a una, riflesso nel riempimento), in build di rilascio. Soglia: almeno 55 fotogrammi al secondo di media e nessuno oltre 32 ms. Primo filtro sull'emulatore Android di EAS e sul sito con CPU rallentata 4 volte (Playwright); conferma su un telefono vero con la build di prova: un misuratore visibile solo nelle build di prova mostra i numeri, Matteo apre l'app e ne manda lo screenshot. Esito e numeri in `docs/adr/0004-animazioni-dell-apertura.md`; sotto soglia si passa a Skia sui telefoni e la 15 si adegua.
- Componente `Logo` generato da `design/logo/galluccio-oro-piatto.svg` con uno script ripetibile (`scripts/logo-svg.js`), diviso nei gruppi del prototipo (gruppi `elementi-1…6`, lettere del nome una per una); lo script calcola i punti di rotazione (React Native SVG non ha `transform-box`). Varianti oro, nero, bianco e misure dai token. Un test controlla che il file generato sia allineato all'SVG.
- Sul sito, se l'animazione dei gradienti con `useAnimatedProps` non regge, ripiego in `.web.tsx` con Web Animations come il prototipo.
- Icona dell'app, icona adattiva Android, favicon e immagine trasparente della splash: logo completo su nero (T1-04, deciso), dentro la zona sicura dell'icona adattiva, con anteprima prima/dopo.
- Test: il logo si disegna in ogni variante, ha il nome per lo screen reader, nessun colore fuori dal tema.

### 7 · `feat(backend): aggiunge contatti, foto del salone e scarico dei dati` (migrazioni 0013 e 0014)

- **Area:** database. **Dipende da:** niente. Accorpa le vecchie PR 6 e 7; se supera il limite si divide alla 0014.
- **Primo passo, verifica:** che una migrazione che crea un bucket (`insert into storage.buckets` con limiti e tipi) passi sia in CI (oggi il job avvia solo Postgres) sia con `infra/scripts/migrazioni.sh`. Se il solo Postgres non basta, il job del database avvia anche lo Storage.
- `0013_contatti_e_foto_salone`: colonne dei contatti in `impostazioni_salone`, aggiunte al grant di `update` per colonna; controlli della specifica (telefono, WhatsApp, Instagram, coordinate insieme o nessuna, lunghezze); formato di `barbieri.foto_percorso`; bucket `salone-pubblico` con policy di scrittura e cancellazione solo del proprietario nella cartella `barbieri/` e con le estensioni ammesse, nessuna policy di lettura per i visitatori; trasformazione delle immagini accesa in `supabase/config.jsonc`; foto di prova nel seed.
- `0014_scarico_dei_dati`: `esporta_miei_dati()` come da specifica (ogni account, solo i suoi dati, email e modi di accesso compresi).
- Test pgTAP per ruolo e casi limite (specifica, "Migrazioni"); `0006_permessi.test.sql` aggiornato; prova di robustezza: aggiornamenti concorrenti dei contatti con valori validi e non validi, caricamento e cancellazione in parallelo della stessa foto, limiti del bucket provati via API (tipo e misura), scarico con 1.000 appuntamenti sotto i 200 ms, scarico in parallelo all'eliminazione dell'account.
- `npm run db:tipi`.
- Documentazione: `docs/guida/backend.md` (colonne, Storage, funzione, numeri delle migrazioni), `docs/guida/accesso.md` (dati del cliente).

### 8 · `feat(navigazione): aggiunge il menu del cliente e il ritorno dopo l'accesso`

- **Area:** navigazione, più i quattro punti di ritorno in `src/app/accesso/`. **Dipende da:** 4. **Decisione:** T1-05.
- Gruppo `(cliente)` con la Barra del menu (Home, Prenota, Carta, Profilo), senza animazioni tra le schede; Prenota e Carta con "Arriva con la prossima versione". Toglie `src/app/index.tsx` e il suo test (stessa rotta `/` della nuova Home); sposta il profilo segnaposto in `(cliente)/profilo/` e aggiorna i test che lo importano.
- Guardia per Prenota, Carta, Profilo (le voci restano visibili: chi non è entrato arriva al benvenuto). Ritorno con una chiave da un elenco chiuso (`prenota`, `carta`, `profilo`), mai un percorso: in memoria su telefono, `sessionStorage` sul sito (Google e Apple ricaricano la pagina). Un solo `vaiDopoAccesso()` sostituisce i quattro `router.replace('/profilo')` di `src/app/accesso/`.
- Pagine pubbliche `/informativa` e `/termini` con testo provvisorio dichiarato come tale.
- Livello dati: `@tanstack/react-query` con il client in `src/lib/dati/` (dati freschi per 5 minuti, nuova lettura al ritorno in primo piano con `AppState`), provider in `_layout.tsx`.
- Test: guardia, ritorno (chiavi sconosciute, percorsi esterni, `//host`, valori vuoti, ricarica della pagina sul sito), voce attiva del menu, pagine legali raggiungibili senza accesso.
- Anteprima prima/dopo del menu su schermo medio e largo (T1-05).
- Documentazione: `docs/guida/architettura.md` (rotte, livello dati), `docs/guida/accesso.md` (ritorno).

### 9 · `feat(accesso): aggiunge il benvenuto con i modi di accesso`

- **Area:** accesso. **Dipende da:** 5, 8.
- Benvenuto con logo, tre pulsanti della stessa misura, "Dai prima un'occhiata", "Continuando accetti informativa e termini" con i collegamenti; ritorno di Google e Apple (sito e app) e messaggio d'errore generico come oggi.
- Provider da `/auth/v1/settings` (`src/lib/accesso/provider.ts`) con tempo massimo, fuori dal percorso critico dell'avvio; senza risposta solo l'email. Test: nessun provider, solo Google su iOS (non mostrato), tutti, rete assente, risposta lenta.
- Screenshot su telefono e sito accanto ai riferimenti approvati.

### 10 · `feat(accesso): sostituisce i segnaposto di email, registrazione, codice e password`

- **Area:** accesso. **Dipende da:** 9.
- Accesso con email, registrazione (data di nascita facoltativa: oggi `validazione.ts` la pretende, va corretta con test), codice con "Invia di nuovo" dopo 60 secondi, password dimenticata, come da specifica. Testi d'errore riletti con la checklist anti "aspetto IA".
- I test di `src/__tests__/accesso/schermate.test.tsx` passano sulle schermate nuove; nessuna schermata usa più `segnaposto.tsx`.
- Screenshot delle quattro schermate.
- Documentazione: `docs/guida/accesso.md` (schermate, provider, codice).

### 11 · `feat(salone): legge i dati del salone per home e profilo`

- **Area:** dati del salone. **Dipende da:** 7, 8.
- `src/lib/salone/`: contatti, orari del salone, barbieri attivi con foto in misura ridotta (`/storage/v1/render/image/`), prossimo appuntamento del cliente (fino alla sua fine, con ripiego se barbiere o servizio non sono più visibili); orari nel fuso del salone; collegamenti dei contatti solo `https` e `tel:`.
- Test con client finto: contatti parziali, rete assente, nomi mancanti; orari con `TZ` diverso dal fuso del salone, mezzanotte e cambio dell'ora.
- Documentazione: nuova pagina `docs/guida/home.md` (dati) e indice della guida.

### 12 · `feat(home): mostra la home con i dati del salone`

- **Area:** Home. **Dipende da:** 4, 6, 11. **Decisione:** T1-01.
- Sezioni della specifica, skeleton per ognuna, errore per sezione con "Riprova", trascina per ricaricare, card indirizzo con "Indicazioni"; niente "aperto ora".
- Test RNTL: visitatore, cliente con e senza appuntamento, contatti parziali, rete assente.
- Screenshot di Home da visitatore e da cliente, con skeleton; prima/dopo della card indirizzo al posto della mappa (T1-01).
- Documentazione: `docs/guida/home.md` (schermata).

### 13 · `feat(profilo): sostituisce il segnaposto con il profilo`

- **Area:** profilo. **Dipende da:** 5, 8, 11.
- Intestazione, dati personali modificabili, card della data di nascita mancante, interruttore del consenso, il salone, collegamenti a informativa e termini, esci ed elimina account nel pannello dal basso. Toglie `src/components/segnaposto.tsx`.
- Test: salvataggio con errori, consenso acceso e spento (data aggiornata), "Non ora" ricordato, conferma dell'eliminazione, uscita senza rete.
- Screenshot del profilo.
- Documentazione: `docs/guida/accesso.md` (profilo).

### 14 · `feat(profilo): scarica i dati personali in un file`

- **Area:** profilo. **Dipende da:** 7, 13.
- "Scarica i miei dati": `npx expo install expo-sharing expo-file-system`; su telefono file nella cache, pannello di condivisione, file cancellato subito dopo su iPhone e al prossimo scarico o apertura su Android; sul sito download e URL del Blob liberato; mai nei log.
- Test: scarico riuscito, fallito, senza rete; file cancellato.
- Documentazione: `docs/guida/accesso.md` (scarico dei dati).

### 15 · `feat(apertura): anima il logo all'avvio con le forbici che tagliano`

- **Area:** logo e apertura, `src/app/_layout.tsx`, `app.config.ts`. **Dipende da:** 6, 8, 12.
- Regia dai token `movimento.apertura`; riflesso dentro il riempimento; caricamento legato all'avanzamento vero (`src/lib/avvio/`: font, sessione, primi dati della Home già in cache con TanStack Query, con un tempo massimo); uscita sul logo dell'intestazione della Home.
- Splash tenuta fino al primo fotogramma, poi nascosta. Sul sito l'HTML statico mostra già il fondo `sfondo-profondo` (mai la Home per un attimo) e la scelta completa/breve si fa dopo il montaggio.
- Ultima versione vista nel salvataggio locale (`expo-sqlite/kv-store`, `localStorage` sul sito). "Riduci movimento": logo fermo e dissolvenza. Collegamenti in ingresso rispettati dopo l'apertura.
- Test: scelta completa o breve, avanzamento, tempo massimo, riduci movimento (logica pura, tempi finti di Jest). Video dell'apertura sul sito e misura dell'avvio (criterio delle prestazioni) allegati.
- Documentazione: `DESIGN.md` ("Movimento": come è costruita), guida del design system.

### 16 · Revisione critica della tappa (regola 10)

- Thread separato su `claude-opus-5-5`, effort alto. Rivede codice, test, sicurezza (con particolare attenzione a 0013 e 0014, Storage, scarico dei dati, ritorno dopo l'accesso), accessibilità, prestazioni, documentazione. Skill: `pr-review-toolkit:review-pr`, `superpowers:requesting-code-review`, trailofbits (insecure-defaults, differential-review, supply-chain-risk-auditor sulle dipendenze nuove), `design:accessibility-review`, unslop-anything, no-ai-slop sui testi.
- Report in `/mnt/project-files/handoff/tappa-1/REVISIONE-finale.md`; correzioni con PR normali.

### 17 · `chore(prova): prepara la build e il sito di prova e chiude la tappa 1`

- **Area:** prova e rilascio. **Dipende da:** 16 e correzioni; da fuori, vedi sotto. Accorpa la vecchia PR 13 e la preparazione della build, che mancava.
- `eas.json` (profili `development` e `preview`), `android.package` e `ios.bundleIdentifier` legati al dominio `.it` (non si cambiano dopo la pubblicazione), variabili `EXPO_PUBLIC_` della build di prova.
- Sito di prova: il tunnel oggi lascia passare solo l'API; la parte di `infra/` che serve il sito statico si concorda con il thread della VPS (stesso tunnel o servizio statico a parte).
- Guida di prova passo-passo in `docs/guida/prova-tappa-1.md`: come installare (T1-02), account di prova, cosa toccare, cosa deve succedere, come segnalare un problema. Verifica su iPhone con una build per il simulatore iOS di EAS finché non c'è TestFlight.
- Nella guida di prova, controllo di "Scarica i miei dati" su un Android vero: condividere il file con Gmail (allegato non vuoto) e salvarlo su Drive; riaprire l'app e verificare che il file in cache non ci sia più (revisione di Home e profilo, A1).
- Screenshot delle schermate principali in `docs/guida/immagini/tappa-1/` e allegati a Matteo. README aggiornato; decisioni della tappa chiuse o passate alla tappa 2; handoff in `/mnt/project-files/handoff/tappa-1/`.

## Cosa serve da fuori

| Serve                                                   | Per                                          | Chi                                                           |
| ------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------- |
| Backend di prova online (installazione su mgvps, BE-01) | prova di Matteo (17)                         | sì di Matteo all'installazione                                |
| Fornitore email (VPS-02)                                | codice di registrazione nella prova          | deciso: Sweego; servono dominio verificato e credenziali SMTP |
| Nome del dominio `.it` (VPS-04)                         | identificativi dell'app e sito di prova (17) | Matteo                                                        |
| Account Expo per le build EAS (T1-02)                   | prova di fluidità, build Android di prova    | Matteo, se non esiste già                                     |
| Account Apple e Google (ST-07, BE-04)                   | accesso con Apple e Google, TestFlight       | non blocca la tappa: i pulsanti compaiono quando ci sono      |

Fino a quando il backend di prova non è online, ogni PR si prova in locale (Supabase in Docker, sito con `npm run web`, build di sviluppo).

## Rischi

| Rischio                                                       | Cosa si fa                                                                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Il logo animato in SVG scatta sui telefoni economici          | Prova di fluidità subito, con soglia numerica e conferma su telefono vero; ripiego su Skia sui telefoni (ADR) |
| Gradiente del riflesso non animabile allo stesso modo ovunque | Si prova nella prova di fluidità; ripiego `.web.tsx` sul sito                                                 |
| `phosphor-react-native` non compatibile o troppo pesante      | Verifica nella PR 1, import per singola icona; alternativa: set locale di SVG Phosphor                        |
| Testo grande che si taglia, accenti dei titoli tagliati       | Interlinea che cresce con il testo (T1-07), test con scala 1,3 e 2 e con "È"                                  |
| Font diversi tra iOS, Android e sito spostano gli a capo      | Screenshot sulle tre piattaforme in ogni PR con UI                                                            |
| Splash di Android 12+ con l'icona al centro                   | Immagine trasparente nella PR 1, verificata in build                                                          |
| Storage non provabile con il solo Postgres della CI           | Verifica come primo passo della PR 7; limiti del bucket provati via API                                       |
| Formattazione degli orari diversa tra Node (test) e Hermes    | Test con `TZ` diversi e controllo sul simulatore                                                              |
| Conflitti su file condivisi tra PR parallele                  | Sequenze nella mappa delle aree; lockfile rigenerato, mai corretto a mano                                     |
| PR che superano le ~500 righe                                 | Confine di divisione indicato nelle schede                                                                    |

## Da ricordare per la tappa 2

- Funzione per gli appuntamenti del cliente con i nomi di barbiere e servizio anche se disattivati (oggi la RLS li nasconde: in Home c'è un ripiego).
- Chiusure di tutto il salone visibili ai clienti (senza motivo), per gli orari liberi e per un eventuale "aperto ora".
