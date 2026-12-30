# Tappa 3: agenda del salone

Specifica della terza tappa. Riprende [`requisiti-prodotto.md`](requisiti-prodotto.md) (sezioni "Chi può fare cosa", "Gestionale" fino a "Salone", "Notifiche ed email", "Privacy, sicurezza e store") e non la ripete: qui c'è solo ciò che serve per costruire e provare la tappa. Regole visive in [`../../DESIGN.md`](../../DESIGN.md), parole in [`../../CONTEXT.md`](../../CONTEXT.md), schermate 22–29, 35–42 e 46 in [`../../design/riferimenti/`](../../design/riferimenti/) (`proprietario-calendario-ipad.jpg`, `proprietario-calendario-telefono.jpg`, `proprietario-chiusure-fine-giornata.jpg`, `proprietario-appuntamenti-avvisi.jpg`, `proprietario-salone-foto-numeri.jpg`, `sito-gestionale-clienti.jpg`). Il piano con le PR è in [`../piano/tappa-3-agenda.md`](../piano/tappa-3-agenda.md).

Stato: rivista il 13/12/2026 dalla revisione critica del piano (regole 10 e 18, report `handoff/tappa-3/REVISIONE-piano.md` nella cartella del progetto) e corretta; pronta per lo sviluppo. Migrazioni riservate: blocco **0030–0044** (0030–0037 previste qui, il resto per le correzioni delle revisioni). Le correzioni della 0.2 che arrivano dalle prove di Matteo usano numeri dal 0045, assegnati dal coordinatore.

## Obiettivo

Alla fine della tappa Luigi e i barbieri lavorano con l'agenda dell'app al posto di quella di carta: vedono tutti gli appuntamenti di oggi e della settimana, segnano un appuntamento a chi telefona o passa in salone (anche se non ha l'app), lo spostano o lo annullano, chiudono i giorni di un'assenza avvisando i clienti, e Luigi cambia da solo servizi, prezzi, barbieri, orari, contatti e regole delle prenotazioni, senza passare dal database.

Il cliente non vede niente di nuovo, tranne i messaggi che il salone gli manda (spostamento, annullamento, chiusura, appuntamento fisso).

## Chi è coinvolto

| Persona      | Cosa fa in questa tappa                                                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proprietario | Tutto il gestionale: agenda, nuovo appuntamento, fissi, chiusure e assenze, orari e periodi, servizi e prezzi, barbieri, contatti, regole delle prenotazioni, accessi |
| Barbiere     | Agenda di tutti, nuovo appuntamento, sposta, annulla, segna non venuto, appuntamenti fissi; vede orari e chiusure ma non li cambia (F1-07); sceglie le sue notifiche  |
| Cliente      | Riceve i messaggi del salone; tutto il resto come nella 0.2                                                                                                           |
| Matteo       | Prova la tappa con la guida passo-passo, con due account di staff (proprietario e barbiere) e uno di cliente                                                          |

## Dentro e fuori

Dentro:

1. **Il gestionale nell'app**: chi ha un ruolo vede il gestionale al posto del menu del cliente, con Agenda, Clienti, Avvisi e Salone (il barbiere senza Avvisi); barra laterale da 900 punti, barra in basso sotto.
2. **Agenda** (schermate 22–26): giorno con una colonna per barbiere, settimana di un barbiere, elenco; un barbiere alla volta sul telefono in verticale; riga dell'ora attuale; pause e chiusure tratteggiate; aggiornamento da sola quando un cliente prenota, sposta o disdice.
3. **Dettaglio dell'appuntamento** dal gestionale: chiama, WhatsApp, sposta (anche su un altro barbiere o un altro servizio), annulla, segna come non venuto, storico delle modifiche.
4. **Nuovo appuntamento** (schermate 27 e 46): "Chi viene?" con i clienti dell'app e quelli senza app, oppure un nome nuovo; servizio, barbiere, giorno e ora tra gli orari liberi o a mano, anche fuori orario.
5. **Appuntamento fisso** (schermata 28): ogni 1–4 settimane fino a una data, con l'anteprima delle date.
6. **Chiusure e assenze** (schermate 38, 41, 42): annulla e avvisa, riepilogo con chi è da chiamare, riapertura.
7. **Salone** (schermate 35–37 e 38 per gli orari): orari base e periodi, appuntamenti finiti fuori orario, festività proposte, servizi e prezzi, barbieri con foto, contatti e mappa, regole delle prenotazioni, chi può entrare, il mio account.
8. **Notifiche ai barbieri**: nuova prenotazione, spostamento e disdetta fatti da un cliente sui suoi appuntamenti, spegnibili.
9. **Backend**: migrazioni 0030–0037, testi nuovi del postino, `.ics` di annullamento, allarmi della VPS.
10. **Dalla tappa 2** (report finale): cambio di servizio con il messaggio al cliente, dati dello staff nello scarico, il barbiere che vedeva per sempre il profilo intero dei clienti passati, `appuntamenti_fuori_orario` allineata alla RLS, conservazione di nome e telefono di chi non ha l'app (T2-12), allarmi su postino e quota email, `.ics` con `METHOD:CANCEL`, digest dell'immagine del postino.

Fuori, e dove va:

| Cosa                                                                                               | Tappa          | Perché                                                                                                          |
| -------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------- |
| "Proponi un altro barbiere" nelle chiusure                                                         | —              | Scelta di Matteo (T3-02): solo annulla e avvisa; un altro barbiere si sceglie a mano dall'agenda                |
| Conferma di fine giornata, timbri, carta, QR del premio                                            | 4              | Fedeltà. In questa tappa "Segna come non venuto" scrive solo lo stato `mancato`, che non darà il timbro         |
| Scheda cliente, elenco dei clienti con i filtri, collegare un cliente senza app al suo account     | 4              | Fedeltà (F1-16). In questa tappa la voce "Clienti" mostra "Arriva nella prossima versione"                      |
| Avvisi pronti e personalizzati                                                                     | 5              | Con il tetto mensile e il consenso. La voce "Avvisi" mostra "Arriva nella prossima versione"                    |
| Calendari collegati, foto dei lavori, vetrina, numeri del salone, carta fedeltà nelle impostazioni | 5 (4 la carta) | Contenuti e numeri; le righe di Salone ci sono, con "Arriva nella prossima versione"                            |
| Gestionale senza rete con modifiche messe in coda                                                  | —              | Una modifica all'agenda fatta senza rete rischia di sovrapporsi a una prenotazione: senza rete si legge e basta |

## Il gestionale nell'app

- **Chi lo vede.** Il ruolo lo dice il database: `mio_ruolo()` restituisce se l'account è proprietario e la scheda del barbiere collegata, o niente. Luigi è tutte e due le cose: proprietario e barbiere con la sua colonna in agenda, le sue notifiche e le sue preferenze. Un barbiere senza scheda collegata o disattivato non ha accesso (come le policy, `private.barbiere_corrente()`). L'app legge il ruolo all'avvio e a ogni ritorno in primo piano: se cambia (ruolo tolto mentre l'app è aperta), torna al menu del cliente. Il ruolo nell'app decide solo cosa mostrare: i permessi restano nel database (ADR 0002).
- **Rotte.** Gruppo `src/app/(gestionale)/` con `agenda/`, `clienti.tsx`, `avvisi.tsx`, `salone/`. Un cliente che apre un indirizzo del gestionale va alla Home; uno staff che apre la Home del cliente va all'agenda. La pagina pubblica del sito resta quella del cliente per chi non è entrato.
- **Menu.** Sotto 900 punti la barra del menu in basso con Agenda, Clienti, Avvisi, Salone (il barbiere: Agenda, Clienti, Salone). Da 900 la barra laterale delle schermate 22–23: logo, "Nuovo appuntamento", le voci, il mini calendario del mese e, dalla tappa 4, la card "Fine giornata". Componente nuovo del design system `BarraLaterale`.
- **Il mio account.** In Salone, una riga apre il profilo dello staff: nome, uscire, notifiche (le sue preferenze), scaricare i propri dati, informativa, eliminare l'account. Un barbiere può eliminare il proprio account come un cliente: ruolo e collegamento alla scheda si tolgono da soli, la scheda e i suoi appuntamenti restano al salone (App Store 5.1.1(v), GDPR art. 17). Solo l'ultimo proprietario non può: l'app dice di dare prima il ruolo a un altro (hint `ultimo_proprietario`). Cambia il rifiuto `account_staff` della 0029.
- **Staff che è anche cliente.** Luigi e i barbieri non prenotano per sé dal menu del cliente: se vogliono un appuntamento personale lo segnano dall'agenda come per chiunque. Lo staff resta un cliente per il database (può avere appuntamenti personali), ma l'app non mostra le schermate del cliente a chi ha un ruolo.
- **Senza rete.** L'agenda mostra l'ultima lettura con l'avviso "Dati non aggiornati" e i pulsanti che scrivono sono spenti con il motivo; nessuna modifica in coda. Niente copia sul telefono degli appuntamenti (T1-22 vale solo per i dati pubblici del salone).

## Agenda (schermate 22 – 26)

Una sola schermata, `src/app/(gestionale)/agenda/index.tsx`, che si adatta alla larghezza come in [`DESIGN.md`](../../DESIGN.md#schermate-che-si-adattano).

| Larghezza        | Vista "Giorno"                                                                            | Altre viste                             |
| ---------------- | ----------------------------------------------------------------------------------------- | --------------------------------------- |
| Compatta, < 600  | Striscia dei giorni, pillole dei barbieri ("Tutti" apre l'elenco), una colonna sola       | "Elenco" (Giorno · Elenco nei segmenti) |
| Media, 600 – 899 | Una colonna per barbiere, intestazione ridotta, nessuna barra laterale                    | "Settimana" di un barbiere, "Elenco"    |
| Larga, ≥ 900     | Barra laterale con mini calendario; una colonna per barbiere con "N oggi · libero alle …" | "Settimana" di un barbiere, "Elenco"    |

- **Intestazione**: occhiello "Oggi · N appuntamenti" (non per un barbiere solo nei giorni passati o nella settimana, T5-10), titolo con il giorno ("Giovedì 10 dicembre"), frecce, "Oggi", segmenti delle viste. Sul telefono il pulsante "+" galleggiante per il nuovo appuntamento.
- **Griglia**: dall'inizio della prima fascia del giorno alla fine dell'ultima di tutti i barbieri mostrati (con almeno un'ora prima e dopo gli appuntamenti fuori orario), un'etichetta ogni ora, altezza di un quarto d'ora fissa (token nuovo `agenda.quarto`, 18 punti sul telefono, che cresce con il testo grande). Le pause (spazio tra due fasce) e le chiusure sono tratteggiate con la parola "Pausa" o "Assenza"/"Chiuso" (mai il motivo della chiusura, che può essere personale: lo vede solo nella schermata delle chiusure chi lo può vedere).
- **Blocchi** (componente `BloccoAgenda`, raggio 8): nome breve del cliente ("Luca B."), ora e servizio; sotto i 38 punti di altezza una riga sola. Passato attenuato, in corso in oro, futuro `superficie-alta`, fisso con l'icona della ripetizione, fuori orario con un filo tratteggiato e l'icona di avviso, cliente senza app senza segni speciali (lo dice il dettaglio). Annullati non si mostrano nella griglia (si vedono nell'elenco con il filtro "Annullati"). Due appuntamenti dello stesso barbiere non si sovrappongono mai (vincolo del database), quindi nessun blocco affiancato.
- **Ora attuale**: riga con il pallino oro e l'ora, aggiornata ogni minuto (un solo timer per la schermata, non uno per blocco); all'apertura di oggi la griglia scorre fino a un'ora prima di adesso.
- **Posti liberi** (T3-10): sotto il nome del barbiere "7 oggi · libero alle 16:00", cioè il primo orario libero di oggi per il servizio più breve attivo. L'occhiello della giornata conta gli appuntamenti e non i "posti liberi" delle anteprime: un numero di posti dipende dal servizio e confonderebbe. Prima e dopo rispetto alla schermata 22 nella PR dell'agenda (regola 5).
- **Settimana di un barbiere** (schermata 23): sette colonne (solo i giorni con una fascia o un appuntamento, quindi di solito martedì–sabato), pillole dei barbieri in alto.
- **Elenco**: gli appuntamenti del giorno in ordine di ora, con barbiere, servizio, stato e i filtri "Tutti", uno per barbiere, "Annullati". È anche la vista accessibile: con lo screen reader acceso l'agenda si apre sull'elenco (la griglia resta raggiungibile), perché una griglia di blocchi posizionati si legge male.
- **Navigazione**: frecce e striscia dei giorni; sul telefono anche lo scorrimento orizzontale tra i giorni (Reanimated, sul thread UI). Il giorno, la vista e il barbiere scelti stanno nei parametri della rotta, così il tasto indietro e il sito funzionano e un tocco su una notifica apre il giorno giusto.
- **Tempo reale** (T3-03): l'agenda aperta riceve un segnale quando cambia un appuntamento del giorno o della settimana mostrati e rilegge solo quel pezzo. Se il segnale non arriva (rete, Realtime giù) rilegge comunque ogni 60 secondi e al ritorno in primo piano. Una modifica fatta da questo telefono aggiorna la cache subito, senza aspettare il segnale.
- **Skeleton**: colonne e blocchi a forma di agenda durante la prima lettura; cambiando giorno resta la griglia e i blocchi si attenuano finché arriva la lettura nuova (niente lampi).

### Dettaglio dell'appuntamento (schermata 26)

Pannello dal basso sul telefono, finestra centrata da 900 punti, rotta `agenda/[id]` (così si apre anche da una notifica e dal sito con un indirizzo).

- In alto avatar con le iniziali, nome e cognome, e una riga sotto: per un cliente dell'app "Cliente dal 2023 · 14 tagli · mai mancato" (conteggi senza date di nascita né email); per uno senza app "Senza app · 3 tagli". Righe: Quando ("Oggi · 17:30 – 18:30"), Servizio con prezzo, Barbiere, e "Fisso: ogni giovedì" se fa parte di una serie, "Fuori orario" se lo è. La riga "Carta fedeltà" arriva con la tappa 4.
- Azioni: **Chiama** e **WhatsApp** (solo se c'è un telefono: del profilo per i clienti dell'app, quello scritto dal salone per gli altri), **Sposta**, **Annulla** (in rosso, con il pannello di conferma che dice "Avvisiamo Marco con una notifica e un'email" o "Marco non ha l'app: per avvisare, chiama tu"), e da un'ora prima dell'inizio **Segna come non venuto** (e "Era venuto" per tornare indietro, fino alla conferma di fine giornata della tappa 4).
- **Storico** (T3-08): "Prenotato dall'app · 2 dic 18:04", "Spostato da Dario · ieri 18:02", "Servizio cambiato da Luigi". Solo nomi dello staff e del cliente stesso, niente altro.
- Un appuntamento passato o annullato mostra i dati e lo storico, senza azioni (tranne "Era venuto"/"Non venuto" nei limiti sopra).

### Spostare, cambiare servizio, annullare, non venuto

- **Sposta** apre lo stesso selettore del nuovo appuntamento con servizio, barbiere e giorno già scelti e la riga "Stai spostando: gio 10 · 17:30 con Luigi". Si possono cambiare ora, giorno, barbiere e servizio. Il vecchio orario si libera solo se il nuovo è valido (una sola transazione).
- **Cambio di servizio**: durata e prezzo diventano quelli del listino di adesso, e il cliente riceve il messaggio con il servizio nuovo (prima della tappa 3 il cambio non mandava niente: report finale della tappa 2). Un cambio di sola ora o barbiere non tocca il prezzo.
- Il cliente con l'app riceve **un solo messaggio** per ogni operazione, "Il salone ha spostato il tuo appuntamento" o "Il salone ha cambiato il tuo appuntamento", per notifica ed email (avviso del salone, T2-11). Nessun messaggio per i clienti senza app (il dettaglio lo ricorda: "Chiamalo tu").
- **Annulla**: motivo `salone`, messaggio "Il salone ha annullato il tuo appuntamento" con "Riprenota".
- **Segna come non venuto**: stato `mancato`, da un'ora prima dell'inizio (regola della 0028); nessun messaggio al cliente, né quando lo staff lo riporta a "Era venuto" (oggi il trigger della coda manderebbe "Prenotazione confermata": si corregge nella 0032). Lo stato serve alla tappa 4 (nessun timbro) e alla scheda cliente.

## Nuovo appuntamento (schermate 27, 46)

Rotta `agenda/nuovo` (anche con `?barbiere=…&inizio=…` dal tocco su uno spazio libero della griglia, che precompila barbiere, giorno e ora).

1. **Chi viene?** Un campo solo. Dalla seconda lettera (dalla terza cifra per un telefono) compaiono fino a 8 persone che corrispondono per nome, cognome o telefono, con le lettere scritte in oro: clienti dell'app, staff compreso ("Franco D. · …000 · 22 tagli") e clienti senza app già segnati dal salone ("Franco P. · senza app · 1 taglio"). Del telefono solo le ultime tre cifre: bastano a distinguere due persone con lo stesso nome, e la ricerca non diventa un elenco dei numeri di tutti i clienti (il numero intero è nel dettaglio dell'appuntamento). Prima di salvare, il riepilogo dice per chi è ("Per Franco D."), così non si conferma l'appuntamento al Franco sbagliato. L'ultima riga, tratteggiata, è "Usa «Antonio Ferrante» come nome nuovo": chiede nome e cognome separati (cognome facoltativo solo se il salone non lo sa: "Antonio" basta) e il telefono, facoltativo, nel formato dei contatti del salone. Se il telefono scritto corrisponde già a un cliente, lo propone ("È Franco P.?") con "No, è un'altra persona": padre e figlio possono avere lo stesso numero, quindi il telefono non è unico.
2. **Servizio**: elenco dei servizi attivi con durata e prezzo.
3. **Barbiere**: quelli attivi che fanno il servizio.
4. **Giorno e ora**: la striscia dei giorni e gli orari liberi del barbiere per quel servizio, come nel passo 2 del cliente ma senza preavviso e senza limite dei giorni prenotabili (`orari_liberi_salone`), più **"Scegli un'ora a mano"**: un selettore di ora e minuti (ogni 5 minuti). Un orario a mano fuori dall'orario del barbiere chiede conferma ("È fuori dall'orario di Luigi: lo segno lo stesso?"). Dentro una chiusura no: "Luigi è assente quel giorno" (per lavorare in un giorno chiuso si riapre la chiusura).
5. **Si ripete**: "Mai" di partenza; apre l'appuntamento fisso.

- "Salva appuntamento" si accende quando tutto è scelto; un secondo tocco non manda una seconda richiesta; il tasto indietro durante il salvataggio è fermato come nella prenotazione del cliente.
- Orario preso nel frattempo (`23P01`): pannello "Questo orario è appena stato preso" e orari ricaricati. Il cliente ha già un appuntamento a quell'ora (`23P01` sul vincolo del cliente): "Franco ha già un appuntamento a quell'ora" con "Vedi".
- Per un cliente dell'app non vale la regola "un solo appuntamento futuro per servizio" né il limite contro gli abusi: li decide il salone. Valgono sempre le sovrapposizioni.
- Il cliente con l'app riceve la conferma come se avesse prenotato da solo (requisiti) e i promemoria; il cliente senza app niente. Sotto il pulsante: "Senza l'app non riceve avvisi. Se un giorno si registra, lo colleghi dalla scheda cliente" (il collegamento arriva con la tappa 4).
- Il prezzo è quello del listino di adesso; nessun prezzo a mano in questa tappa.

### Clienti senza app (T3-06)

Oggi nome e telefono di chi non ha l'app stanno solo sull'appuntamento (`nome_cliente`, `telefono_cliente`): la seconda volta il salone li riscrive e nasce un doppione, e la pulizia dei 24 mesi (T2-12) non sa chi è la stessa persona. Da questa tappa:

- Tabella `clienti_senza_app` (nome, cognome, telefono facoltativo e non unico, creato da, ultimo appuntamento), leggibile e scrivibile solo dallo staff tramite le funzioni. L'appuntamento la indica con `cliente_senza_app_id`. La migrazione sposta nella tabella nuova i nomi scritti finora (`nome_cliente`, `telefono_cliente`: il nome intero in `nome`, una scheda per coppia nome e telefono uguali), svuota le due colonne su tutte le righe e le tiene vuote per sempre (vincolo).
- Un appuntamento ha al massimo uno tra `cliente_id` e `cliente_senza_app_id`; nessuno dei due vuol dire "anonimo" (account eliminato o dati cancellati dopo 24 mesi).
- **Conservazione** (T2-12): la pulizia notturna cancella la scheda 24 mesi dopo il suo ultimo appuntamento (svolto, mancato, annullato o futuro che sia: conta la data dell'appuntamento più lontano nel tempo); gli appuntamenti restano anonimi per i numeri del salone. Una scheda con un appuntamento futuro non si cancella mai.
- Dalla tappa 4 una scheda si potrà collegare a un account: i suoi appuntamenti passano al cliente e la scheda si cancella.

## Appuntamento fisso (schermata 28)

- "Ogni settimana", "Ogni 2", "Ogni 3", "Ogni 4"; il giorno è quello dell'appuntamento scelto; "Fino a" una data entro 12 mesi (T3-07), proposta a 6 mesi.
- **Anteprima** prima di salvare: ogni data con "Libero", "Salone chiuso: salta", "Luigi assente: salta", "Occupato: salta" (con chi c'è, per lo staff), "Fuori orario" (si crea solo se lo staff conferma tutta la serie fuori orario, come per il singolo). "Salva 28 appuntamenti" crea in una transazione solo le date libere.
- L'ora è quella locale del salone, uguale tutto l'anno anche quando cambia l'ora legale; una data che cade in un'ora locale inesistente o doppia (mai in pratica: il salone non lavora alle 2 di notte) si salta con il motivo.
- Il cliente con l'app riceve **un solo messaggio** per la serie ("Appuntamento fisso: ogni giovedì alle 12:30 con Luigi, fino al 25 giugno"), non uno per data; i promemoria arrivano per ogni appuntamento come sempre. Il database riconosce gli appuntamenti della serie dai dati (`serie_id`, motivo `serie`), non da variabili di sessione.
- **Modificare**: dal dettaglio di un appuntamento della serie, "Solo questo" (lo sposta o lo annulla come un appuntamento qualunque, e resta nella serie) oppure "Questo e i successivi" (cambia ora, barbiere, servizio o cadenza: la serie vecchia finisce il giorno prima, i suoi futuri si annullano con motivo `serie` e ne nasce una nuova con la stessa anteprima, in una transazione; un solo messaggio al cliente). **Fermare la serie**: annulla gli appuntamenti futuri della serie con un solo messaggio.
- Una chiusura creata dopo la serie annulla anche gli appuntamenti fissi che cadono dentro, come gli altri.
- Dieci giorni prima dell'ultima data, il dettaglio della serie mostra "Finisce il 25 giugno: rinnova" (stesso modulo con le date successive). Nessun rinnovo automatico. Il rinnovo si fa una volta sola e resta collegato alla serie che continua: fermare o cambiare quella vecchia vale anche per lui (migrazione 0051).

## Chiusure e assenze (schermate 38, 41, 42)

Solo il proprietario (F1-07). Rotta `salone/chiusure/`.

- **Elenco**: prossime e in corso, con "Luigi assente · 9 clienti avvisati, 2 da chiamare" o "Salone chiuso · Natale". Le passate in una sezione chiusa sotto. Il motivo (testo libero, facoltativo) ha l'aiuto "Non serve scrivere il motivo: basta 'Assenza'" perché può essere un dato sanitario.
- **Nuova** (schermata 41): chi manca (un barbiere o "Tutto il salone"), dal giorno al giorno; di partenza giornate intere, con "Solo alcune ore" per una mezza giornata. Prima di confermare: "9 appuntamenti in quei giorni · Vedi chi sono", l'anteprima del messaggio ("Appuntamento annullato. Giovedì Luigi non c'è: il tuo taglio delle 17:30 salta. Riprenota con un tocco, oppure chiamaci.") e il pulsante "Chiudi 2 giorni e avvisa 9 clienti". Annulla e avvisa è l'unica scelta (T3-02, decisione di Matteo). Se le email superano il budget del giorno (vedi "Postino"), l'anteprima lo dice: "12 riceveranno la notifica subito e l'email domani mattina".
- Senza appuntamenti nel periodo: "Nessun appuntamento in quei giorni" e "Chiudi 2 giorni".
- **Una transazione** (`chiudi_e_annulla`): blocca profili e clienti coinvolti e poi i barbieri, nello stesso ordine delle prenotazioni e dell'eliminazione dell'account (vedi 0035), inserisce la chiusura e annulla con motivo `chiusura` gli appuntamenti non annullati che la toccano. Una prenotazione che arriva nello stesso istante o finisce prima (e allora viene annullata) o dopo (e allora trova la chiusura): mai un appuntamento dentro una chiusura senza avviso.
- **Riepilogo** (schermata 42): tre numeri (avvisati, hanno riprenotato, da chiamare) e l'elenco con giorno, ora, nome, servizio e stato: "Ha riprenotato" (ha un appuntamento futuro preso dopo la chiusura), "Avvisato" (messaggio partito), "Da chiamare" (senza app, avviso non partito o non ancora riprenotato dopo 24 ore) con il pulsante per telefonare. Non c'è "l'ha letto": non lo sappiamo in modo affidabile (le ricevute push dicono solo che il telefono l'ha ricevuto).
- **Riaprire**: "Riapri i giorni di Luigi" cancella la chiusura (o la accorcia fino a oggi se è in corso); gli orari tornano prenotabili, gli appuntamenti annullati no.
- **Modificare** una chiusura: si riapre e se ne crea una nuova (allungare = nuova chiusura per i giorni in più, con il suo riepilogo). Niente modifica in place, che renderebbe il riepilogo ambiguo.
- **Festività** (OR-03): a dicembre, e quando si apre la schermata se l'anno prossimo non ha ancora chiusure del salone (prima però le feste rimaste di quest'anno, se da oggi a fine anno non ci sono chiusure del salone: T3-26), la sezione "Festività del 2027" propone le feste nazionali (comprese Pasquetta e, dal 2026, il 4 ottobre, legge 151/2025) e il santo patrono se è impostato nei contatti, come chiusure del salone già spuntate; il proprietario toglie quelle in cui lavora e conferma. Le date delle feste fisse stanno in una tabella del database, la Pasquetta si calcola; niente date nelle regole delle prenotazioni.

## Salone

Schermata 35 per l'elenco. Il proprietario vede tutte le righe; il barbiere vede "Orari, chiusure e assenze" in sola lettura, con le chiusure di tutti lette da `chiusure_salone` senza motivo (la RLS di oggi gli mostra solo le sue e quelle del salone, e non può nascondere una colonna), e "Il mio account". Le righe delle tappe successive ci sono, con "Arriva nella prossima versione".

### Orari, chiusure e assenze (schermata 38)

- Pillole "Salone", poi una per barbiere. Per ognuno l'**orario base** giorno per giorno ("Martedì – venerdì 9:00 – 13:00 · 15:00 – 19:30", "Lunedì chiuso") e sotto i **periodi** ("Natale · 1 – 31 dicembre · senza pausa") con le loro date.
- Modifica di un giorno: fasce con inizio e fine al quarto d'ora (fine fino a 24:00), "Aggiungi una fascia" (due fasce = pausa), "Riposo". "Copia su…" per gli altri giorni.
- Nuovo periodo: nome (con l'aiuto "non scrivere il motivo dell'assenza: per le assenze ci sono le chiusure", OR-01), date di inizio e fine (al massimo 366 giorni), settimana tipo; "Ripeti l'anno prossimo" crea una copia con le date di un anno dopo.
- **Salvataggio atomico** (`salva_orario`): tutta la settimana tipo (di un barbiere o del salone, base o di un periodo) si sostituisce in una transazione, così non si passa mai per uno stato intermedio con fasce che si accavallano o un giorno vuoto. Prima di salvare il server dice quanti appuntamenti finirebbero fuori orario (OR-02): "3 appuntamenti restano fuori dal nuovo orario: li trovi qui sotto". Il salvataggio chiede conferma e gli appuntamenti restano validi.
- **Fuori orario**: sezione in cima finché ce n'è uno, con `appuntamenti_fuori_orario`: per ognuno Sposta, Annulla (con avviso) o **Tieni** (resta com'è e non compare più nell'elenco: colonna `fuori_orario_ok`, che torna falsa se l'appuntamento si sposta).
- **Pulizia**: periodi finiti da più di 12 mesi e chiusure finite da più di 12 mesi si cancellano nella pulizia notturna (OR-01; il motivo di una chiusura può essere personale). I numeri del salone della tappa 5 non ne hanno bisogno.

### Servizi e prezzi (schermate 36, 37)

- Elenco in ordine (trascinando, o con "Sposta su/giù" per tastiera e screen reader), con durata, prezzo, chi lo fa e lo stato. "Aggiungi servizio".
- Modulo: nome, descrizione per i clienti, durata (a passi di 5 minuti, da 5 a 480), prezzo in euro con i centesimi, chi lo fa (avatar dei barbieri attivi, "Tutti"), visibile ai clienti. Spegnere un servizio (o toglierlo a un barbiere) lo toglie dalla prenotazione; gli appuntamenti futuri restano, ma il cliente non può più spostarli, solo disdirli (il trigger rifiuta `servizio_non_disponibile`): il pannello di conferma dice quanti sono e lo spiega.
- Un prezzo o una durata nuovi valgono per gli appuntamenti presi da quel momento; quelli già presi restano come sono (`prezzo_centesimi` già fisso; la durata sta nel `periodo` dell'appuntamento).
- Niente cancellazione di un servizio che ha appuntamenti: si spegne. Un servizio senza appuntamenti si può cancellare.

### Barbieri

- Elenco con foto, nome, ordine, attivo. Modulo: nome, foto (scatta o scegli dalla galleria, ritagliata quadrata e ridotta a 1024 punti in WebP sul telefono prima di caricarla, nome di file nuovo a ogni foto, il file vecchio cancellato dopo), servizi che fa, attivo. La specialità non c'è (T1-20).
- **Disattivare** un barbiere con appuntamenti futuri (T3-12): il server rifiuta (`appuntamenti_futuri`, con un trigger su `barbieri`, così vale anche per l'aggiornamento diretto) e l'app dice "Luigi ha 12 appuntamenti da oggi in poi: chiudi i suoi giorni per avvisare i clienti, poi disattivalo", con il collegamento alla nuova chiusura già compilata da oggi alla data dell'ultimo appuntamento. Disattivato, perde subito l'accesso al gestionale.
- Un barbiere nuovo nasce con l'orario del salone copiato come suo orario base (si cambia dopo), così non nasce senza orario.

### Contatti e mappa

Indirizzo, città, telefono, WhatsApp, Instagram, coordinate (con "Usa la posizione del salone" dalla mappa del telefono, facoltativo) e il santo patrono (giorno e nome) per le festività. Formati del database (migrazione 0013) controllati anche nell'app, con l'errore sotto il campo; la Home si aggiorna alla prossima lettura.

### Regole delle prenotazioni

Le impostazioni di oggi, con parole semplici e il valore attuale: "Orari ogni 15 minuti", "Si prenota fino a 60 giorni prima", "Almeno 30 minuti prima", "Si sposta o disdice fino a 3 ore prima", "Al massimo 10 prenotazioni, spostamenti e disdette al giorno per cliente", "Promemoria alle 18:00 del giorno prima e 60 minuti prima", fuso del salone (solo lettura). Limiti del database mostrati come minimo e massimo del controllo. Cambiare il passo degli orari avvisa che gli appuntamenti già presi restano dove sono.

### Chi può entrare (T3-13)

- Elenco di chi ha un ruolo: nome, email, ruolo e la scheda collegata (anche per un proprietario che è anche barbiere, come Luigi).
- **Aggiungere**: il barbiere si registra nell'app come un cliente qualsiasi e conferma l'email; poi Luigi scrive la sua email esatta, sceglie "Barbiere" e la sua scheda, oppure "Proprietario" con "È anche barbiere" e la scheda. Il server cerca solo l'email esatta, non suggerisce indirizzi, e risponde "Nessun account con questa email" senza dire altro. Un account con appuntamenti personali resta valido: gli appuntamenti restano suoi.
- **Togliere** l'accesso: il ruolo si cancella e il collegamento alla scheda pure; l'accesso al gestionale finisce subito (le policy leggono il ruolo a ogni richiesta). L'ultimo proprietario non si può togliere né trasformare in barbiere (hint `ultimo_proprietario`).
- Ogni aggiunta e rimozione resta nel registro delle modifiche (chi, cosa, quando).

## Notifiche e messaggi

### Al cliente (nuovi tipi nella coda)

| Cambiamento                                                | Messaggio                                                                             | Canale                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Lo staff inserisce un appuntamento per un cliente dell'app | "Prenotazione confermata" (come oggi: il cliente l'ha chiesta al banco o al telefono) | notifica; email se senza telefono               |
| Lo staff crea una serie per un cliente dell'app            | `serie_creata`: uno solo, con cadenza e fine                                          | notifica ed email (avviso del salone)           |
| Lo staff sposta (ora, giorno o barbiere)                   | "Il salone ha spostato" (come oggi)                                                   | notifica ed email                               |
| Lo staff cambia il servizio (con o senza spostamento)      | `modificata_dal_salone`: servizio, giorno e ora                                       | notifica ed email                               |
| Lo staff annulla                                           | "Il salone ha annullato" (come oggi), con Riprenota                                   | notifica ed email                               |
| Chiusura                                                   | `annullata_per_chiusura`: "Giovedì Luigi non c'è…"                                    | notifica ed email (email nel budget del giorno) |
| Lo staff ferma una serie o cambia "questo e i successivi"  | `serie_cambiata`: uno solo                                                            | notifica ed email                               |
| Segna come non venuto                                      | nessuno                                                                               | —                                               |

- Gli appuntamenti creati o annullati in blocco da una serie o da una chiusura non mandano anche i messaggi singoli: il trigger della coda li riconosce dai dati, che solo le funzioni scrivono (motivo `chiusura` → `annullata_per_chiusura`; inserimento con `serie_id` e motivo `serie` → nessun messaggio singolo, il messaggio unico lo mette la funzione). Niente variabili di sessione: in SQL chiunque può impostarle, e la revisione del piano le ha tolte (I1). I promemoria restano per ogni appuntamento.
- Le email di annullamento (dal salone, per chiusura, disdetta del cliente) allegano un `.ics` con `METHOD:CANCEL` e lo stesso `UID` dell'evento della conferma, così il calendario del cliente lo toglie da solo (report della tappa 2).
- Testi sullo schermo bloccato senza cognome, prezzo o telefono, come nella tappa 2; per la chiusura mai il motivo, solo "Luigi non c'è".

### Ai barbieri (T3-11)

- Al barbiere dell'appuntamento (anche a Luigi per la sua colonna): "Nuova prenotazione: Marco R., giovedì 17:30, Sfumatura + barba", "Spostato da Marco R.: …", "Disdetto: …". Se il cliente sposta da un barbiere a un altro, il primo riceve "Disdetto" e il secondo "Nuova prenotazione". Solo per le azioni del cliente dall'app (prenota, sposta, disdice), mai per quelle dello staff. Il nome nel testo è nome e iniziale del cognome.
- Preferenze del barbiere in "Il mio account": "Nuove prenotazioni" e "Spostamenti e disdette", accese di partenza, colonne nuove su `profili` (`avvisi_staff_prenotazioni`, `avvisi_staff_modifiche`). Solo notifica, mai email (quota di Sweego).
- La preferenza vale sempre, anche per una prenotazione presa poco prima dell'inizio: l'agenda aperta si aggiorna comunque da sola.
- Il tocco sulla notifica apre il dettaglio in agenda (`agenda/[id]`), con i tipi da un elenco chiuso come nella tappa 2.
- Tipi nuovi `staff_nuova`, `staff_spostata`, `staff_disdetta` nella coda, destinatario l'account collegato al barbiere; se il barbiere non ha un account collegato, nessuna riga. Al momento dell'invio il postino controlla che quell'account sia ancora collegato alla scheda con un ruolo: a chi ha perso l'accesso non arriva più niente.

## Permessi

| Azione nel database                                                    | Cliente    | Barbiere                   | Proprietario        |
| ---------------------------------------------------------------------- | ---------- | -------------------------- | ------------------- |
| Leggere tutti gli appuntamenti (con nome breve del cliente)            | no         | sì (`agenda_salone`)       | sì                  |
| Dettaglio con telefono e conteggi del cliente                          | no         | sì (`appuntamento_salone`) | sì                  |
| Cercare i clienti (nome, cognome, telefono, conteggi)                  | no         | sì (`cerca_clienti`)       | sì                  |
| Leggere la riga intera di un profilo (data di nascita, consenso)       | il proprio | no (tolto: T3-05)          | sì                  |
| Inserire, spostare, cambiare servizio, annullare, segnare non venuto   | no         | sì, con le funzioni        | sì, con le funzioni |
| Serie: creare, cambiare, fermare                                       | no         | sì, con le funzioni        | sì                  |
| Chiusure, orari, periodi, servizi, barbieri, contatti, regole, accessi | no         | no                         | sì                  |

- **Solo funzioni per scrivere** (T3-04). Il barbiere non ha `insert` né `update` diretti su `appuntamenti` come staff: scrive solo con le funzioni `salone_*`, che seguono l'ordine dei lock, scrivono lo storico e decidono i messaggi, e che il trigger riconosce dal marcatore `private.operazioni_salone` (vedi "Backend"). Un suo `insert` diretto (la policy del cliente vale anche per lui) è trattato come la prenotazione di un cliente. Anche il gestionale del proprietario usa solo le funzioni; le sue policy dirette di oggi restano (Studio, interventi a mano) e la guida dice che dall'app non si usano.
- **Il barbiere legge tutti gli appuntamenti** (F1-07): policy di `select` allargata ai barbieri attivi; nome e telefono dei clienti dell'app li riceve solo dalle funzioni, mai dalla riga intera di `profili` (T3-05). La policy di oggi "il barbiere vede il profilo dei suoi clienti" si toglie: il report della tappa 2 l'aveva segnata perché valeva per sempre, anche per i clienti di anni prima.
- `appuntamenti_fuori_orario` resta per lo staff; per il barbiere restituisce gli appuntamenti di tutti (coerente con la policy nuova), senza dati del cliente.
- Lo staff non può mai fare per conto del cliente ciò che è solo del cliente: preferenze delle notifiche, consenso alle promozioni (il proprietario può solo revocarlo, come oggi), eliminazione dell'account.

## Backend

Migrazioni del blocco 0030–0044; 0030–0037 previste qui, il resto per le correzioni delle revisioni. Ogni funzione nuova: `security definer` solo dove serve, `search_path` vuoto, parametri controllati con `P0001` e hint stabili, eseguibile solo da `authenticated` e controllata dentro con `private.e_staff()` o `private.e_proprietario()`. Ordine delle migrazioni rivisto dalla revisione del piano (`REVISIONE-piano.md`, I8): i clienti senza app prima delle operazioni del salone, e le operazioni divise in due.

**Tre regole che valgono per tutte le migrazioni della tappa** (revisione del piano, B1, B2, I1):

1. **Chi è "il salone" per il trigger.** `private.prepara_appuntamento` salta le regole del cliente solo per: chi non passa dall'API come utente (server, postino, Studio); il proprietario sulle sue policy dirette, come oggi; lo staff **dentro una funzione `salone_*`** (o di serie e chiusure). Le funzioni lo dichiarano con un marcatore non falsificabile: una riga in `private.operazioni_salone` con chiave `txid_current()`, scritta e tolta solo da funzioni `security definer` (nessun ruolo dell'API la può scrivere); `private.operazione_salone()` dice se c'è. Un barbiere che fa un `insert` diretto dall'API (la policy "il cliente prenota per sé" vale anche per lui) è trattato come un cliente: stesso trigger, stesse regole, prezzo e stato del listino.
2. **Le chiusure valgono per tutti.** Il controllo `chiuso` sta nel trigger di inserimento e in quello di aggiornamento (quando cambiano periodo o barbiere, o l'appuntamento torna `prenotato`) per ogni utente dell'API, proprietario compreso; lo salta solo il server. Così "mai un appuntamento dentro una chiusura" vale anche per le policy dirette del proprietario e per gli spostamenti in place.
3. **I messaggi in blocco si riconoscono dai dati**, non da variabili di sessione: motivo `chiusura` → `annullata_per_chiusura`; inserimento con `serie_id` → nessuna "confermata" (il messaggio della serie lo mette la funzione); annullamento con motivo `serie` (fermata o "questo e i successivi") → nessun messaggio singolo. Le colonne `serie_id`, `chiusura_id`, `cliente_senza_app_id`, `fuori_orario_ok` e i motivi restano fuori dai grant di `authenticated`: le scrivono solo le funzioni.

Nota pratica: un valore nuovo di un tipo (`alter type … add value`, per i motivi e i tipi di messaggio) non si può usare nella stessa transazione in SQL puro (vincoli, `insert`, funzioni `language sql`); nella migrazione si usa solo dentro funzioni PL/pgSQL, o si divide il file.

### 0030 · Staff, ruoli e lettura dell'agenda

- `public.mio_ruolo()`: `proprietario` (sì o no) e la scheda del barbiere collegata (o niente). Luigi è proprietario **e** barbiere: ha i due ruoli (`ruoli_utente` lo ammette già) e il collegamento alla sua scheda (revisione, B5).
- `private.e_staff()`: proprietario o barbiere attivo collegato; `private.barbiere_corrente()` vale anche per un proprietario collegato a una scheda.
- Nessuna policy di `select` su `appuntamenti` per i barbieri: l'agenda arriva solo dalle funzioni (la riga ha nome e telefono di chi non ha l'app; revisione della PR 1, T3-05); tolte le policy dei barbieri su `profili` e sugli appuntamenti dei loro clienti.
- `public.agenda_salone(dal date, giorni int, barbieri uuid[])` (1–7 giorni, staff): in una chiamata sola gli appuntamenti non annullati (id, barbiere, inizio, fine, stato, servizio, nome breve del cliente, tipo di cliente, serie, fuori orario), le fasce effettive (`private.fasce_effettive`), le chiusure come intervalli (senza motivo) e i primi posti liberi di oggi. Un `jsonb` per non fare quattro richieste (regola 16).
- `public.appuntamento_salone(id)` (staff): il dettaglio con telefono e conteggi del cliente (tagli svolti, mancati, cliente dal) e lo storico.
- `public.chiusure_salone(dal, al)` (staff): tutte le chiusure del periodo, il motivo solo per il proprietario. La RLS non nasconde una colonna, e oggi il barbiere non vede le assenze degli altri (revisione, I13).
- `elimina_account()`: un barbiere può eliminare il proprio account; ruolo e collegamento alla scheda si tolgono da soli (gli appuntamenti sono della scheda, non dell'account). Resta bloccato solo l'ultimo proprietario (hint `ultimo_proprietario`). App Store 5.1.1(v) e GDPR art. 17 (revisione, I5); sostituisce il rifiuto `account_staff` della 0029.
- `esporta_miei_dati()` versione 3 (una sola versione nuova nella tappa; le chiavi aggiunte dopo non la cambiano): per lo staff ruolo, scheda collegata, preferenze delle notifiche dello staff (dalla 0034) e le proprie voci del registro delle modifiche (dalla 0032).

### 0031 · Clienti senza app e ricerca

- `clienti_senza_app` come sopra (RLS: nessun accesso diretto, solo funzioni dello staff), `appuntamenti.cliente_senza_app_id` con `on delete set null`, vincolo "al più uno tra i due clienti". La migrazione sposta i dati vecchi (il nome scritto finora va intero in `nome`, senza indovinare dove finisce il cognome; una scheda per coppia nome e telefono uguali), svuota `nome_cliente` e `telefono_cliente` su tutte le righe e aggiunge il vincolo `nome_cliente is null and telefono_cliente is null` (le colonne si tolgono in una migrazione della tappa 4 dopo una release). `seed.sql`, `scripts/schermate.js` e gli script di stress che scrivono quelle colonne si aggiornano nella stessa PR.
- **Telefono non unico** (revisione, I2): padre e figlio possono avere lo stesso numero. La funzione che crea una scheda, se il telefono normalizzato esiste già (tra le schede o tra i clienti dell'app), si ferma con hint `telefono_esistente` e gli id trovati, così l'app chiede "È Franco P.?"; con `crea_comunque` la crea. Due barbieri che creano insieme la stessa persona si mettono in fila con un lock consultivo sul telefono normalizzato.
- `public.cerca_clienti(testo, limite)` (staff, 2–60 caratteri, limite fino a 20): clienti dell'app (staff compreso, per i suoi appuntamenti personali) e senza app, per nome, cognome o telefono (le cifre del testo, da 3 in su, confrontate con le cifre del telefono), ordinati per corrispondenza e ultimo appuntamento; restituisce id, tipo, nome, cognome, **ultime tre cifre** del telefono, tagli svolti, ultimo appuntamento (il telefono intero solo nel dettaglio: revisione, I10). Indici `pg_trgm` su nome e cognome normalizzati da una funzione `immutable` (`unaccent` non lo è) e su telefono; con `search_path` vuoto funzioni e operatori di `pg_trgm` e `unaccent` si qualificano con lo schema `extensions`.
- `private.pulisci_clienti_senza_app()` (24 mesi dall'appuntamento più lontano, T2-12), chiamata dalla pulizia notturna; toglie la scheda e rende anonimi gli appuntamenti. `public.elimina_cliente_senza_app(id)` per il proprietario (richiesta della persona).
- `esporta_miei_dati()`: niente da aggiungere per il cliente (le schede senza app non hanno un account).

### 0032 · Operazioni del salone: nuovo, annulla, non venuto

- Marcatore `private.operazioni_salone` e `private.operazione_salone()` (regola 1 sopra); trigger di inserimento e di aggiornamento con il controllo `chiuso` per tutti (regola 2).
- Registro `private.storico_appuntamenti` (appuntamento, chi, quando, azione, prima e dopo come `jsonb` ridotto: barbiere, servizio, inizio, stato). Scritto dai trigger su `appuntamenti` per ogni cambiamento di quelle colonne, con l'utente di `auth.uid()` (o "sistema" per postino e pulizie), così vale anche per le modifiche fatte da Studio. Si cancella con l'appuntamento; righe più vecchie di 24 mesi tolte dalla pulizia notturna (T3-08). All'eliminazione dell'account di un cliente il suo id nel registro si toglie (resta "il cliente").
- Colonna `appuntamenti.fuori_orario_ok` (scritta solo dalle funzioni): l'appuntamento è stato segnato fuori orario con la conferma dello staff. Nasce qui perché il trigger la legge (revisione, B4); la 0037 aggiunge "Tieni", che usa la stessa colonna.
- `public.orari_liberi_salone(servizio, barbiere, giorno, ignora)` (staff): come `orari_liberi` ma senza preavviso, limite dei giorni prenotabili e regole del cliente; `ignora` per lo spostamento.
- `public.salone_nuovo_appuntamento(cliente_id, cliente_senza_app_id, nuovo_cliente jsonb, servizio, barbiere, inizio, fuori_orario_ok)`: uno solo tra i tre modi di dire chi viene; crea la scheda senza app se serve (con `telefono_esistente` come nella 0031).
- `public.salone_annulla_appuntamento(id, versione)`, `public.salone_segna_mancato(id, mancato boolean)`. "Era venuto" (da `mancato` a `prenotato`) non manda "Prenotazione confermata" (oggi il trigger della coda la manderebbe, ramo "riattivato dal salone"); i promemoria si ricreano solo se l'appuntamento è ancora futuro (revisione, I3).
- **Per lo staff dentro le funzioni** il trigger salta preavviso, giorni prenotabili, `gia_prenotato` e limite contro gli abusi; restano sovrapposizioni, chiusure e (salvo `fuori_orario_ok`) fasce. Codice e messaggi d'errore di oggi invariati per i clienti.
- **Ordine dei lock**: profilo del cliente (se c'è) `for key share`, lock del cliente, lock dei barbieri (vecchio e nuovo) in ordine di id, riga `for update`. Lo stesso di `sposta_appuntamento` e `elimina_account`.

### 0033 · Operazioni del salone: sposta e cambia servizio

- `public.salone_modifica_appuntamento(id, nuovo_inizio, nuovo_barbiere, nuovo_servizio, fuori_orario_ok, versione)`: aggiorna in place (stesso id, così il cliente vede lo stesso appuntamento), ricalcola fine e prezzo se cambia il servizio. `versione` è `aggiornato_il` letto dall'app, confrontato dopo il `for update`: se nel frattempo un altro ha cambiato l'appuntamento, errore `appuntamento_cambiato` e l'app rilegge (due barbieri sullo stesso appuntamento).
- Coda: tipo `modificata_dal_salone` per il cambio di servizio; il cambio di sola ora o barbiere resta `spostata`. Il trigger `accoda_notifiche_aggiornamento` scatta anche su `servizio_id` (oggi no: un cambio di servizio con la stessa durata non manderebbe niente; revisione, I3).

### 0034 · Agenda in tempo reale e notifiche ai barbieri

- Trigger **per istruzione** su `appuntamenti` (tabelle di transizione) che manda con `realtime.send` sul canale privato `agenda` un solo segnale senza dati personali: `{giorni: ['2026-12-10'], barbieri: [id]}` (giorni locali vecchi e nuovi). Una chiusura o una serie mandano quindi un segnale, non uno per appuntamento (ogni `realtime.send` apre una sottotransazione). Policy su `realtime.messages`: riceve solo lo staff, solo il canale `agenda`, nessuno può mandare. La pubblicazione `supabase_realtime` resta senza tabelle (test), così Realtime non porta mai righe di `appuntamenti` né dati dei clienti (T3-03).
- **Prima di tutto la prova**, con la versione di Realtime del compose (2.177.1) e della CLI: canale privato, policy, e che un invio fallito (per esempio senza la partizione del giorno di `realtime.messages`, che crea solo un client connesso) dia solo un avviso e non faccia mai fallire la prenotazione. Se `realtime.send` o i canali privati non funzionano in self-hosted, si ripiega sulla sola rilettura ogni 30 secondi e la decisione si aggiorna.
- L'autorizzazione di Realtime si controlla all'iscrizione: a un barbiere tolto arrivano segnali (senza dati) fino alla scadenza della sessione. Accettabile, scritto nella guida.
- Tipi `staff_nuova`, `staff_spostata`, `staff_disdetta` nella coda, creati solo quando a cambiare è il cliente stesso (`auth.uid() = cliente_id`); destinatario l'account collegato alla scheda (anche il proprietario collegato, B5). Se il cliente sposta da Luigi a Dario, Luigi riceve "Disdetto" e Dario "Nuova prenotazione". Preferenze sul profilo, nel grant per colonna; il postino guarda al momento dell'invio la preferenza e che il destinatario sia ancora collegato a quella scheda con un ruolo.

### 0035 · Chiusure con avviso

- `motivo_annullamento` accetta `chiusura`; colonna `appuntamenti.chiusura_id` (`on delete set null`), scritta solo dalla funzione. Il trigger della coda mette `annullata_per_chiusura` per il motivo `chiusura` (regola 3).
- `public.anteprima_chiusura(barbiere, periodo)` (proprietario): appuntamenti coinvolti con nome breve, servizio, se il cliente ha l'app, e quante email partono oggi e quante domani per il budget del postino (vedi "Postino").
- `public.chiudi_e_annulla(barbiere, periodo, motivo)`. **Ordine dei lock completo** (revisione, B3): profili dei clienti coinvolti `for key share` e lock dei clienti in ordine di id, poi lock di tutti i barbieri coinvolti (tutti, per il salone) in ordine di id, poi rilettura; se dopo i lock compare un cliente nuovo (una prenotazione arrivata nel frattempo), la funzione ricomincia, al più tre volte. Bloccare solo i barbieri porterebbe allo stallo con `elimina_account`, che tiene il profilo e aspetta i barbieri, mentre la riga nuova della coda vuole il profilo. Poi inserimento, annullamenti con `chiusura` in blocco, un messaggio `annullata_per_chiusura` per appuntamento. Restituisce l'id.
- `public.riepilogo_chiusura(id)`: righe e conteggi come nella schermata 42, dallo stato della coda (`private.coda_notifiche`) e dagli appuntamenti futuri dei clienti.
- `public.riapri_chiusura(id)`: cancella o accorcia fino ad adesso; lock dei barbieri.
- Tabella `festivita_nazionali` (giorno e mese, nome) con le feste fisse e `public.festivita_proposte(anno)` con la Pasquetta calcolata e il patrono di `impostazioni_salone` (`patrono_giorno`, `patrono_mese`, `patrono_nome`, nel grant per colonna), meno le date già chiuse.
- Pulizia: chiusure e periodi finiti da più di 12 mesi.

### 0036 · Appuntamenti fissi

- Tabella `serie_appuntamenti` (cliente o cliente senza app, servizio, barbiere, giorno della settimana, ora locale, ogni N settimane 1–4, dal, fino al entro 12 mesi da `dal`, creata da, fermata il) e `appuntamenti.serie_id` (`on delete set null`). Lettura solo staff; scrittura solo funzioni.
- `public.anteprima_serie(...)`: per ogni data l'esito (`libero`, `chiuso`, `assente`, `occupato`, `fuori_orario`, `ora_non_valida`), con lo stesso calcolo del trigger (una sola fonte delle regole: `private.orario_prenotabile` con i controlli del salone).
- `public.crea_serie(...)`, `public.cambia_serie(serie, da_data, ...)`, `public.ferma_serie(serie, da_data)`: in una transazione, lock del profilo e del cliente e poi del barbiere, un solo messaggio (`serie_creata`, `serie_cambiata`). "Questo e i successivi" chiude la serie vecchia al giorno prima e ne crea una nuova (lo storico resta leggibile). Motivo `serie` per gli annullamenti, inserimenti con `serie_id`: nessun messaggio singolo (regola 3).
- `esporta_miei_dati()`: le serie del cliente (cadenza, ora, barbiere, servizio, fino a), come chiave nuova della versione 3.

### 0037 · Orari, regole e accessi dal gestionale

- `public.salva_orario(barbiere, periodo, fasce jsonb, conferma)` (proprietario): prende i lock dei barbieri coinvolti, sostituisce la settimana tipo in una transazione, calcola gli appuntamenti che finiscono fuori orario e, senza `conferma`, si ferma con hint `lascia_fuori` e il numero (rollback). "Tieni" scrive `fuori_orario_ok` (colonna della 0032), che torna falsa se l'appuntamento si sposta senza conferma; `appuntamenti_fuori_orario` esclude i tenuti.
- `public.salva_periodo(...)`, "ripeti l'anno prossimo" (copia).
- **Disattivare un barbiere** (T3-12): il rifiuto `appuntamenti_futuri` sta in un trigger su `barbieri` (il proprietario ha l'`update` diretto su `attivo`), sotto il lock del barbiere, così una prenotazione non entra tra il controllo e la disattivazione (revisione, I4). Copia dell'orario del salone per un barbiere nuovo (trigger all'inserimento, solo se non ha fasce).
- `public.staff()` (elenco con email, solo proprietario), `public.aggiungi_staff(email, proprietario boolean, barbiere uuid)` (solo account con l'email confermata; proprietario, barbiere collegato a una scheda, o tutti e due), `public.togli_staff(utente)`, con `ultimo_proprietario`, sotto un lock consultivo "staff", scritti nel registro (`private.storico_staff`, 24 mesi).
- `impostazioni_salone`: nessuna colonna nuova oltre al patrono (0035); il gestionale usa il grant per colonna di oggi.
- Questa migrazione arriva da un secondo thread: non ridefinisce le funzioni condivise (`prepara_appuntamento`, `accoda_notifiche`, `elimina_account`, `esporta_miei_dati`, funzioni di pulizia). Vedi il piano.

### Postino

- Testi dei tipi nuovi (`serie_creata`, `serie_cambiata`, `modificata_dal_salone`, `annullata_per_chiusura`, `staff_*`), riletti con la checklist anti "aspetto IA" (no-ai-slop, humanizer).
- `.ics` con `METHOD:CANCEL` e lo stesso `UID` (l'id dell'appuntamento) nelle email di annullamento e disdetta; l'evento della conferma usa già quell'`UID`, da verificare.
- **Budget giornaliero delle email delle notifiche** (revisione, B6): il piano gratuito di Sweego ha 100 email al giorno condivise con i codici di Auth. Il postino ne usa al massimo un numero impostabile (di partenza 60, variabile dell'ambiente), così una chiusura grande non blocca registrazioni e cambi di password. Oltre il budget la notifica push parte subito e l'email il mattino dopo; il riepilogo della chiusura segna "Da chiamare" chi non ha ricevuto niente.
- Notifiche ai barbieri solo push, canale Android nuovo `salone` ("Agenda del salone") creato solo sui telefoni dello staff.

### Infra

- Allarmi (T3-14): un controllo ogni 5 minuti sulla VPS (script in `infra/scripts/`, timer di systemd come la pulizia) che guarda il postino fermo (riga più vecchia in attesa oltre 10 minuti), gli eventi `postino_fermo`, `push_configurazione` e `smtp_configurazione` nei log del postino, e le email del giorno oltre 80 su 100 (Auth compresa). Avvisa Matteo con il canale di avvisi già usato sulla VPS (da chiedere al thread della VPS: oggi la VPS ha già "avvisi" per gli altri servizi), una volta per problema e non a ogni giro.
- Immagine di base del postino bloccata per digest (Renovate la aggiorna).

### Test pgTAP

Un file per migrazione (`0020_staff_agenda.test.sql` … `0027_orari_accessi.test.sql`), un caso per ruolo (visitatore, cliente, altro cliente, barbiere attivo, barbiere disattivato, barbiere senza scheda, proprietario, proprietario anche barbiere), più i casi rari (regola 12 e "regola di Matteo"):

- agenda: giorno del cambio dell'ora (23 e 25 ore), appuntamento a cavallo della mezzanotte, barbiere disattivato con appuntamenti passati, 7 giorni più uno, data assurda, nessun dato oltre il nome breve; il barbiere non legge più la riga intera di un profilo né la data di nascita; `chiusure_salone` senza motivo per il barbiere; `mio_ruolo` per Luigi proprietario e barbiere; eliminazione dell'account di un barbiere (ruolo e collegamento tolti) e dell'ultimo proprietario (rifiutata);
- operazioni del salone: fuori orario con e senza conferma, dentro una chiusura (rifiutato), sovrapposto (barbiere e cliente), cambio di servizio con prezzo nuovo, versione vecchia (`appuntamento_cambiato`), appuntamento già annullato o passato, segnare non venuto prima dell'ora, barbiere che modifica un appuntamento di un altro barbiere (sì), cliente che chiama le funzioni (`42501`), barbiere disattivato a metà (rifiutato), storico scritto per ogni strada (funzione, Studio, postino); **barbiere che fa un `insert` diretto per sé con prezzo 0, stato `svolto`, 12 ore, fuori orario o dentro una chiusura** (trattato da cliente: prezzo e stato del listino, regole del cliente); marcatore `private.operazioni_salone` non scrivibile da `authenticated`; proprietario che inserisce o sposta con le policy dirette dentro una chiusura (rifiutato); "Era venuto" prima dell'inizio (nessun messaggio); cambio di solo servizio con la stessa durata (un messaggio);
- clienti senza app: stesso telefono di un'altra scheda o di un cliente dell'app (`telefono_esistente`, poi creata con `crea_comunque`), ricerca per telefono con meno di 3 cifre, solo le ultime tre cifre nei risultati, staff tra i risultati, telefono malformato, nome vuoto o di soli spazi, 80 caratteri più uno, spostamento dei dati vecchi (coppie uguali, telefono vuoto), pulizia ai confini dei 24 mesi (un giorno prima, il giorno, un giorno dopo, con un appuntamento futuro), ricerca con accenti, apostrofi e prefisso `+39`, testo di una lettera o di 61, iniezione nel testo (`%`, `_`, `\`);
- tempo reale: segnale senza dati personali, uno per istruzione anche per 200 righe, solo lo staff lo riceve, un cliente non si iscrive al canale, nessuno lo manda dall'API, pubblicazione `supabase_realtime` senza tabelle, prenotazione che riesce anche se l'invio fallisce;
- notifiche ai barbieri: solo per le azioni del cliente, barbiere senza account collegato, proprietario collegato alla sua scheda, spostamento da un barbiere a un altro (due messaggi), preferenza spenta, account eliminato;
- chiusure: periodo che taglia un appuntamento a metà, chiusura del salone con barbieri diversi, chiusura già esistente sovrapposta, riapertura di una chiusura in corso, cliente senza app (da chiamare), riprenotazione dopo la chiusura, motivo mai nei messaggi né nell'agenda, messaggio `annullata_per_chiusura` dal motivo senza variabili di sessione, festività negli anni con Pasqua a marzo e ad aprile, 29 febbraio del patrono;
- serie: ogni cadenza, fine a 12 mesi più un giorno, settimane del cambio dell'ora (ora locale costante), date su chiusure e occupate, "questo e i successivi" a metà serie, fermare una serie con appuntamenti passati (restano), un messaggio solo per serie;
- orari e accessi: settimana tipo che si accavalla (rifiutata intera), conferma con appuntamenti fuori orario, "Tieni" e poi spostato, disattivare un barbiere con un appuntamento fra un minuto (anche con l'`update` diretto), email non confermata, proprietario anche barbiere, togliere l'ultimo proprietario, email con maiuscole e spazi, email inesistente, aggiungere due volte la stessa persona;
- permessi: `0006_permessi.test.sql` aggiornata con tabelle, funzioni, colonne e policy nuove.

### Prova di robustezza (`npm run db:stress`)

- **Staff contro clienti**: 30 clienti prenotano mentre 4 barbieri inseriscono e spostano sugli stessi orari; mai due appuntamenti sovrapposti, chi perde riceve `23P01`, mai `40P01`.
- **Due barbieri sullo stesso appuntamento**: 20 sessioni lo modificano insieme con la stessa versione; ne passa una, le altre ricevono `appuntamento_cambiato`.
- **Chiusura contro prenotazioni**: 30 clienti prenotano nei giorni che il proprietario sta chiudendo; invariante: nessun appuntamento `prenotato` dentro una chiusura, ogni annullato per chiusura ha il suo messaggio.
- **Chiusura durante l'eliminazione dell'account** di un cliente coinvolto (e mentre altri clienti prenotano): mai `40P01`, nessun messaggio a un account eliminato (revisione del piano, B3).
- **Barbiere che inserisce per sé dall'API** mentre altri prenotano: mai un appuntamento con prezzo o stato diversi da quelli del listino.
- **Serie contro prenotazioni**: una serie di 52 date creata mentre i clienti prenotano gli stessi giovedì; ogni data o è nella serie o è del cliente, mai tutte e due.
- **Orario salvato contro prenotazioni**: 20 salvataggi della settimana tipo mentre si prenota; nessuno stato intermedio visto da `orari_liberi`.
- **Eliminazione dell'account durante le operazioni dello staff** sui suoi appuntamenti: mai `40P01`, mai appuntamenti fantasma.
- **Coda**: invarianti della tappa 2 più "un messaggio solo per serie e per operazione dello staff", "nessuna notifica al barbiere per le azioni dello staff".
- **Prestazioni** con 4 barbieri, 21.000 appuntamenti di storico e 5.000 clienti: `agenda_salone` di un giorno sotto 30 ms e di una settimana sotto 60 ms, `cerca_clienti` sotto 20 ms, `chiudi_e_annulla` con 200 appuntamenti sotto 500 ms, `anteprima_serie` di 52 date sotto 150 ms, `salva_orario` con 60 giorni di fuori orario sotto 100 ms.

## Regole di dominio

- Nessun valore del salone nel codice: servizi, prezzi, durate, barbieri, orari, chiusure, festività fisse, patrono e regole stanno nel database e si cambiano dal gestionale.
- Il server decide sempre: l'app mostra gli esiti e gli errori del server, non ha una seconda copia delle regole (anche per "fuori orario" e "occupato" nell'anteprima della serie).
- Ore e giorni nel fuso del salone, anche per lo staff che apre il gestionale da un computer in un altro fuso.
- Ogni cambiamento a un appuntamento di un cliente con l'app produce esattamente un messaggio (o nessuno, per "non venuto"); lo decide il database, non l'app.
- Lo staff non scavalca mai le sovrapposizioni né le chiusure, su nessuna strada (funzioni, policy dirette del proprietario, spostamenti in place); solo il server le può scavalcare.

## Privacy, sicurezza e store

Verifiche esplicite (regola 13), da ripetere nella revisione critica:

- **Minimizzazione** (T3-05): il barbiere vede di un cliente nome, cognome, telefono e conteggi; mai email, data di nascita, consenso o preferenze. L'agenda porta il nome breve; telefono e conteggi solo nel dettaglio; nei suggerimenti della ricerca le sole ultime tre cifre del telefono. Il segnale di Realtime non porta dati personali. Le notifiche ai barbieri hanno nome e iniziale del cognome.
- **Dati nuovi** da riportare nell'informativa (ST-09) e in [`../guida/privacy-e-store.md`](../guida/privacy-e-store.md): schede dei clienti senza app (nome, cognome, telefono; base giuridica: esecuzione del servizio richiesto al banco; 24 mesi dall'ultimo appuntamento, T2-12; informativa da dare a voce o con un cartello in salone, perché queste persone non vedono l'app: testo breve da preparare per Luigi); registro delle modifiche agli appuntamenti (chi dello staff ha fatto cosa, 24 mesi; legittimo interesse del salone a sapere chi ha cambiato un appuntamento); serie degli appuntamenti fissi; preferenze delle notifiche dello staff; registro degli accessi dello staff.
- **Dati dello staff** (dipendenti o collaboratori di Luigi): nomi, account, azioni registrate. Il registro non serve a controllare il lavoro dei barbieri (art. 4 dello Statuto dei lavoratori): l'informativa per lo staff lo dice, e il registro non si mostra come elenco per persona, solo nel dettaglio di un appuntamento. Se i barbieri sono dipendenti, per noi il registro rientra negli strumenti di lavoro (art. 4 comma 2, senza accordo sindacale): è la nostra lettura, non un parere ([motivi](../guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)). In ogni caso serve l'informazione adeguata ai lavoratori (comma 3) e il rispetto del Codice privacy, quindi l'informativa per lo staff si consegna prima della produzione (tappa 6). Ogni barbiere ritrova le proprie voci del registro nello scarico dei suoi dati (art. 15).
- **Motivi delle chiusure e nomi dei periodi**: possono essere dati sanitari; non compaiono mai in agenda, notifiche, email o riepiloghi, si cancellano 12 mesi dopo la fine, e l'aiuto nei moduli invita a non scriverli.
- **Diritti**: scarico dei dati versione 3 (staff, registro delle proprie azioni, serie); eliminazione dell'account di un cliente: il suo id esce anche dal registro delle modifiche, e le schede senza app non c'entrano; eliminazione dell'account di un barbiere: possibile dall'app (ruolo tolto da solo), tranne per l'ultimo proprietario; quelle si cancellano su richiesta dal salone (funzione per il proprietario `elimina_cliente_senza_app`, appuntamenti resi anonimi).
- **Sicurezza**: scrittura degli appuntamenti dello staff solo con funzioni che controllano il ruolo dentro; nessuna funzione nuova eseguibile da `anon`; `aggiungi_staff` per sola email esatta, senza dire se esistono indirizzi simili; l'ultimo proprietario non si toglie; nessun ruolo dai metadati; parametri delle rotte del gestionale riletti e controllati; il tocco su una notifica dello staff apre solo `agenda/[id]` e il server controlla il ruolo.
- **App Store e Google Play**: il gestionale è nella stessa app ed è visibile solo a chi ha un ruolo; per la revisione degli store servirà un account di prova con ruolo (tappa 6, da annotare). Foto dei barbieri: permesso della fotocamera e della galleria chiesti al tocco, con testi italiani precisi (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`), galleria con il selettore di sistema che su Android 13+ non chiede permessi (`expo-image-picker`), con `microphonePermission: false` nel plugin (di partenza aggiunge `RECORD_AUDIO` su Android) e il manifest finale controllato: niente `RECORD_AUDIO` né `READ_MEDIA_IMAGES`, che Google Play limita alle app che ne hanno bisogno; sul sito il selettore non ritaglia, quindi il ritaglio quadrato al centro lo fa `expo-image-manipulator`; nessun permesso della posizione se "Usa la posizione del salone" apre solo la mappa (altrimenti `WhenInUse` al tocco). Scheda "Sicurezza dei dati": nessun dato nuovo raccolto dai clienti. Account dello staff eliminabile dall'app (5.1.1(v)).

## Prestazioni e dispositivi

- Agenda di oggi disegnata entro 1 secondo su rete 4G dall'apertura del gestionale (una chiamata `agenda_salone`, skeleton nel frattempo), cambio di giorno entro 300 ms con la cache del giorno vicino già letta (si prelegge il giorno prima e dopo).
- Scorrimento della griglia a 60 fotogrammi sul telefono Android economico della prova (blocchi come viste semplici, nessuna ombra, nessun ridisegno dei blocchi allo scatto del minuto: solo la riga dell'ora si muove).
- Segnale di Realtime: agenda aggiornata entro 2 secondi da una prenotazione del cliente.
- Connessione a Realtime e rilettura periodica solo con l'agenda in primo piano e l'app attiva; in background si chiudono (batteria e dati). Il segnale è solo un "rileggi": mai usato come dato, con almeno un secondo tra due riletture dello stesso giorno.
- Scorrimento tra i giorni: si disegna solo il giorno visibile; il giorno prima e dopo sono solo dati già nella cache.
- Ricerca dei clienti: risultati entro 300 ms dalla lettera scritta (attesa di 150 ms tra le lettere, richieste vecchie annullate).
- Ogni schermata nuova entra in `npm run schermate` su tutti i dispositivi di `scripts/dispositivi.js` (regola 17), con stati: vuoto, pieno, caricamento, errore, senza rete; l'agenda anche con 4 barbieri sul telefono più stretto, con il testo al 310% e sul monitor da 27".

## Criteri di accettazione

La tappa 3 è pronta quando, su Android, sito e simulatore iOS:

1. Luigi entra e vede il gestionale; un barbiere vede il gestionale senza Avvisi e con Salone in sola lettura; un cliente non lo vede e non lo apre nemmeno scrivendo l'indirizzo.
2. L'agenda mostra il giorno con una colonna per barbiere su iPad e computer, un barbiere alla volta sul telefono, la settimana di un barbiere e l'elenco; la riga dell'ora segue l'ora del salone.
3. Un cliente prenota dall'app e l'agenda aperta su un altro telefono lo mostra entro pochi secondi senza toccare niente; il barbiere riceve la notifica "Nuova prenotazione".
4. Luigi segna un appuntamento per "Fr…" scegliendo un cliente suggerito, e uno per "Antonio Ferrante" senza app; la seconda volta Antonio compare tra i suggerimenti.
5. Un barbiere sposta su un altro barbiere e cambia il servizio a un appuntamento di un cliente con l'app: il cliente riceve un solo messaggio con i dati nuovi; due barbieri che modificano lo stesso appuntamento insieme non si sovrascrivono.
6. Un appuntamento segnato fuori orario chiede conferma; uno dentro una chiusura no, viene rifiutato.
7. Un appuntamento fisso ogni 2 settimane per 6 mesi salta le chiusure e segnala le date occupate; il cliente riceve un solo messaggio; "Questo e i successivi" e "Ferma la serie" funzionano.
8. Chiudendo due giorni di un barbiere, i suoi clienti con l'app ricevono l'avviso con "Riprenota", il riepilogo mostra chi ha riprenotato e chi è da chiamare con il pulsante per telefonare; riaprendo, gli orari tornano prenotabili.
9. Luigi cambia l'orario di un barbiere, vede gli appuntamenti che restano fuori e li sposta, annulla o tiene; aggiunge un periodo "Natale senza pausa" e il cliente vede subito gli orari nuovi.
10. Luigi cambia prezzo e durata di un servizio, aggiunge un barbiere con la foto, cambia i contatti e il limite di disdetta: l'app del cliente lo rispetta senza aggiornamenti; il barbiere non riesce a cambiare un prezzo nemmeno chiamando l'API a mano.
11. Luigi dà l'accesso a un barbiere con la sua email e lo toglie; dopo la rimozione il barbiere non legge più l'agenda, anche con la sessione ancora aperta. L'ultimo proprietario non si toglie.
12. Senza rete l'agenda mostra l'ultima lettura con "Dati non aggiornati" e non permette modifiche; tornata la rete si aggiorna da sola.
13. Le email di annullamento tolgono l'evento dal calendario del cliente (`.ics` di annullamento).
14. Lo scarico dei dati di un barbiere contiene ruolo, scheda e preferenze; quello di un cliente le sue serie (versione 4 del formato).
15. Ogni schermata usa solo token e componenti, ha skeleton durante il caricamento, passa `npm run schermate` su tutti i dispositivi, si legge con VoiceOver e TalkBack ("Giovedì 10 dicembre, 17:30, Marco R., Sfumatura e barba, con Luigi").
16. `npm run verify`, `db:test`, `db:controlli` e `db:stress` passano; la revisione critica della tappa è fatta e i problemi trovati sono corretti.

## Decisioni di questa tappa

Scritte in [`../decisioni-aperte.md`](../decisioni-aperte.md), sezione "Tappa 3":

- **T3-02** chiusure: solo annulla e avvisa (deciso da Matteo, 13/12/2026).
- **T3-03** agenda in tempo reale: segnale di Broadcast senza dati personali e rilettura, con la rilettura periodica come ripiego.
- **T3-04** lo staff scrive gli appuntamenti solo con funzioni.
- **T3-05** cosa vede il barbiere dei clienti: nome, cognome, telefono e conteggi.
- **T3-06** clienti senza app in una scheda propria, con la pulizia dei 24 mesi.
- **T3-07** appuntamento fisso: fino a una data entro 12 mesi, un solo messaggio per serie.
- **T3-08** registro delle modifiche agli appuntamenti, 24 mesi.
- **T3-09** "Segna come non venuto" in questa tappa, timbri nella 4.
- **T3-10** "libero alle 16:00" al posto del numero di posti liberi.
- **T3-11** notifiche ai barbieri solo per le azioni dei clienti, solo push, spegnibili.
- **T3-12** un barbiere con appuntamenti futuri non si disattiva: prima si chiudono i suoi giorni.
- **T3-13** accessi dello staff per email esatta di un account registrato; l'ultimo proprietario resta.
- **T3-14** allarmi della VPS sul canale di avvisi che la VPS usa già.
