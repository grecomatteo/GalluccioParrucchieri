# Galluccio Parrucchieri

App con cui i clienti del salone prenotano un appuntamento con un barbiere, e con cui il proprietario e i barbieri gestiscono calendario, servizi e fedeltà. Glossario, aggiornato con i requisiti della Fase 1 (10/12/2026).

## Persone

**Visitatore**:
Chi apre l'app senza account: vede Home, barbieri, contatti, lavori e vetrina; per prenotare o aprire la carta deve entrare.
_Avoid_: ospite, utente anonimo

**Cliente**:
Persona registrata nell'app che prenota appuntamenti e accumula timbri sulla carta fedeltà.
_Avoid_: utente, account

**Cliente senza app**:
Persona a cui il salone segna un appuntamento con solo nome e cognome (telefono facoltativo). Ha una scheda (`clienti_senza_app`) che il salone ritrova con la ricerca; non riceve avvisi, la scheda si cancella 24 mesi dopo l'ultimo appuntamento e il proprietario la può collegare al suo account se poi si registra.
_Avoid_: ospite, anonimo

**Operazione del salone**:
Un appuntamento segnato, spostato, cambiato di servizio, annullato o segnato "non venuto" dallo staff dal gestionale, sempre con una funzione `salone_*`. Lo staff salta le regole del cliente (preavviso, giorni prenotabili) ma non le sovrapposizioni né le chiusure; un barbiere che prenota per sé dall'app è un cliente come gli altri.
_Avoid_: prenotazione manuale, inserimento diretto

**Registro delle modifiche**:
Chi ha fatto cosa a un appuntamento e quando (creato, spostato, annullato, non venuto…), con barbiere, servizio, ora e stato prima e dopo. Si legge nel dettaglio dell'appuntamento, mai come elenco per persona; si cancella dopo 24 mesi.
_Avoid_: log, audit

**Proprietario**:
Chi gestisce il salone dal gestionale: calendario, barbieri, servizi, orari, avvisi e carta fedeltà. È l'unico che cambia le impostazioni.
_Avoid_: admin, titolare

**Barbiere**:
Chi esegue i servizi; ogni appuntamento è assegnato a un solo barbiere. Ha un proprio accesso al gestionale e vede tutti gli appuntamenti.
_Avoid_: parrucchiere, operatore, staff

**Profilo**:
I dati personali di un account (nome, cognome, data di nascita, telefono, consenso alle promozioni), creati alla registrazione.
_Avoid_: anagrafica, utente

**Storia dei consensi**:
Ogni scelta di un cliente su offerte e sorprese, dalla registrazione in poi: quale consenso, acceso o spento, quando, da dove e con quale testo davanti. Serve a dimostrare che il consenso c'era il giorno di un invio; il cliente la ritrova nello scarico dei dati.
_Avoid_: log dei consensi, preferenze

**Staff**:
Il proprietario e i barbieri insieme, cioè chi ha un ruolo e vede il gestionale. Parola dei documenti e del codice; nei testi dell'app si dice "il salone".
_Avoid_: personale, admin

**Ruolo**:
Proprietario o barbiere, assegnato solo dal server; chi non ha un ruolo è un cliente.
_Avoid_: permesso, livello

**Codice di accesso**:
Le sei cifre che chi lavora nel salone scrive dopo la password, lette in un'app dei codici sul suo telefono. Un **telefono collegato** è quello che le dà; se ne collegano fino a tre. Nel database e nei documenti tecnici è il **secondo fattore**.
_Avoid_: 2FA, OTP, token, autenticazione a due fattori (nei testi dell'app)

**Account inattivo**:
L'account di un cliente che da quasi 24 mesi non entra, non apre l'app e non ha appuntamenti. Riceve un avviso per email e, se non rientra entro la data scritta lì (almeno 30 giorni dopo l'invio), si elimina come dall'app. Si elimina solo se l'email è partita, se l'indirizzo è stato rifiutato tre volte o se non è mai stato confermato: un guasto delle nostre email non elimina nessuno. Lo staff non è mai inattivo in questo senso.
_Avoid_: account dormiente, account scaduto

## Prenotazioni

**Servizio**:
Prestazione prenotabile, con una durata e un prezzo, modificabili dal gestionale.
_Avoid_: trattamento, prodotto

**Appuntamento**:
Un servizio prenotato da un cliente con un barbiere, in un giorno e un orario.
"Prenotazione" nomina solo l'atto di prenotare, nei testi dell'app ("Prenota", "Prenotazione confermata"); la cosa prenotata è sempre l'appuntamento.
_Avoid_: prenotazione (per la cosa prenotata), booking, slot

**Chiusura**:
Un periodo in cui un barbiere o tutto il salone non lavora (ferie, malattia, chiusura straordinaria). Nel gestionale la chiusura di un solo barbiere si mostra con la parola "assenza"; nel codice e nel database resta chiusura. Chiudere annulla gli appuntamenti da fare dentro il periodo e avvisa i clienti ("annullato per chiusura"); riaprire non li fa tornare.
_Avoid_: ferie (come nome generico)

**Durata del barbiere**:
Il tempo che un servizio prende con un certo barbiere: di solito la durata del servizio, ma un barbiere può averne una sua (per esempio il taglio in 45 minuti invece di 30). Il prezzo non cambia. Nel database è `barbieri_servizi.durata_minuti`, vuota = durata del servizio.

**Buco**:
Uno spazio libero nell'agenda di un barbiere più corto del suo servizio più breve: nessun cliente lo può prenotare. L'app non offre ai clienti gli orari che ne lascerebbero uno; lo staff li vede segnalati e può prenotarli lo stesso.
_Avoid_: slot vuoto, gap

**Appuntamento fisso**:
Un appuntamento che si ripete ogni 1–4 settimane, stesso giorno e stessa ora locale, fino a una data entro 12 mesi. Nel codice e nel database è una **serie** (`serie_appuntamenti`); ogni data è un appuntamento normale con `serie_id`. "Solo questo" cambia una data, "Questo e i successivi" chiude la serie e ne fa una nuova. Il **rinnovo** è una serie nuova che continua quella vecchia; serie, cambi e rinnovi collegati sono una **famiglia**, e "Ferma" vale per tutta la famiglia.
_Avoid_: ricorrenza, abbonamento

**Festività proposte**:
Le feste dell'anno (nazionali, Pasqua e Pasquetta, santo patrono) che il gestionale propone come chiusure del salone: il proprietario sceglie quali chiudere. Sono dati, non regole: nessuna festa chiude il salone da sola.
_Avoid_: calendario festivo

**Orario libero**:
Un inizio in cui un barbiere può fare un servizio per il cliente che lo chiede: dentro una sua fascia, sul passo, dopo il preavviso, entro i giorni prenotabili, senza chiusure né altri appuntamenti suoi o del barbiere. Lo calcola sempre il server, che lo restituisce come barbiere e inizio, senza dati degli altri.
_Avoid_: slot, disponibilità, buco

**Preavviso**:
Quanti minuti prima dell'inizio un cliente può ancora prenotare (impostabile dal salone).
_Avoid_: anticipo minimo

**Dispositivo**:
Un telefono dove il cliente ha permesso le notifiche, registrato con il suo token push. Identifica il telefono, non la persona: se sullo stesso telefono entra un altro account, il dispositivo passa a lui.
_Avoid_: device, token (come nome della cosa)

**Messaggio di servizio**:
Un avviso al cliente su un suo appuntamento: conferma, spostamento, disdetta, annullamento del salone, promemoria. Base giuridica: il contratto; non si spengono, tranne i promemoria. Niente promozioni.
_Avoid_: notifica (quando si parla anche delle email), comunicazione

**Promemoria**:
Il messaggio di servizio che ricorda un appuntamento: il giorno prima a un'ora fissa e poco prima dell'inizio. Solo sul telefono; il cliente può spegnerlo dal profilo.
_Avoid_: reminder, avviso

**Notifica al barbiere**:
La notifica che arriva sul telefono del barbiere (all'account collegato alla sua scheda) quando un cliente prenota, sposta o disdice dall'app un appuntamento con lui. Solo notifica, mai email; non parte per le azioni dello staff. Si spegne dal profilo dello staff ("Nuove prenotazioni", "Spostamenti e disdette"). Non è un avviso: va allo staff, non al cliente.
_Avoid_: avviso (riservato ai messaggi del salone ai clienti), alert

**Segnale dell'agenda**:
Il messaggio senza dati personali (giorni e barbieri toccati) che il database manda in tempo reale allo staff quando cambiano gli appuntamenti; l'agenda aperta rilegge solo quel pezzo.
_Avoid_: evento, aggiornamento live

**Postino**:
Il servizio a parte che prende i messaggi dalla coda del database e li spedisce (notifiche push ed email). Ha un ruolo Postgres che può solo le sue funzioni.
_Avoid_: worker, mailer

**Spostamento**:
Il cliente cambia orario (e se vuole barbiere) a un suo appuntamento, per lo stesso servizio: il vecchio si annulla con motivo "spostato" e il nuovo lo sostituisce, in un colpo solo. Non è una disdetta seguita da una nuova prenotazione: se il nuovo orario non va, il vecchio resta.
_Avoid_: modifica, riprogrammazione

**Riprenotare**:
Da un appuntamento passato, prenotarne uno nuovo con lo stesso servizio e lo stesso barbiere (se ci sono ancora). È una prenotazione nuova, non uno spostamento: il passato resta com'era.
_Avoid_: ripetere, duplicare

**Disdetta**:
Il cliente annulla da sé un suo appuntamento, entro il limite di ore. Un annullamento deciso dal salone non è una disdetta (motivo "salone"), e nemmeno quello che avviene eliminando l'account (motivo "account_eliminato").
_Avoid_: cancellazione

**Limite contro gli abusi**:
Quante prenotazioni, spostamenti e disdette un cliente può fare in 24 ore (impostabile dal salone); oltre, prenotare e spostare si fermano, disdire mai.
_Avoid_: rate limit

**Orario settimanale**:
Le fasce di lavoro di un barbiere (o del salone) per ogni giorno della settimana; due fasce nello stesso giorno lasciano una pausa. Senza periodo è l'**orario base**, valido sempre.
_Avoid_: turno, disponibilità

**Periodo di orario**:
Un orario settimanale che vale solo tra due date, per un barbiere o per il salone (per esempio "Natale, Luigi, senza pausa"). In un giorno vale il periodo più corto che lo copre, altrimenti l'orario base; un giorno del periodo senza fasce è di riposo. Toglie o aggiunge ore; le chiusure ne tolgono soltanto.
_Avoid_: eccezione, turno speciale

**Appuntamento fuori orario**:
Un appuntamento prenotato che non sta più dentro l'orario del suo barbiere, perché l'orario è cambiato dopo o perché il salone l'ha messo fuori orario di proposito. Resta valido; il gestionale lo segnala.

## Fedeltà

**Carta fedeltà**:
La carta di ogni cliente, che mostra i timbri accumulati. Ce l'ha anche un cliente senza app, se non dice che non la vuole: la vede solo il salone.
_Avoid_: tessera, card

**Timbro**:
Quello che un appuntamento svolto aggiunge alla carta fedeltà, uno per appuntamento. A carta piena non si aggiunge niente. Lo assegna la conferma di fine giornata; il salone può aggiungerne o toglierne a mano.
_Avoid_: punto

**Movimento della carta**:
Una riga del registro della carta: un timbro dato o tolto, a mano o da un appuntamento, la carta che si riempie, un premio disfatto, i timbri **persi** perché la carta era già piena. Il totale della carta è sempre la loro somma.
_Avoid_: transazione, operazione

**Premio pronto**:
Un premio guadagnato riempiendo la carta e non ancora usato: finché c'è, la **carta è piena** e i tagli non contano; usato il premio si riparte da zero. Tiene lo sconto promesso quando è nato. Una correzione può disfarlo (**premio tolto**): i suoi timbri tornano sulla carta. Sullo schermo, per clienti e salone, si scrive sempre **"sconto"** ("Sconto pronto", "Usa lo sconto"): "premio" resta il nome nel database, nel codice e in queste pagine.

**Codice del premio**:
Gli 8 caratteri, nel QR e scritti sotto, con cui il cliente usa un premio pronto. Vale due minuti e una volta sola; aprirne uno nuovo spegne quello di prima.
_Avoid_: coupon, buono, token

**Premio**:
Ciò che il cliente ottiene a carta piena, riscattato in salone con un QR; oggi uno sconto su un prodotto, impostabile dal gestionale.
_Avoid_: sconto (come nome generico), bonus

**Conferma di fine giornata**:
L'operazione con cui il salone conferma gli appuntamenti svolti in un giorno, segna chi non è venuto e assegna i timbri; si può fare anche nei giorni seguenti.
_Avoid_: chiusura cassa

**Da confermare**:
Un appuntamento prenotato il cui orario è finito e che la conferma di fine giornata non ha ancora toccato.

**Collegare un cliente**:
Passare all'account di una persona la storia della sua scheda senza app: appuntamenti, timbri e premi. Lo fa solo il proprietario e non si annulla.
_Avoid_: unire, fondere, migrare

**Confermato**:
Un appuntamento svolto o non venuto passato dalla conferma di fine giornata. Si cambia ancora, uno alla volta, con una correzione.
_Avoid_: chiuso, validato

## Lavori e vetrina

**Lavoro**:
La foto di un taglio fatto in salone, pubblicata dal proprietario, con il tipo di taglio e, se si vuole, il barbiere che l'ha fatto. Se nella foto si riconosce una persona serve il suo permesso, e resta scritto chi l'ha segnato e quando.
_Avoid_: post, foto della galleria, opera

**Prodotto**:
Una voce della vetrina: foto, nome, prezzo, reparto. È in vendita in salone. Nell'app non si compra e non si prenota.
_Avoid_: articolo, servizio

**Categoria**:
Una voce scelta dal salone per raggruppare: "tipo di taglio" per i lavori, "reparto" per i prodotti, e così si chiamano nei testi dell'app. Spenta, nasconde quello che contiene; usata, non si elimina.
_Avoid_: tag, etichetta

## Salone

**Gestionale**:
La parte dell'app visibile solo al proprietario e ai barbieri.
_Avoid_: backoffice, pannello admin, dashboard

**Vetrina**:
Elenco dei prodotti in vendita in salone, con prezzi; nessun acquisto in app.
_Avoid_: shop, negozio, e-commerce

**Lavori**:
Le foto e i video dei tagli fatti in salone, mostrati in Home e nella pagina "I nostri lavori".
_Avoid_: tagli (come nome della sezione), lookbook, galleria

**Avviso**:
Messaggio deciso dal salone, non da un'azione del cliente, per notifica ed email. Gli avvisi su un appuntamento (annullato o spostato dal salone, chiusura) sono messaggi di servizio e arrivano sempre; offerte e sorprese (tra cui gli auguri di compleanno) solo a chi ha dato il consenso. Conferme, spostamenti e disdette fatti dal cliente e i promemoria non sono avvisi.
_Avoid_: push, campagna, newsletter

**Numeri del salone**:
I conteggi del gestionale (appuntamenti, clienti nuovi, non venuti, carte completate) per settimana, mese o anno, senza importi.
_Avoid_: incassi, statistiche di vendita, dashboard

**Cliente nuovo**:
Una persona, con l'app o con la scheda, il cui primo appuntamento svolto cade nel periodo guardato.
_Avoid_: nuovo iscritto, nuovo utente

**Calendario collegato**:
Un indirizzo privato da cui Google, Apple o Outlook leggono gli appuntamenti di un barbiere o di tutto il salone, in sola lettura. Il gettone nell'indirizzo si vede una volta sola.
_Avoid_: sincronizzazione, feed, export

**Avviso pronto**:
Un avviso con testo e regola già preparati (compleanno, Natale, Pasqua, onomastico, "non ti vediamo da un po'") che il proprietario accende, spegne e cambia. Parte da solo nel suo giorno. Nel codice e nel database è un avviso automatico (`avvisi_automatici`).
_Avoid_: automazione, trigger

**Avviso ricevuto**:
La copia di un avviso arrivata a un cliente, con il suo nome dentro: è ciò che legge nella campanella. Il proprietario ne vede solo il numero.
_Avoid_: notifica, consegna

**Consenso sugli appuntamenti**:
La seconda spunta facoltativa, accanto a "Offerte e sorprese": permette al salone di scegliere a chi scrivere guardando quando viene e con quale barbiere (T5-01). Senza, il cliente riceve solo gli avvisi per tutti e gli auguri.
_Avoid_: profilazione (nei testi dell'app), consenso personalizzato

**Calendario collegato**:
Un indirizzo privato, in sola lettura, che mostra gli appuntamenti di un barbiere (o del salone) in Google Calendar, Calendario Apple o Outlook. È altra cosa da "Aggiungi al calendario" del cliente, che copia un appuntamento solo.
_Avoid_: sincronizzazione, integrazione

**Versione minima**:
La versione dell'app più vecchia che il salone accetta ancora, una per iPhone e una per Android. Chi è sotto vede solo "Aggiorna l'app". Si confronta con la versione scaricata dallo store.
_Avoid_: aggiornamento forzato

**Aggiornamento rapido**:
Una correzione di codice o testi che arriva ai telefoni senza passare dallo store e si usa dall'apertura dopo.
_Avoid_: OTA, hotfix

**Segnalazione**:
Un errore dell'app annotato perché la persona ha toccato "Segnala il problema": che cosa, dove, con che versione e sistema. Non dice chi.
_Avoid_: log, crash report
