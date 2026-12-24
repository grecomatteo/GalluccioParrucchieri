# Report di prova · versione 0.3.0 · 23/12/2026

> Stato: parte automatica completa (fasi A, B, C). Prove a mano con Matteo (fase D) in corso dal 24/12, su iPhone con Expo Go.

## In breve

La versione è quasi pronta: nel sito e nel gestionale funziona tutto quello che la guida chiede e si può provare al computer, tranne un avviso sulla Home. Nessun problema bloccante o grave: 5 medi, 7 piccoli, 3 idee. Le prove sul telefono vero sono iniziate. Numero di prove (tabelle della fase C): ✅ 61 · ❌ 1 · ⚠️ 7 · ⏭️ 1.

I più importanti (medi):

- **P13**: su iPhone tutti i titoli grandi hanno la prima riga tagliata in alto. Da correggere per primo.
- **P14**: su iPhone le zone chiuse dell'agenda sono un blocco nero: il tratteggio non si vede.
- **P1**: `npm run verify` non può passare su Windows, per un test che confronta male i percorsi dei file.
- **P2**: Home del cliente senza rete: l'avviso "Dati non aggiornati" non compare finché i dati hanno meno di 5 minuti.
- **P3**: gestionale da tastiera: chiuso il dettaglio con Esc, si perde il punto dell'agenda in cui si era.

## Cosa è stato provato

- Commit `3477485` (tag v0.3.0), dalle 22:29 alle 23:45 del 23/12/2026
- Windows 11 Home, Ryzen 9 4900HS, 31,4 GB di memoria; Node 24.19.0, Docker 29.3.0; browser Chromium di Playwright
- Sito compilato su localhost:8082, giri principali anche con `npm run web`; backend locale in Docker. Telefono (fase D, dal 24/12): iPhone 17 Pro Max con Expo Go, testo standard. Nessun server vero
- Database azzerato, con account di prova: un proprietario, un barbiere e molti clienti

Schermate, log, script e diario citati sotto sono sul computer di Matteo, in `Documenti\GalluccioParrucchieri-TEST\prove-locali\0.3.0\`.

## Problemi trovati

### 0.3.0-P13 · Su iPhone i titoli sono tagliati in alto · Medio, da correggere per primo

- **Dove**: iPhone 17 Pro Max di Matteo, dimensione del testo standard, Expo Go, tutti i titoli visti con il font Saira: Home da visitatore ("Prenota il tuo taglio.", "I barbieri", "Dove siamo.", "Via Vanvitelli 2"), benvenuto ("Prenota in tre tocchi.") e accesso ("Rieccoti.")
- **Passi**: 1. apri l'app; 2. guarda la Home da visitatore, poi la pagina di accesso
- **Atteso** (guida, sezione 5): titoli e testi con i font del marchio, niente parole tagliate
- **Successo invece**: manca la parte alta della prima riga di ogni titolo; nei titoli di una riga sola si legge a fatica. Le righe successive e i testi in Barlow sono interi. I font del marchio ci sono
- **Prove**: `immagini-iphone-0.3.0/titoli-tagliati-home-accesso.png`, fotogrammi della registrazione di Matteo (24/12, 01:03)
- **Ripetibile**: sempre, in tutti i titoli dei fotogrammi guardati (uno ogni 2 secondi)
- **Causa probabile** (non ancora verificata con una prova): i titoli hanno un'interlinea più bassa della misura (0,88-0,92 nei token) e iOS taglia ciò che esce sopra la prima riga. La compensazione `spazioPerGliAccenti` in `src/components/testo/index.tsx` vale solo per Android (`Platform.OS !== 'android'`). Su iPhone lo spazio che serve può essere maggiore di quello di Android: va misurato sul telefono. Il P14 della 0.2.0 dava la colpa ai font di sistema: con i font giusti il taglio resta
- **Analisi successiva** (dal codice, correzione non provata su iPhone): React Native 0.88.2 su iOS non ricentra il testo quando l'interlinea è più bassa dell'altezza naturale del font (Saira: 1,574 × misura). Sono a rischio tutti i titoli, anche nel gestionale, e lo stile `numero`. Compenso proposto: P = 1,574 × misura − interlinea, con `paddingTop` P e margini sopra e sotto di −P/2, meglio in `Testo` che solo in `Titolo`
- **Perché le prove automatiche non l'hanno visto**: girano in Chromium, che disegna anche fuori dalla riga. Serve un controllo che valga per iPhone

### 0.3.0-P14 · Su iPhone il tratteggio dell'agenda non si vede · Medio

- **Dove**: iPhone 17 Pro Max, Expo Go, Agenda, vista Giorno, prima dell'apertura (8:00-8:30)
- **Passi**: 1. entra come proprietario; 2. guarda la griglia sopra le 8:30
- **Atteso** (guida): pause e zone chiuse tratteggiate
- **Successo invece**: un blocco nero pieno. Schiarendo il fotogramma si vedono solo puntini a distanza regolare al posto delle righe oblique
- **Prove**: `immagini-iphone-0.3.0/agenda-zona-chiusa-nera.png` e `agenda-zona-chiusa-schiarita.png`
- **Ripetibile**: in tutti i fotogrammi guardati, il 24 e il 25 dicembre
- **Causa probabile** (non verificata): `src/components/agenda/zona.tsx`, il `Pattern` di react-native-svg con `patternTransform="rotate(45)"` su iOS disegna solo un punto per riquadro. Da controllare anche su Android e con le altre zone (pausa, assenza)

### 0.3.0-P15 · Cambiando giorno, il pannello "Giorno e ora" salta · Piccolo

- **Dove**: iPhone 17 Pro Max, Sposta, pannello "Giorno e ora" (lo stesso di Nuovo appuntamento)
- **Passi**: 1. apri "Giorno e ora"; 2. tocca un altro giorno
- **Atteso**: il pannello resta fermo e al posto degli orari ci sono le sagome grigie
- **Successo invece**: per circa un quarto di secondo gli orari spariscono, il pannello si accorcia e poi torna alto
- **Prove**: `immagini-iphone-0.3.0/giorno-e-ora-salto.png` (prima, durante, dopo)
- **Ripetibile**: visto una volta, l'unico cambio di giorno del video. Da fuori casa l'attesa è più lunga
- **Causa probabile** (non verificata): `src/components/agenda/scelte-nuovo.tsx`, durante l'attesa le sagome non si vedono ancora e occupano meno spazio degli orari

### 0.3.0-P1 · `npm run verify` non passa su Windows · Medio (solo sviluppo)

- **Dove**: `src/__tests__/componenti/titolo-pagina.test.tsx:54-61`
- **Passi**: su Windows, `npm test`
- **Atteso**: tutto verde
- **Successo invece**: rosso il test "ogni schermata dà il suo titolo": trova `(cliente)\index.tsx` e lo confronta con `(cliente)/index.tsx`
- **Prove**: `log/b-test*.log`
- **Ripetibile**: sempre
- **Causa probabile**: `relative()` su Windows usa `\`. L'app non ha il difetto

### 0.3.0-P2 · Home senza rete: l'avviso non compare subito · Medio

- **Dove**: Home del cliente sul sito, vista telefono
- **Passi**: 1. apri la Home con un appuntamento; 2. togli la rete; 3. vai su Profilo e torna indietro
- **Atteso** (guida 0.2.0): nome e card restano e compare "Dati non aggiornati: controlla la connessione."
- **Successo invece**: nome e card restano, l'avviso non compare (aspettato 20 s dopo il ritorno, 65 s restando fermi sulla pagina)
- **Prove**: `schermate/93-home-offline-poi.png`, `log/c-33.txt`
- **Ripetibile**: 4 su 4 (rete spenta e server irraggiungibile). Succedeva già nella 0.2.0
- **Causa probabile**: `src/lib/dati/client.ts:9`, i dati valgono freschi 5 minuti e l'avviso nasce solo da una rilettura fallita. Non si perde niente: Conferma e Disdici senza rete avvisano subito (Sposta senza rete è stato provato nella 0.2.0, non di nuovo in questa versione). Va corretta la Home oppure la guida

### 0.3.0-P3 · Da tastiera, chiuso il dettaglio si perde il punto dell'agenda · Medio (accessibilità)

- **Dove**: Agenda, sito a 1280×900
- **Passi**: 1. con Tab arriva su un appuntamento; 2. Invio; 3. Esc
- **Atteso**: si torna sull'appuntamento, come fa il pannello "Disdici?" del cliente
- **Successo invece**: il fuoco torna all'inizio della pagina. Il pannello inoltre non ha un nome per lo screen reader (axe: aria-dialog-name)
- **Prove**: `log/c-36.txt`, `log/c-30axe.txt`
- **Ripetibile**: 2 su 2
- **Causa probabile**: il dettaglio è una pagina (`agenda/[id]`) aperta prima del pannello, che quindi non sa dove tornare; nome mancante in `src/components/pannello/index.tsx:142`

### 0.3.0-P4 · "Accedi di nuovo" non fa accedere · Piccolo (caso raro, simulato)

- **Dove**: passo 2 della prenotazione, quando il server rifiuta la sessione
- **Passi**: 1. scegli un orario; 2. il server risponde "sessione scaduta" (401 simulato); 3. tocca "Accedi di nuovo"
- **Atteso** (docs/guida/prenotazione.md): pagina di accesso e ritorno a Prenota
- **Successo invece**: si torna al passo 1, senza accesso
- **Prove**: `schermate/106-accedi-di-nuovo.png`, `log/c-34.txt`
- **Ripetibile**: sempre (3 su 3)
- **Causa probabile**: `src/app/(cliente)/prenota/orario.tsx:57` apre `/accesso` senza chiudere la sessione locale, e l'accesso rimanda indietro chi risulta ancora dentro. Con una sessione scaduta davvero si finisce invece sulla Home da visitatore, senza spiegazione (2 su 2)

### 0.3.0-P5 · Indirizzo sporco dopo aver chiuso un dettaglio aperto da un link · Piccolo

- **Dove**: gestionale, `/agenda/<id>` aperto da un indirizzo
- **Passi**: 1. apri l'indirizzo di un appuntamento; 2. Esc
- **Atteso**: `/agenda`
- **Successo invece**: `/agenda?id=…`; lo stesso con una chiusura (`/salone?id=…`). Aprendolo con un tocco va bene
- **Prove**: `log/c-26b.txt`
- **Ripetibile**: 2 su 2. L'agenda funziona lo stesso

### 0.3.0-P6 · Piccoli errori nei testi · Piccolo

- "… con Luigi G.. Rosa non ha l'app": punto doppio (`src/components/agenda/dettaglio-appuntamento.tsx:346`), `schermate/82-annulla-senza-app.png`
- "Annullo i 11 appuntamenti": con 8 e 11 è "gli" (stesso file, riga 313)
- "1 avvisati" nel riepilogo di una chiusura (`src/components/salone/riepilogo-chiusura.tsx:234`)
- **Ripetibile**: sempre

### 0.3.0-P7 · Testo e zoom al massimo sul telefono · Piccolo

- **Dove**: telefono con zoom al 200% e testo al massimo
- **Successo**: nel menu si legge "Ag… Cli… Avv… Sal…" e ogni voce è larga 34 punti; con il testo al massimo "dicembre" va a capo a metà parola negli Orari. Tutto resta usabile
- **Prove**: `schermate/160-zoom200tel-agenda.png`, `schermate/foglio-b.png`, `log/schermate-rapporto.json` (1065 avvisi di testo tagliato, molti sono i nomi dei servizi accorciati apposta nell'agenda, e 1243 di area piccola; 0 errori)
- **Ripetibile**: sempre

### 0.3.0-P8 · Titoli ed etichette per lo screen reader · Piccolo

- Nelle pagine di Salone c'è un titolo principale vuoto; su computer anche il mese del calendario è un titolo principale
- Alcuni pulsanti hanno un'etichetta diversa dal testo che si vede (axe: label-content-name-mismatch)
- Parti della pagina sono fuori dalle aree principali (axe: region), anche nelle pagine del cliente
- **Prove**: `log/c-30axe.txt`, `log/c-06.txt`, `log/c-36.txt`. **Ripetibile**: sempre

### 0.3.0-P9 · Controlli di sviluppo sporcati dalla cartella di prova · Piccolo (solo sviluppo)

- `npm run lint` controlla anche gli script in `prove-locali/` (manca fra gli esclusi di `eslint.config.js:22-31`)
- Cambiando versione, i vecchi tipi in `.expo/types` fanno fallire il controllo dei tipi
- **Prove**: su una copia pulita del tag lint, tipi e formato sono verdi

### Idee

- **0.3.0-P10**: nell'Informativa il limite giornaliero parla di prenotazioni e spostamenti, ma conta anche le disdette (5 prenotazioni e 5 disdette fanno 10). Da correggere nel testo definitivo
- **0.3.0-P11**: `initialRouteName` in `src/app/(cliente)/profilo/_layout.tsx:32` è deprecato: gli altri layout usano già `anchor`
- **0.3.0-P12**: il `package.json` del postino dice ancora 0.2.0

### Problemi della 0.2.0 ricontrollati

| Problema                                  | Ora                                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| P1 Conferma, Sposta, Disdici senza rete   | Risolto per Conferma e Disdici: messaggio in circa 0,1 s e niente parte da solo. Sposta senza rete non ripetuto |
| P2 Indicazioni                            | Risolto: apre l'indirizzo giusto                                                                                |
| P3 Home ricaricata senza rete             | Come descritto nella guida, per scelta                                                                          |
| P4 Barra che copriva tutto allo zoom 200% | Risolto: prenotazione completata                                                                                |
| P6 Pagina che non esiste                  | Risolto: testo in italiano                                                                                      |
| P7 Freccia indietro piccola               | Risolto: 44×44                                                                                                  |
| P8 Errori 400 dopo uno spostamento        | Risolto                                                                                                         |
| P9 Titoli e nomi                          | In parte: ogni pagina provata ha il suo titolo, restano P3 e P8 di questo report                                |
| P10 Indirizzo con % rotto                 | Non verificabile: risponde il server di prova, non quello vero                                                  |
| P11 Indirizzo dopo "Non lo trovo"         | Risolto                                                                                                         |
| P12 Errori 500 con `npm run web`          | Non si ripresentano                                                                                             |
| P15 Giorni mancanti con "Chiunque"        | Risolto nei giorni guardati sul sito (fino al 13 gennaio)                                                       |
| P16, P17, P18                             | Serve il telefono                                                                                               |

## Controlli automatici (fase B)

| Comando                | Esito | Durata | Note                                                                                                                                        |
| ---------------------- | ----- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `db:reset`             | ✅    | 74 s   | prima è stata salvata una copia del database                                                                                                |
| `db:test`              | ✅    | 349 s  | 2120 test                                                                                                                                   |
| `db:controlli`         | ✅    | 2 s    |                                                                                                                                             |
| `db:stress`            | ✅    | 794 s  | 177 controlli, nessuno stallo                                                                                                               |
| `postino:verify`       | ✅    | 39 s   | 85 test                                                                                                                                     |
| `postino:integrazione` | ✅    | 8 s    | 18 su 19, uno saltato su Windows                                                                                                            |
| `format:check`         | ✅    | 17 s   | sulla copia pulita; nella cartella rosso per le fini riga di Windows                                                                        |
| `lint`                 | ✅    | 42 s   | sulla copia pulita; nella cartella rosso, P9                                                                                                |
| `typecheck`            | ✅    | 22 s   | sulla copia pulita; nella cartella rosso, P9                                                                                                |
| `test`                 | ❌    | 260 s  | un solo test rosso, P1. Durata gonfiata: il giro contava anche la copia pulita. Il test del logo era rosso per le fini riga e poi è passato |
| `build`                | ✅    | 135 s  | 22 MB                                                                                                                                       |
| `schermate`            | ✅    | 2341 s | 2582 schermate, 0 errori. Lento perché girava insieme alle prove nel browser                                                                |

`npm run verify` non è stato lanciato come comando unico: le sue parti sono state lanciate una per una.

## Prove dell'app (fase C)

### Entrare e menu

| #   | Prova                               | Esito | Note                                               |
| --- | ----------------------------------- | ----- | -------------------------------------------------- |
| 1   | Il proprietario entra               | ✅    | agenda di oggi, quattro voci                       |
| 2   | Cliente e visitatore sul gestionale | ✅    | 9 indirizzi, sempre alla Home, nessun dato chiesto |
| 3   | Finestra larga                      | ✅    | menu a sinistra e calendario                       |
| 4   | Clienti e Avvisi                    | ✅    | "Arriva con la prossima versione"                  |

### Agenda

| #   | Prova               | Esito | Note                                                                                           |
| --- | ------------------- | ----- | ---------------------------------------------------------------------------------------------- |
| 1   | Giorno              | ✅    | "libero alle…" e pause visti nelle schermate con dati finti, perché di sera il salone è chiuso |
| 2   | Scorrimento di lato | ✅    | circa 0,4 s                                                                                    |
| 3   | Settimana           | ✅    |                                                                                                |
| 4   | Elenco e Annullati  | ✅    | dicono il motivo                                                                               |
| 5   | Tempo reale         | ✅    | nuovo dopo 0,5 s, disdetta dopo 1,5 s                                                          |
| 6   | Linea dell'ora      | ✅    |                                                                                                |
| 7   | Rete spenta         | ✅    | pulsanti spenti, niente parte dopo                                                             |

### Nuovo appuntamento e Sposta

| #   | Prova                                          | Esito | Note                                                |
| --- | ---------------------------------------------- | ----- | --------------------------------------------------- |
| 1   | Spazio vuoto                                   | ✅    |                                                     |
| 2   | Ricerca con due lettere                        | ✅    | solo ultime tre cifre                               |
| 3   | Nome nuovo                                     | ✅    | doppio tocco: un solo appuntamento                  |
| 4   | Telefono già presente                          | ✅    |                                                     |
| 5   | Orari tratteggiati                             | ✅    | nascosti al cliente                                 |
| 6   | Un'altra ora                                   | ✅    | 19.35, 1935 e 19,35 capiti; 19:33 e 25:00 rifiutati |
| 7   | Fuori orario                                   | ✅    |                                                     |
| 8   | Stessa persona, stessa ora                     | ✅    |                                                     |
| 9   | Sposta                                         | ✅    |                                                     |
| 10  | Disdetto mentre lo sposto                      | ✅    |                                                     |
| 11  | Aggiunta: due modifiche insieme                | ✅    | ne passa una                                        |
| 12  | Aggiunta: script nel nome, indirizzi manomessi | ✅    |                                                     |
| 13  | Aggiunta: indietro mentre salva                | ✅    | chiede conferma, un solo appuntamento               |

### Dettaglio

| #   | Prova                         | Esito | Note                                     |
| --- | ----------------------------- | ----- | ---------------------------------------- |
| 1   | Apri un appuntamento          | ⚠️    | c'è tutto; P3 da tastiera, P5 da un link |
| 2   | Annulla un cliente dell'app   | ✅    |                                          |
| 3   | Annulla chi non ha l'app      | ⚠️    | P6                                       |
| 4   | Non venuto, Era venuto        | ✅    |                                          |
| 5   | Telefono nascosto al barbiere | ✅    | provato dall'API                         |

### Appuntamenti fissi

| #   | Prova                                           | Esito | Note                |
| --- | ----------------------------------------------- | ----- | ------------------- |
| 1   | Ogni 2 settimane                                | ✅    |                     |
| 2   | Salva                                           | ✅    | un solo messaggio   |
| 3   | Solo questo, Questo e i successivi              | ✅    |                     |
| 4   | Ferma                                           | ⚠️    | funziona; testo, P6 |
| 5   | Aggiunta: cambio dell'ora legale, oltre 12 mesi | ✅    |                     |

### Chiusure e assenze

| #   | Prova                | Esito | Note                   |
| --- | -------------------- | ----- | ---------------------- |
| 1   | Anteprima            | ✅    | il motivo non si legge |
| 2   | Chiudi e riepilogo   | ⚠️    | funziona; testo, P6    |
| 3   | Il cliente riprenota | ✅    |                        |
| 4   | Solo alcune ore      | ✅    |                        |
| 5   | Festività            | ✅    |                        |
| 6   | Riapri               | ✅    |                        |

### Il resto di Salone

| #   | Prova                         | Esito | Note                                     |
| --- | ----------------------------- | ----- | ---------------------------------------- |
| 1   | Prezzo e ordine               | ✅    |                                          |
| 2   | 45 minuti per un barbiere     | ✅    |                                          |
| 3   | Foto del barbiere             | ✅    |                                          |
| 4   | Disattiva un barbiere         | ✅    |                                          |
| 5   | Togli un pomeriggio, Tieni    | ✅    |                                          |
| 6   | Periodo Natale                | ✅    |                                          |
| 7   | Regole e Contatti             | ✅    |                                          |
| 8   | Aggiungi il barbiere          | ✅    |                                          |
| 9   | Togli l'accesso ad app aperta | ✅    | torna al cliente da solo entro un minuto |
| 10  | Avvisi su Telegram            | ✅    | dice che non sono attivi                 |

### Schermi e testo grande

| #   | Prova                                      | Esito | Note                      |
| --- | ------------------------------------------ | ----- | ------------------------- |
| 1   | Telefono piccolo, girato, tablet, computer | ✅    | niente esce dallo schermo |
| 2   | Testo al massimo e zoom 200%               | ⚠️    | P7                        |
| 3   | Screen reader sul telefono                 | ⏭️    | serve il telefono         |

### Cliente

| #   | Prova                                                           | Esito | Note                                                             |
| --- | --------------------------------------------------------------- | ----- | ---------------------------------------------------------------- |
| 1   | Prenota, sposta, disdici                                        | ✅    | doppio tocco: un solo invio                                      |
| 2   | Servizio appena aggiunto                                        | ✅    |                                                                  |
| 3   | Giorno chiuso                                                   | ✅    | non compare                                                      |
| 4   | Scarica i miei dati                                             | ✅    | anche fissi, modifiche e accessi dello staff; nessun dato altrui |
| 5   | Informativa                                                     | ✅    | testo ancora provvisorio; P10                                    |
| 6   | Registrazione, password dimenticata, notifiche, elimina account | ✅    |                                                                  |
| 7   | Home senza rete                                                 | ❌    | P2                                                               |
| 8   | Sessione scaduta                                                | ⚠️    | P4                                                               |

### Sicurezza e casi strani

| #   | Prova                             | Esito | Note                                                               |
| --- | --------------------------------- | ----- | ------------------------------------------------------------------ |
| 1   | Permessi dall'API                 | ✅    | visitatore, cliente e barbiere non leggono né cambiano dati altrui |
| 2   | Foto                              | ✅    | solo il proprietario le cambia                                     |
| 3   | Limite giornaliero                | ✅    | si ferma a 10 fra prenotazioni e disdette                          |
| 4   | Rete lenta                        | ✅    | sagome grigie, un solo invio                                       |
| 5   | Server spento e riacceso          | ✅    | "Riprova" prenota una volta                                        |
| 6   | Fusi di New York e Tokyo          | ✅    | sempre l'ora del salone, anche nel calendario                      |
| 7   | Solo tastiera                     | ⚠️    | P3                                                                 |
| 8   | Console                           | ✅    | pulita: solo le risposte attese ai casi sbagliati                  |
| 9   | Giri principali con `npm run web` | ✅    |                                                                    |

## Velocità

| Schermata o azione                                        | Tempo sul computer | Sensazione sul telefono (Matteo) |
| --------------------------------------------------------- | ------------------ | -------------------------------- |
| Home, Prenota, Appuntamenti, Profilo                      | circa 0,4 s        | da provare                       |
| Agenda e pagine di Salone                                 | circa 0,9 s        | da provare                       |
| Menu Salone                                               | 0,4 s              | da provare                       |
| Cambio giorno in agenda                                   | 0,05 s             | da provare                       |
| Con processore 6 volte più lento: Home / Prenota / Agenda | 3,5 / 3,3 / 4,5 s  |                                  |
| Con processore 6 volte più lento: cambio giorno           | 0,15 s             |                                  |

Nessuna richiesta doppia e nessuna verso siti esterni nelle 16 pagine del gestionale misurate. Il processore rallentato è una simulazione: non sostituisce un telefono economico.

## Prove a mano (fase D)

Da fare con Matteo, con Expo Go sul telefono:

| #   | Prova                                                                                            | Risposta di Matteo           | Esito                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Agenda: tocca un appuntamento, poi Sposta. Il pannello scende e si apre la pagina, senza blocchi | video del 24/12, 01:22       | ✅ il pannello scende, poi si apre la pagina; spostato al 25/12 alle 8:45 e l'agenda va sul giorno nuovo. Visti P14 e P15 |
| 2   | Nuovo appuntamento, "Un'altra ora": il campo resta visibile sopra la tastiera; prova 19,35       |                              | da fare                                                                                                                   |
| 3   | Titoli e testi: caratteri del marchio, niente parole tagliate                                    | "molti titoli sono tagliati" | ❌ P13                                                                                                                    |
| 4   | Agenda piena: scorri e cambia giorno, meglio anche su un Android economico. Va a scatti?         |                              | da fare                                                                                                                   |
| 5   | Barbieri: foto con la fotocamera. Chiede il permesso solo al tocco, poi il ritaglio              |                              | da fare                                                                                                                   |
| 6   | Screen reader acceso: l'agenda si apre sull'elenco                                               |                              | da fare                                                                                                                   |
| 7   | Senza rete (modalità aereo): prova Sposta e Disdici                                              |                              | da fare                                                                                                                   |
| 8   | Prenota: gli orari sono su tre colonne?                                                          |                              | da fare                                                                                                                   |
| 9   | Di giorno, a salone aperto: sotto i nomi c'è "libero alle…" e la linea dell'ora è giusta         |                              | da fare                                                                                                                   |
| 10  | Impressioni: cosa è scomodo, lento o poco chiaro per Luigi e i barbieri?                         |                              | da fare                                                                                                                   |

## Non provato e perché

- Notifiche vere, email delle notifiche, disdetta nel calendario e Telegram: serve il server. È stato controllato solo che i messaggi giusti finiscano in coda.
- Rotazione e iPad: serve l'app installata.
- Safari e Firefox: usato solo Chromium.

## Per la prossima sessione

- Aggiungere al copione: cancellare `.expo/types` quando si cambia versione e lanciare i controlli su una copia pulita.
- Lanciare `schermate` da solo: insieme al resto il browser di prova è andato in crash tre volte (non per colpa dell'app).
- Gli script stanno in `prove-locali/0.3.0/script/`; alcuni usano date fisse e vogliono un database appena azzerato.
