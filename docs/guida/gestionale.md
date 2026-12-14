# Gestionale

Il gestionale è la parte dell'app per chi lavora in salone: Luigi (proprietario e barbiere) e gli altri barbieri. Sta nella stessa app e nello stesso sito del cliente, ma lo vede solo chi ha un ruolo. Cosa deve fare in tutta la tappa: [specifica della tappa 3](../spec/tappa-3-agenda.md#il-gestionale-nellapp); come si costruisce, PR per PR: [piano](../piano/tappa-3-agenda.md). Questa pagina cresce con ogni PR dell'app della tappa.

## Chi lo vede

Il ruolo lo dice il database, con `mio_ruolo()` (migrazione 0030): se l'account è proprietario e quale scheda di barbiere ha collegata. Staff è chi ha almeno una delle due cose.

| Account                                           | `mio_ruolo()`                                            | Cosa vede                                          |
| ------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------- |
| Cliente (anche senza account: visitatore)         | proprietario no, nessuna scheda                          | il menu del cliente                                |
| Barbiere con la scheda attiva                     | proprietario no, la sua scheda                           | gestionale: Agenda, Clienti, Salone                |
| Proprietario                                      | proprietario sì                                          | gestionale: Agenda, Clienti, Avvisi, Salone        |
| Proprietario anche barbiere (Luigi)               | proprietario sì, la sua scheda                           | come il proprietario, con la sua colonna in agenda |
| Barbiere disattivato, o con il ruolo senza scheda | proprietario no, nessuna scheda (il database lo esclude) | il menu del cliente, come un cliente qualsiasi     |

Il ruolo nell'app decide solo cosa mostrare: i permessi restano nel database (ADR 0002), che rilegge il ruolo a ogni richiesta. Un cliente che forzasse le schermate del gestionale non riceverebbe comunque nessun dato dello staff.

### Quando si legge il ruolo

- `src/lib/ruolo/` (`useRuolo()`) legge `mio_ruolo()` con TanStack Query, con l'id dell'account nella chiave: un account non vede mai il ruolo di un altro, nemmeno per un attimo dopo un cambio di account.
- Si rilegge a ogni ritorno in primo piano (app riaperta dal telefono, scheda del browser tornata visibile), non a ogni schermata: un barbiere a cui Luigi toglie l'accesso torna al menu del cliente alla prossima riapertura. Le richieste che fa nel frattempo il database le rifiuta già.
- Se la rete cade con l'app aperta vale l'ultima lettura: lo staff resta nel gestionale. Il ruolo invece non si salva sul telefono: aperta da zero senza rete, l'app non lo conosce, il gestionale mostra "Non riesco a caricare, riprova" e le schermate del cliente si vedono (anche allo staff, con i soli dati pubblici già salvati). È voluto: senza rete l'agenda non ha comunque dati (niente copia degli appuntamenti sul telefono, specifica "Senza rete"), e un ruolo salvato potrebbe essere già stato tolto. Al ritorno in primo piano con la rete il ruolo si rilegge.

## Deviazioni per ruolo

Le fanno le guardie nei layout dei gruppi (`src/lib/ruolo/guardie.tsx`), quindi valgono da ogni strada: menu, indirizzo scritto sul sito, collegamento, notifica, tasto indietro.

| Chi                                                    | Apre                                                     | Va a       |
| ------------------------------------------------------ | -------------------------------------------------------- | ---------- |
| Staff                                                  | la Home o un'altra scheda del cliente, `/appuntamenti/…` | `/agenda`  |
| Cliente, visitatore, account appena uscito o eliminato | qualsiasi indirizzo del gestionale                       | `/` (Home) |
| Barbiere (non proprietario)                            | `/avvisi`                                                | `/agenda`  |

- **Mentre si legge il ruolo** il cliente vede subito la sua schermata (la Home non aspetta il ruolo, che di solito arriva mentre l'apertura animata copre ancora lo schermo); il gestionale mostra uno skeleton. Lo staff che apre l'app vede quindi la Home sotto l'apertura e poi l'agenda: l'apertura si posa sul logo della Home solo se è ancora lì, altrimenti svanisce.
- **Dopo l'accesso** l'app torna alla Home o alla scheda di prima ([ritorno dopo l'accesso](accesso.md#ritorno-dopo-laccesso)); per lo staff la guardia della scheda lo porta subito all'agenda.
- **Staff che è anche cliente.** Lo staff non vede il menu del cliente: un appuntamento personale lo segna dall'agenda come per chiunque (dalla PR 16).

## Rotte e menu

```
(gestionale)/_layout.tsx   guardia dello staff e schede con il menu del gestionale
  agenda/                  /agenda: vista "Giorno" e "Settimana" (?giorno=AAAA-MM-GG, ?vista=settimana, ?barbiere=…); elenco con la PR 13c
  clienti.tsx              /clienti: "Arriva con la prossima versione" (tappa 4, scheda cliente)
  avvisi.tsx               /avvisi: "Arriva con la prossima versione" (tappa 5); solo proprietario
  salone/                  /salone: elenco (schermata 35); /salone/account, /contatti, /regole, /accessi, /persona;
                           /salone/servizi (36), /servizi/nuovo e /servizi/<id> (37)
                           /salone/orari (schermata 38) e /salone/orari/settimana?chi=salone|<id> (cambia l'orario base)
```

- **Menu** (`src/lib/navigazione/menu-gestionale.tsx`): sotto i 900 punti la `BarraMenu` in basso, come per il cliente, con il velo dietro; da 900 punti la `BarraLaterale` del design system a sinistra, con il logo, le voci una sotto l'altra e il `MiniCalendario` del mese. Il proprietario ha Agenda, Clienti, Avvisi, Salone; il barbiere non ha Avvisi. Il pulsante "Nuovo appuntamento" della barra laterale arriva con la PR 16, la card "Fine giornata" con la tappa 4.
- **Mini calendario**: oggi è il giorno nel fuso del salone (`impostazioni_salone.fuso_orario`, con l'ora del server), anche da un computer in un altro fuso. Le frecce sfogliano i mesi; quando cambia il giorno dell'agenda il calendario torna sul suo mese. Toccando un giorno si apre `/agenda?giorno=AAAA-MM-GG`, con la vista e il barbiere dell'agenda aperta (dalla settimana si apre la settimana di quel giorno); il giorno dell'indirizzo si rilegge con `leggiData()` (`src/components/mini-calendario/mese.ts`), che scarta date inesistenti, anni fuori da 2000 – 2100 e qualsiasi altro testo. Finché il salone non è letto c'è lo skeleton; senza rete al primo avvio il calendario non c'è e il menu resta.
- **Colonna**: le schermate da leggere del gestionale usano `ColonnaGestionale`, come la colonna del cliente ma con il margine della barra di stato anche su schermo largo, perché lì il menu è a sinistra e non in alto.
- Tutte le pagine del gestionale sono fuori dai motori di ricerca (`metadatiPrivati`).

## Salone

L'elenco della schermata 35 (`src/lib/navigazione/voci-salone.ts`), in tre gruppi: le impostazioni della tappa 3 (servizi e prezzi, barbieri, orari chiusure e assenze, regole delle prenotazioni, contatti e mappa, chi può entrare), quelle delle tappe 4 e 5 (carta fedeltà, foto dei lavori, vetrina, numeri, calendari collegati) e il proprio account. Il barbiere vede solo gli orari (in sola lettura) e il suo account. Le pagine sotto l'elenco hanno in alto la freccia "indietro" (`sottopagina()` in `salone/_layout.tsx`): sul telefono quella di sistema, sul sito la nostra `PulsanteIndietro` da 44 × 44 al posto di quella di React Navigation da 30, come nel profilo.

Una riga senza schermata è spenta: niente freccia e, sotto il titolo, "Arriva nella prossima versione". Ogni PR che porta una schermata di Salone mette la sua rotta nella voce.

### Il mio account

Nome e ruolo ("Proprietario e barbiere" per Luigi), notifiche dello staff (dalla PR 15, oggi spenta), scarica i miei dati, informativa, termini, esci, elimina l'account.

- **Eliminare l'account** chiama `elimina_account()` come per il cliente. Per un barbiere il database toglie ruolo e collegamento alla scheda; la scheda e gli appuntamenti del salone restano. Gli appuntamenti personali futuri dell'account (quelli presi da cliente) si annullano. Dopo, la Home dice "Account eliminato… tolto il tuo accesso al gestionale".
- **L'ultimo proprietario** non si elimina: il database risponde `ultimo_proprietario` e l'app scrive "Sei l'unico proprietario: prima dai il ruolo a un'altra persona." (da "Chi può entrare"). La Home non mostra l'avviso dell'eliminazione.
- Doppio tocco: un'azione alla volta, come nel profilo del cliente.

### Contatti e regole

Due moduli del solo proprietario, sulla stessa riga del database (`impostazioni_salone`): **Contatti e mappa** (`salone/contatti.tsx`) e **Regole delle prenotazioni** (`salone/regole.tsx`). Un barbiere che apre l'indirizzo torna all'elenco di Salone (`SoloProprietario` in `src/lib/ruolo/guardie.tsx`, la guardia di tutte le schermate di Salone del solo proprietario); il database comunque non gli fa scrivere niente.

- **Contatti e mappa**: indirizzo, città, telefono, WhatsApp, Instagram, posizione sulla mappa e santo patrono. Tutti facoltativi: un contatto vuoto non compare nella Home. L'app accetta i modi in cui si scrive davvero e li manda nel formato del database (migrazione 0013): "333 877 2310" diventa "+393338772310" (senza prefisso vale +39, "00" vale "+"), "@nome" o il collegamento al profilo diventano il nome Instagram, un indirizzo incollato su due righe diventa una riga sola. Il telefono si mostra con gli spazi ("+39 333 877 2310").
- **Posizione**: si incolla dalla mappa ("40.78123, 14.63745", tenendo premuto sul salone in Google Maps). Serve solo se la mappa non trova l'indirizzo (le Indicazioni cercano prima l'indirizzo). Niente "usa la mia posizione": chiederebbe il permesso di localizzazione al telefono del proprietario, da dichiarare negli store e nell'informativa, per un dato che si scrive una volta sola.
- **Santo patrono** (OR-03, colonne della migrazione 0035): nome e giorno ("21/09"), tutti e due o nessuno; il 29 febbraio è ammesso. Le festività proposte lo aggiungono ogni anno alle feste nazionali.
- **Regole delle prenotazioni**: un orario ogni quanti minuti, fino a quanti giorni avanti, almeno quanti minuti prima, fino a quante ore prima si sposta o disdice (vuoto o 0: fino all'inizio), prenotazioni, spostamenti e disdette al giorno per cliente, ora del promemoria del giorno prima e minuti del secondo promemoria. Sotto ogni campo i limiti del database (`limitiRegole` in `src/lib/gestionale/valori-salone.ts`, copiati dai controlli delle migrazioni 0003, 0020, 0021 e 0022). Cambiando il passo l'app avvisa che gli appuntamenti già presi restano dove sono. Il fuso del salone si legge e basta.
- **Controlli**: gli stessi del database, prima di partire, con l'errore sotto il campo e il fuoco sul primo sbagliato. Se il database rifiuta lo stesso (un controllo nuovo, un caso raro), l'errore va sotto il campo del vincolo (`campoDelVincolo`).
- **Salvataggio**: si scrivono solo le colonne cambiate (`cambiDaScrivere`), con un `update` filtrato su `aggiornato_il` letto all'apertura (fa da versione). Nessuna riga toccata vuol dire: un altro proprietario ha salvato nel frattempo (il modulo si riempie con i valori di adesso e lo dice, niente si perde in silenzio) oppure il ruolo non c'è più (42501: si rilegge il ruolo e la guardia porta via). Dopo il salvataggio si rileggono le impostazioni, la Home e la prenotazione (`['salone']`, `['prenotazione']`); gli altri telefoni le vedono alla prossima lettura. Doppio tocco e "Fatto" sulla tastiera salvano una volta sola. Senza rete i moduli si guardano e "Salva" è spento.

### Servizi e prezzi

Le schermate 36 e 37 del solo proprietario (guardia `SoloProprietario`), sopra le funzioni della migrazione 0041 ([backend](backend.md#servizi-e-prezzi-dal-gestionale-migrazione-0041)). Le rotte sono `salone/servizi/index.tsx`, `nuovo.tsx` e `[id].tsx`; il contenuto sta in `src/components/salone/elenco-servizi.tsx` e `modulo-servizio.tsx`, i dati e i testi in `src/lib/gestionale/servizi.ts`.

- **Lettura**: `useServiziDelSalone()` legge in parallelo tutti i servizi (anche quelli nascosti ai clienti) con chi li fa e la sua durata (`barbieri_servizi`), e tutti i barbieri. Una sola chiave di cache (`chiaviGestionale.servizi`): il modulo di un servizio si apre senza attesa dall'elenco, che ha già tutto, e si rilegge a ogni apertura.
- **Elenco** (36): nome, poi "durata · prezzo · chi lo fa" ("30 min – 45 min · 18 € · Tutti": la durata è un intervallo quando un barbiere ci mette di più), e sotto perché i clienti non lo vedono ("Nascosto ai clienti", oppure "Nessuno lo fa" se nessun barbiere attivo lo fa: la prenotazione lo nasconde). Un tocco apre il servizio; la maniglia (sul sito le frecce, con lo screen reader le azioni "Sposta su/giù") cambia l'ordine in cui lo vedono i clienti. Il nuovo ordine si vede subito: la schermata lo tiene finché la rilettura dopo `riordina_servizi` non lo conferma; se il database lo rifiuta (`elenco_cambiato`: un altro proprietario ha aggiunto o tolto un servizio) torna l'ordine vero, con l'avviso. "Aggiungi servizio" in basso.
- **Modulo** (37): nome (come nel database: senza spazi doppi, al massimo 80 caratteri, unico senza badare a maiuscole), descrizione per i clienti (facoltativa, al massimo 500 caratteri; il conto compare a 100 dalla fine), durata (5 minuti – 8 ore, a passi di 5), prezzo (0 – 1.000 €, con la virgola o il punto), **chi lo fa** e "Visibile ai clienti". Un servizio nuovo parte con tutti i barbieri attivi e 30 minuti, valore di partenza del modulo e non un dato del salone: si cambia prima di salvare.
- **Durata per barbiere** (migrazione 0040): ogni barbiere scelto ha il suo regolatore, che parte dalla durata del servizio e la segue finché non lo si cambia. Una durata uguale a quella del servizio si salva vuota, così un cambio della durata del servizio vale anche per lui; il prezzo resta uno solo. I barbieri disattivati non compaiono e il database tiene com'è la loro riga.
- **Controlli**: gli stessi del database prima di partire (`validaServizio`), con l'errore sotto il campo e il fuoco sul primo sbagliato; gli errori del database (`nome_doppio` e gli altri di `erroreServizio`) vanno sotto lo stesso campo. Senza barbieri un servizio visibile non lo vede nessuno: il modulo lo dice prima di salvare.
- **Conferma**: nascondere un servizio o togliere un barbiere che ha appuntamenti futuri non è un errore ma una domanda. `salva_servizio` senza `conferma` si ferma con `tocca_appuntamenti` e il numero; il pannello dice "Tocca 3 appuntamenti futuri: restano in agenda, i clienti potranno disdirli ma non spostarli" e "Salva lo stesso" rimanda tutto con `conferma`. La domanda non cambia niente nel database, quindi non si rilegge niente.
- **Eliminare**: "Elimina il servizio" chiede conferma e si può fare solo se il servizio non ha mai avuto appuntamenti (lo storico dei clienti li tiene). Altrimenti il pannello lo dice e propone "Nascondi ai clienti", che salva il modulo con il servizio spento (con la stessa conferma se tocca appuntamenti futuri).
- **Dopo ogni scrittura** si rilegge tutto il gestionale (l'agenda mostra i nomi dei servizi, gli orari liberi dipendono dalle durate) e quello che legge il cliente (`['salone']`, `['prenotazione']`): subito solo le letture in vista, le altre alla prossima apertura. Doppio tocco, "Salva" e i pulsanti del pannello scrivono una volta sola. Senza rete l'elenco non si riordina, "Salva" è spento e niente parte. Un servizio eliminato da un altro dispositivo mostra "Servizio non trovato" con "Torna ai servizi".
- **Dati personali**: nessuno. Servizi, prezzi e durate sono dati del salone; il numero di appuntamenti nel pannello è un conteggio, senza nomi di clienti.

### Orari

**Orari, chiusure e assenze** (schermata 38, `salone/orari/index.tsx`, contenuto in `src/components/salone/orari.tsx`) è aperta a tutto lo staff. In alto le pillole "Salone" e una per barbiere attivo; sotto l'**orario base** giorno per giorno, con i giorni di fila uguali in una riga ("Martedì – sabato 8:30 – 20:30", "Lunedì Chiuso" per il salone, "Riposo" per un barbiere), e i **periodi** in corso o futuri con le date ("Natale · 21 – 31 dicembre", "in corso" in oro) e la loro settimana. La sezione "Chiusure e assenze" arriva con la PR 18.

- **Salone e barbieri**: l'orario del salone è quello che i clienti vedono nell'app e sul sito (`orari_salone`); le prenotazioni seguono l'orario di ogni barbiere (`private.fasce_effettive`, migrazione 0026). La schermata lo dice sotto le pillole, perché cambiare l'orario del salone non sposta gli orari prenotabili.
- **Il barbiere** vede le pillole "Salone" e la sua (parte dalla sua), senza "Cambia": i periodi degli altri barbieri non li legge (RLS di `periodi_orario`) e un orario base senza i periodi direbbe il falso (`scelteOrari` in `src/lib/gestionale/settimana.ts`).
- **Dati**: `useOrariDelSalone` fa quattro letture insieme (barbieri, `orari_settimanali`, `periodi_orario`, fuso del salone), tiene solo i barbieri attivi, scarta le righe che non si leggono (mai un orario inventato) e i periodi finiti; `periodi_orario.validita` è un `daterange` letto in date comprese (`leggiValidita`).

**Cambia l'orario** (`salone/orari/settimana.tsx?chi=salone|<id>`, contenuto in `src/components/salone/modulo-settimana.tsx`, solo il proprietario con `SoloProprietario`): i sette giorni in un elenco breve con le fasce o "Riposo"/"Chiuso"; un tocco apre il **pannello del giorno** con le fasce "Dalle – Alle" al quarto d'ora (fine fino a 24:00; "Alle" non scende sotto "Dalle" più un quarto d'ora), "Aggiungi una fascia" (un'ora dopo l'ultima, fino a sei al giorno; su un giorno vuoto riprende le fasce tolte con "Riposo", o quelle del giorno acceso più vicino prima, o del salone), "Riposo tutto il giorno" e "Copia su altri giorni…" (caselle dei giorni, nello stesso pannello). Montare solo i regolatori del giorno aperto tiene la pagina leggera anche sui telefoni economici.

- **Controlli**: gli stessi del database (`controllaSettimana`): fasce che si accavallano o che finiscono prima di cominciare (toccarsi va bene, 9–13 e 13–19). L'errore compare subito nel pannello e in rosso sulla riga del giorno, e "Salva" non parte. Un errore del server sulle fasce (`fasce_sovrapposte`, `fasce_non_valide`) arriva con il giorno nel dettaglio e va su quel giorno (`erroreOrario`).
- **Salvataggio**: `salva_orario` (migrazione 0037) sostituisce tutta la settimana in una transazione; niente di cambiato, niente richiesta. Se il nuovo orario lascia fuori degli appuntamenti il server si ferma (`lascia_fuori` con il numero) e il pannello chiede "3 appuntamenti restano fuori dal nuovo orario": restano validi, i clienti non ricevono messaggi e nell'agenda sono segnati fuori orario; "Salva lo stesso" richiama con la conferma, "Torna all'orario" non cambia niente. Dopo il salvataggio si rileggono agenda, orari liberi e prenotazione del cliente; un tocco sul pannello che si sta chiudendo non manda una seconda richiesta.
- **Senza rete** si guarda e basta ("Salva" spento, come negli altri moduli). Un indirizzo con un barbiere che non c'è o non è attivo mostra "Barbiere non trovato".
- **Prossime PR**: i periodi (nuovo, modifica, "Ripeti l'anno prossimo", elimina) e la sezione "Fuori orario" con Sposta, Annulla e Tieni; per ora un appuntamento lasciato fuori si sistema dall'agenda.

### Chi può entrare

Solo il proprietario (`SoloProprietario`): l'elenco (`salone/accessi.tsx`) e la pagina di una persona (`salone/persona.tsx`, `?utente=<id>` per una persona che c'è già, senza parametri per aggiungerne una). Tutto passa dalle funzioni della migrazione 0037 ([backend](backend.md)): `staff()` per l'elenco, `aggiungi_staff` per dare o cambiare un accesso, `togli_staff` per toglierlo. Il codice è in `src/lib/gestionale/accessi.ts`.

- **Elenco**: nome (o l'email se il profilo non ha il nome), ruolo ("Proprietario", "Barbiere", "Proprietario e barbiere"), la scheda di barbiere se ha un nome diverso, l'email; "(tu)" accanto a sé. Si rilegge a ogni apertura (`staleTime: 0`): un altro proprietario può aver cambiato qualcosa. Se il database risponde che non si è più proprietari (42501), si rilegge il ruolo e la guardia porta via. Skeleton durante la lettura, "Riprova" se non arriva.
- **Aggiungere**: il barbiere si registra nell'app come un cliente e conferma l'email; il proprietario scrive la sua email per intero (niente suggerimenti: il database cerca solo l'email esatta), sceglie il ruolo e, per un barbiere o un proprietario che è anche barbiere, la sua scheda. Le schede già collegate a un altro account dicono "Collegata a …" e toccandole si apre quella persona. I rifiuti del database vanno dove servono: "Nessun account con questa email" e "non ha ancora confermato l'email" sotto l'email, "scheda già collegata" o "non c'è più" sotto le schede, il resto in un avviso.
- **Cambiare**: stessa pagina con il ruolo e la scheda attuali; "Salva" richiama `aggiungi_staff` con l'email della persona (chiamata due volte uguale non cambia niente). Prima di scrivere l'elenco si rilegge: se un altro proprietario ha cambiato la stessa persona nel frattempo, il modulo mostra l'accesso di adesso e lo dice, invece di sovrascriverlo.
- **Conferme**: dare il ruolo di proprietario (a una persona nuova o a un barbiere) e smettere di esserlo da soli si confermano in un pannello dal basso, che dice cosa cambia (il proprietario può anche togliere l'accesso a chi glielo ha dato; chi lascia il ruolo lo riavrà solo da un altro proprietario).
- **Una pagina per persona**: nel layout di Salone `persona` è singola per utente (`dangerouslySingular` con l'id), e il modulo ha la persona come chiave. Da "Collegata a Dario" si apre la pagina di Dario con i suoi valori, non quella di prima con le scelte fatte per un altro.
- **Togliere**: "Togli l'accesso" chiede conferma in un pannello dal basso. L'account resta, come cliente; la scheda di barbiere resta al salone (decisione T3-15). Chi toglie il proprio accesso ("Togli il mio accesso") esce dal gestionale appena il ruolo si rilegge.
- **Ultimo proprietario**: il database non lo toglie né lo fa diventare solo barbiere (`ultimo_proprietario`); l'app spiega di dare prima il ruolo a un'altra persona.
- **Dopo ogni cambio** si rileggono l'elenco e il proprio ruolo. Una persona tolta nel frattempo da un altro proprietario (`non_trovato`) fa rileggere l'elenco; la sua pagina dice che non ha più un accesso e riporta all'elenco. Doppio tocco: una richiesta sola. Senza rete l'elenco si guarda e i pulsanti sono spenti.
- **Privacy**: le email dello staff le vede solo il proprietario (`staff()` controlla il ruolo nel database); ogni aggiunta, cambio e rimozione finisce nel registro `private.storico_staff` (24 mesi, decisione T3-13).

## Dati dell'agenda

Tutto in `src/lib/gestionale/`, un file per argomento: `agenda.ts`, `appuntamento.ts`, `orari.ts`, `operazioni.ts`, più `chiavi.ts` (chiavi della cache) ed `errori.ts` (testi degli errori), che le PR delle altre schermate del gestionale (clienti, chiusure, serie, orari, servizi, barbieri, accessi) allungano con le loro righe. Le schermate usano gli hook di `index.ts` e non chiamano mai il database da sole. Le funzioni del database sono in [backend](backend.md#agenda-dello-staff-migrazione-0030) e [operazioni del salone](backend.md#operazioni-del-salone-migrazioni-0032-e-0033).

### Letture

| Hook                                                                       | Funzione del database | Cosa dà                                                                                                                                                                                                               |
| -------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useAgenda({ dal, giorni, barbieri }, { attiva })`                         | `agenda_salone`       | `Agenda`: barbieri, appuntamenti non annullati con nome breve ("Luca B."), fasce in minuti, chiusure senza motivo, primo posto libero di oggi                                                                         |
| `useDettaglioAppuntamento(id, { attiva })`                                 | `appuntamento_salone` | `DettaglioAppuntamento`: cliente con telefono, prezzo, stato, `versione`, storico                                                                                                                                     |
| `useOrariLiberiSalone({ servizio, barbiere, giorno, ignora }, { attiva })` | `orari_liberi_salone` | gli orari liberi di un barbiere in un giorno, senza le regole del cliente; `ignora` per lo spostamento. Dalla 0040 il server dà anche `fine` e `lascia_buco` (l'avviso del buco da mostrare: per ora l'app li ignora) |

- **`attiva`** vuol dire "la schermata è in primo piano" (`useIsFocused`). Solo allora la lettura si ripete ogni 60 secondi (`intervalloAgenda`, il ripiego del tempo reale T3-03 che arriva con la PR 15) e al ritorno dell'app in primo piano. Un'agenda rimasta sotto un'altra schermata non consuma rete né batteria.
- **Giorni vicini**: con l'agenda attiva, a ogni lettura riuscita si preleggono il periodo prima e quello dopo (un giorno o una settimana, con lo stesso filtro), se non sono già in cache da meno di 5 minuti. Le frecce e lo scorrimento mostrano subito il giorno vicino (cambio di giorno entro 300 ms, regola 16), che si rilegge da solo se ha più di un minuto.
- **Niente lampi**: cambiando giorno restano i dati del giorno prima (`isPlaceholderData`) finché arriva la lettura nuova; la schermata li attenua invece di tornare allo skeleton. Finché `isPlaceholderData` è vero la schermata filtra per i giorni dei dati che ha (`data.dal`, `giorniDellAgenda(data)`), non per il giorno appena scelto: altrimenti la griglia si svuoterebbe. Il segnaposto vale solo per lo stesso account: se al suo posto ne entra un altro, l'agenda torna allo skeleton.
- **Nessun ridisegno a vuoto**: la rilettura di ogni minuto di solito trova la stessa agenda, e `condividiAgenda` (lo `structuralSharing` della lettura) restituisce allora proprio l'oggetto di prima: nessuna schermata si ridisegna. Se cambia un appuntamento, solo il suo è un oggetto nuovo e `React.memo` sui blocchi regge. Serve perché TanStack Query da solo non sa confrontare `Date` e `Map`.
- **Telefono nel dettaglio**: può mancare anche per un cliente che l'ha dato. Il barbiere lo riceve solo per gli appuntamenti futuri o finiti da al più 30 giorni, il proprietario sempre (migrazione 0038, minimizzazione). Senza telefono, Chiama e WhatsApp non compaiono.
- **Dettaglio sempre fresco**: si rilegge a ogni apertura (mostrando subito quello già letto), perché la `versione` deve essere quella di adesso.
- **Errori prima di partire**: una data impossibile (31 febbraio, un indirizzo scritto a mano), giorni fuori da 1 – 7, più di 50 barbieri o un id che non è un uuid non arrivano al database: la lettura si ferma con lo stesso codice che darebbe il server (`parametri_non_validi`, `non_trovato`).
- **Righe rovinate**: un appuntamento, una fascia o una voce dello storico che non si leggono si scartano; se arrivano appuntamenti e nessuno si legge, o manca il fuso, è un errore ("Riprova"), mai un'agenda vuota per sbaglio.
- **Più di 1000 righe** (regola R6 della revisione): `agenda_salone` restituisce un solo JSON, non un elenco, quindi il limite di PostgREST non lo taglia, nemmeno con una settimana di 50 barbieri (il test ne legge 1200). `orari_liberi_salone` dà al più 288 righe (un barbiere, un giorno, ogni 5 minuti); la lettura chiede comunque il limite e una risposta piena è un errore, non una griglia tagliata.

### Fuso del salone

Ogni data si conta nel fuso che arriva con l'agenda (`fuso_orario`), mai in quello del telefono o del computer. Alla lettura ogni appuntamento riceve `giorno` e `ultimoGiorno` (diversi solo a cavallo della mezzanotte) e `minutoInizio`, `minutoFine`, l'ora dell'orologio del salone in minuti dalla mezzanotte di `giorno` (la fine oltre 1440 se passa la mezzanotte); le chiusure ricevono `giorno` e `ultimoGiorno`. Intl è lento sui telefoni economici, quindi lo si chiama solo alla lettura e una volta per minuto diverso (gli appuntamenti stanno su una griglia di 5 minuti: una settimana piena ha poche decine di istanti diversi), mai a ogni disegno. `appuntamentiDelGiorno`, `fasceDelGiorno`, `chiusureDelGiorno` filtrano con un confronto di testo. `minutiNelGiorno(istante, giorno, fuso)` fa lo stesso calcolo per un istante qualunque (la riga dell'ora attuale): il giorno del cambio dell'ora, che dura 23 o 25 ore, le 10:00 stanno sempre sulla riga delle 10. Le fasce arrivano già in minuti (fino a 1440 = 24:00).

### Modifiche

`useNuovoAppuntamentoSalone`, `useModificaAppuntamentoSalone` (sposta e/o cambia servizio), `useAnnullaAppuntamentoSalone`, `useSegnaMancatoSalone` (non venuto ed era venuto). Chiamano solo le funzioni `salone_*`.

- **Versione**: modifica e annullamento passano la `versione` del dettaglio, cioè `aggiornato_il` **come l'ha scritto il server**, con i microsecondi. Non si converte mai in `Date`: perderebbe i microsecondi e ogni modifica tornerebbe `appuntamento_cambiato`.
- **Chi viene** nel nuovo appuntamento: uno solo tra cliente dell'app, scheda senza app già segnata e nome nuovo (nome, cognome, telefono, `creaComunque` dopo "No, è un'altra persona"); gli altri due vanno al database come `null`.
- **Fuori orario**: la prima chiamata ha `fuoriOrarioOk` falso; se torna `fuori_orario` la schermata chiede "Lo segno lo stesso?" e richiama con `true`.
- **Cache**: annullato e non venuto cambiano subito ogni agenda già letta (il blocco annullato sparisce, il non venuto cambia stato). Dopo ogni modifica, riuscita o no, si rileggono agende, dettaglio e orari liberi: un rifiuto come `appuntamento_cambiato` dice proprio che i dati erano vecchi, e dopo un errore di rete la modifica potrebbe essere arrivata lo stesso. Si rileggono subito solo le letture montate (anche un'agenda rimasta sotto il dettaglio); le altre alla prossima apertura.
- **Doppio tocco**: lo ferma la schermata, come nella prenotazione del cliente (`isPending`).

### Senza rete si legge e basta

Sul telefono nessuno dice all'app se la rete c'è: lo dice l'ultima lettura del gestionale. Se è fallita per la rete, `useSoloLettura()` diventa vero (sul sito anche quando il browser dice "offline"; l'errore di rete di Safari, "Load failed", conta come gli altri): l'agenda mostra i dati di prima con "Dati non aggiornati", i pulsanti che scrivono si spengono con il motivo e una modifica viene rifiutata prima di partire (`code: 'senza_rete'`). Nessuna modifica resta in coda, perché al ritorno della rete potrebbe sovrapporsi a una prenotazione (specifica, "Senza rete"). La prima lettura riuscita, quella dei 60 secondi o quella che parte dopo il rifiuto, riaccende tutto. Un errore che non è di rete (permessi, dati) non cambia niente.

### Errori

`erroreDelSalone(errore, { barbiere, cliente })` traduce ogni rifiuto in `{ azione, titolo, testo, codice }`: i testi sono dell'app, mai il messaggio del server. I nomi, se la schermata li passa, rendono il testo più chiaro ("Marco è assente in quell'orario").

| Dal server                                                                         | Azione per la schermata                                                      |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `fuori_orario`                                                                     | `conferma_fuori_orario`: "È fuori dall'orario di Luigi. Lo segno lo stesso?" |
| `chiuso`, `nel_passato`, `orario_non_valido`, `23P01` del barbiere                 | `scegli_orario`: orari riletti, se ne sceglie un altro                       |
| `23P01` del cliente (`niente_sovrapposizioni_cliente`)                             | `cliente_occupato`: "Franco ha già un appuntamento a quell'ora"              |
| `telefono_esistente`                                                               | `telefono_esistente`: "È Franco P.?" (PR 16)                                 |
| `servizio_non_disponibile`                                                         | `scegli_di_nuovo`                                                            |
| `appuntamento_cambiato`, `non_modificabile`, `non_trovato`, `parametri_non_validi` | `ricarica`: i dati sono già stati riletti, si mostra com'è adesso            |
| `gia_iniziato`                                                                     | `gia_iniziato`: non si annulla più, si segna non venuto                      |
| `non_ancora_iniziato`                                                              | `non_ancora_iniziato`: non venuto da un'ora prima dell'inizio                |
| `42501` "Solo il salone"                                                           | `ruolo`: il ruolo si rilegge da solo e la guardia porta al menu del cliente  |
| `PGRST301`, `PGRST303`                                                             | `accesso`                                                                    |
| rete, `senza_rete`                                                                 | `rete`                                                                       |

Un "Solo il salone" su una lettura o su una modifica fa rileggere il ruolo: se Luigi ha tolto l'accesso a un barbiere mentre l'agenda era aperta, il barbiere torna al menu del cliente senza aspettare il ritorno in primo piano.

## Agenda: vista "Giorno"

`src/app/(gestionale)/agenda/index.tsx` (schermate 22, 24, 25). Il giorno sta nell'indirizzo: `?giorno=AAAA-MM-GG` (dal mini calendario, dalle frecce, dalla striscia dei giorni, in futuro dalle notifiche). Senza, o con una data che non esiste, si apre oggi nel fuso del salone, senza chiedere al server la data sbagliata (`giornoDallaRotta()`, `oggiNelSalone()` in `src/lib/gestionale/giorni.ts`).

| Larghezza       | Cosa si vede                                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Compatta, < 600 | Testata, striscia dei sette giorni della settimana, pillole dei barbieri (`?barbiere=…`; senza, il proprio barbiere, poi il primo), una colonna |
| Media e larga   | Testata e una colonna per barbiere con nome e "7 oggi · libero alle 16:00"; da 900 il mini calendario nella barra laterale                      |

- **Testata** (`TestataAgenda`): occhiello "Oggi · Giovedì 10 dicembre" (solo il giorno, se non è oggi), titolo "Agenda.", numero degli appuntamenti del giorno (di tutti i barbieri), frecce per il giorno prima e dopo e "Oggi" quando si è su un altro giorno.
- **Posti liberi** (T3-10): l'occhiello conta gli appuntamenti; sotto il nome di ogni barbiere "libero alle 16:00" dice il primo posto libero di oggi. Niente "7 posti liberi": quanti posti ci sono dipende dal servizio.
- **Scorrimento tra i giorni** (`ScorriGiorni`, solo telefono in verticale): la griglia segue il dito sul thread UI e oltre 80 punti o con un colpo deciso passa al giorno prima o dopo; il gesto parte solo se il dito va più di lato che in giù, così lo scorrimento verticale resta della pagina. Con "riduci movimento" la griglia non si sposta: cambia solo il giorno.
- **All'apertura di oggi** la pagina scorre fino a un'ora prima di adesso, una volta per giorno: la rilettura ogni 60 secondi non sposta chi guarda un altro pezzo della giornata.
- **Caricamento**: skeleton della griglia (una colonna sul telefono, tre su schermo largo) finché non c'è la lettura del giorno mostrato. Il segnaposto di TanStack Query (la lettura del giorno di prima) non si mostra mai: si vedrebbero gli appuntamenti di un altro giorno.
- **Errori**: "Non riesco a caricare, riprova." con "Riprova" se non c'è né la lettura né il fuso del salone. Senza rete con una lettura già fatta resta la griglia con l'avviso "Dati non aggiornati" (`useSoloLettura`).
- **Giorno chiuso** (nessuna fascia e nessun appuntamento): "Il salone è chiuso: nessun orario e nessun appuntamento in questo giorno."
- **Segmenti** "Giorno · Settimana" sotto il conteggio, da 600 punti in su (`?vista=`); larghi al massimo `larghezza.segmenti`.
- **Non ancora**: tocco su un blocco (dettaglio, PR 14), tocco su uno spazio libero (nuovo appuntamento, PR 16), vista "Elenco" (PR 13c), aggiornamento in tempo reale (PR 15).

## Agenda: vista "Settimana"

La settimana di un barbiere (schermata 23), da 600 punti in su: `?vista=settimana`. Sul telefono in verticale non c'è (sette colonne non ci stanno): lo stesso indirizzo mostra il giorno, così un link aperto dal telefono funziona.

- **Dati**: una lettura sola di `agenda_salone` da lunedì per 7 giorni con tutti i barbieri (circa 19 ms sul server), così cambiare barbiere non rilegge niente; le frecce spostano di sette giorni e preleggono la settimana prima e dopo.
- **Barbiere**: pillole in alto, come sul telefono (`?barbiere=…`; senza, il proprio, poi il primo).
- **Colonne**: solo i giorni con una fascia o un appuntamento del barbiere (di solito da martedì a sabato), tutte con le stesse ore (`grigliaDellaSettimana`). Intestazione "Mar 8" con "3 appuntamenti"; oggi in oro con "libero alle". Un tocco sull'intestazione apre quel giorno nella vista "Giorno".
- **Testata**: occhiello "Questa settimana · 7 – 13 dicembre" (o "Settimana · 28 dicembre – 3 gennaio"), il numero degli appuntamenti del barbiere nella settimana, frecce "Settimana prima" e "Settimana dopo", "Oggi" per tornare alla settimana di oggi.
- **Linea dell'ora** e scorrimento a un'ora prima di adesso come nel giorno, se la settimana comprende oggi.
- **Vuota**: "Nessun orario e nessun appuntamento in questa settimana."
- **Caricamento**: skeleton con cinque colonne; la lettura di un giorno solo (segnaposto) non vale come settimana.

## Griglia del giorno e della settimana

L'agenda disegna una griglia: la colonna delle ore a sinistra e una colonna per barbiere (giorno) o per giorno (settimana di un barbiere). Ogni colonna ha la sua `chiave` (giorno e barbiere) e il suo `giorno`. Tre pezzi, dal dato al disegno:

1. **`grigliaDelGiorno(agenda, giorno, barbieri?)`** (`src/lib/gestionale/griglia.ts`, senza React). Dall'agenda letta calcola, in minuti dell'orologio del salone:
   - **ore mostrate**: dall'inizio della prima fascia alla fine dell'ultima dei barbieri mostrati, arrotondate a ore intere; un appuntamento fuori orario la allarga di almeno un'ora prima o dopo. Senza fasce e senza appuntamenti la griglia è `vuota` (salone chiuso quel giorno);
   - **colonne**: i barbieri nell'ordine dell'agenda; un barbiere disattivato solo se ha appuntamenti quel giorno;
   - **zone** di ogni colonna: `pausa` (tra due fasce), `fuori` (prima della prima e dopo l'ultima, senza scritta), `riposo` (nessuna fascia quel giorno), `assenza` (chiusura del barbiere), `chiuso` (chiusura di tutto il salone). Il salone chiuso copre l'assenza e l'assenza copre il resto, così due scritte non finiscono mai una sull'altra. Mai il motivo della chiusura;
   - **blocchi**: gli appuntamenti tagliati alla mezzanotte (uno dalle 23:30 alle 0:30 sta in fondo al primo giorno e in cima al secondo, e si conta nel primo). Il giorno del cambio dell'ora un appuntamento alle 10 sta sulla riga delle 10;
   - **`quanti`** e **`libero`** per l'intestazione: "7 oggi · libero alle 16:00" (T3-10), cioè il primo posto libero di oggi che arriva da `agenda_salone`.

   **`grigliaDellaSettimana(agenda, barbiere, giorni, oggi)`** fa lo stesso per un barbiere in sette giorni: una colonna per ogni giorno in cui ha una fascia o un appuntamento, le ore mostrate comuni a tutti i giorni, `libero` solo nella colonna di oggi.

   Accanto: `statoNellaGriglia(appuntamento, adesso)` (futuro, in corso, passato, non venuto; `adesso` è l'ora del server), `etichettaBlocco()` ed `etichettaZona()` per lo screen reader ("Luca B., Taglio, dalle 10:00 alle 10:45, in corso, fisso"; "Pausa dalle 13:00 alle 14:00", con "dall'8:00" e "all'11:00").

2. **`useMinuto(attivo)`** (`src/lib/gestionale/adesso.ts`): l'unico orologio della schermata. Scatta all'inizio di ogni minuto secondo l'ora del server, solo se il giorno è oggi e l'agenda è in primo piano; altrimenti è fermo.
3. **`GrigliaGiorno`**, **`GrigliaSettimana`** (intestazioni dei giorni che si toccano) e **`GrigliaSkeleton`** (`src/components/agenda/griglia-giorno.tsx`): posizionano zone e blocchi (`BloccoAgenda`, `ZonaTratteggiata`) e la `RigaOra`. Un minuto è alto `agenda.quarto × scala del testo / 15`: con il testo grande la griglia si allunga e un blocco di un quarto d'ora contiene sempre la sua riga. Un blocco è alto almeno un quarto; tra due blocchi di fila restano `agenda.distacco` punti. Le etichette delle ore sono nascoste allo screen reader, che legge blocchi e zone per esteso. `intestazioni` mette nome e riassunto sopra le colonne (colonne affiancate); sul telefono in verticale il barbiere si sceglie con le pillole e la griglia ha una colonna sola.

**Prestazioni.** `grigliaDelGiorno` gira una volta per lettura e per giorno (`useMemo`). Allo scatto del minuto si ridisegnano le colonne e la linea dell'ora, ma un blocco (`memo`, props stabili) solo se il suo stato cambia. Fuori da oggi l'orologio non gira. Le linee delle ore sono una vista per ora, il tratteggio un solo motivo SVG per zona.

## Come si prova

- **Test**: `src/__tests__/ruolo/` (lettura del ruolo, stati, rilettura al ritorno in primo piano con il ruolo tolto), `src/__tests__/navigazione/gestionale.test.tsx` (router vero con i layout veri: cliente che apre il gestionale, staff sulla Home, barbiere su `/avvisi`, ruolo tolto mentre è aperto, skeleton e "Riprova", barra laterale e mini calendario da 900 punti), `src/__tests__/navigazione/salone-gestionale.test.tsx` (righe per ruolo, il mio account, ultimo proprietario, doppio tocco), `src/__tests__/gestionale/valori-salone.test.ts` (numeri, Instagram, posizione, patrono e regole: ogni limite del database dentro e un passo fuori), `src/__tests__/gestionale/settimana.test.ts` (orari: letture con righe rovinate, periodi finiti e nascosti, `daterange` con ogni estremo e l'anno bisestile, righe unite, date dei periodi, accavallate, 24:00, formato e argomenti di `salva_orario`, errori portati sul giorno, pillole per ruolo, fasce nuove fino a mezzanotte), `src/__tests__/salone/orari-gestionale.test.tsx` (schermata 38 per proprietario e barbiere, "Riprova", modifica: niente di cambiato, accavallate dal modulo e dal server, 24:00, riposo e ripresa, copia, conferma dei lasciati fuori anche annullata e con il doppio tocco, senza rete, salone, barbiere che non c'è, barbiere deviato), `src/__tests__/salone/contatti-regole.test.tsx` (moduli: valori letti, errori sotto il campo, solo le colonne cambiate, un altro proprietario che salva prima, rifiuto del database, doppio tocco, senza rete, "Riprova", barbiere deviato), `src/__tests__/salone/accessi.test.tsx` (Chi può entrare: elenco, "(tu)", aggiungere con ogni rifiuto del database al posto giusto, schede collegate, cambiare il ruolo, togliere con conferma, togliere se stessi, ultimo proprietario, persona sparita, conferme del ruolo di proprietario, un altro proprietario che cambia la stessa persona, ruolo perso durante la lettura, doppio tocco, senza rete, barbiere deviato), `src/__tests__/salone/persona-router.test.tsx` (router vero: da una persona all'altra la pagina riparte con i valori giusti), `src/__tests__/gestionale/servizi.test.ts` (testi delle righe, limiti esatti del modulo, durata uguale salvata vuota, barbieri disattivati, ogni errore della 0041, forma delle chiamate), `src/__tests__/salone/servizi.test.tsx` (elenco, ordine subito e poi salvato, ordine rifiutato, durata che segue quella del servizio, nuovo servizio, conferma con il numero, nome doppio, eliminazione e "Nascondi ai clienti", doppio tocco, senza rete, servizio sparito, barbiere deviato), `supabase/tests/database/0029_impostazioni_gestionale.test.sql` (le stesse scritture dell'app: permessi per ruolo, versione vecchia, limite di disdetta cambiato e rispettato subito dal cliente), `src/__tests__/componenti/mini-calendario.test.tsx`, `src/__tests__/gestionale/` (dati dell'agenda: lettura e righe rovinate, fuso del salone diverso da quello del computer, mezzanotte e cambio dell'ora, oltre 1000 appuntamenti, versione con i microsecondi, id malformati, ogni errore del salone, preletture e riletture solo con l'agenda attiva, senza rete, cache dopo le modifiche, ruolo tolto; `griglia.test.ts`: ore mostrate, pause, assenze, salone chiuso, riposo, fuori orario, mezzanotte, cambio dell'ora, testi, settimana di un barbiere; `giorni.test.ts`: settimana da lunedì, titolo a cavallo di due mesi; `schermata-agenda.test.tsx`: oggi nel fuso del salone, barbiere scelto, frecce, striscia e "Oggi" nell'indirizzo, data sbagliata, colonne su schermo largo, segnaposto di un altro giorno, errore, giorno chiuso, senza rete, settimana dai segmenti, frecce di sette giorni, tocco su un giorno, settimana vuota, telefono in verticale che mostra il giorno), `src/__tests__/componenti/griglia-giorno.test.tsx` (posizioni, linea dell'ora che si sposta al minuto, blocco che passa da in corso a passato, screen reader, skeleton).
- **Schermate**: `npm run schermate` fotografa l'agenda (proprietario oggi, barbiere su un altro giorno, settimana del barbiere, caricamento, errore: con dati di prova che hanno un appuntamento in corso, uno da un quarto d'ora, un fisso, un non venuto, uno fuori orario e un'assenza), clienti, avvisi, Salone del proprietario e del barbiere, il mio account, il pannello dell'eliminazione, caricamento ed errore del ruolo, contatti e regole (anche con gli errori e in caricamento), chi può entrare (elenco, caricamento, aggiungere, una persona, conferma per il ruolo di proprietario e per togliere), servizi e prezzi (elenco, caricamento, un servizio, un nuovo servizio con gli errori, la conferma e l'eliminazione), orari del proprietario e del barbiere (anche in caricamento), la modifica della settimana, il pannello del martedì, le fasce accavallate e la conferma degli appuntamenti lasciati fuori, su tutti i dispositivi.
- **In locale**: registra un account dall'app, poi `npm run db:staff -- email proprietario "Luigi G."` (proprietario anche barbiere), `npm run db:staff -- email barbiere "Vincenzo V."` o `npm run db:staff -- email nessuno` per tornare cliente ([backend](backend.md)). Riapri l'app o torna sulla scheda del browser: il ruolo si rilegge.
