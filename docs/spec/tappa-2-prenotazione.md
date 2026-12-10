# Tappa 2: prenotazione

Specifica della seconda tappa. Riprende [`requisiti-prodotto.md`](requisiti-prodotto.md) (sezioni "Prenotare", "Appuntamenti", "Notifiche ed email", "Privacy, sicurezza e store") e non la ripete: qui c'è solo ciò che serve per costruire e provare la tappa. Regole visive in [`../../DESIGN.md`](../../DESIGN.md), parole in [`../../CONTEXT.md`](../../CONTEXT.md), schermate 10–18 in [`../../design/riferimenti/`](../../design/riferimenti/) (`cliente-prenotazione.jpg`, `cliente-appuntamenti-notifiche.jpg`). Il piano con le PR è in [`../piano/tappa-2-prenotazione.md`](../piano/tappa-2-prenotazione.md).

Stato: proposta del 10/12/2026, scritta mentre la tappa 1 è in corso. Da revisionare criticamente prima di partire (regola 10). Migrazioni riservate: blocco **0020–0029**.

## Obiettivo

Alla fine della tappa un cliente prenota da solo in tre passi vedendo solo gli orari davvero liberi, ritrova i suoi appuntamenti, li sposta o li disdice entro il limite, e riceve sul telefono la conferma e i promemoria. Il salone non deve più rispondere al telefono per una prenotazione normale.

Il salone, in questa tappa, non ha ancora schermate: vede le prenotazioni dal database (o da Studio) finché non arriva l'agenda (tappa 3). Le notifiche ai barbieri arrivano con l'agenda.

## Chi è coinvolto

| Persona    | Cosa fa in questa tappa                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| Visitatore | Tocca Prenota e arriva all'accesso (come nella tappa 1); dopo l'accesso torna al passo 1                            |
| Cliente    | Prenota, vede prossimi e passati, riprenota, sposta, disdice, aggiunge al calendario, sceglie i promemoria          |
| Salone     | Nessuna schermata; i dati di servizi, barbieri, orari e chiusure si cambiano dal database come nella tappa 1        |
| Matteo     | Prova la tappa con la guida passo-passo su Android e sito (iPhone con il simulatore finché non c'è l'account Apple) |

## Dentro e fuori

Dentro:

1. **Orari liberi** calcolati dal server, senza dati di altri clienti, con il primo posto libero e "Chiunque".
2. **Prenotare in tre passi** (schermate 10–13), con la gestione dell'orario appena preso da un altro.
3. **Appuntamenti del cliente** (schermate 14–16): prossimi e passati, dettaglio, riprenota, disdici, sposta.
4. **Spostare** in modo atomico: il vecchio orario si libera solo quando il nuovo è confermato.
5. **Aggiungi al calendario** del telefono e del computer.
6. **Notifiche push**: schermata che le spiega, permesso del sistema, registrazione del dispositivo, tocco che apre l'appuntamento.
7. **Messaggi di servizio** al cliente: conferma, spostamento, disdetta (notifica ed email, sempre).
8. **Promemoria** il giorno prima e un'ora prima (solo notifica, spegnibili), e la scelta delle notifiche nel profilo (schermata 18).
9. **Card del prossimo appuntamento in Home** con "Aggiungi al calendario" e "Sposta".
10. **Backend**: migrazioni 0020–0022 e un piccolo servizio che spedisce notifiche ed email (il "postino").

Fuori, e dove va:

| Cosa                                                      | Tappa | Perché                                                                  |
| --------------------------------------------------------- | ----- | ----------------------------------------------------------------------- |
| Agenda, nuovo appuntamento dal salone, appuntamento fisso | 3     | Gestionale                                                              |
| Notifiche ai barbieri (nuova prenotazione, disdetta)      | 3     | Arrivano con l'agenda, dove il barbiere le apre; la coda è già pronta   |
| Chiusure con annullamento in blocco e avviso              | 3     | Usa la coda delle notifiche di questa tappa                             |
| Timbri sulla conferma, "+1 punto" vero, premio pronto     | 4     | In questa tappa la conferma mostra i timbri solo come promemoria        |
| Avvisi promozionali, campanella degli avvisi in Home      | 5     | Con il tetto mensile e il consenso; qui solo messaggi di servizio       |
| Notifiche push sul sito (web push)                        | —     | `expo-notifications` non le supporta; sul sito valgono le email (T2-03) |
| Pagamenti o acconti                                       | —     | Fuori dalla prima versione (F1-03)                                      |
| Lista d'attesa per un orario pieno                        | —     | Non richiesta                                                           |

## Orari liberi

Il cliente non vede gli appuntamenti degli altri (RLS), quindi gli orari liberi li calcola il server.

- Funzione `orari_liberi(servizio, barbiere, dal, giorni, ignora)`: restituisce solo coppie **barbiere e inizio**. Niente nomi, niente durate degli altri, niente motivi delle chiusure. `barbiere` vuoto vuol dire "Chiunque"; `ignora` è un appuntamento del cliente stesso da non contare (serve allo spostamento). Al massimo 14 giorni per chiamata, mai oltre `giorni_prenotabili`.
- **Una sola fonte delle regole.** Oggi le regole stanno nel trigger `private.prepara_appuntamento`. La migrazione le sposta in una funzione privata (`private.orario_prenotabile`) usata sia dal trigger sia da `orari_liberi`: un orario che la funzione mostra è un orario che il trigger accetta, e viceversa. La prova di robustezza lo controlla su migliaia di casi casuali (equivalenza).
- Un orario è libero se: il servizio è attivo e il barbiere attivo lo fa; cade sul passo contato dall'inizio della fascia; l'appuntamento intero sta in una fascia del barbiere; non tocca una chiusura del barbiere o del salone; non si sovrappone a un appuntamento non annullato dello stesso barbiere né del cliente stesso; è dopo il preavviso minimo (T2-05) e entro i giorni prenotabili.
- **Fusi e ora legale.** Gli orari si generano in ora locale del salone (`impostazioni_salone.fuso_orario`) e si convertono in istanti. Un'ora locale che non esiste (il passaggio all'ora legale, ultima domenica di marzo, dalle 2:00 alle 3:00) non si genera. Un'ora locale che esiste due volte (ultima domenica di ottobre, dalle 2:00 alle 3:00) si genera una volta sola, la prima. La regola è la stessa nel trigger, così le due parti non divergono.
- **Primo posto libero**: il primo orario della funzione per quel barbiere. **Chiunque**: il primo orario libero di ogni barbiere che fa il servizio, in ordine di tempo, al massimo quattro, più "Scegli tu giorno e ora", che mostra i giorni e gli orari in cui almeno un barbiere è libero.
- Con "Chiunque" e un orario scelto dalla griglia, l'app prenota col primo barbiere libero in quell'orario secondo l'`ordine` dei barbieri; se l'orario gli viene preso nel frattempo, prova il successivo prima di mostrare un errore.
- Solo chi ha un account la chiama (T2-10): il visitatore arriva all'accesso prima del passo 1, come vogliono i requisiti, e così gli orari non si leggono in massa senza un account.
- Prestazioni: con 6 barbieri, 14 giorni e 20.000 appuntamenti di storico, "Chiunque" risponde in meno di 150 ms sul database locale.

## Prenotare (schermate 10 – 13)

Rotte in `src/app/(cliente)/prenota/`, al posto della schermata provvisoria della tappa 1. Lo stato tra i passi viaggia nei parametri della rotta, solo come identificativi (servizio, barbiere, inizio), riletti e controllati a ogni passo: un parametro che non corrisponde a niente riporta al passo 1, mai a un errore.

1. **Servizio.** Elenco dei servizi attivi con nome, descrizione breve, durata e prezzo (`servizi`, ordine). Uno solo; "Continua · 22 €" si accende quando è scelto. Skeleton delle righe durante il caricamento.
2. **Barbiere e orario.** Barbieri che fanno quel servizio, più "Chiunque" per primo. Con un barbiere: card "Primo posto libero" con "Prendilo", striscia dei giorni (solo quelli con almeno un orario, con il conteggio del giorno scelto), orari divisi in mattina e pomeriggio (prima e dopo le 13:00 locali). Con "Chiunque": l'elenco dei primi posti liberi (schermata 12) e "Scegli tu giorno e ora". In basso la barra con il riepilogo e "Conferma". Se un barbiere non ha orari nei giorni prenotabili, lo dice ("Nessun posto libero nei prossimi 60 giorni") e propone "Chiunque".
3. **Conferma** (schermata 13, sfondo oro). Titolo con il giorno ("Ci vediamo giovedì."), servizio, barbiere, ora, "Da pagare in salone" con il prezzo, "Disdici o sposta fino a 3 ore prima" (dal valore del database), "Aggiungi al calendario", "Indicazioni per il salone". La riga della carta fedeltà mostra quanti timbri mancano solo dalla tappa 4: in questa tappa non c'è.

Regole dell'interfaccia:

- "Conferma" fa l'inserimento; il pulsante resta in caricamento finché il server non risponde, e un secondo tocco non manda una seconda richiesta.
- **Orario appena preso** (errore `23P01` o `fuori_orario`/`chiuso` per un cambio del salone): pannello "Questo orario è appena stato preso", orari ricaricati, il cliente resta al passo 2 con il barbiere scelto.
- Gli altri rifiuti del trigger (`gia_prenotato`, `troppo_avanti`, `nel_passato`, `troppe_modifiche`) hanno un testo italiano ciascuno, scritto una volta in `src/lib/prenotazione/errori.ts`; un codice sconosciuto dà un messaggio generico con "Riprova". `gia_prenotato` offre "Vedi l'appuntamento".
- Se l'orario scelto è dentro il limite di disdetta (per esempio fra due ore con limite 3), la conferma lo dice prima del tocco: "Da qui non potrai più spostarlo o disdirlo dall'app".
- Gli orari si ricaricano al ritorno in primo piano e ogni 60 secondi finché il passo 2 è aperto.
- Prezzi in euro con la virgola (`22,00 €` nel riepilogo, `22€` nell'elenco come nelle schermate), date e ore nel fuso del salone, 24 ore.
- Dalla conferma, "Fine" porta alla Home, che mostra il nuovo prossimo appuntamento (cache invalidata).

## Appuntamenti (schermate 14 – 16)

Rotte in `src/app/appuntamenti/` (sopra il menu, con il pulsante indietro): elenco e `[id]`. Si aprono dalla card in Home e dal Profilo ("I tuoi appuntamenti").

- **Funzione `miei_appuntamenti()`**: gli appuntamenti del cliente con i nomi di servizio e barbiere anche se disattivati (oggi la RLS li nasconde: è il ripiego annotato nella tappa 1), lo stato, il prezzo e `modificabile_fino` (inizio meno il limite). Solo i propri, `security definer` filtrata su `auth.uid()`.
- **Elenco**: due schede, Prossimi e Passati. Il primo prossimo è la card oro con "Aggiungi al calendario" e "Sposta"; gli altri sono righe. I passati (svolti, mancati, annullati, con l'etichetta) hanno "Riprenota", che porta al passo 2 con lo stesso servizio e barbiere (se uno dei due non è più attivo: al passo 1 o con "Chiunque", con una riga che lo spiega). "+ Nuova prenotazione" in basso. Stato vuoto con invito a prenotare, skeleton durante il caricamento.
- **Dettaglio**: giorno e ora grandi, "Puoi spostarlo o disdirlo da qui fino alle 14:30 di giovedì", servizio, barbiere, durata, "Da pagare in salone", "Al calendario", "Indicazioni", "Sposta", "Disdici". Oltre il limite, al posto di Sposta e Disdici: "Chiama" e "Scrivi su WhatsApp" (contatti del salone, se ci sono).
- **Disdetta**: pannello dal basso "Disdici?" con "Sì, disdici" e "No, lo tengo"; chiama `annulla_appuntamento`. Dopo, l'elenco si aggiorna e compare un avviso breve "Appuntamento disdetto".
- **Sposta**: porta al passo 2 con servizio e barbiere dell'appuntamento e una riga in alto "Stai spostando: gio 10 · 17:30". "Conferma" chiama `sposta_appuntamento`. Il barbiere si può cambiare, il servizio no (T2-04): per un altro servizio si disdice e si prenota.
- Il limite (3 ore, F1-04) lo decide il server; l'app lo mostra con `modificabile_fino` e non lo calcola da sola. Se il server rifiuta con `oltre_limite` (per esempio il telefono ha l'ora sbagliata), l'app mostra i contatti.

### Spostare in modo atomico

Funzione `sposta_appuntamento(appuntamento, nuovo_inizio, nuovo_barbiere)`, `security definer`, in una sola transazione:

1. blocca l'appuntamento (`for update`) e controlla che sia del cliente, `prenotato`, futuro ed entro il limite;
2. lo annulla con motivo `spostato`;
3. inserisce il nuovo appuntamento come farebbe il cliente (stesse regole, stesso trigger), con `sostituisce_id` che punta al vecchio;
4. se l'inserimento fallisce per qualunque motivo, la transazione torna indietro e il vecchio appuntamento resta com'era.

Così il vecchio orario si libera solo se il nuovo è confermato, e il nuovo può anche sovrapporsi al vecchio (spostare di un quarto d'ora). La regola "un solo appuntamento futuro per servizio" non scatta, perché il vecchio è già annullato dentro la stessa transazione. Il prezzo del nuovo è quello del listino al momento dello spostamento, come per una prenotazione nuova (requisiti: "il prezzo del momento della prenotazione"); la conferma lo mostra.

### Colonne nuove su `appuntamenti`

| Colonna               | Note                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `motivo_annullamento` | `disdetta_cliente`, `spostato`, `salone` (tappa 3 aggiunge `chiusura`); scritto dalle funzioni, serve ai testi delle notifiche |
| `sostituisce_id`      | l'appuntamento vecchio di uno spostamento; nello storico il cliente vede "spostato" e non due appuntamenti scollegati          |

## Aggiungi al calendario

- Telefono: modulo di sistema pre-compilato (`addEventWithForm` di `expo-calendar` 58) con titolo "Sfumatura da Galluccio", inizio, fine, indirizzo del salone, promemoria nessuno (li mandiamo noi). Su iPhone basta il permesso "solo aggiunta" (`writeOnlyAccess` nel plugin, iOS 17+): l'app non legge mai il calendario. Il permesso si chiede al primo tocco, con il testo del sistema in italiano. Su Android si verifica nella PR se il modulo di sistema chiede un permesso; se sì, si chiede al tocco.
- Sito: file `.ics` scaricato, generato nell'app (nessun dato al server).
- Nessun nome del cliente nell'evento: è nel suo calendario.

## Notifiche

### Permesso e schermata che lo spiega

- Dopo il primo accesso, prima della destinazione di ritorno, una schermata spiega cosa arriva ("Ti avvisiamo quando prenoti, sposti o disdici, e ti ricordiamo l'appuntamento il giorno prima e un'ora prima") con "Attiva le notifiche" e "Non ora". Solo "Attiva" apre la richiesta del sistema. È mostrata una volta per installazione (salvata in locale).
- Le regole degli store: la schermata non finge di essere la richiesta del sistema, ha un'uscita chiara e l'app funziona anche senza notifiche (App Store 4.5.4 e linee guida sui permessi; Android 13+ `POST_NOTIFICATIONS`, che compare solo dopo aver creato un canale).
- Con il permesso negato, la scelta delle notifiche nel profilo lo dice e porta alle impostazioni del sistema; le email di servizio arrivano comunque.
- Canali Android: "Appuntamenti" (conferme, spostamenti, disdette) e "Promemoria", con importanza predefinita, così il cliente li regola anche dal sistema.

### Dispositivi

- Tabella `dispositivi_notifiche`: utente, token, piattaforma, creato, ultimo uso. RLS: il cliente vede, aggiunge e toglie solo i propri; il token è unico (se un telefono cambia account, il token passa al nuovo account e il vecchio non riceve più nulla).
- L'app registra il token a ogni avvio con permesso concesso e sessione aperta (aggiorna "ultimo uso"). All'**uscita** lo toglie prima di chiudere la sessione; con l'eliminazione dell'account sparisce in cascata.
- Un token che il servizio di invio dichiara non più valido si cancella. Un token non usato da 180 giorni si cancella (minimizzazione, T2-08).

### Messaggi e testi

| Messaggio                   | Quando                                                        | Canale          | Spegnibile      |
| --------------------------- | ------------------------------------------------------------- | --------------- | --------------- |
| Prenotazione confermata     | inserimento di un appuntamento del cliente (anche dal salone) | notifica, email | no              |
| Appuntamento spostato       | `sposta_appuntamento` o spostamento dal salone (tappa 3)      | notifica, email | no              |
| Appuntamento disdetto       | disdetta del cliente                                          | notifica, email | no              |
| Il salone ha annullato      | annullamento dal salone (tappa 3, la coda è pronta ora)       | notifica, email | no              |
| Promemoria del giorno prima | alle 18:00 del giorno prima (impostabile, T2-07)              | notifica        | sì, dal profilo |
| Promemoria di un'ora prima  | 60 minuti prima (impostabile, T2-07)                          | notifica        | sì, dal profilo |

- Conferma, spostamento e disdetta arrivano anche sugli altri dispositivi del cliente e restano come ricevuta; sul telefono da cui il cliente ha appena agito, la notifica arrivata con l'app aperta non si mostra in primo piano (l'app ha già detto l'esito).
- Testi brevi e senza dati superflui, perché compaiono sullo schermo bloccato: giorno, ora, servizio e barbiere, mai cognome, prezzo o telefono. Esempio: "Domani alle 17:30 da Luigi · Sfumatura + barba. Se non puoi venire, sposta o disdici entro le 14:30."
- Il tocco su una notifica apre il dettaglio dell'appuntamento. Il messaggio porta solo `tipo` e `appuntamento_id`; l'app riconosce i tipi da un elenco chiuso e ignora il resto (mai un percorso preso dalla notifica).
- Email in italiano, semplici (testo e HTML minimo con il logo), mittente del dominio del salone (VPS-04), con indirizzo, "Aggiungi al calendario" (allegato `.ics`) e collegamento all'app. Sono messaggi di servizio (base giuridica: esecuzione del contratto): niente consenso, niente contenuto promozionale.
- Sul sito niente notifiche push (T2-03): i messaggi di servizio arrivano per email; la scelta delle notifiche spiega che i promemoria arrivano sull'app del telefono.

### Promemoria e casi rari

- I promemoria sono righe della coda con un'ora di invio. Si calcolano in ora locale del salone: "il giorno prima alle 18:00" resta alle 18:00 anche se nel mezzo cambia l'ora legale.
- Non si crea un promemoria la cui ora è già passata (prenotazione fatta alle 19:00 per il giorno dopo: niente promemoria del giorno prima; prenotazione fra 40 minuti: niente promemoria di un'ora prima).
- Spostare o annullare l'appuntamento toglie i promemoria in attesa e, se serve, ne crea di nuovi.
- Prima di spedire, il postino ricontrolla che l'appuntamento sia ancora `prenotato` con lo stesso inizio e che la preferenza del cliente sia ancora accesa: una coda vecchia non manda mai un promemoria sbagliato.
- Un promemoria in ritardo di oltre 30 minuti rispetto alla sua ora (per esempio il postino era fermo) non si manda: "domani alle 17:30" letto alle 9 del giorno stesso confonde. I messaggi di servizio, invece, partono anche in ritardo.
- Preferenze nel profilo: `promemoria_giorno_prima` e `promemoria_ora_prima`, accese di partenza (sono messaggi di servizio, non promozionali); aggiunte al `grant` di `update` per colonna di `profili`.

### La coda e il postino

- Tabella `private.coda_notifiche` (non esposta dall'API): destinatario, tipo, canale, appuntamento, ora di invio, stato (`in_attesa`, `inviata`, `fallita`, `annullata`), tentativi, errore. La riempiono **trigger su `appuntamenti`** dopo inserimento e aggiornamento, così vale per ogni strada (app, funzioni, gestionale della tappa 3, SQL del salone) e la riga di coda nasce nella stessa transazione dell'appuntamento: se la prenotazione fallisce, non resta un messaggio orfano.
- Il **postino** è un piccolo servizio Node nel compose (T2-02), fuori dall'API: si collega a Postgres con un ruolo proprio (`postino`) che può solo chiamare quattro funzioni private (prendere un lotto, segnare inviata, segnare fallita, togliere un token). Prende le righe con `for update skip locked`, quindi due postini insieme non mandano mai due volte lo stesso messaggio. Si sveglia con `LISTEN/NOTIFY` e comunque ogni 30 secondi.
- Push con il servizio scelto in T2-01 (proposta: Expo Push Service), email con l'SMTP di Sweego (VPS-02). Tentativi con attesa crescente (1, 5, 15 minuti), poi `fallita`. Le ricevute del servizio push si leggono dopo 15 minuti; `DeviceNotRegistered` cancella il token.
- Segreti (password del ruolo `postino`, credenziali SMTP, eventuale chiave del servizio push) in `/etc/galluccio/secrets/` come gli altri, mai nella repo né nell'app. Budget: al massimo 64 MiB e una frazione di core, dentro lo slice comune.
- Le righe `inviata`, `fallita` e `annullata` si cancellano dopo 30 giorni (T2-08), con la stessa pulizia notturna del registro degli accessi.

## Backend

Migrazioni del blocco 0020–0029 (il resto resta di riserva per le correzioni della revisione).

### 0020 · Orari liberi

- `private.orario_prenotabile(...)` con le regole di oggi (passo, fasce, chiusure, sovrapposizioni, preavviso, giorni prenotabili) e la regola sull'ora legale; `private.prepara_appuntamento` la usa, senza cambiare codici e messaggi d'errore di oggi.
- `impostazioni_salone.minuti_preavviso` (T2-05), aggiunto al grant di `update` per colonna.
- `public.orari_liberi(...)` come sopra, `security definer`, `stable`, `search_path` vuoto, eseguibile solo da `authenticated`; parametri controllati (giorni tra 1 e 14, data non nel passato, servizio esistente) con errori `P0001` e hint stabili.
- Indice a supporto se le misure lo chiedono (`appuntamenti (barbiere_id, periodo)` per gli appuntamenti non annullati; il vincolo GiST c'è già).

### 0021 · Spostare e appuntamenti del cliente

- Colonne `motivo_annullamento` e `sostituisce_id`; `annulla_appuntamento` scrive `disdetta_cliente`.
- `public.sposta_appuntamento(...)` e `public.miei_appuntamenti()` come sopra.
- **Limite anti abuso** (T2-06): al massimo `max_modifiche_giornaliere` (10, impostabile) tra prenotazioni, spostamenti e disdette per cliente in 24 ore; oltre, hint `troppe_modifiche`. Uno spostamento conta come una operazione sola. Protegge il salone da un cliente (o da un account rubato) che occupa e libera orari in continuazione e protegge la quota di email.

### 0022 · Notifiche

- `dispositivi_notifiche` con RLS e test per ruolo; preferenze dei promemoria su `profili`; ore dei promemoria su `impostazioni_salone` (`ora_promemoria_giorno_prima`, `minuti_promemoria_prima`), nel grant per colonna.
- `private.coda_notifiche`, trigger su `appuntamenti`, funzioni del postino nello schema `private`, ruolo `postino` senza login all'API.
- `esporta_miei_dati()` passa alla `versione` 2: aggiunge dispositivi (piattaforma, creato, ultimo uso; il token no, non serve alla persona ed è una credenziale), preferenze dei promemoria e messaggi degli ultimi 30 giorni (tipo, canale, quando).
- Pulizia dopo 30 giorni nella stessa funzione chiamata dal timer notturno.

### Test pgTAP

Per ogni funzione e tabella: un caso per ruolo (visitatore, cliente, altro cliente, barbiere, proprietario) e i casi rari (regola 12 e "regola di Matteo"):

- orari liberi: passo che non divide la fascia, servizio più lungo della fascia, fascia di un solo passo, pausa a metà, chiusura di mezza giornata o di tutto il salone, barbiere disattivato o senza quel servizio, servizio spento, `giorni_prenotabili` 0 e 1, preavviso 0 e più lungo di un giorno, giorno del passaggio all'ora legale e all'ora solare con fasce che toccano le 2:00–3:00, fuso del salone diverso da quello del database, mezzanotte, ultimo giorno prenotabile, parametri assurdi (14 giorni più uno, data nel passato, servizio inesistente);
- nessun dato di altri nella risposta (solo barbiere e inizio, colonne controllate);
- spostamento: proprio e altrui, annullato, passato, oltre il limite, sullo stesso orario, sovrapposto al vecchio, verso un orario occupato o chiuso (il vecchio resta intatto), cambio di barbiere, servizio spento nel frattempo, prezzo cambiato nel frattempo;
- limite anti abuso al confine (10 sì, 11 no, dopo 24 ore di nuovo sì);
- coda: un messaggio per ogni evento, promemoria non creati se l'ora è passata, tolti con disdetta e spostamento, rispettate le preferenze, nessuna riga per chi non ha account, cascata all'eliminazione dell'account;
- permessi: la fotografia `0006_permessi.test.sql` aggiornata con le funzioni, la tabella e le colonne nuove; il ruolo `postino` può solo le sue quattro funzioni.

### Prova di robustezza (`npm run db:stress`)

- **Equivalenza** tra `orari_liberi` e trigger: impostazioni, fasce e chiusure casuali (comprese le settimane con il cambio dell'ora), poi ogni orario restituito si prenota (in transazioni annullate) e un campione di orari non restituiti viene rifiutato.
- **Orari liberi sotto carico**: 30 clienti leggono e prenotano insieme; nessun orario restituito si sovrappone a un appuntamento già confermato nello stesso istante; chi perde riceve `23P01`.
- **Spostamenti in parallelo**: 20 sessioni spostano lo stesso appuntamento su orari diversi (uno solo passa, mai due appuntamenti attivi); spostamento contro disdetta dello stesso appuntamento; spostamento verso un orario che un altro cliente sta prenotando; spostamento durante l'eliminazione dell'account; spostamenti incrociati di due clienti che si scambiano gli orari.
- **Coda**: dopo migliaia di prenotazioni, spostamenti e disdette casuali, invarianti: ogni appuntamento `prenotato` futuro ha al più un promemoria in attesa per tipo, nessun promemoria in attesa per un appuntamento annullato o spostato, nessun messaggio a chi non ha account. Due postini insieme sullo stesso lotto: ogni messaggio spedito una volta sola (servizio push finto che conta le richieste).
- **Prestazioni**: `orari_liberi` con "Chiunque" sotto i 150 ms, `miei_appuntamenti` con 1.000 appuntamenti sotto i 50 ms, presa di un lotto di 100 messaggi sotto i 50 ms con 100.000 righe in coda.

## Regole di dominio

- Nessun valore del salone nel codice: passo, giorni prenotabili, limite, preavviso, ore dei promemoria e limite anti abuso stanno in `impostazioni_salone`; servizi, barbieri, prezzi e orari nelle loro tabelle.
- Il server decide sempre: l'app mostra ciò che il server dice (orari, limiti, errori) e non ha una seconda copia delle regole.
- Date e ore mostrate nel fuso del salone, non in quello del telefono: un cliente in viaggio vede l'ora del salone.
- "Mattina" fino alle 13:00 locali esclusa, "Pomeriggio" dopo (valore del tema dell'app, non del salone: è solo un raggruppamento visivo).

## Privacy, sicurezza e store

Verifiche esplicite (regola 13), da ripetere nella revisione critica:

- **Minimizzazione**: `orari_liberi` non dice chi ha prenotato né perché un barbiere è chiuso; le notifiche non mostrano cognome, prezzo o telefono sullo schermo bloccato; l'evento del calendario non ha il nome del cliente.
- **Basi giuridiche**: conferme, spostamenti, disdette e promemoria sono messaggi di servizio (contratto); niente marketing in questa tappa. I promemoria sono spegnibili; i messaggi sull'appuntamento no (F1-12).
- **Nuovi dati personali** da riportare nell'informativa (ST-09), annotati in `decisioni-aperte.md`: token del dispositivo (fino all'uscita, all'eliminazione o a 180 giorni senza uso), preferenze dei promemoria, registro dei messaggi spediti (30 giorni).
- **Responsabili del trattamento** nuovi: il servizio di invio delle notifiche (T2-01) e, per forza, Apple (APNs) e Google (FCM), che consegnano ogni notifica; Sweego per le email (già in VPS-02). Contratti e trasferimenti fuori UE da riportare nell'informativa.
- **Diritti**: lo scarico dei dati include dispositivi, preferenze e messaggi (versione 2 del formato); l'eliminazione dell'account cancella token e coda in cascata.
- **Sicurezza**: funzioni `security definer` solo dove servono (orari degli altri, spostamento, appuntamenti con nomi disattivati), sempre con `search_path` vuoto e filtro su `auth.uid()`; il postino non passa dall'API e ha solo quattro funzioni; il tocco su una notifica non apre percorsi arbitrari; parametri delle rotte riletti e controllati.
- **App Store**: 4.5.4 (notifiche non necessarie al funzionamento, niente promozioni senza consenso), 5.1.1 (permessi chiesti al momento dell'uso: calendario al tocco, notifiche dopo la spiegazione, mai all'avvio), stringhe dei permessi in italiano e precise. **Google Play**: `POST_NOTIFICATIONS` su Android 13+, nessun `SCHEDULE_EXACT_ALARM` (i promemoria arrivano dal server, non dal telefono), scheda "Sicurezza dei dati" con gli identificativi del dispositivo (token) da aggiornare (ST-09).

## Prestazioni

- Passo 2 con gli orari pronti entro 1 secondo su rete 4G dal tocco su un barbiere (misura sul backend di prova), skeleton nel frattempo.
- Conferma della prenotazione: risposta del server sotto i 500 ms; il pulsante resta in caricamento, mai uno schermo bloccato.
- Notifica di conferma sul telefono entro 1 minuto dalla prenotazione (postino sveglio con `NOTIFY`).

## Criteri di accettazione

La tappa 2 è pronta quando, su Android e sito (iPhone sul simulatore iOS di EAS finché non c'è l'account Apple; sul simulatore le notifiche push non arrivano e si provano su Android):

1. Un cliente prenota in tre passi, con un barbiere o con "Chiunque", vedendo solo orari liberi; un orario in una chiusura, fuori orario o già preso non compare mai.
2. Due telefoni che confermano lo stesso orario: uno lo ottiene, l'altro vede "Questo orario è appena stato preso" e gli orari aggiornati.
3. "Prendilo" sul primo posto libero prenota con un tocco più la conferma.
4. Il cliente vede prossimi e passati, riprenota un passato al passo 2, aggiunge un appuntamento al calendario del telefono e, sul sito, scarica il file del calendario.
5. Il cliente sposta un appuntamento: il nuovo è confermato e solo allora il vecchio orario torna libero; se il nuovo orario viene preso a metà, il vecchio resta suo.
6. Il cliente disdice entro il limite; oltre il limite vede "Chiama" e "Scrivi su WhatsApp". Cambiando il limite nel database da 3 a 5 ore, l'app lo rispetta senza aggiornamenti.
7. Dopo il primo accesso compare la schermata che spiega le notifiche; con "Non ora" l'app funziona tutta.
8. Con il permesso concesso arrivano sul telefono la conferma entro un minuto e i promemoria del giorno prima e di un'ora prima; toccandoli si apre l'appuntamento. Spegnendo un promemoria nel profilo, quello non arriva più.
9. Conferma, spostamento e disdetta arrivano anche per email, anche con le notifiche negate.
10. Spostando o disdicendo, i promemoria del vecchio orario non arrivano.
11. Uscendo dall'account, quel telefono non riceve più notifiche dell'account.
12. La Home mostra il prossimo appuntamento con "Aggiungi al calendario" e "Sposta" funzionanti.
13. Lo scarico dei dati contiene dispositivi, preferenze e messaggi degli ultimi 30 giorni.
14. Ogni schermata usa solo token e componenti, ha skeleton durante il caricamento e un messaggio con "Riprova" senza rete; VoiceOver e TalkBack leggono orari e pulsanti ("Giovedì 10 dicembre, 17:30, libero"); testo al 200% leggibile.
15. `npm run verify`, `db:test`, `db:controlli` e `db:stress` passano; la revisione critica della tappa è fatta e i problemi trovati sono corretti.

## Decisioni di questa tappa

Scritte in [`../decisioni-aperte.md`](../decisioni-aperte.md), sezione "Tappa 2":

- **T2-01** servizio di invio delle notifiche push: Expo Push Service o FCM e APNs diretti (scelta di Matteo).
- **T2-02** chi spedisce: un piccolo servizio "postino" nel compose.
- **T2-03** notifiche sul sito: niente push, messaggi di servizio per email.
- **T2-04** spostare cambiando barbiere: sì, il servizio no.
- **T2-05** preavviso minimo per prenotare: 30 minuti, impostabile (conferma di Luigi).
- **T2-06** limite anti abuso: 10 operazioni in 24 ore, impostabile.
- **T2-07** ore dei promemoria: 18:00 del giorno prima e 60 minuti prima, impostabili.
- **T2-08** conservazione: messaggi spediti 30 giorni, token fino a 180 giorni senza uso.
- **T2-09** aggiungi al calendario: modulo di sistema con permesso di sola aggiunta, file `.ics` sul sito.
- **T2-10** orari liberi solo con un account.
