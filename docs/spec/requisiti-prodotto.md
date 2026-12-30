# Requisiti di prodotto

Cosa deve fare l'app di Galluccio Parrucchieri, per il cliente e per il salone. È la specifica generale, approvata da Matteo sulla terza versione delle anteprime (10/12/2026): le specifiche di tappa (`tappa-<n>-<argomento>.md`) ne riprendono un pezzo alla volta e non la contraddicono.

- Le schermate sono in [`../../design/riferimenti/`](../../design/riferimenti/), le regole visive in [`../../DESIGN.md`](../../DESIGN.md). I numeri tra parentesi (es. "schermata 27") sono quelli scritti sotto ogni schermata.
- Le parole sono quelle di [`../../CONTEXT.md`](../../CONTEXT.md).
- Ciò che aspetta una risposta è in [`../decisioni-aperte.md`](../decisioni-aperte.md): qui compare con la proposta che vale nel frattempo e il codice della decisione.
- Nomi, prezzi, orari e premi negli esempi sono segnaposto. I valori veri stanno nel database e si cambiano dal gestionale, senza aggiornare l'app.

## Obiettivo

Il cliente prenota un appuntamento in meno di un minuto, vede solo gli orari davvero liberi e non deve telefonare. Il salone ha un calendario ordinato al posto dell'agenda di carta, avvisa i clienti con un tocco e premia chi torna.

Un'app sola per iOS, Android e sito, con lo stesso aspetto. Il gestionale è dentro la stessa app e compare solo a chi ha un ruolo.

## Persone

| Persona           | Chi è                                                            | Cosa fa                                                                          |
| ----------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Visitatore        | Chi apre l'app senza account                                     | Guarda Home, lavori, vetrina e contatti                                          |
| Cliente           | Chi ha un account                                                | Prenota, sposta, disdice, usa la carta fedeltà, sceglie le notifiche             |
| Cliente senza app | Persona a cui il salone segna un appuntamento con nome e cognome | Niente nell'app: non riceve avvisi. Può essere collegata a un account in seguito |
| Barbiere          | Chi lavora in salone, con un proprio accesso                     | Vede tutti gli appuntamenti e li gestisce, conferma la fine giornata             |
| Proprietario      | Luigi                                                            | Tutto ciò che fa un barbiere, più le impostazioni del salone e gli avvisi        |

## Dentro e fuori dalla prima versione

Dentro: tutto ciò che è descritto in questa pagina.

Fuori, per scelta:

- Pagamenti e acconti online: si paga in salone (F1-03).
- Acquisto dei prodotti dall'app: la vetrina è solo da guardare.
- Incassi e importi nel gestionale: restano i numeri senza soldi (F1-09).
- Carta fedeltà nel Wallet di Apple e Google: tappa successiva (ST-04).
- Accesso con Facebook.
- Recensioni, chat dentro l'app, lista d'attesa: non richieste.
- Modifica degli appuntamenti dai calendari esterni: il collegamento è di sola lettura (F1-08).

## Chi può fare cosa

| Azione                                                              | Visitatore | Cliente | Barbiere | Proprietario |
| ------------------------------------------------------------------- | ---------- | ------- | -------- | ------------ |
| Vedere Home, barbieri, servizi, lavori, vetrina, contatti           | sì         | sì      | sì       | sì           |
| Prenotare, spostare, disdire per sé                                 | no         | sì      | sì       | sì           |
| Vedere i propri appuntamenti e la propria carta                     | no         | sì      | sì       | sì           |
| Vedere tutti gli appuntamenti del salone                            | no         | no      | sì       | sì           |
| Inserire, spostare, annullare appuntamenti di chiunque, anche fissi | no         | no      | sì       | sì           |
| Confermare la fine giornata                                         | no         | no      | i propri | tutti        |
| Leggere il QR del premio e aggiungere o togliere un timbro a mano   | no         | no      | sì       | sì           |
| Vedere l'elenco dei clienti e la scheda cliente                     | no         | no      | sì       | sì           |
| Cambiare servizi, prezzi, barbieri, orari, chiusure, contatti       | no         | no      | no       | sì           |
| Creare e inviare avvisi                                             | no         | no      | no       | sì           |
| Caricare foto, video e prodotti in vetrina                          | no         | no      | no       | sì           |
| Vedere i numeri del salone                                          | no         | no      | no       | sì           |
| Decidere chi può entrare nel gestionale                             | no         | no      | no       | sì           |

Deciso da Matteo: barbieri e proprietario vedono tutti gli appuntamenti (F1-07). Il resto della colonna "Barbiere" è una proposta non contestata. I permessi stanno nel database (ADR 0002): l'app li riflette, non li decide.

## Cliente

### Apertura e accesso (schermate 1 – 5)

- All'apertura il logo si anima e copre il caricamento, con le forbici che tagliano un tratteggio sotto il logo finché l'app carica; poi sale al suo posto nell'intestazione della Home (regia in `DESIGN.md`, sezione "Movimento"; decisione F1-17).
- Senza account si entra con "Dai prima un'occhiata": Home, lavori, vetrina e contatti sono visibili. Prenotare o aprire la carta porta all'accesso.
- Si entra con tre pulsanti a icona della stessa misura: Apple, Google, email. Niente Facebook.
- Registrazione con email: nome, cognome, email, password, data di nascita, e conferma con un codice a 6 cifre arrivato per email.
- La data di nascita è scritta senza la parola "facoltativo", ma la registrazione funziona anche lasciandola vuota: Apple vieta di pretendere dati non necessari al funzionamento (linea guida 5.1.1) e con Google o Apple non arriva. Se manca, l'app la chiede una volta dal profilo, spiegando che serve per gli auguri.
- Due caselle in registrazione: la prima, obbligatoria, per informativa privacy e termini; la seconda, facoltativa e non preselezionata, per ricevere auguri e sconti (F1-12).
- Recupero della password via email.
- Dopo il primo accesso una schermata spiega a cosa servono le notifiche, prima della richiesta del sistema.

### Home (schermate 6, 7)

Dall'alto: logo al centro e campanella degli avvisi; saluto con il nome; prossimo appuntamento in una card oro, se c'è, con "Aggiungi al calendario" e "Sposta"; quattro contatti rapidi a sola icona (WhatsApp, telefono, mappa, Instagram); i barbieri con foto e nome (senza specialità, decisione T1-20); "I nostri lavori" in un carosello; la vetrina; in fondo la mappa con indirizzo, indicazioni e orari.

Il menu in basso ha quattro voci: Home, Prenota, Carta, Profilo (F1-11). Gli appuntamenti si aprono dalla card in Home e dal Profilo; "I nostri lavori" e la vetrina dalla Home.

### Prenotare (schermate 10 – 13)

Tre passi: servizio; barbiere e orario; conferma.

1. **Servizio.** Elenco con durata e prezzo. Uno solo per appuntamento.
2. **Barbiere e orario.** Si sceglie un barbiere tra quelli che fanno quel servizio, oppure "Chiunque". Con un barbiere: in alto il suo primo posto libero, prenotabile con un tocco; sotto i giorni prenotabili e gli orari, divisi in mattina e pomeriggio. Con "Chiunque": l'elenco dei primi posti liberi di tutti.
3. **Conferma.** Riepilogo, "Aggiungi al calendario", promemoria di quanti timbri mancano al premio.

Regole:

- Si vedono **solo gli orari liberi**. Un orario occupato, fuori orario o in una chiusura non compare.
- Se due persone toccano lo stesso orario, vince la prima; l'altra vede un messaggio chiaro e gli orari aggiornati.
- Un cliente ha al massimo un appuntamento futuro per lo stesso servizio, e mai due appuntamenti che si sovrappongono.
- Il prezzo dell'appuntamento è quello del momento della prenotazione.
- Si prenota fino a 60 giorni avanti, con orari ogni 15 minuti (valori impostabili, BE-03).

### Appuntamenti (schermate 14 – 16)

- Elenco con i prossimi e i passati. Dai passati, "Riprenota" porta al passo 2 con lo stesso servizio e barbiere.
- Dal dettaglio: aggiungi al calendario, indicazioni, sposta, disdici.
- Il cliente sposta o disdice da solo fino a 3 ore prima (valore impostabile, F1-04). Dopo, al posto dei pulsanti compaiono "Chiama" e "Scrivi su WhatsApp".
- Spostare vuol dire scegliere un nuovo orario per lo stesso servizio: il vecchio si libera solo quando il nuovo è confermato.
- Disdire chiede conferma in un pannello ("Sì, disdici" / "No, lo tengo"). L'orario torna subito libero.

### Carta fedeltà (schermate 19, 20)

- Carta oro con logo, nome, numero e i timbri (oggi 10). Segue il dito quando la si trascina e si gira con un tocco (regia in `DESIGN.md`).
- Un timbro per ogni appuntamento svolto, assegnato alla conferma di fine giornata, mai alla prenotazione. Chi non si presenta non lo prende.
- A carta piena il cliente ha il premio: oggi 20% di sconto su un prodotto del salone (F1-05). Numero di timbri, percentuale e testo del premio sono impostabili.
- A carta piena il retro mostra un QR da far leggere in salone. Il QR cambia a ogni apertura, scade dopo 2 minuti e vale una volta sola: uno screenshot non serve.
- Usato il premio, la carta riparte da zero. Finché non è usato, i nuovi tagli non danno timbri (T4-01, scelta di Matteo), e l'app lo dice.
- Sotto la carta, lo storico dei tagli con "Riprenota".

### Lavori e vetrina (schermate 8, 9)

- "I nostri lavori": foto e video brevi dei tagli, con filtri per tipo di taglio e per barbiere. Da ogni lavoro si può prenotare.
- Vetrina: prodotti con nome, descrizione breve, prezzo e reparto. Nessun carrello: "Lo trovi in salone".

### Profilo (schermate 21, 18)

- Dati personali: nome, cognome, data di nascita, telefono.
- I tuoi appuntamenti.
- Notifiche (vedi sotto).
- Aggiungere i propri appuntamenti al calendario del telefono.
- Contatti del salone, informativa privacy e termini.
- Scaricare i propri dati, uscire, eliminare l'account. L'eliminazione cancella i dati personali; gli appuntamenti passati restano al salone senza nome.

## Gestionale

Compare al posto del menu del cliente per chi ha un ruolo, con quattro voci: Agenda, Clienti, Avvisi, Salone. Il barbiere non vede Avvisi e, in Salone, vede solo ciò che può usare.

### Agenda (schermate 22 – 26)

Una sola schermata che si adatta alla larghezza:

- **Larga** (iPad in orizzontale, computer): barra laterale con mese e barbieri, una colonna per barbiere; oppure la settimana di un barbiere.
- **Media** (telefono girato): colonne dei barbieri, senza barra laterale.
- **Compatta** (telefono in verticale): un barbiere alla volta, con il selettore in alto, oppure elenco.

Ogni appuntamento è un blocco: passato attenuato, in corso in oro, fisso con la sua icona. Una riga segna l'ora attuale. Chiusure e pause sono tratteggiate. Toccando un blocco si apre il dettaglio con: chiama, scrivi su WhatsApp, sposta, annulla, segna come non venuto.

L'agenda si aggiorna da sola quando un cliente prenota o disdice.

### Nuovo appuntamento (schermate 27, 46)

- Un solo campo "Chi viene?". Mentre si scrive compaiono i clienti che corrispondono, con telefono e numero di tagli.
- Se la persona non c'è, l'ultima riga propone di usare il nome scritto: bastano nome e cognome, il telefono è facoltativo (F1-16). È un cliente senza app: non riceve avvisi.
- Poi servizio, barbiere, giorno e ora, ed eventuale ripetizione.
- Il salone può inserire anche fuori orario. Non può sovrapporre due appuntamenti dello stesso barbiere.
- Un cliente con account riceve conferma e promemoria come se avesse prenotato da solo.
- Dalla scheda cliente, il proprietario può collegare un cliente senza app a un account (T4-04): da quel momento i suoi appuntamenti e i suoi timbri sono sulla sua carta.

### Appuntamento fisso (schermata 28)

- Ripetizione ogni 1, 2, 3 o 4 settimane, in un giorno e a un'ora, fino a una data.
- Prima di salvare si vedono le prossime date: quelle in una chiusura vengono saltate, quelle già occupate vengono segnalate e non create.
- Si modifica o si ferma tutta la serie, oppure la singola data.

### Chiusure e assenze (schermate 38, 41, 42)

- Il proprietario chiude uno o più giorni, per un barbiere (assenza) o per tutto il salone.
- Prima di confermare vede quanti appuntamenti cadono in quei giorni e sceglie: **annulla e avvisa** (predefinito) oppure **proponi un altro barbiere** (F1-13). Vede l'anteprima del messaggio.
- I clienti con account ricevono l'avviso per notifica ed email, con il pulsante per riprenotare. Questo avviso arriva sempre: riguarda il loro appuntamento.
- Dopo l'invio resta un riepilogo: chi è stato avvisato, chi ha già riprenotato, chi è da chiamare (clienti senza app o che non hanno riprenotato), con il pulsante per telefonare.
- Una chiusura si può riaprire: gli orari tornano prenotabili, gli appuntamenti annullati non tornano da soli.

### Conferma di fine giornata (schermata 29)

- A fine giornata gli appuntamenti del giorno sono già segnati come svolti: si toglie chi non è venuto e si conferma. La conferma assegna i timbri.
- Il promemoria arriva al proprietario, per notifica ed email. Ogni barbiere può confermare i propri appuntamenti; il proprietario quelli di tutti (F1-14).
- Si può confermare anche nei giorni seguenti: un avviso in alto dice quali giorni sono rimasti da confermare. Limite proposto: 7 giorni, impostabile. Oltre il limite gli appuntamenti restano "da confermare" e non danno timbri finché il proprietario non interviene dalla scheda cliente.
- Una conferma sbagliata si corregge: chi può confermare quell'appuntamento cambia venuto in non venuto o viceversa, e il timbro segue. Barbiere e proprietario possono anche aggiungere o togliere timbri a mano (T4-03). Tutto resta nello storico con chi l'ha fatto.

### Clienti (schermate 30, 31)

- Elenco con ricerca per nome o telefono. Filtri: tutti, con premio pronto, senza app.
- Scheda: contatti, tagli fatti, timbri, appuntamenti mancati, prossimo appuntamento, storico. Azioni: chiama, scrivi, nuovo appuntamento, aggiungi o togli un timbro, collega a un account.
- Chi non si presenta più volte non viene bloccato: il salone lo vede nella scheda (F1-06).

### Avvisi (schermate 33, 34)

- Un gruppo di avvisi già pronti, che il proprietario accende o spegne: auguri di compleanno con sconto, Natale, Pasqua, onomastico, "non ti vediamo da 5 settimane".
- Avvisi personalizzati: testo, giorno e ora, a chi (tutti, chi non viene da un po', i clienti di un barbiere). Arrivano con una notifica e, se il proprietario lo accende, per email a chi non riceve le notifiche (T5-04). Anteprima di come lo vedrà il cliente.
- Auguri, sconti e novità partono solo verso chi ha dato il consenso. Gli avvisi scelti in base agli appuntamenti (chi non viene da un po', i clienti di un barbiere) vogliono in più un secondo consenso facoltativo, nel profilo (T5-01). Al massimo due messaggi promozionali in 30 giorni per cliente: oltre, l'app avvisa il proprietario e non invia.

### Salone (schermate 35 – 39, 43 – 45, 47)

- **Servizi e prezzi:** nome, descrizione, durata, prezzo, chi lo fa, attivo o no. Un servizio spento sparisce dalla prenotazione ma resta nello storico.
- **Barbieri:** nome, foto, ordine, attivo o no (niente specialità, decisione T1-20).
- **Orari:** fasce per giorno, per il salone e per ogni barbiere; due fasce nello stesso giorno fanno la pausa. Orari diversi per un periodo (Natale senza pausa, orario estivo, un giorno solo): un periodo con date di inizio e fine, per un barbiere o per il salone; vince il periodo più corto. Gli appuntamenti già presi restano quando l'orario cambia: il gestionale elenca quelli finiti fuori orario e il proprietario decide (ADR 0006).
- **Calendari collegati:** ogni barbiere ottiene un indirizzo privato da aggiungere a Google Calendar, Calendario Apple o Outlook; gli appuntamenti compaiono lì in sola lettura e si aggiornano da soli. Il nome del cliente è nascosto finché non si sceglie di mostrarlo (T5-11). L'indirizzo si può rigenerare, e quello vecchio smette di funzionare (F1-08).
- **Carta fedeltà:** numero di timbri, premio, testo.
- **Foto dei lavori:** si scatta o si sceglie dalla galleria, foto o video fino a 30 secondi; si indica chi l'ha fatto e che taglio è; si segna che il cliente è d'accordo a comparire, altrimenti non si pubblica (F1-15).
- **Vetrina:** foto, nome, descrizione breve, prezzo, reparto, visibile o no.
- **Numeri del salone:** per settimana, mese o anno: appuntamenti, clienti nuovi, non venuti, carte completate; per giorno della settimana e per servizio. Nessun importo e niente per singolo barbiere (T5-10).
- **Contatti e mappa:** indirizzo, telefono, WhatsApp, Instagram.
- **Chi può entrare:** elenco di chi ha un ruolo; il proprietario lo dà e lo toglie.

### Lettura del QR (schermata 32)

Dal gestionale si inquadra il QR sul telefono del cliente. Se è valido compaiono nome e premio, con "Applica il premio". Sul sito si scrive il codice che sta sotto il QR (T4-07). Se è scaduto o già usato, lo dice e chiede al cliente di riaprire la carta.

## Notifiche ed email

| Messaggio                                        | A chi                | Canale          | Si può spegnere         | Serve il consenso |
| ------------------------------------------------ | -------------------- | --------------- | ----------------------- | ----------------- |
| Codice di conferma, recupero password            | Cliente              | Email           | no                      | no                |
| Conferma di prenotazione, spostamento, disdetta  | Cliente              | Notifica, email | no                      | no                |
| Il salone ha spostato o annullato l'appuntamento | Cliente              | Notifica, email | no                      | no                |
| Promemoria il giorno prima e un'ora prima        | Cliente              | Notifica        | sì, dal profilo         | no                |
| Premio pronto                                    | Cliente              | Notifica        | sì, con i promemoria    | no                |
| Auguri, sconti, novità                           | Cliente              | Notifica, email | sì, dal profilo (T5-01) | sì                |
| Promemoria della conferma di fine giornata       | Proprietario         | Notifica, email | sì                      | no                |
| Nuova prenotazione o disdetta di un cliente      | Barbiere interessato | Notifica        | sì                      | no                |

- Gli orari dei promemoria sono impostabili dal salone.
- Gli avvisi sull'appuntamento sono messaggi di servizio: partono anche se il cliente ha negato le notifiche promozionali, e per email se ha spento le notifiche del telefono.
- Rendere obbligatori o non disattivabili auguri e sconti non si può: lo vietano la linea guida 4.5.4 di App Store e il GDPR (F1-12).
- Ogni email promozionale ha il collegamento per non riceverne più.

## Privacy, sicurezza e store

- Dati raccolti: nome, cognome, email, data di nascita e telefono se dati, storico degli appuntamenti, consenso alle promozioni con la sua data. Tutto su un server dedicato in Unione Europea (ADR 0001).
- Ogni cliente vede solo i propri dati. Il gestionale è riservato a chi ha un ruolo, assegnato solo dal server.
- Il consenso a auguri e sconti è separato, facoltativo, non preselezionato e revocabile dal profilo; la revoca può registrarla anche il salone.
- Il cliente può scaricare i propri dati ed eliminare l'account dall'app (linea guida 5.1.1 di App Store).
- Con l'accesso tramite Google serve un'alternativa equivalente che limiti i dati raccolti: Accedi con Apple (linea guida 4.8).
- Le foto e i video con un cliente riconoscibile si pubblicano solo con il suo permesso, registrato al caricamento, e si tolgono su richiesta.
- L'indirizzo di un calendario collegato è segreto e rigenerabile; può nascondere i nomi dei clienti.
- Il QR del premio è un codice casuale creato dal server, senza dati personali: vale 2 minuti e una volta sola.
- Informativa privacy, termini e scheda privacy degli store vanno scritti prima della pubblicazione (ST-09).
- Nessun segreto nell'app: la chiave segreta di Supabase non esce dal server.

## Aspetto, velocità, accessibilità

- Nero e oro, titoli nel carattere del logo, un solo oro con un solo ruolo: tutto in `DESIGN.md`.
- Durante i caricamenti si vede la sagoma del contenuto (skeleton), mai uno schermo vuoto.
- Contrasti WCAG 2.1 AA, aree toccabili di almeno 44 × 44, testo che segue la dimensione di sistema, "riduci movimento" rispettato, nomi leggibili dallo screen reader anche per le icone senza scritta.
- App in italiano.

## Criteri di accettazione

La prima versione è pronta quando, su iPhone, Android e sito:

1. Un visitatore vede Home, lavori, vetrina e contatti; toccando "Prenota" arriva all'accesso e, dopo, torna dove era.
2. Un cliente nuovo si registra con email e codice, oppure con Google o Apple, e prenota in tre passi vedendo solo orari liberi.
3. Due clienti che toccano lo stesso orario non ottengono mai entrambi l'appuntamento.
4. Il cliente sposta e disdice entro il limite; oltre, vede i contatti del salone.
5. Il salone inserisce un appuntamento per un cliente trovato scrivendo le prime lettere e per una persona con solo nome e cognome.
6. Un appuntamento fisso salta le chiusure.
7. Chiudendo due giorni di un barbiere, i suoi clienti con account ricevono l'avviso e il riepilogo mostra chi è da chiamare.
8. La conferma di fine giornata, anche fatta due giorni dopo, assegna i timbri; chi è segnato come non venuto non lo riceve.
9. A dieci timbri il cliente mostra il QR, il salone lo legge una volta e la carta riparte; uno screenshot del QR dopo due minuti viene rifiutato.
10. Con il consenso alle promozioni spento, il cliente non riceve auguri né sconti ma riceve l'avviso se il salone annulla il suo appuntamento.
11. Un barbiere vede tutti gli appuntamenti e non riesce a cambiare un prezzo, neanche modificando l'app.
12. Durate, prezzi, orari, limite di disdetta e premio cambiano dal gestionale senza un aggiornamento dell'app.
13. Il proprietario pubblica una foto e un prodotto dal telefono in meno di un minuto.
14. Il cliente elimina l'account dall'app e i suoi dati personali spariscono.
15. Ogni schermata usa solo token e componenti del design system e mostra uno skeleton durante il caricamento.

## Rispetto a ciò che c'è già nel codice

Stato al 10/12/2026 (vedi [`../guida/backend.md`](../guida/backend.md) e [`../guida/accesso.md`](../guida/accesso.md)).

| Requisito                                               | Oggi                                                 | Manca                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| Accesso con email e codice, profilo, eliminazione       | Fatto, con schermate segnaposto                      | Schermate vere, Google e Apple accesi (BE-04), scarico dei dati        |
| Consenso alle promozioni facoltativo e revocabile       | Fatto nel database                                   | Casella in registrazione e interruttore nel profilo                    |
| Servizi, barbieri, orari, chiusure, impostazioni        | Tabelle e permessi fatti                             | Schermate del gestionale                                               |
| Prenotare e disdire con le regole                       | Trigger e `annulla_appuntamento` fatti               | Funzione degli orari liberi, spostamento, aggiornamento in tempo reale |
| Appuntamento per chi non ha l'app                       | Colonne `nome_cliente` e `telefono_cliente` presenti | Ricerca clienti, collegamento a un account                             |
| Barbieri che vedono e gestiscono tutti gli appuntamenti | Il barbiere legge solo i propri e non scrive         | Permessi da allargare come in "Chi può fare cosa" (F1-07)              |
| Chiusura con annullamento e avviso                      | Tabella `chiusure`                                   | Annullamento in blocco, avvisi, riepilogo                              |
| Appuntamenti fissi                                      | Niente                                               | Tutto                                                                  |
| Conferma di fine giornata e carta fedeltà               | Stati `svolto` e `mancato`                           | Conferma, timbri, premio, QR, limite a ritroso                         |
| Notifiche e avvisi                                      | Email di Auth                                        | Notifiche push, promemoria, avvisi programmati, tetto mensile          |
| Lavori, vetrina, numeri, calendari collegati            | Niente                                               | Tutto                                                                  |
| Design system nel codice                                | Token e regole in `design/` e `DESIGN.md`            | Tema e componenti (`src/theme/`, `src/components/`)                    |

## Proposta di tappe

Da trasformare in piani in [`../piano/`](../piano/). Ogni tappa è una versione che Matteo può provare.

1. **Fondamenta e aspetto.** Tema e componenti del design system, apertura con il logo, accesso con le schermate vere, Home con dati reali, profilo. Specifica: [`tappa-1-fondamenta.md`](tappa-1-fondamenta.md).
2. **Prenotazione.** Orari liberi, i tre passi, appuntamenti del cliente, spostare e disdire, notifiche push con la schermata che le spiega, promemoria. Specifica: [`tappa-2-prenotazione.md`](tappa-2-prenotazione.md).
3. **Agenda del salone.** Calendario adattivo, nuovo appuntamento (anche senza app), appuntamento fisso, chiusure con avviso, permessi dei barbieri, schermate del salone per servizi, barbieri, orari e contatti.
4. **Fedeltà.** Conferma di fine giornata, carta animata, premio e QR, scheda cliente. Specifica: [`tappa-4-fedelta.md`](tappa-4-fedelta.md).
5. **Avvisi e contenuti.** Avvisi pronti e personalizzati, lavori e vetrina dal telefono, numeri del salone, calendari collegati. Specifica: [`tappa-5-avvisi-e-contenuti.md`](tappa-5-avvisi-e-contenuti.md).
6. **Pubblicazione.** Prima la revisione di tutta l'app da parte di Matteo ([passaggio obbligatorio](../piano/README.md#tappa-6-passaggio-obbligatorio-prima-dellinvio)), poi informativa, termini e controlli degli store, poi account, server e prove su telefoni veri, infine dati veri del salone (F1-10) e invio. Specifica: [tappa 6](tappa-6-pubblicazione.md).

## Ancora aperto

| Decisione | Cosa manca                                       | Proposta in vigore                                  |
| --------- | ------------------------------------------------ | --------------------------------------------------- |
| F1-06     | Cosa fare con chi non si presenta più volte      | Nessun blocco, si vede nella scheda                 |
| F1-08     | Chi usa i calendari collegati                    | Ogni barbiere il suo, in sola lettura               |
| F1-10     | Dati veri del salone                             | Segnaposto fino alla tappa 6                        |
| F1-13     | Chiusura: annullare o proporre un altro barbiere | Si sceglie ogni volta; predefinito annulla e avvisa |
| F1-14     | Fine giornata: limite a ritroso                  | 7 giorni                                            |
| F1-15     | Foto e video: durata e permesso                  | 30 secondi, permesso segnato al caricamento         |
| T4-01     | Tagli fatti con il premio non ancora usato       | Si perdono: si riparte da zero dopo l'uso           |
