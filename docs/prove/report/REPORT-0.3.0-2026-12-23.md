# Report di prova · versione 0.3.0 · 23/12/2026

> Stato: parte automatica completa (fasi A, B, C). Prove a mano con Matteo (fase D) il 24 e 25/12, su iPhone con Expo Go. Correzioni nella versione 0.3.1. Resta da rivedere con il dito, sul telefono, il trascinamento dei barbieri (P29): passa alla prova della 0.4.0.

## In breve

La versione è quasi pronta: nel sito e nel gestionale funziona tutto quello che la guida chiede e si può provare al computer, tranne un avviso sulla Home. Nessun problema bloccante; 2 gravi, trovati sull'iPhone; 9 medi, 18 piccoli, 3 idee. Le prove sul telefono vero sono iniziate. Numero di prove (tabelle della fase C): ✅ 61 · ❌ 1 · ⚠️ 7 · ⏭️ 1.

I più importanti (i primi due sono gravi, gli altri medi):

- **P26**: su iPhone, appena entra Luigi, l'agenda può restare vuota finché non si cambia scheda. Corretto e rivisto sull'iPhone.
- **P19**: su iPhone la tastiera copre il campo "Un'altra ora". Corretto e rivisto sull'iPhone il 25/12.
- **P13**: su iPhone tutti i titoli grandi avevano la prima riga tagliata in alto. Corretto e rivisto sull'iPhone (commit 4d60fb4).
- **P14**: su iPhone le zone chiuse dell'agenda erano un blocco nero. Corretto e rivisto sull'iPhone (commit 4d60fb4).
- **P18**: in agenda, passando a oggi o cambiando vista, la pagina salta in basso e nasconde titolo e giorni.
- **P20**: su iPhone il testo che si scrive nei campi sta più in basso del centro.
- **P21**: senza rete, spostando un appuntamento, l'avviso arriva dopo circa 40 secondi.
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

### Stato delle correzioni (alla chiusura della 0.3.1)

| Problemi                                                                                         | Dove                                                                             | Stato                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P13, P14, P16                                                                                    | main, PR 199                                                                     | corretti; P13 e P14 rivisti sull'iPhone                                                                                                                                                                                                                                                               |
| P15, P17, P18, P20                                                                               | main, PR 220                                                                     | rivisti sull'iPhone nel video delle 23:50 (b6464bf): a posto. P20: il testo ora è al centro, resta circa 1 punto sotto l'icona                                                                                                                                                                        |
| P19, P26, P28, P30                                                                               | main, PR 227 (90d7ec6)                                                           | rivisti sull'iPhone il 25/12, 17:35: a posto. P26: agenda presente in 3 accessi su 3, anche con "Vuoi salvare la password?". P19: il campo sale prima di scrivere                                                                                                                                     |
| P27                                                                                              | main, PR 227                                                                     | sull'iPhone il cursore tocca ancora di poco la P del segnaposto e l'ultima cifra; Matteo dice che va bene                                                                                                                                                                                             |
| P29                                                                                              | main, PR 229 (25262e4)                                                           | nel browser il 25/12, con la notifica ritardata di 20 ms e senza: l'ordine vecchio non ricompare mai, 0 su 24, tra barbieri e servizi. Con un errore del server torna l'ordine di prima con l'avviso. **Non verificato sul telefono**: il trascinamento con il dito, rimandato alla prova della 0.4.0 |
| P32                                                                                              | main, PR 229 (25262e4)                                                           | nel browser il 25/12: con Luigi ultimo la sua pillola è in vista all'apertura, a 320 e a 440                                                                                                                                                                                                          |
| P31                                                                                              | main, PR 227 (90d7ec6)                                                           | corretto, riprovato nel browser il 25/12: nessun errore in console. Con il ruolo lento "Accedi" resta in caricamento fino a 5 s; a 3 s la Home non si vede più, a 6 s si vede per circa 1 s                                                                                                           |
| P21, P24, P25                                                                                    | main, PR 222 (25828fc)                                                           | nel browser: avviso senza rete a 15,4 s (prima 40), nessun 400 in 8 giri, orari fermi in Sposta. Residui minori lasciati così: un 400 raro, invisibile, se si perde la risposta; circa 0,3 s di fondo scuro all'accesso di Luigi                                                                      |
| Fila dei giorni che resta sul mese di prima, solo aprendo "Nuovo appuntamento" dal suo indirizzo | main, PR 222 (25828fc)                                                           | corretto, da riprovare                                                                                                                                                                                                                                                                                |
| P22                                                                                              | main, PR 223 (3d6b9f8); freccia indietro in main, PR 224, e rifiniture in PR 225 | corretto; nella prossima versione sull'iPhone provare il gesto dal bordo per tornare indietro in Profilo, Notifiche e in Salone, Servizi e prezzi; da vedere sull'iPhone: tocco sulla maniglia ("Sposta su", "Sposta giù") e pulsanti "Fotocamera" e "Galleria"                                       |
| P23                                                                                              | docs/decisioni-aperte.md, T3-29                                                  | deciso da Matteo il 24/12: restano così, si vedono più ore insieme; chi ha difficoltà usa la vista Elenco                                                                                                                                                                                             |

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

- **Riprova** (24/12, 20:35, iPhone 17 Pro Max, commit 4d60fb4): **risolto** nel gestionale (Agenda, Salone, Avvisi, dettaglio, Sposta, Giorno e ora, numeri dei giorni). Alle 20:40 **risolto** anche nella Home da visitatore e nel benvenuto ("Prenota in tre tocchi."). Alle 20:46 a posto anche "Rieccoti.", quindi P13 è chiuso su tutte le schermate segnalate. `immagini-iphone-0.3.0/correzioni-riviste.png`

### 0.3.0-P19 · Su iPhone la tastiera copre "Un'altra ora" · Grave

- **Dove**: Sposta, pannello "Giorno e ora" (lo stesso di Nuovo appuntamento), iPhone 17 Pro Max, commit 4d60fb4
- **Passi**: 1. apri "Giorno e ora"; 2. tocca il campo "Un'altra ora"
- **Atteso** (guida, sezione 5): il campo resta visibile sopra la tastiera
- **Successo invece**: la tastiera copre il campo, il suo messaggio e "Usa quest'ora"; il pannello non si alza. Matteo: "non si vede dove scrivi"
- **Prove**: `immagini-iphone-0.3.0/tastiera-copre-campo.png`
- **Ripetibile**: 3 aperture della tastiera su 3 nel video
- **Causa probabile** (letta nel codice, non provata): `src/components/pannello/index.tsx` non tiene conto della tastiera: è un `Modal` ancorato in basso con uno `ScrollView` normale, che inoltre scorre solo se il contenuto è più alto del pannello. Le schermate con `SchermataModulo` invece la seguono
- **Perché le prove automatiche non l'hanno visto**: nel browser non c'è la tastiera del telefono
- **Da controllare**: tutti i pannelli con un campo da scrivere, su iPhone e Android, anche con il testo grande

**Riprova del 24/12, 23:50 (b6464bf): corretto solo in parte.** All'apertura della tastiera il campo resta coperto, se ne vede solo il bordo in alto (2:05,7-2:07,3 e di nuovo 2:11,2-2:12,8). Sale al posto giusto solo quando si scrive il primo carattere; da lì si vedono campo, aiuto e "Usa quest'ora". Ipotesi, non provata: in `src/components/pannello/index.tsx` lo scorrimento è acceso solo da `scorre`, che diventa vero dopo che il contenuto si è allungato, quando lo scorrimento chiesto dall'apertura della tastiera è già passato. Immagine: `immagini-iphone-0.3.0/agenda-vuota-e-campo-coperto.png` (al centro e a destra).

### 0.3.0-P14 · Su iPhone il tratteggio dell'agenda non si vede · Medio

- **Dove**: iPhone 17 Pro Max, Expo Go, Agenda, vista Giorno, prima dell'apertura (8:00-8:30)
- **Passi**: 1. entra come proprietario; 2. guarda la griglia sopra le 8:30
- **Atteso** (guida): pause e zone chiuse tratteggiate
- **Successo invece**: un blocco nero pieno. Schiarendo il fotogramma si vedono solo puntini a distanza regolare al posto delle righe oblique
- **Prove**: `immagini-iphone-0.3.0/agenda-zona-chiusa-nera.png` e `agenda-zona-chiusa-schiarita.png`
- **Ripetibile**: in tutti i fotogrammi guardati, il 24 e il 25 dicembre
- **Causa probabile** (non verificata): `src/components/agenda/zona.tsx`, il `Pattern` di react-native-svg con `patternTransform="rotate(45)"` su iOS disegna solo un punto per riquadro. Da controllare anche su Android e con le altre zone (pausa, assenza)

- **Riprova** (24/12, 20:35, iPhone 17 Pro Max, commit 4d60fb4): **risolto** prima dell'apertura e dopo la chiusura: righe oblique visibili. Pausa e assenza non aperte nel video

### 0.3.0-P15 · Cambiando giorno, il pannello "Giorno e ora" salta · Piccolo

- **Dove**: iPhone 17 Pro Max, Sposta, pannello "Giorno e ora" (lo stesso di Nuovo appuntamento)
- **Passi**: 1. apri "Giorno e ora"; 2. tocca un altro giorno
- **Atteso**: il pannello resta fermo e al posto degli orari ci sono le sagome grigie
- **Successo invece**: per circa un quarto di secondo gli orari spariscono, il pannello si accorcia e poi torna alto
- **Prove**: `immagini-iphone-0.3.0/giorno-e-ora-salto.png` (prima, durante, dopo)
- **Ripetibile**: visto una volta, l'unico cambio di giorno del video. Da fuori casa l'attesa è più lunga
- **Causa probabile** (non verificata): `src/components/agenda/scelte-nuovo.tsx`, durante l'attesa le sagome non si vedono ancora e occupano meno spazio degli orari

- **Riprova** (24/12, 20:35, iPhone 17 Pro Max, commit 4d60fb4): **risolto in parte** (video delle 20:38): durante l'attesa compaiono le tessere grigie e il pannello non si accorcia. Passando da un giorno pieno a uno senza orari (31→28, 26→27) si accorcia di colpo all'arrivo della risposta e il calendario si sposta sotto il dito. Proposta: altezza fissa per il pannello

### 0.3.0-P16 · Il numero di appuntamenti cambia tra Giorno ed Elenco · Piccolo

- **Dove**: Agenda sul telefono, commit 4d60fb4
- **Passi**: 1. scegli Luigi G. e mercoledì 30 dicembre; 2. passa da Elenco a Giorno
- **Atteso**: lo stesso numero, quello del barbiere scelto
- **Successo invece**: Elenco dice "4 appuntamenti", Giorno dice "33 appuntamenti" (tutto il salone), con lo stesso barbiere scelto e gli stessi quattro in vista
- **Prove**: `immagini-iphone-0.3.0/correzioni-riviste.png`, prime due schermate
- **Ripetibile**: anche il 24 dicembre (8 e 33)
- **Causa probabile** (non verificata): il numero passato a `src/components/agenda/testata-agenda.tsx:87`

### 0.3.0-P17 · Trascinare la fila dei giorni non cambia settimana · Piccolo

- **Dove**: Agenda, fila LUN-DOM, iPhone 17 Pro Max, commit 4d60fb4
- **Passi**: trascina di lato la fila dei giorni
- **Successo**: la fila segue il dito e torna indietro; per cambiare settimana Matteo ha usato la freccia
- **Proposta**: trascinandola si passa alla settimana prima o dopo (`StrisciaSettimana` in `src/components/agenda/testata-agenda.tsx`)
- **Ripetibile**: 3 su 3 nel video delle 20:35
- **Richiesta di Matteo** (24/12, 20:53): la fila dell'agenda deve scorrere con il dito come le date di Prenota, non solo con le frecce

### 0.3.0-P18 · In agenda la pagina salta in basso cambiando giorno o vista · Medio

- **Dove**: Agenda sul telefono, iPhone 17 Pro Max, commit 4d60fb4. Segnalato da Matteo: "non ritorna sopra dove dovrebbe risalire, non c'è una gestione fluida del cambio schermate, del cambio di lunghezza"
- **Passi**: 1. di sera, apri Elenco su mercoledì 23 (vuoto); 2. passa a oggi. Oppure: da Elenco di oggi passa a Giorno
- **Atteso**: una vista o un giorno nuovo parte dall'alto, con titolo, giorni e filtri in vista
- **Successo invece**: di colpo la pagina è in fondo all'elenco, senza titolo né giorni; nella vista Giorno salta all'ora attuale, sempre senza animazione
- **Prove**: `immagini-iphone-0.3.0/elenco-salta-in-fondo.png`, fotogrammi a 19 e 10 secondi del video
- **Ripetibile**: sempre. Misurato anche nel browser a vista telefono: Elenco da domenica 27 a oggi, da 0 a 1126 punti; oggi da Giorno a Elenco, da 0 a 1186; Elenco dal 29 al 30, resta a 700. Script `66-posizione.js`
- **Causa probabile** (letta nel codice, coerente con le misure): `useScorriAdesso` in `src/app/(gestionale)/agenda/index.tsx` scorre fino a un'ora prima di adesso. In Giorno è voluto (`docs/guida/gestionale.md`), ma `inizioOggi` non esclude l'elenco: lì applica le misure della griglia a una lista e finisce in fondo. Inoltre la pagina usa un solo `ScrollView` per tutte le viste e niente la riporta in alto quando cambiano giorno, filtro o vista
- **Proposta**: Elenco sempre dall'alto; cambio di giorno, filtro o vista dall'alto; in Giorno, oggi, scorrimento morbido all'ora attuale. Controllare le altre schermate che cambiano contenuto nella stessa pagina

### 0.3.0-P20 · Su iPhone il testo nei campi sta più in basso del centro · Medio

- **Dove**: ogni campo che usa `Campo` (email, nome del barbiere e gli altri). Segnalato da Matteo il 24/12
- **Cosa succede**: il testo scritto sta circa 4 punti sotto il centro del campo e sotto l'icona a sinistra
- **Cosa dovrebbe succedere**: testo, cursore e icona sulla stessa linea, al centro
- **Causa probabile, letta nel codice e non provata**: `src/components/campo/index.tsx` dà al `TextInput` lo stile `corpo` con la sua interlinea; su iOS l'interlinea in un campo a riga singola sposta il testo in basso. Sul sito non si vede, quindi le prove automatiche non lo trovano. Da guardare anche `campo-codice` e `regolatore`
- **Immagine**: `immagini-iphone-0.3.0/testo-basso-nei-campi.png`

### 0.3.0-P21 · Senza rete l'avviso arriva dopo circa 40 secondi · Medio

- **Passi**: 1. Sposta un appuntamento; 2. scegli l'ora; 3. modalità aereo; 4. tocca Sposta
- **Cosa succede**: il pulsante gira da 1:19 a 2:00 del video, circa 40 secondi, poi "Connessione assente o lenta". Nulla viene salvato e "Riprova" funziona
- **Cosa dovrebbe succedere**: l'avviso in pochi secondi; mai oltre i 20 secondi del tempo massimo
- **Causa probabile, letta nel codice e non provata**: due attese da 20 secondi in fila. Scaduta la prima richiesta, `spostamentoRegistrato` (`src/lib/appuntamenti/index.ts:239`) rilegge per capire se lo spostamento è passato e aspetta altri 20 secondi. Lo stesso schema è in `src/lib/prenotazione/index.ts:228` per la prenotazione. Da verificare se pesa anche Tailscale acceso, che può lasciare appese le richieste
- **Proposta**: tempo breve per la rilettura di verifica e un limite unico per tutta l'operazione; dopo qualche secondo una scritta che spiega l'attesa. Il controllo contro i doppioni va tenuto
- **Immagine**: `immagini-iphone-0.3.0/senza-rete-attesa-40s.png`

### 0.3.0-P22 · Piccole incoerenze grafiche viste sull'iPhone · Piccolo

- Modulo del barbiere: "Scatta una foto" e "Scegli dalla galleria" sono affiancati ma alti diversi, perché il secondo va su due righe (`src/components/salone/modulo-barbiere.tsx`). `pulsanti-foto-altezze.png`
- Barbieri: la maniglia per spostare sta più in basso della freccia accanto (`alignSelf: 'flex-end'` in `src/components/elenco-riordinabile/index.tsx`). `maniglia-fuori-asse.png`
- Profilo del cliente: Indirizzo e Telefono hanno l'icona, WhatsApp e Instagram no, quindi i testi non sono allineati (`SaloneNelProfilo`)
- Testata: "Accedi" e "I tuoi appuntamenti" hanno la freccia a due altezze diverse; nel gestionale il ritorno è una pillola con il nome, nell'app del cliente solo una freccia

- Prezzi scritti in tre modi: "22€", "22,00 €" e "22 €" (`prezzoBreve`, `prezzoEsteso`, `testoPrezzoServizio`)
- Profilo: il titolo "Notifiche" è più grande di "I tuoi dati"; gli elenchi sono in un riquadro in Salone ma non nel Profilo
- Pulsanti "Aggiungi": uno ha il "+", gli altri no; "Aggiungi una persona" ha uno stile diverso
- Misure di 34 schermate sul computer di prova: `log/coerenza.json`, script `68-coerenza.js`

### 0.3.0-P23 · In agenda gli appuntamenti da 20 minuti sono difficili da toccare · Medio (accessibilità)

- **Cosa succede**: sono alti 22 punti; DESIGN.md chiede aree toccabili di 44
- **Da valutare**: allargare l'area che risponde al tocco senza coprire gli appuntamenti vicini, oppure una scala oraria più alta

### 0.3.0-P24 · Richieste inutili dopo Sposta e all'uscita · Piccolo

- **Cosa succede**: dopo uno spostamento riuscito partono tre letture che rispondono 400; all'uscita dall'account tre che rispondono 401. Chi usa l'app non vede errori

### 0.3.0-P25 · Quattro scatti brevi tra una schermata e l'altra · Piccolo

Video di Matteo del 24/12, 20:46, commit 4d60fb4, rivisto a sei fotogrammi al secondo.

- **Sposta dalla Home** (circa 0:55, il primo da correggere): durante il caricamento c'è un riquadro vuoto che poi sparisce; giorni e orari salgono e si può toccare l'orario sbagliato. Causa probabile: lo skeleton del primo posto in `src/components/prenotazione/passo-orario.tsx`, mostrato anche quando quel riquadro non ci sarà
- **Accesso di Luigi** (circa 2:41): schermo vuoto per circa mezzo secondo e tastiera che ricompare un attimo prima dell'agenda
- **Prenota dopo una prenotazione**: per un attimo si rivede la vecchia conferma color oro
- **Uscita dall'account** (circa 2:28): un lampo delle sagome del Profilo prima della Home

### 0.3.0-P26 · Appena entra Luigi l'agenda può restare vuota · Grave

- **Dove**: iPhone, commit b6464bf, video del 24/12 delle 23:50, da 0:27 a 0:31. Visto una volta; la causa non è nota
- **Cosa succede**: dopo "Accedi" compare solo la barra in basso. Mancano titolo, sagome di caricamento e pulsante "+". Lo schermo resta così circa 4 secondi, anche 2 secondi dopo la chiusura di "Vuoi salvare la password?", finché Matteo non tocca Clienti. Tornando su Agenda c'è tutto
- **Cosa dovrebbe succedere**: subito le sagome, poi l'agenda, senza toccare niente
- **Da verificare**: se senza toccare nulla l'agenda compare da sola; se dipende dalla finestra di iOS che si apre proprio durante il passaggio. Le sagome dovrebbero esserci anche con i dati in arrivo, quindi sembra la schermata a non essere disegnata, non una lettura lenta. Nel video delle 20:46 il vuoto durava circa mezzo secondo (P25)
- **Immagine**: `immagini-iphone-0.3.0/agenda-vuota-e-campo-coperto.png` (a sinistra)

### 0.3.0-P27 · Nei campi il cursore tocca le lettere · Piccolo

- **Dove**: iPhone, email e "Un'altra ora"
- **Cosa succede**: il cursore dorato copre il bordo della P in "Per esempio 18:45" e tocca l'ultimo carattere scritto; è alto circa 22 punti, molto più delle lettere
- **Cosa dovrebbe succedere**: cursore staccato dal testo e proporzionato, per quanto iOS lo permette
- **Immagine**: `immagini-iphone-0.3.0/cursore-sulla-lettera.png`

### 0.3.0-P28 · Fila dei giorni: la scelta si muove in due tempi · Piccolo

- **Dove**: iPhone, agenda, 0:46-0:51
- **Cosa succede**: al tocco il riquadro bianco salta di colpo sul giorno nuovo, poi tutta la fila scorre per riportarlo al centro. Toccando un giorno dopo l'altro il riquadro sembra saltare avanti e indietro. Il giorno scelto è sempre giusto
- **Da valutare**: non muovere la fila se il giorno toccato è già bene in vista, oppure un solo movimento
- **Nota**: Matteo parla di "selettore leggermente buggato" senza dire quale; potrebbe intendere P27, P28 o P29

### 0.3.0-P29 · Lasciando un barbiere trascinato, l'elenco lampeggia nell'ordine di prima · Piccolo

- **Dove**: iPhone, Salone, Barbieri, da 2:35; i Servizi usano lo stesso elenco
- **Cosa succede**: al rilascio la scheda va al posto giusto, poi per un istante (un fotogramma su 30 al secondo, a 2:36,20 e a 2:38,47) torna l'ordine di prima e subito dopo quello nuovo. Contato in almeno 4 rilasci su 8. L'ordine salvato è giusto
- **Causa probabile, non provata**: in `src/components/elenco-riordinabile/index.tsx` gli scostamenti si azzerano in un fotogramma diverso da quello in cui arriva il nuovo ordine
- **Immagine**: `immagini-iphone-0.3.0/barbieri-scatto-al-rilascio.png` (seconda riga, ultimo riquadro)

**Riprova del 25/12, 17:35 (90d7ec6): c'è ancora.** L'ordine di prima ricompare circa 0,1 secondi dopo lo spostamento, per uno o due fotogrammi (0:33,33; 0:35,80), e succede anche con i pulsanti "Sposta su" e "Sposta giù" (1:57,73), dove non c'è trascinamento. In quel fotogramma "Sposta su" torna spento: è React a ridisegnare l'ordine vecchio, non l'animazione.

- **Causa, letta nel codice**: `src/components/salone/elenco-barbieri.tsx` tiene l'ordine nuovo in `ordine` e a richiesta finita fa `setOrdine(null)`. In quel momento `dati.barbieri` è ancora quello vecchio, perché TanStack Query avvisa i componenti poco dopo la fine di `refetchQueries`. `elenco-servizi.tsx` fa lo stesso
- **Proposta**: togliere `ordine` solo quando i dati riletti hanno lo stesso ordine (o dopo un errore)
- **Immagine**: `immagini-iphone-0.3.0/barbieri-ordine-vecchio-90d7ec6.png` (ottavo riquadro)
- **Correzione** (PR 229, 25262e4): l'ordine scelto si toglie insieme all'arrivo dei dati riletti. Nel browser 0 ritorni all'ordine vecchio su 24, anche con "Sposta su" e "Sposta giù". Con il dito, sul telefono, non è ancora stato rivisto

### 0.3.0-P30 · Cambiando mese restano gli orari del giorno scelto prima · Piccolo

- **Dove**: "Giorno e ora", 1:50, `src/components/agenda/scelte-nuovo.tsx`
- **Cosa succede**: scelto il 30 dicembre alle 9:00, si passa a gennaio: nel calendario non c'è un giorno scelto, ma sotto restano gli orari del 30 dicembre senza dire di che giorno sono
- **Cosa dovrebbe succedere**: scrivere il giorno accanto agli orari, per esempio "Liberi per Luigi G. · mercoledì 30 dicembre"

### 0.3.0-P31 · Sul sito il pannello con un campo scrive errori in console · Piccolo

- **Dove**: sito, "Giorno e ora", commit b20a960, `src/components/pannello/index.tsx:104`
- **Cosa succede**: `TextInput.State.currentlyFocusedInput` non esiste in react-native-web, quindi 5-6 errori "is not a function" per prova. Il pannello funziona lo stesso
- **Nota**: `pannello.test.tsx` simula quella funzione e non se ne accorge

### 0.3.0-P32 · In agenda il barbiere scelto può restare fuori dalla vista · Piccolo

- **Dove**: iPhone, agenda, vista Giorno, 0:22
- **Cosa succede**: con Luigi ultimo nell'ordine, si apre la sua agenda ma la sua pillola è a destra, fuori dallo schermo: nessuna pillola sembra scelta
- **Cosa dovrebbe succedere**: la fila scorre fino al barbiere scelto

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
- **Richieste di aspetto di Matteo** (24/12, dopo i video): via i sottotitoli sotto i titoli della Home da visitatore e del benvenuto, pulsante Prenota più grande e centrato, barra in basso con effetto vetro e solo icone. Se ne occupa il thread "Ridisegnare Home e barra in basso"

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

| #   | Prova                                                                                                                                   | Risposta di Matteo                                     | Esito                                                                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Agenda: tocca un appuntamento, poi Sposta. Il pannello scende e si apre la pagina, senza blocchi                                        | video del 24/12, 01:22                                 | ✅ il pannello scende, poi si apre la pagina; spostato al 25/12 alle 8:45 e l'agenda va sul giorno nuovo. Visti P14 e P15                                                                                                                                                                                                                                      |
| 2   | Nuovo appuntamento, "Un'altra ora": il campo resta visibile sopra la tastiera; prova 19,35                                              | "non si vede dove scrivi"; video del 24/12, 23:50      | ⚠️ 19,35 si scrive e si vede, ma il campo resta coperto fino al primo carattere (P19). Rivisto il 25/12: ✅ il campo sale subito. Con 9,45 l'ora non è stata scelta: a Matteo pare di aver toccato fuori, e nel video la spunta blu non si vede premuta, quindi non è un difetto. La spunta non è mai stata vista funzionare sull'iPhone; nel browser Invio va |
| 3   | Titoli e testi: caratteri del marchio, niente parole tagliate                                                                           | "molti titoli sono tagliati"; video del 24/12, 23:50   | ✅ P13 corretto, nessun titolo tagliato                                                                                                                                                                                                                                                                                                                        |
| 4   | Agenda piena: scorri e cambia giorno, meglio anche su un Android economico. Va a scatti?                                                | "sembra tutto molto, molto fluido" (iPhone 17 Pro Max) | ✅ su iPhone; ⏭️ Android economico non provato                                                                                                                                                                                                                                                                                                                 |
| 5   | Barbieri: foto con la fotocamera. Chiede il permesso solo al tocco, poi il ritaglio                                                     | video del 24/12, 20:46                                 | ✅ permesso solo al tocco, foto dalla fotocamera e dalla galleria salvate e visibili nell'elenco. In Expo Go le scritte della fotocamera sono in inglese: da ricontrollare nell'app vera                                                                                                                                                                       |
| 6   | Screen reader acceso: l'agenda si apre sull'elenco e, con la PR 225, VoiceOver legge da solo il numero di appuntamenti cambiando giorno | "non mi interessa provarlo" (24/12)                    | ⏭️ non provato sul telefono, per scelta di Matteo; restano i controlli automatici sul sito                                                                                                                                                                                                                                                                     |
| 7   | Senza rete (modalità aereo): prova Sposta e Disdici                                                                                     | video del 24/12, 20:46                                 | ⚠️ Sposta: avviso giusto e niente salvato, ma dopo 40 secondi (P21); "Riprova" con la rete tornata funziona. Disdici non provato sul telefono                                                                                                                                                                                                                  |
| 8   | Prenota: gli orari sono su tre colonne?                                                                                                 | video del 24/12, 20:46                                 | ✅ sì, in Prenota e in Sposta                                                                                                                                                                                                                                                                                                                                  |
| 9   | Di giorno, a salone aperto: sotto i nomi c'è "libero alle…" e la linea dell'ora è giusta                                                | video del 24/12, 20:35                                 | ✅ linea dell'ora giusta; "libero alle 17:45" visto il 25/12 alle 17:36, col telefono girato                                                                                                                                                                                                                                                                   |
| 10  | Impressioni: cosa è scomodo, lento o poco chiaro per Luigi e i barbieri?                                                                |                                                        | da fare                                                                                                                                                                                                                                                                                                                                                        |

## Non provato e perché

- Notifiche vere, email delle notifiche, disdetta nel calendario e Telegram: serve il server. È stato controllato solo che i messaggi giusti finiscano in coda.
- iPad: non provato. Rotazione: vista su iPhone il 25/12 (agenda in Giorno, Settimana ed Elenco, menu a sinistra), a posto.
- Safari e Firefox: usato solo Chromium.

## Per la prossima sessione

- Aggiungere al copione: cancellare `.expo/types` quando si cambia versione e lanciare i controlli su una copia pulita.
- Lanciare `schermate` da solo: insieme al resto il browser di prova è andato in crash tre volte (non per colpa dell'app).
- Gli script stanno in `prove-locali/0.3.0/script/`; alcuni usano date fisse e vogliono un database appena azzerato.

### Dal video del 24/12, 23:50 (b6464bf)

- Visto solo a fotogrammi, non in movimento.
- Vetro della barra approvato da Matteo ("vetro penso va bene"). Grigio misurato: barra 24-25, sfondo 16. Le scritte sotto la barra quasi non si leggono.
- A posto: Home con i quattro barbieri, calendario "Giorno e ora" (il giorno scelto è sempre quello toccato), trascinamento dei barbieri, "Fotocamera" e "Galleria" alti uguali.
- Non visti: tocco sulla maniglia, gesto dal bordo per tornare indietro, icone della barra sopra "Indicazioni".
