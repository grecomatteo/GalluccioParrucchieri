# Piano della tappa 1: fondamenta e aspetto

Come si costruisce la [specifica della tappa 1](../spec/tappa-1-fondamenta.md): undici PR rivedibili (meno di ~500 righe scritte a mano ciascuna), in quattro corsie che possono andare in parallelo, più la revisione critica e la prova guidata. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: proposta del 10/12/2026. Migrazioni riservate alla tappa: blocco **0013–0019** (0013 e 0014 assegnate, il resto su richiesta al coordinatore).

## Mappa delle aree

Due PR possono andare in parallelo solo se non toccano la stessa area.

| Area            | Cartelle e file                                                                      |
| --------------- | ------------------------------------------------------------------------------------ |
| Tema            | `src/theme/`, `design/tokens.json`, `app.json` (font, splash, tema), `eslint.config` |
| Componenti      | `src/components/` (tranne `logo/` e `apertura/`), `assets/marchi/`                   |
| Logo e apertura | `src/components/logo/`, `src/components/apertura/`, `src/lib/avvio/`                 |
| Navigazione     | `src/app/_layout.tsx`, `src/app/(cliente)/_layout.tsx`, `src/lib/ritorno.ts`         |
| Accesso         | `src/app/accesso/`, `src/lib/accesso/`                                               |
| Home            | `src/app/(cliente)/index.tsx`, `src/lib/salone/`                                     |
| Profilo         | `src/app/(cliente)/profilo/`, `src/lib/profilo/`                                     |
| Database        | `supabase/`, `scripts/stress-db.js`, `src/lib/database.types.ts`                     |
| CI              | `scripts/ci-changes.js`, `.github/`                                                  |

`src/lib/database.types.ts` è generato: lo cambia solo la PR del database e chi viene dopo aggiorna il branch con `main`.

## Corsie e ordine

```
Corsia A (design system)   1 Tema ──▶ 2 Componenti base ──▶ 3 Componenti composti ─┐
Corsia B (logo)                 └──▶ 4 Logo + prova di fluidità ──▶ 5 Apertura ─────┤
Corsia C (database)        6 Migrazione 0013 ──▶ 7 Migrazione 0014 ──────────────────┤
                                                                                     ▼
Corsia D (schermate)       8 Navigazione ──▶ 9 Accesso │ 10 Home │ 11 Profilo   (in parallelo)
                                                                                     ▼
                           12 Revisione critica ──▶ correzioni ──▶ 13 Prova guidata e chiusura
```

- **Subito in parallelo**: PR 1 (corsia A) e PR 6 (corsia C). Sono aree diverse.
- **Dopo la PR 1**: PR 2 e PR 4 in parallelo (componenti e logo sono cartelle diverse; la PR 4 usa solo il tema).
- **Dopo la PR 3**: PR 8. **Dopo la PR 8**: 9, 10 e 11 in parallelo, ognuna nella sua area. La 10 aspetta anche la 6 e la 4; la 11 anche la 7.
- **PR 5** (apertura) dopo la 4 e la 8, perché si aggancia al layout principale; può andare in parallelo con 9, 10, 11 ma tocca `_layout.tsx`: si unisce prima di loro o dopo, mai in contemporanea con la 8.

Thread consigliati: uno per corsia A (PR 1 → 2 → 3 → 8), uno per la corsia B (4 → 5), uno per la corsia C (6 → 7), poi tre thread per 9, 10, 11. Al più quattro thread attivi insieme.

## Le PR

Per ognuna: titolo della PR (diventa il commit su `main`), area, dipendenze, cosa contiene, come si prova. Tutte aggiornano nella stessa PR la documentazione che toccano; le PR con UI allegano gli screenshot principali (regola 6) e, se cambiano qualcosa rispetto alle anteprime approvate, un prima e dopo per Matteo (regola 5).

### 1 · `feat(tema): porta i token del design system nel codice`

- **Area:** tema, CI. **Dipende da:** niente. **Migrazione:** no.
- `npx expo install react-native-svg phosphor-react-native @expo-google-fonts/barlow @expo-google-fonts/saira-semi-condensed` (verificare `phosphor-react-native` sulla compatibilità con React 19 e la New Architecture prima di installarlo; se non va, decisione in `decisioni-aperte.md`).
- `src/theme/`: legge `design/tokens.json` e lo espone tipizzato (`colori`, `testo`, `spazio`, `raggio`, `misura`, `movimento`, `logo`, `larghezza`, `ombra`); risolve i nomi dei font per piattaforma; `useLarghezza()` per le tre fasce.
- Font dentro l'app con il plugin `expo-font` (iOS e Android), `useFonts` sul sito.
- `app.json`: `userInterfaceStyle: "dark"`, splash con il solo colore `sfondo-profondo` e senza immagine, colore della barra di sistema Android.
- Test: allineamento tema ↔ token (ogni voce usata esiste, colori validi, contrasti della tabella di `DESIGN.md` ricalcolati e ≥ ai minimi).
- Lint: regola che vieta colori, `fontFamily` e `fontSize` scritti a mano fuori da `src/theme/` (con test della regola su file di esempio).
- `scripts/ci-changes.js`: `design/tokens.json` fa partire la CI completa (con test).
- Documentazione: `docs/guida/design-system.md` (livello "Tema": scritto; sezione "Controlli" aggiornata), `docs/guida/architettura.md` (cartella `src/theme/`), `DESIGN.md` ("Ancora da fare").

### 2 · `feat(componenti): aggiunge i componenti di base del design system`

- **Area:** componenti. **Dipende da:** 1.
- Testo, Titolo (punto finale in oro), Etichetta, Icona (Phosphor con nomi ammessi e nome per lo screen reader), Pulsante (principale, secondario, pericolo; premuto, disabilitato, in caricamento), Pillola, Skeleton (pulsazione con Reanimated, ferma con "riduci movimento"), Avviso in linea.
- Rotta di sviluppo `/catalogo` che mostra ogni componente in ogni stato, esclusa dalle build di produzione.
- Test RNTL per ogni stato, nome per lo screen reader, area toccabile ≥ 44.
- Screenshot del catalogo (sito, con Playwright) allegati alla PR.
- Documentazione: `docs/guida/design-system.md` (elenco dei componenti nel codice e come se ne aggiunge uno).

### 3 · `feat(componenti): aggiunge campi, pannello, menu e card del design system`

- **Area:** componenti, `assets/marchi/`. **Dipende da:** 2.
- Campo (con errore in testo, password con mostra/nascondi), Campo del codice a 6 cifre, Casella, Interruttore, Riga di elenco, Card evidenziata (con skeleton), Tessera a sola icona, Avatar (foto con `expo-image`, iniziali, skeleton), Pannello dal basso (gesto e velo, "riduci movimento"), Barra del menu (pillola galleggiante, voce attiva piena), Pulsante di accesso.
- Marchi ufficiali di Apple, Google, WhatsApp e Instagram in `assets/marchi/`, con fonte e regole d'uso annotate in un `README.md` della cartella.
- Il componente `segnaposto.tsx` resta finché le PR 9 e 11 non lo tolgono.
- Test e screenshot come nella PR 2.

### 4 · `feat(logo): aggiunge il logo vettoriale e la prova di fluidità dell'apertura`

- **Area:** logo e apertura. **Dipende da:** 1. **Decisione:** T1-03.
- Componente `Logo` da `design/logo/galluccio-oro-piatto.svg`, diviso nei gruppi animabili del prototipo (forbice centrale, forbici laterali, riga, lettere del nome, "L.G. Hair Style", decorazione), con varianti oro, nero, bianco e misure dai token. La conversione da SVG a componente è uno script ripetibile (`scripts/logo-svg.js`), non un file modificato a mano.
- Prova di fluidità: una versione minima dell'apertura (forbici, lettere e riflesso) misurata in build di rilascio su un Android economico (Expo simulatore di EAS o dispositivo) e sul sito. Esito e numeri in `docs/adr/0004-animazioni-con-svg-e-reanimated.md`: con 60 fps si chiude T1-03; altrimenti l'ADR sceglie Skia per i telefoni e la PR 5 si adegua.
- Test: il logo si disegna in ogni variante, ha il nome per lo screen reader, nessun colore fuori dal tema.

### 5 · `feat(apertura): anima il logo all'avvio con le forbici che tagliano`

- **Area:** logo e apertura, `src/app/_layout.tsx`. **Dipende da:** 4, 8.
- Regia completa e breve dai token `movimento.apertura`; riflesso come gradiente dentro il riempimento; caricamento a forbici legato all'avanzamento vero (`src/lib/avvio/`: font, sessione, primi dati della Home, con un tempo massimo); uscita verso la posizione del logo nell'intestazione della Home.
- Splash di sistema tenuta fino al primo fotogramma dell'animazione (`expo-splash-screen`), poi nascosta.
- Ultima versione vista salvata nel salvataggio locale (`expo-sqlite/kv-store` su telefono, `localStorage` sul sito) per scegliere completa o breve.
- "Riduci movimento": logo fermo e dissolvenza. Collegamenti in ingresso rispettati dopo l'apertura.
- Test: scelta completa o breve, avanzamento, tempo massimo, riduci movimento (logica pura, con i tempi finti di Jest). Video dell'apertura sul sito allegato alla PR.
- Documentazione: `DESIGN.md` ("Movimento": come è costruita), guida del design system.

### 6 · `feat(salone): aggiunge contatti del salone e foto dei barbieri` (migrazione 0013)

- **Area:** database. **Dipende da:** niente.
- `npm run db:migrazione -- 0013_contatti_e_foto_salone`: colonne dei contatti in `impostazioni_salone` con i controlli della specifica; bucket `salone-pubblico` con le policy di Storage (lettura pubblica, scrittura del solo proprietario, tipi e misura).
- Test pgTAP per ruolo e casi limite (specifica, "Migrazione 0013"); `0006_permessi.test.sql` aggiornato; seed con contatti e una foto di prova; scenario nella prova di robustezza (proprietario che cambia i contatti mentre 20 visitatori li leggono: nessun errore, mai un dato a metà).
- `npm run db:tipi`.
- Documentazione: `docs/guida/backend.md` (tabella, Storage, numeri delle migrazioni).

### 7 · `feat(profilo): aggiunge lo scarico dei dati personali` (migrazione 0014, parte server)

- **Area:** database. **Dipende da:** 6 (stessa area, in sequenza).
- `esporta_miei_dati()` come da specifica, con test per ruolo, profilo vuoto, appuntamenti di altri non inclusi, misura dei tempi con 1.000 appuntamenti, scenario di robustezza con eliminazione dell'account in parallelo.
- Documentazione: `docs/guida/backend.md`, `docs/guida/accesso.md` (dati del cliente).

### 8 · `feat(navigazione): aggiunge il menu del cliente e il ritorno dopo l'accesso`

- **Area:** navigazione. **Dipende da:** 3.
- Gruppo di rotte `(cliente)` con la Barra del menu (Home, Prenota, Carta, Profilo), nessuna animazione tra le schede; Prenota e Carta con lo stato "Arriva con la prossima versione".
- Guardia di accesso per Prenota, Carta, Profilo; punto di ritorno in memoria (`src/lib/ritorno.ts`), solo rotte interne; dopo l'accesso si torna lì.
- Sposta la rotta del profilo dentro `(cliente)` lasciando il segnaposto attuale finché la PR 11 non lo sostituisce.
- Test: guardia, ritorno, rifiuto di rotte esterne, voce attiva del menu.
- Documentazione: `docs/guida/architettura.md` (struttura delle rotte).

### 9 · `feat(accesso): sostituisce i segnaposto con le schermate di accesso`

- **Area:** accesso. **Dipende da:** 8.
- Benvenuto, accesso con email, registrazione, codice, password dimenticata, come da specifica; provider letti da `/auth/v1/settings` (`src/lib/accesso/provider.ts`, con test: nessun provider, solo Google su iOS, tutti).
- Pagine di informativa e termini con testo provvisorio (usate anche dal profilo).
- Toglie le schermate segnaposto dell'accesso; i test di `src/__tests__/accesso/schermate.test.tsx` passano sulle schermate nuove.
- Screenshot delle cinque schermate su telefono e sito, accanto ai riferimenti approvati.
- Documentazione: `docs/guida/accesso.md` (schermate, provider, codice).

### 10 · `feat(home): mostra la home con i dati del salone`

- **Area:** Home. **Dipende da:** 8, 6, 4 (logo nell'intestazione).
- `src/lib/salone/`: lettura di contatti, orari del salone, barbieri attivi con foto, prossimo appuntamento del cliente; formattazione degli orari nel fuso del salone (test con date vicino al cambio dell'ora legale e a mezzanotte).
- Home con le sezioni della specifica, skeleton per ognuna, errore per sezione con "Riprova", trascina per ricaricare, nuova lettura al ritorno dopo 5 minuti.
- Collegamenti dei contatti rapidi (WhatsApp, telefono, mappe per piattaforma, Instagram) con prova del ripiego sul sito.
- Test RNTL con client finto: visitatore, cliente con e senza appuntamento, contatti parziali, rete assente.
- Screenshot di Home da visitatore e da cliente, con skeleton.
- Documentazione: nuova pagina `docs/guida/home.md` e indice della guida.

### 11 · `feat(profilo): sostituisce il segnaposto con il profilo completo`

- **Area:** profilo. **Dipende da:** 8, 7, 9 (pagine di informativa e termini).
- Dati personali modificabili, card della data di nascita mancante, interruttore del consenso, contatti del salone, informativa e termini, "Scarica i miei dati" (`expo-sharing` su telefono, download sul sito), esci ed elimina account nel pannello dal basso.
- Toglie `src/components/segnaposto.tsx` se non lo usa più nessuno.
- Test: salvataggio con errori, consenso acceso e spento (data aggiornata), scarico riuscito e fallito, conferma dell'eliminazione.
- Screenshot del profilo.
- Documentazione: `docs/guida/accesso.md` (profilo), `docs/spec/requisiti-prodotto.md` se cambia qualcosa.

### 12 · Revisione critica della tappa (regola 10)

- Thread separato su `claude-opus-5-5`, effort alto. Rivede codice, test, sicurezza (con particolare attenzione a 0013 e 0014, Storage, scarico dei dati, ritorno dopo l'accesso), accessibilità, prestazioni, documentazione. Skill: `pr-review-toolkit:review-pr`, `superpowers:requesting-code-review`, trailofbits (insecure-defaults, differential-review), `design:accessibility-review`, revisione anti "aspetto IA" dei testi.
- Report in `/mnt/project-files/handoff/tappa-1/REVISIONE-finale.md`; correzioni con PR normali.

### 13 · `docs: chiude la tappa 1 con guida di prova e screenshot`

- Guida di prova passo-passo in `docs/guida/prova-tappa-1.md`: come installare (T1-02), account di prova, cosa toccare, cosa deve succedere, come segnalare un problema.
- Screenshot delle schermate principali in `docs/guida/immagini/tappa-1/` e allegati a Matteo.
- README aggiornato; decisioni della tappa chiuse o passate alla tappa 2; handoff in `/mnt/project-files/handoff/tappa-1/`.

## Cosa serve da fuori

| Serve                                                   | Per                                    | Chi                                                      |
| ------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------- |
| Backend di prova online (installazione su mgvps, BE-01) | prova di Matteo (13)                   | sì di Matteo all'installazione                           |
| Fornitore email (VPS-02): Sweego                        | codice di registrazione nella prova    | deciso; servono dominio verificato e credenziali SMTP    |
| Account Expo per le build EAS (T1-02)                   | build Android di prova                 | Matteo, se non esiste già                                |
| Account Apple e Google (ST-07, BE-04)                   | accesso con Apple e Google, TestFlight | non blocca la tappa: i pulsanti compaiono quando ci sono |

Fino a quando il backend di prova non è online, ogni PR si prova in locale (Supabase in Docker, sito con `npm run web`, Expo Go o build di sviluppo).

## Rischi

| Rischio                                                  | Cosa si fa                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Il logo animato in SVG scatta sui telefoni economici     | Prova di fluidità nella PR 4 prima di costruire l'apertura; ripiego su Skia (ADR) |
| `phosphor-react-native` non compatibile con l'SDK 58     | Si verifica nella PR 1; alternativa: SVG di Phosphor in un set locale generato    |
| Font diversi tra iOS, Android e sito spostano gli a capo | Screenshot sulle tre piattaforme in ogni PR con UI                                |
| Animazioni diverse sul sito (Reanimated per il web)      | La PR 4 misura anche il sito; con "riduci movimento" il sito ha solo dissolvenze  |
| Conflitti su `_layout.tsx` tra PR parallele              | Solo PR 5 e 8 lo toccano, in sequenza                                             |
