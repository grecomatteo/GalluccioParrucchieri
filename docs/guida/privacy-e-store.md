# Privacy e store: cosa dichiarare

Questa pagina raccoglie in un posto solo quello che l'app fa con i dati, fino alla tappa 2. Serve a chi scrive l'informativa privacy definitiva (ST-09) e a chi compila le schede degli store: "Privacy dell'app" su App Store Connect e "Sicurezza dei dati" su Google Play. Il testo provvisorio dentro l'app (`src/app/informativa.tsx`, `src/app/termini.tsx`) riassume queste stesse cose. Le fonti sono le decisioni citate tra parentesi, in [decisioni aperte](../decisioni-aperte.md). **Ogni PR che cambia dati, fornitori o tempi aggiorna questa pagina.**

## Titolare e base giuridica

- Titolare: il salone Galluccio Parrucchieri. I dati completi e il contatto per la privacy li aggiunge il testo definitivo.
- Account, appuntamenti e messaggi di servizio: esecuzione del servizio chiesto dal cliente (GDPR art. 6.1.b). Non serve un consenso.
- Offerte e sorprese, compresi gli auguri di compleanno: consenso facoltativo, non preselezionato e revocabile dal profilo (F1-12).
- Registro degli accessi ed elenco degli account eliminati: legittimo interesse e obbligo di rispettare la cancellazione (T1-10, VPS-05).
- Età minima: 14 anni (T1-11).

## Dati raccolti

| Dato                                                                                                                                                                                                                                                         | Perché                                                                     | Per quanto                                                                                                               | Fonte        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Nome, cognome, email                                                                                                                                                                                                                                         | account                                                                    | finché c'è l'account                                                                                                     | tappa 1      |
| Data di nascita, telefono (facoltativi)                                                                                                                                                                                                                      | auguri (con consenso), contatto                                            | finché c'è l'account                                                                                                     | F1-12        |
| Appuntamenti: servizio, barbiere, giorno, ora, prezzo, stato, motivo e data dell'annullamento                                                                                                                                                                | servizio prenotato, limite contro gli abusi                                | finché c'è l'account; dopo l'eliminazione restano anonimi (senza cliente, nome né telefono)                              | T2-06, T2-12 |
| Nome, cognome e telefono facoltativo di chi prenota dal salone senza app (scheda)                                                                                                                                                                            | appuntamento al banco                                                      | 24 mesi dall'ultimo appuntamento: scheda tolta dalla pulizia notturna (0031)                                             | T2-12, T3-06 |
| Registro delle modifiche agli appuntamenti: chi (lo staff con il suo account; per il cliente e il sistema solo "cliente" o "sistema"), cosa e quando, con barbiere, servizio, ora e stato prima e dopo                                                       | sapere chi ha cambiato un appuntamento (legittimo interesse del salone)    | 24 mesi, o prima se si cancella l'appuntamento                                                                           | T3-08        |
| Codice del telefono per le notifiche (token), tipo di telefono, data di registrazione e di ultimo uso                                                                                                                                                        | messaggi di servizio                                                       | fino all'uscita, alla disinstallazione (segnalata dal servizio push) o a 180 giorni senza uso                            | T2-08        |
| Scelte sui promemoria (clienti) e sugli avvisi delle prenotazioni (staff, migrazione 0034)                                                                                                                                                                   | messaggi di servizio                                                       | finché c'è l'account                                                                                                     | T2-07, T3-11 |
| Registro dei messaggi spediti (tipo, canale, stato, date; mai il testo né l'email)                                                                                                                                                                           | capire un messaggio non arrivato                                           | 30 giorni dalla chiusura                                                                                                 | T2-08        |
| Ricevute del servizio push (ticket di Expo e telefono)                                                                                                                                                                                                       | togliere i telefoni disinstallati                                          | al massimo 24 ore                                                                                                        | T2-08        |
| Sessioni (dispositivo, indirizzo IP) e registro degli accessi                                                                                                                                                                                                | sicurezza                                                                  | registro: 90 giorni                                                                                                      | T1-10        |
| Elenco degli account eliminati (solo id e data)                                                                                                                                                                                                              | non far tornare un account con un ripristino                               | 90 giorni                                                                                                                | VPS-05       |
| Registro degli accessi dello staff dati e tolti dal gestionale (chi, a chi, ruolo prima e dopo, quando)                                                                                                                                                      | sapere chi ha dato accesso ai dati dei clienti                             | 24 mesi; con l'eliminazione dell'account la riga perde l'id, ma per un barbiere resta la sua scheda (quindi chi era)     | T3-13        |
| Appuntamenti fissi: cliente, barbiere, servizio, giorno della settimana, ora, cadenza, dal, fino al, chi dello staff l'ha creato                                                                                                                             | appuntamento ricorrente chiesto dal cliente (contratto)                    | fino a 24 mesi dalla fine; eliminato il cliente, la serie resta senza cliente e la pulizia notturna la toglie            | T3-07        |
| Chiusure del salone e assenze dei barbieri, con un motivo facoltativo (può dire "malattia": dato del lavoratore, mai mostrato ai clienti né agli altri barbieri, mai nelle notifiche), e il collegamento tra la chiusura e gli appuntamenti che ha annullato | organizzare l'agenda e avvisare i clienti (legittimo interesse, contratto) | 12 mesi dalla fine della chiusura (pulizia notturna, migrazione 0035); l'appuntamento annullato resta senza collegamento | T3-02        |

**Account inattivi** (T2-13, deciso da Matteo il 12/12/2026, migrazione 0029). "Finché c'è l'account" ha un limite: dopo quasi 24 mesi senza attività (nessun accesso, nessuna apertura dell'app, nessun appuntamento, nemmeno futuro) il cliente riceve un'email che dice da quando l'account si elimina, almeno 30 giorni dopo l'invio. Se rientra prima, l'avviso si toglie; se no, l'account si elimina come dall'app (profilo, accessi, telefoni; gli appuntamenti restano anonimi). L'email dice anche come scaricare i dati prima. Un indirizzo mai confermato (o rifiutato dal server tre volte, in giorni diversi) non riceve email: l'account si elimina alla stessa scadenza, senza avviso. Un guasto dalla nostra parte (Sweego giù, credenziali, postino spento) non elimina mai nessuno: l'avviso si riprova finché parte, e la data scritta è sempre ad almeno 30 giorni dall'invio vero. Lo staff non si elimina mai così. Avvisi nuovi ed eliminazioni hanno un tetto di 200 per notte, e le eliminazioni si possono sospendere (`ACCOUNT_INATTIVI_ELIMINA=no`). L'avviso stesso (data, stato dell'email, errore senza indirizzo) resta finché c'è l'account, o fino al primo accesso; finché c'è, è nello scarico dei dati (voce `avviso_inattivita`, senza l'errore). L'informativa lo dice nelle sezioni "Perché" e "Per quanto tempo". Come funziona: [backend](backend.md#account-inattivi-privateavvisi_inattivita-migrazione-0029).

Per l'avviso Sweego riceve indirizzo, nome e data di eliminazione (riga qui sotto).

## Dove vanno i dati

| Destinatario                         | Cosa riceve                                                                                                                                                           | Dove                                                           | Fonte         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------- |
| Server del salone (VPS)              | tutto quanto sopra                                                                                                                                                    | Unione Europea                                                 | ADR 0003      |
| Expo (650 Industries), servizio push | token, titolo e testo della notifica (servizio, barbiere, giorno e ora; negli avvisi allo staff nome e iniziale del cognome del cliente, T3-11), id dell'appuntamento | Stati Uniti: DPA e clausole standard da verificare e riportare | T2-01, T2-02  |
| Apple (APNs), Google (FCM)           | la notifica da consegnare al telefono                                                                                                                                 | secondo i loro termini                                         | T2-01         |
| Sweego, email                        | indirizzo email, servizio, barbiere, data e ora; per l'avviso di inattività nome e data di eliminazione; mai il telefono                                              | Unione Europea; tempi dei registri da leggere nel DPA          | T2-11, VPS-02 |
| Google e Apple, accesso              | il cliente che sceglie "Continua con Google/Apple" riceve da loro nome ed email                                                                                       | secondo i loro termini                                         | tappa 1       |

Il calendario del telefono: l'app non lo legge e non invia niente. L'evento lo crea il modulo di sistema, e sul sito il file `.ics` nasce sul dispositivo (T2-09).

La quota giornaliera di Sweego è condivisa tra le email delle notifiche e i codici di Auth ([produzione](produzione.md#postino-delle-notifiche)). Non riguarda l'informativa, ma va considerata quando si sceglie il piano.

## Diritti del cliente nell'app

- Vedere e correggere i dati: profilo.
- Scaricarli: profilo, "Scarica i miei dati" (versione 3 dalla migrazione 0030). Contiene account, accessi, appuntamenti, telefoni senza token, preferenze, messaggi conservati, se c'è l'avviso di inattività e (per lo staff, dalla tappa 3) il registro delle modifiche fatte agli appuntamenti.
- Eliminare l'account: profilo. L'eliminazione annulla gli appuntamenti futuri e toglie nome e telefono dallo storico. Dalla migrazione 0028 succede lo stesso quando l'account si elimina dal pannello.
- Revocare il consenso alle offerte e spegnere i promemoria: profilo. I messaggi di servizio sugli appuntamenti non si spengono.

## Chi nel salone vede i dati (tappa 3)

Dalla migrazione 0030 lo staff (proprietario e barbieri) lavora sull'agenda condivisa del salone. Cosa vede ognuno, per la minimizzazione (GDPR art. 5.1.c, decisione T3-05):

| Chi          | Cosa vede dei clienti                                                                                                                                                                                                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Barbiere     | nell'agenda di tutti i barbieri: nome e iniziale del cognome, servizio, orario. Aprendo un appuntamento: nome, cognome, telefono (solo per gli appuntamenti futuri o finiti da al più 30 giorni: per quelli vecchi al barbiere non serve), da quando è cliente, quanti tagli e quanti appuntamenti mancati. Mai email, data di nascita, consenso |
| Proprietario | come il barbiere, più il profilo intero (serve al gestionale) e il motivo delle chiusure                                                                                                                                                                                                                                                         |

I barbieri non leggono più dall'API né i profili né le righe degli appuntamenti dei clienti (le policy della tappa 1 sono tolte): passano solo dalle funzioni dell'agenda, che restituiscono le colonne sopra. Anche per chi prenota al banco l'agenda mostra solo nome e iniziale del cognome. **Per l'informativa (ST-09):** "i barbieri del salone vedono nome, cognome, telefono e storico dei tagli dei clienti".

**Chi dà l'accesso** (T3-13, migrazione 0037): solo il proprietario, dal gestionale, scrivendo l'email esatta di un account già registrato e confermato; il server non suggerisce indirizzi simili. L'accesso si toglie allo stesso modo e finisce subito. Ogni aggiunta, cambio e rimozione resta nel registro degli accessi dello staff per 24 mesi (legittimo interesse del salone, GDPR art. 6.1.f); lo legge solo chi ha accesso al server, l'app no; ogni persona ritrova le righe che la riguardano, e quelle fatte da lei, nello scarico dei propri dati (art. 15), senza id né email di altri. L'email dello staff la vede solo il proprietario, nella schermata "Chi può entrare" (PR 21): il campo dell'email non usa il completamento automatico del telefono, perché è l'indirizzo di un'altra persona. **Per l'informativa dello staff (ST-09):** questo registro, la sua durata e chi lo vede.

**Clienti senza app (0031, T3-06).** Chi prenota al banco o al telefono ha una scheda con nome, cognome e telefono facoltativo. Base giuridica: esecuzione del servizio richiesto (GDPR art. 6.1.b). Si conserva 24 mesi dopo l'ultimo appuntamento (pulizia notturna, T2-12), e prima su richiesta della persona (il proprietario la toglie dal gestionale, GDPR art. 17). Lo staff la ritrova con la ricerca, che mostra del telefono solo le ultime tre cifre; il numero intero è solo nel dettaglio di un appuntamento. Queste persone non vedono l'app: **per l'informativa (ST-09)** serve un testo breve da dare in salone, con un cartello o a voce (da preparare per Luigi).

**Contatti e regole del salone** (PR 21): indirizzo, telefono, WhatsApp, Instagram, posizione e santo patrono sono dati del salone, non di persone: pubblici, li legge anche chi non ha un account. La posizione si incolla dalla mappa: l'app non chiede il permesso di localizzazione (niente da dichiarare negli store, decisione T3-16). Le regole delle prenotazioni non contengono dati personali.

**Barbieri e foto** (PR 20b): nome e foto di un barbiere sono dati personali dello staff, pubblici nell'app (Home e prenotazione) per scelta del salone. Li cambia solo il proprietario. La foto si mette solo con il consenso del barbiere, che può chiedere di toglierla quando vuole ("Togli la foto": il file si cancella dallo Storage); da preparare nell'informativa dello staff (T3-22). L'app ridimensiona la foto e la salva in WebP prima di caricarla: il file caricato non ha i metadati della fotocamera (posizione, modello), e le foto mostrate passano comunque dalla trasformazione delle immagini, che li toglie. La fotocamera chiede il permesso solo al tocco su "Scatta una foto"; la galleria usa il selettore di sistema, che non chiede permessi e dà all'app solo la foto scelta. Il microfono è escluso (`microphonePermission: false`: niente `RECORD_AUDIO` su Android, niente testo del microfono su iPhone), la memoria esterna resta bloccata.

Un membro dello staff può eliminare il proprio account dall'app come un cliente (App Store 5.1.1(v), GDPR art. 17): perde ruolo e collegamento alla scheda, mentre la scheda del barbiere (nome e foto, pubblici) e gli appuntamenti dei clienti restano al salone (decisione T3-15). L'unica eccezione è l'ultimo proprietario: l'app gli chiede di dare prima il ruolo a un'altra persona, altrimenti nessuno potrebbe più gestire il salone.

## Schede degli store

**App Store (Privacy dell'app).**

- Dati di contatto: nome, email, telefono. Collegati all'identità, per la funzionalità dell'app.
- Contenuto dell'utente: altro, cioè gli appuntamenti; foto, cioè quelle dei barbieri caricate dal proprietario (per la funzionalità dell'app, non collegate al cliente).
- Identificatori: ID del dispositivo, cioè il token push.
- Nessun tracciamento. Data di nascita solo se data.
- Notifiche: solo messaggi di servizio, più le promozionali con consenso esplicito (regola 4.5.4).

**Google Play (Sicurezza dei dati).**

- Informazioni personali: nome, email, telefono, data di nascita (facoltativa).
- Attività nell'app: appuntamenti.
- Foto e video: foto, cioè quelle dei barbieri caricate dal proprietario (funzionalità dell'app, non condivise).
- ID dispositivo o altri ID: il token push.
- Tutto cifrato in transito. Il cliente può chiedere l'eliminazione dall'app.
- Nessuna condivisione per pubblicità.
- Permessi bloccati nel manifest (`app.config.ts`): calendario, finestre sopra le altre app, memoria esterna; il microfono non c'è (`microphonePermission: false`). La fotocamera (`CAMERA`) c'è per la foto dei barbieri e si chiede solo al tocco; per la galleria niente `READ_MEDIA_IMAGES`: il selettore di foto di sistema non lo richiede (regola di Google Play sui permessi di foto e video).

**Testi dei permessi su iPhone.**

- Calendario: solo con iOS 16, al tocco su "Aggiungi al calendario".
- Fotocamera (`NSCameraUsageDescription`): "Serve per scattare la foto di un barbiere, che i clienti vedono nell’app.", solo al tocco su "Scatta una foto" nel gestionale.
- Foto (`NSPhotoLibraryUsageDescription`): "Serve per scegliere dalla galleria la foto di un barbiere, che i clienti vedono nell’app." La galleria usa il selettore di sistema, che non chiede il permesso: la chiave c'è perché la scrive il plugin.
- Promemoria: la chiave c'è perché la scrive il plugin; l'app non li usa.
- Notifiche: spiegazione propria prima della richiesta di sistema ("Ti avvisiamo noi").
