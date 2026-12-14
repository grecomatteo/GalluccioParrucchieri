# Notifiche: dalla coda al telefono

Come arrivano al cliente i messaggi di servizio (conferma, spostamento, disdetta, annullamento del salone, promemoria). Il database decide **cosa** mandare e **a chi**; il **postino**, un piccolo servizio Node a parte, lo spedisce. Perché è fatto così: [ADR 0005](../adr/0005-notifiche-coda-e-postino.md). Decisioni: T2-01 (Expo Push Service), T2-02 (postino), T2-11 (quando anche l'email).

## Il flusso

```
appuntamento cambia ──▶ trigger ──▶ riga in private.coda_notifiche ──▶ NOTIFY coda_notifiche
                                                                              │
telefono ◀── Apple / Google ◀── Expo Push Service ◀── postino ◀───────────────┘
                                        │
                     ricevuta dopo 15 minuti (telefono ancora valido?)
```

1. Un cambiamento su `appuntamenti` (da qualunque strada: app, funzioni, gestionale, SQL) scrive i messaggi nella coda nella stessa transazione e manda `NOTIFY`. Le regole (quale cambiamento produce quale messaggio, promemoria, canale) sono nel database: [backend, coda delle notifiche](backend.md#coda-delle-notifiche-e-postino-private-coda_notifiche-migrazione-0023).
2. Il postino si sveglia con il `NOTIFY` (e comunque ogni 30 secondi), prende un lotto con `prendi_lotto` e per ogni messaggio riceve tipo, orario, servizio, barbiere, fuso del salone, telefoni ed eventuale email. I messaggi non più validi li scarta già il database: promemoria di un appuntamento cambiato, con la preferenza spenta o in ritardo di oltre 30 minuti; conferme e spostamenti di un appuntamento passato a un altro cliente o già iniziato (migrazione 0028). Se il lotto era pieno, il postino ne prende subito un altro.
3. Scrive i testi, spedisce a Expo fino a 100 notifiche per richiesta e chiude ogni messaggio nella sua transazione: `segna_inviata` con i ticket, `segna_parziale` (un canale riuscito e l'altro da riprovare) o `segna_fallita`. Prima chiude i messaggi solo push, poi spedisce le email: un server email lento non ritarda le push.
4. Ogni 5 minuti legge le ricevute dei ticket spediti da almeno 15 minuti: se Expo dice `DeviceNotRegistered` (app disinstallata, permesso tolto) il telefono si toglie e, se era l'unico del cliente, tutti i messaggi spediti a quel telefono che prevedevano l'email al posto del telefono e raccontano ancora il vero (appuntamento futuro, ancora a quell'orario) tornano in coda per l'email (`chiudi_ricevuta` e `togli_token`, migrazione 0028).

## Dove sta il codice

Tutto in `servizi/postino/`, un pacchetto a sé (dipendenze, lockfile, test e immagine Docker propri; l'app non lo vede). È TypeScript che Node esegue direttamente, senza passo di build. Dipendenze: `pg` e `nodemailer` (nessuna dipendenza sua), versioni bloccate; Expo si chiama con `fetch`.

| File                    | Cosa fa                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`           | avvio: collegamenti a Postgres, `LISTEN` con riconnessione, ciclo, file di salute, chiusura su `SIGTERM`               |
| `src/ciclo.ts`          | quando lavora: a ogni sveglia e ogni N secondi, mai due giri insieme                                                   |
| `src/postino.ts`        | un giro (presa, invio, chiusura delle righe) e il controllo delle ricevute                                             |
| `src/esiti.ts`          | dal messaggio alle notifiche push, e dagli esiti alla decisione (inviata, fallita, riprova)                            |
| `src/testi.ts`          | i testi delle notifiche e le date nel fuso del salone                                                                  |
| `src/expo.ts`           | client dell'API push di Expo: invio, ricevute, errori temporanei o definitivi. Passare a FCM e APNs cambia solo questo |
| `src/coda.ts`           | le sei funzioni del ruolo `postino` che usa (la settima, `pulisci_notifiche`, la chiama la pulizia notturna)           |
| `src/inattivi.ts`       | avvisi agli account inattivi (0029): presa, spedizione e chiusura, un avviso per volta, al massimo 10 e 30 s per giro  |
| `src/configurazione.ts` | impostazioni e segreti dall'ambiente                                                                                   |
| `src/log.ts`            | log JSON senza dati personali                                                                                          |
| `src/salute.ts`         | controllo di salute di Docker                                                                                          |
| `test/`                 | test unitari (`*.test.ts`), servizio push finto, test d'integrazione con il database (`integrazione/`)                 |

## Le notifiche

| Tipo                      | Titolo                                | Testo (esempio)                                                                                                              |
| ------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `confermata`              | Prenotazione confermata               | Taglio con Luigi, domani alle 17:30.                                                                                         |
| `spostata`                | Appuntamento spostato                 | Taglio con Luigi, ora è martedì 15 dicembre alle 10:00.                                                                      |
| `disdetta`                | Appuntamento disdetto                 | Hai disdetto: Taglio con Luigi, domani alle 17:30.                                                                           |
| `annullata_dal_salone`    | Il salone ha annullato l'appuntamento | Taglio con Luigi, domani alle 17:30. Apri l'app per scegliere un altro orario.                                               |
| `modificata_dal_salone`   | Il salone ha cambiato l'appuntamento  | Colore con Luigi, domani alle 17:30.                                                                                         |
| `annullata_per_chiusura`  | Appuntamento annullato                | Domani Luigi non c'è: salta il tuo appuntamento delle 17:30 (Taglio). Riprenota dall'app o chiamaci.                         |
| `serie_creata`            | Appuntamento fisso                    | Ogni giovedì alle 12:30 con Luigi (Taglio), fino al 24 giugno 2027. Il primo: giovedì 17 dicembre.                           |
| `serie_cambiata`          | Appuntamento fisso cambiato           | Ora è ogni 2 settimane, il giovedì alle 12:30 con Luigi (Taglio), fino al 31 dicembre. Il primo: giovedì 17 dicembre.        |
| `serie_fermata`           | Appuntamento fisso finito             | Il salone ha tolto i tuoi appuntamenti di ogni giovedì alle 12:30 con Luigi, da domani. Per prenotare apri l'app o chiamaci. |
| `promemoria_giorno_prima` | Ci vediamo domani                     | Taglio con Luigi alle 17:30.                                                                                                 |
| `promemoria_ora_prima`    | Ci vediamo oggi                       | Taglio con Luigi alle 17:30.                                                                                                 |
| `staff_nuova`             | Nuova prenotazione                    | Anna R., domani alle 17:30, Taglio.                                                                                          |
| `staff_spostata`          | Spostato da Anna R.                   | Taglio, ora è martedì 15 dicembre alle 10:00.                                                                                |
| `staff_disdetta`          | Disdetto da Anna R.                   | Taglio, domani alle 17:30.                                                                                                   |

- **Operazioni del salone** (migrazione 0032): un appuntamento segnato dallo staff per un cliente dell'app manda `confermata` come se avesse prenotato lui, l'annullamento dello staff `annullata_dal_salone`; "non venuto" ed "era venuto" non mandano niente (con "era venuto" tornano solo i promemoria ancora futuri). Dalla 0033 lo spostamento dello staff (ora, giorno o barbiere) manda `spostata`, il cambio di servizio (con o senza orario) `modificata_dal_salone`, tutti e due per notifica ed email (avvisi del salone) e con i promemoria ricreati; il postino scarta conferme, spostamenti e modifiche superati: se l'orario non è più quello del messaggio o se per lo stesso appuntamento c'è un messaggio più nuovo (un cambio del solo servizio lascia uguale l'orario), parte solo l'ultimo, con i dati di adesso (indice `coda_notifiche_appuntamento_id_idx` su appuntamento e id: la presa resta sotto i 20 ms anche con 100.000 righe sullo stesso appuntamento). A chi non ha l'app nessun messaggio.
- **Chiusure** (migrazione 0035, T3-02): il proprietario che chiude un giorno o l'assenza di un barbiere con `chiudi_e_annulla` annulla gli appuntamenti dentro, e ogni cliente riceve `annullata_per_chiusura`, notifica ed email insieme, con il pulsante "Riprenota" dell'app (il tocco apre l'appuntamento). Mai il motivo della chiusura (può essere una malattia). È un avviso urgente come `annullata_dal_salone`.
- **Appuntamenti fissi** (migrazione 0036, T3-07): un solo messaggio per la serie quando lo staff la crea, la cambia ("questo e i successivi") o la ferma, mai uno per data; telefono o email come le azioni del cliente, legato alla prima data (il tocco la apre). I promemoria arrivano per ogni data come sempre. Il testo dice cadenza, ora locale del salone, barbiere, servizio e fino a quando; il lotto porta cadenza e fine nella colonna `serie`. Nessun `.ics` (una serie non si descrive con un evento solo).
- **Notifiche ai barbieri** (migrazione 0034, T3-11): gli ultimi tre tipi vanno all'account collegato al barbiere quando un cliente prenota, sposta o disdice dall'app; mai per le azioni dello staff né a chi si prenota da sé. Solo notifica, mai email; preferenze "Nuove prenotazioni" e "Spostamenti e disdette" sul profilo dello staff, ricontrollate all'invio insieme al collegamento (scarti `avviso spento` e `non più dello staff`); "nuova" e "spostata" si scartano anche se nel frattempo lo staff ha annullato o spostato l'appuntamento (`appuntamento cambiato`). Il nome del cliente è quello breve ("Anna R.", "Un cliente" se manca), il solo dato del cliente in una notifica: serve al barbiere per riconoscere l'appuntamento senza aprire l'app. Per ora escono sul canale Android `appuntamenti` e il tocco non apre niente: il canale `salone` e l'apertura dell'agenda (`/agenda/<id>`) arrivano con la PR 15 dell'app, che aggiungerà questi tipi all'elenco chiuso di `src/lib/notifiche/tipi.ts` (oggi l'app ignora di proposito i tipi che non conosce). Dettagli in [backend](backend.md#agenda-in-tempo-reale-e-notifiche-ai-barbieri-migrazione-0034).
- **Contenuto minimo**: servizio, nome del barbiere, giorno e ora (nelle notifiche ai barbieri il nome breve del cliente al posto di quello del barbiere). Mai cognome, prezzo, telefono o email: le notifiche si leggono anche sullo schermo bloccato (T2-01).
- **Date** nel fuso del salone (`impostazioni_salone.fuso_orario`), mai in quello del server: "oggi", "domani", poi "lunedì 14 dicembre", con l'anno solo se è un altro. "Oggi" e "domani" si calcolano al momento dell'invio. I test girano anche con il server in quattro fusi diversi (`npm run test:fusi`) e coprono le due domeniche del cambio dell'ora.
- **Dati della notifica**: solo `tipo` e `appuntamento_id`. L'app riconosce i tipi da un elenco chiuso e apre il dettaglio dell'appuntamento.
- **Canali Android**: `appuntamenti` (conferme, spostamenti, disdette, annullamenti) e `promemoria`. **L'app deve creare i canali con questi id** (PR 10 della tappa 2): su Android una notifica per un canale che non esiste non si vede.
- **Durata**: Expo e i servizi di Apple e Google tengono una notifica non consegnata (telefono spento) al massimo fino all'inizio dell'appuntamento; dopo non serve. Il promemoria del giorno prima scade già alla mezzanotte del giorno dell'appuntamento (ora del salone): consegnato dopo, "domani" sarebbe falso.
- **Sostituzione**: tutte le notifiche dello stesso appuntamento hanno lo stesso `collapseId` (iOS) e lo stesso `tag` (Android), così sul telefono l'ultima sostituisce la precedente.
- **Priorità**: `high` per il promemoria dell'ora prima e per l'annullamento del salone (devono arrivare subito anche con il telefono in risparmio energetico), `default` per le altre.

## Esiti, tentativi e telefoni non validi

Il servizio push risponde con un ticket per telefono. Le regole sono in `src/esiti.ts`:

| Cosa succede                                                                                                                                  | Cosa fa il postino                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| almeno un telefono ha un ticket valido (o l'email è partita)                                                                                  | `segna_inviata` con i ticket; gli altri telefoni con errore non contano                                                                                                                                                         |
| avviso del salone (push ed email): un canale riuscito e l'altro con un errore temporaneo                                                      | `segna_parziale`: il canale riuscito resta fatto (`push_fatta` o `email_fatta`) e ai tentativi dopo (1, 5, 15 minuti) parte solo l'altro; alla fine dei tentativi la riga si chiude come inviata con l'errore, mai come fallita |
| ticket `DeviceNotRegistered`                                                                                                                  | toglie il token (`togli_token`) prima di chiudere la riga; se nessun telefono era valido, riprova: al giro dopo il database sceglie l'email (se il messaggio la prevede) o scarta il messaggio                                  |
| `429`, `5xx`, rete assente o lenta (15 s), risposta illeggibile, ticket `MessageRateExceeded`                                                 | `segna_fallita` con riprova: di nuovo dopo 1, 5 e 15 minuti, poi fallito                                                                                                                                                        |
| `401` o `403`, ticket `InvalidCredentials` o `MismatchSenderId` (configurazione nostra)                                                       | come sopra, e il log scrive `push_configurazione` di livello `errore`: è l'evento su cui mettere un allarme. Si sistema la configurazione e i messaggi partono ai tentativi successivi                                          |
| `400` e altri errori della richiesta, ticket con altri errori                                                                                 | se la richiesta aveva più messaggi, li rimanda uno per volta (un solo messaggio difettoso non fa perdere quelli degli altri clienti); poi `segna_fallita` senza riprova                                                         |
| riga con un tipo che il postino non conosce (enum del database più nuovo del codice), o testo che non si compone (fuso del salone non valido) | `segna_fallita` senza riprova; le altre righe del lotto partono                                                                                                                                                                 |
| riga senza telefoni né email (telefono tolto proprio in mezzo)                                                                                | `segna_fallita` senza riprova (`nessun destinatario`)                                                                                                                                                                           |
| `segna_inviata` o `segna_fallita` rispondono che la presa non vale più                                                                        | niente: il promemoria è stato tolto perché l'appuntamento è cambiato, o la presa è scaduta e l'ha ripresa un altro postino. Finisce nel log come `presa_non_valida`                                                             |

- **Consegna "almeno una volta"**: se il postino cade dopo aver spedito e prima di segnare, la riga torna in coda dopo 10 minuti e il messaggio può arrivare due volte. Due postini insieme non prendono mai la stessa riga.
- **Push ed email insieme** (avvisi del salone): ogni canale si segna per conto suo (`segna_parziale`); i tentativi rimandano solo il canale mancato, mai quello già arrivato.
- **Ricevute**: si leggono dopo 15 minuti e fino a 24 ore (poi Expo le cancella e la pulizia notturna le toglie). Una ricevuta non ancora pronta si riprova al controllo dopo. Al massimo 1000 per controllo, le più vecchie prima.
- **Errori a metà**: un errore del database su una riga si riprova subito due volte (dopo 1 e 3 secondi); se resta, non ferma le altre (la riga resta in invio e torna dopo 10 minuti). Un errore della presa del lotto si registra e si riprova al giro dopo.
- **Tetto giornaliero delle email** (migrazione 0042, revisione del piano B6): vedi [sotto](#tetto-giornaliero-delle-email).
- **Email lente**: le email di un giro hanno 20 secondi in tutto. La prima si prova sempre; quelle che non partono in tempo, e tutte quelle dopo il primo errore temporaneo (server email giù o lento), tornano in coda fra un minuto senza essere tentate (`rimanda`) e **senza consumare un tentativo**, con la push già segnata se è partita: il giro finisce, le push dei giri dopo non aspettano e nessuna email si perde senza essere mai stata provata.

## Log

Una riga JSON per evento su stdout (`docker compose logs postino`). Avvio e collegamenti: `avviato`, `configurazione_non_valida`, `ascolto_attivo`, `ascolto_interrotto`, `ascolto_non_riuscito`, `collegamento_perso`. Messaggi: `giro`, `inviata`, `non_inviata`, `presa_non_valida`, `telefoni_tolti`, `gruppo_rifiutato`, `tipo_sconosciuto`, `chiusura_non_riuscita`, `giro_non_riuscito`. Email: `email_spente`, `smtp_configurazione` (livello `errore`); `email_rimandata` (riga rimessa in coda senza provarla; `tetto: true` se rimandata a domani per il tetto del giorno), `tetto_email` (livello `avviso`, una volta per giro: quante email sono slittate a domani). Push: `push_configurazione` (livello `errore`). Guardiano: `postino_fermo` (livello `errore`, poi il processo esce). Ricevute: `ricevuta_con_errore`, `ricevute_non_lette`, `ricevuta_non_chiusa`. Avvisi di inattività: `avviso_inattivita`, `avviso_inattivita_non_chiuso`, `avvisi_inattivita_non_riusciti`. Chiusura: `chiusura`, `chiuso`, `chiusura_forzata`. Contengono id dei messaggi, tipi, conteggi, stati ed errori; **mai** email, token dei telefoni o testi dei messaggi. Gli errori che arrivano da fuori passano dalla stessa pulizia di `private.pulisci_errore` (email e token sostituiti, 300 caratteri al massimo). I test lo controllano.

## Configurazione

| Variabile                                                                                 | Valore                                                                                                                                |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTINO_DB_PASSWORD_FILE` (o `POSTINO_DB_PASSWORD`)                                      | password del ruolo `postino` (obbligatoria)                                                                                           |
| `EXPO_ACCESS_TOKEN_FILE` (o `EXPO_ACCESS_TOKEN`)                                          | token d'accesso di Expo (obbligatorio: "Enhanced Security for Push Notifications", R-08)                                              |
| `POSTINO_DB_HOST`, `POSTINO_DB_PORT`, `POSTINO_DB_NAME`, `POSTINO_DB_USER`                | predefiniti `db`, `5432`, `postgres`, `postino`. Collegamento diretto a Postgres, mai da un pooler a transazioni (non regge `LISTEN`) |
| `POSTINO_INTERVALLO_SECONDI`                                                              | ogni quanto guarda la coda senza `NOTIFY` (30)                                                                                        |
| `POSTINO_RICEVUTE_MINUTI`                                                                 | ogni quanto controlla le ricevute (5)                                                                                                 |
| `POSTINO_FILE_SALUTE`                                                                     | file toccato a ogni giro riuscito (`/tmp/postino-vivo`; vuoto lo spegne)                                                              |
| `POSTINO_EXPO_URL`                                                                        | solo per i test: indirizzo del servizio push finto. In chiaro solo verso `127.0.0.1` o `localhost`, mai verso fuori                   |
| `POSTINO_SMTP_HOST`, `POSTINO_SMTP_PORT`                                                  | server SMTP di Sweego e porta (587); senza host le email sono spente                                                                  |
| `POSTINO_SMTP_USER` (o `_FILE`), `POSTINO_SMTP_PASSWORD_FILE` (o `POSTINO_SMTP_PASSWORD`) | credenziali SMTP di Sweego                                                                                                            |
| `POSTINO_EMAIL_MITTENTE`, `POSTINO_EMAIL_NOME`                                            | indirizzo del mittente sul dominio del salone e nome mostrato (predefinito Galluccio Parrucchieri)                                    |
| `POSTINO_SITO_URL`                                                                        | indirizzo `https` del sito, citato nelle email; facoltativo                                                                           |
| `POSTINO_SMTP_TLS`                                                                        | solo per i test: `no` spegne TLS, ammesso solo verso `127.0.0.1` o `localhost`                                                        |

I segreti si passano come file (`*_FILE`), montati dal compose da `/etc/galluccio/secrets/`; la variabile semplice è per le prove in locale. Senza un segreto il postino non parte e lo scrive nel log, senza mostrare valori. Il controllo di salute (`src/salute.ts`, nel `Dockerfile`) passa se un giro è riuscito negli ultimi tre intervalli (almeno 90 secondi). Docker però non riavvia un container solo perché è `unhealthy`: per questo c'è anche un guardiano interno, che dopo 5 minuti senza un giro riuscito (o tre intervalli e un minuto, se `POSTINO_INTERVALLO_SECONDI` è più lungo; un giro con la coda vuota conta come riuscito) scrive `postino_fermo` ed esce con errore, e `restart: unless-stopped` lo riavvia. Le query hanno un tempo massimo di 45 secondi lato client (oltre a quello del ruolo nel database) e i collegamenti a Postgres mandano un keepalive ogni 10 secondi: un collegamento morto in silenzio (VPS, firewall) si scopre in fretta. Su `SIGTERM` non prende altri lotti, finisce quello preso (al massimo 25 secondi), chiude i collegamenti ed esce. Docker aspetta di default solo 10 secondi prima di uccidere il processo: per questo il compose di produzione dà `stop_grace_period: 30s` e, con il file system in sola lettura, un `tmpfs` su `/tmp` per il file di salute. Come gira sulla VPS (servizio `postino` del compose, segreti, password del ruolo, pulizia notturna, cosa guardare se le notifiche non arrivano): [messa in produzione](produzione.md#postino-delle-notifiche).

## Come provarlo

Test unitari (testi, `.ics`, email contro un server SMTP finto, client Expo, esiti), typecheck e test con il server in altri fusi orari (li lancia anche `npm run verify` della radice):

```bash
npm run postino:verify
```

Test d'integrazione: database vero con le migrazioni del progetto, servizio push finto e server SMTP finto. Provano permessi del ruolo, conferma con più telefoni, `DeviceNotRegistered` con il passaggio all'email, email solo a chi non ha telefoni e avvisi del salone su telefono ed email, indirizzo rifiutato e server che chiede di riprovare, avviso del salone con la push partita e l'email da riprovare (al giro dopo parte solo l'email), ricevuta `DeviceNotRegistered` sull'unico telefono con la conferma che riparte per email, tetto del giorno raggiunto (push subito, email domani alle 8 senza tentativo, poi partita con il `.ics` che toglie l'evento), `429` e `5xx` con i tentativi, ricevute, appuntamento annullato tra la presa e l'invio, preferenza spenta, promemoria in ritardo, due postini insieme, e il servizio intero come processo (sveglia con `NOTIFY`, file di salute, `SIGTERM`, log senza dati personali). **Svuotano la coda delle notifiche del database locale.**

```bash
npm run db:avvia
npm run postino:verify   # la prima volta: installa le dipendenze del postino (serve `pg`)
npm run postino:integrazione
```

`postino:integrazione` usa le dipendenze che `postino:verify` installa in `servizi/postino`: senza, si ferma con "Cannot find module 'pg'". Su Windows la prova del servizio intero (`SIGTERM`) si salta, perché Windows non ha i segnali POSIX; la CI, su Linux, la fa sempre.

Il job **Postino** della CI fa le stesse cose. Per provare con un telefono vero: build di sviluppo con le notifiche (PR 10), token d'accesso di Expo, poi dalla cartella `servizi/postino`, con lo stack locale avviato e il ruolo `postino` con una password solo locale (`alter role postino login password '…'`):

```bash
POSTINO_DB_HOST=127.0.0.1 POSTINO_DB_PORT=54322 POSTINO_DB_PASSWORD=… EXPO_ACCESS_TOKEN=… npm run avvia
```

## Email

Le email partono da Sweego (VPS-02) solo quando il database le chiede (T2-11): conferma, spostamento e disdetta a chi non ha telefoni registrati, gli avvisi del salone sempre. I promemoria mai.

| Tipo                     | Oggetto                                                     | Allegato           |
| ------------------------ | ----------------------------------------------------------- | ------------------ |
| `confermata`             | Prenotazione confermata: sabato 12 dicembre 2026 alle 17:30 | `appuntamento.ics` |
| `spostata`               | Appuntamento spostato: lunedì 14 dicembre 2026 alle 10:00   | `appuntamento.ics` |
| `disdetta`               | Appuntamento disdetto                                       | `.ics` che toglie  |
| `annullata_dal_salone`   | Il salone ha annullato il tuo appuntamento                  | `.ics` che toglie  |
| `modificata_dal_salone`  | Appuntamento cambiato: lunedì 14 dicembre 2026 alle 10:00   | `appuntamento.ics` |
| `annullata_per_chiusura` | Appuntamento annullato: lunedì 14 dicembre 2026 alle 10:00  | `.ics` che toglie  |
| `serie_creata`           | Appuntamento fisso: ogni giovedì alle 12:30                 | nessuno            |
| `serie_cambiata`         | Appuntamento fisso cambiato: ogni giovedì alle 12:30        | nessuno            |
| `serie_fermata`          | Appuntamento fisso finito                                   | nessuno            |

L'oggetto ha sempre la data completa: un'email si legge anche giorni dopo, e "domani" sarebbe falso.

- **Contenuto** (`src/email.ts`, testi in `src/testi.ts`): saluto, cosa è successo, servizio con il barbiere, data completa con l'anno ("sabato 12 dicembre 2026 alle 17:30"), indirizzo e telefono del salone, cosa fare (app o sito), firma e la riga "messaggio di servizio, non pubblicità". Testo semplice più HTML minimo con il logo nero allegato (`risorse/logo.png`, mostrato con `cid:`); niente immagini da internet, niente tracciamento. I nomi scritti dal gestionale passano dall'escape HTML.
- **Contatti del salone**: arrivano con il lotto (`prendi_lotto`, migrazione 0027), dalla riga di `impostazioni_salone` che il gestionale modifica. Se mancano, la riga dell'email si salta.
- **`.ics`** (`src/ics.ts`, RFC 5545 e 5546, tappa 3 PR 8): un evento con inizio e fine in UTC, luogo, organizzatore (il mittente delle email), nessun avviso. L'UID è l'id dell'appuntamento (`<id>@galluccio-parrucchieri`): conferma, spostamento del salone e cambio di servizio lo pubblicano (`METHOD:PUBLISH`, `STATUS:CONFIRMED`) e l'evento si aggiorna; disdetta, annullamento del salone e annullamento per chiusura lo cancellano (`METHOD:CANCEL`, `STATUS:CANCELLED`, stesso UID) e il calendario che l'aveva aggiunto lo toglie. `SEQUENCE` sono i secondi dal 1° gennaio 2026 al momento dell'invio, quindi l'ultima email vince sempre. Il file viaggia come parte `text/calendar` con il suo metodo più lo stesso file in allegato (`icalEvent` di nodemailer, RFC 6047): è la forma che Gmail, Outlook e Mail di Apple riconoscono come invito o annullamento. Lo spostamento fatto dal cliente crea un appuntamento nuovo, quindi un evento nuovo: quello vecchio resta nel calendario e si toglie a mano (l'email dice il nuovo orario). Il cliente che ha ricevuto la conferma solo sul telefono riceve un `.ics` che toglie un evento mai aggiunto: i calendari lo ignorano. Le serie e gli avvisi ai barbieri non hanno `.ics`.
- **Errori** (`esitoErrore`): è definitivo solo ciò che riguarda quella email: una risposta `5xx` al destinatario (`RCPT TO`) o al messaggio (`DATA`), oppure un indirizzo non valido. Tutto il resto si riprova dopo 1, 5 e 15 minuti: `4xx`, rete, tempo scaduto (15 s per collegarsi, 30 s di silenzio), e gli errori che dipendono dalla nostra configurazione, cioè credenziali rifiutate (`EAUTH`) e `5xx` al saluto, all'accesso o sul mittente (`MAIL FROM`, per esempio dominio non verificato su Sweego). Questi ultimi scrivono anche `smtp_configurazione` nel log, di livello `errore`: è l'evento su cui mettere un allarme, perché dopo il quarto tentativo l'email è persa. Gli errori salvati e i log non contengono l'indirizzo.
- **Doppioni possibili**: se il collegamento cade dopo che Sweego ha già accettato il messaggio ma prima della conferma, il postino lo considera un errore temporaneo e lo rimanda. Capita di rado e un'email doppia è preferibile a una persa (consegna almeno una volta, come per le push).
- **Sicurezza**: STARTTLS obbligatorio sulla 587 (TLS diretto sulla 465), almeno TLS 1.2. Senza TLS solo verso un server finto su `127.0.0.1` (test).
- **Spente**: senza `POSTINO_SMTP_HOST` il postino parte lo stesso, scrive `email_spente` nel log e chiude i messaggi che possono arrivare solo per email come falliti (`email non configurata`).

### Tetto giornaliero delle email

Sweego gratuito spedisce 100 email al giorno, condivise con i codici di Auth (registrazione, password). Il postino ne usa al più `impostazioni_salone.email_al_giorno` (60) per giorno locale del salone, così una chiusura grande non lascia un cliente nuovo senza il codice di registrazione.

- **Conteggio**: uno solo, `private.email_inviate_il(giorno)` (0035), lo stesso dell'anteprima della chiusura: conta le righe della coda con `email_inviata_il` in quel giorno locale. Quello che la chiusura promette ("N email oggi, M domani") è quello che il postino fa.
- **Prenotazione**: subito prima di provare un'email il postino chiama `private.prenota_email(id, presa)`. Sotto un lock consultivo conta le email del giorno e, se c'è posto, scrive `email_inviata_il = now()`: due postini insieme (durante un aggiornamento) non sforano mai il tetto. La prenotazione resta anche se l'invio poi fallisce (l'email potrebbe essere partita lo stesso dopo un tempo scaduto): contarla in più tiene al sicuro la quota di Auth. Un nuovo tentativo dello stesso messaggio nello stesso giorno riusa la sua prenotazione, il giorno dopo ne prende una nuova.
- **Oltre il tetto**: la push parte subito; l'email torna in coda per **domani alle 8 ora del salone** con `rimanda(…, dopo)`, senza consumare un tentativo. Il giorno dopo parte con le altre nell'ordine della coda, entro il tetto di quel giorno. Le righe solo push non chiedono niente.
- **Rinuncia**: un messaggio che aspetta da più di tre giorni (tetto a zero, coda enorme) non aspetta per sempre: l'email si chiude come non spedita (`email oltre il tetto del giorno da tre giorni`), la riga è `inviata` se la push era arrivata, `fallita` se no.
- **Database che non risponde** alla prenotazione: l'email aspetta un minuto, senza tentativo. Mai un invio senza prenotazione.
- **Log**: `email_rimandata` con `tetto: true` per ogni email rimandata a domani e, una volta per giro, `tetto_email` (livello `avviso`) con quante: è l'evento per l'allarme della VPS (PR 9).
- **Limiti**: il tetto non sceglie chi ha più bisogno dell'email (chi non ha l'app) prima degli altri: va nell'ordine della coda. Un cliente senza app con un appuntamento annullato per oggi, la cui email slitta a domani, non la riceve più (il lotto scarta i messaggi di appuntamenti già passati se nessun canale è arrivato): per questo l'anteprima della chiusura dice quante email slittano e il riepilogo elenca chi chiamare. Le email degli avvisi di inattività (T2-13) non passano dal tetto: sono al più 10 ogni 5 minuti, e solo di notte se ne creano di nuove.

### Avvisi agli account inattivi

Decisione T2-13, migrazione 0029 (regole e tempi in [backend](backend.md#account-inattivi-privateavvisi_inattivita-migrazione-0029)). La pulizia notturna del database crea un avviso per ogni cliente fermo da quasi 24 mesi; il postino spedisce l'email e la chiude. **Un avviso chiuso porta all'eliminazione dell'account**, quindi qui la regola è più prudente che per le altre email: si chiude solo quando l'email è partita, o quando l'indirizzo è rifiutato o manca.

- **Quando**: con lo stesso ritmo delle ricevute (`POSTINO_RICEVUTE_MINUTI`, 5 minuti), dopo il giro delle notifiche. Al massimo 10 avvisi per volta (`AVVISI_PER_GIRO`) e 30 secondi (`TEMPO_AVVISI_MS`), così i promemoria non aspettano. Gli avvisi si prendono uno alla volta con `prendi_avvisi_inattivita(1)` e si chiudono con `segna_avviso_inattivita`. Un errore qui scrive `avvisi_inattivita_non_riusciti`, non ferma le notifiche e non fa scattare il guardiano.
- **Solo con le email accese**: senza `POSTINO_SMTP_HOST` il postino non prende gli avvisi. Restano in attesa e quegli account non si eliminano.
- **Email** (`componiEmailInattivita` in `src/email.ts`, testo in `testoEmailInattivita` di `src/testi.ts`), in quest'ordine:
  - oggetto "Il tuo account Galluccio Parrucchieri sta per essere eliminato";
  - "Ciao Anna," (o "Ciao," senza nome);
  - "non usi l'app di Galluccio Parrucchieri da quasi due anni… da sabato 13 febbraio 2027 elimineremo il tuo account…", poi che gli appuntamenti passati restano al salone senza il nome;
  - "Se vuoi tenerlo, basta entrare nell'app entro venerdì 12 febbraio 2027, come fai di solito: con l'email, con Google o con Apple";
  - come scaricare i dati prima ("Scarica i miei dati" nel profilo);
  - firma, indirizzo e telefono del salone, "messaggio di servizio, non pubblicità".

  Le date sono nel fuso del salone. L'ultimo giorno utile è il giorno di calendario prima della data di eliminazione (`giornoPrima`), non "24 ore prima", che nella notte del cambio d'ora darebbe lo stesso giorno. Nessun allegato.

- **Esiti** (`esitoErroreAvviso`, più prudente di `esitoErrore`):
  - email accettata: `inviato`;
  - `5xx` sul destinatario (`RCPT TO`): `rifiutato`, e si passa al prossimo. Il database riprova il giorno dopo e chiude l'avviso al terzo rifiuto;
  - ogni altro errore, compreso un `5xx` su `DATA`, credenziali (`EAUTH`), `MAIL FROM`, rete, un'eccezione o un esito sconosciuto: `temporaneo`. Il database riprova dopo 1, 5, 15 e 60 minuti, poi 6 ore, poi una volta al giorno, senza fine. Il postino si ferma fino al giro dopo;
  - indirizzo assente o non confermato: `senza_email`, senza provare.
- **Log**:
  - `avviso_inattivita` (esito, stato, tentativi, errore). È di livello `errore`, quindi da allarme, in due casi: dal quinto tentativo temporaneo, cioè un guasto che dura, e quando un avviso si chiude `rifiutato`, che porta a un'eliminazione senza email. In entrambi i casi qualcuno deve guardare entro i 30 giorni.
  - `avviso_inattivita_non_chiuso`, se la chiusura sul database non riesce: la presa torna prendibile dopo 10 minuti, con un tentativo in più.

  Mai indirizzi né nomi.

- **Test**:
  - `test/inattivi.test.ts`: esiti, esito sconosciuto, livelli del registro, limite per giro, chiusura del processo, registro senza dati personali, classificazione degli errori SMTP, testo, date al cambio di giorno e d'ora, nome con HTML;
  - `test/integrazione/inattivi.test.ts`: dall'avviso all'eliminazione con il ruolo vero del postino e il server SMTP finto; server email giù per otto tentativi, con l'avviso ancora da spedire e l'account non eliminato.

## L'app

Il codice sta in `src/lib/notifiche/` (con `expo-notifications` ed `expo-device`). Sul sito niente: i file `.web` non fanno nulla e la schermata `/notifiche` porta alla Home (T2-03).

| File                    | Cosa fa                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `tipi.ts`               | i tipi da un elenco chiuso (gli stessi di `private.tipo_notifica`), il percorso del tocco, l'esito appena visto in app      |
| `telefono.ts`           | permesso, canali Android, token di Expo, `registraTelefono` (avvio) e `togliTelefono` (uscita)                              |
| `memoria.ts`            | sul telefono (archivio chiave-valore di expo-sqlite): spiegazione già vista, token registrato, token da togliere in sospeso |
| `gestore.tsx`           | montato nel layout principale: registrazione con la sessione, notifiche in primo piano, rilettura al ritorno, tocco         |
| `src/app/notifiche.tsx` | "Ti avvisiamo noi" (schermata 5 delle anteprime)                                                                            |

**"Ti avvisiamo noi".** Dopo il primo accesso su questo telefono, prima della scheda di ritorno (`vaiDopoAccesso`, [accesso](accesso.md#ritorno-dopo-laccesso)), una volta per installazione. Spiega cosa arriva (promemoria prima di ogni appuntamento, senza ore: si cambiano dal gestionale, T2-07; conferme e cambi), che senza notifiche conferme e cambi arrivano per email (T2-11), e ha "Attiva le notifiche" e "Non ora". Solo "Attiva" apre la richiesta del sistema; "Non ora", come il tasto indietro di Android, va avanti senza chiedere nulla; il gesto indietro di iPhone chiude la schermata e la segna come vista. La schermata non imita la richiesta del sistema e l'app funziona anche senza notifiche (App Store 4.5.4, Android 13 `POST_NOTIFICATIONS`). Se il sistema ha già deciso (permesso dato o negato prima, per esempio reinstallando) non si mostra: si va avanti, registrando il telefono se il permesso c'è. Il segno "già vista" si scrive solo uscendo: un'app chiusa a metà la rimostra. Se il salvataggio sul telefono non riesce resta vista fino alla chiusura dell'app (niente giro infinito). Da un link diretto senza sessione porta alla Home. Il permesso si legge da `canAskAgain`, non dallo stato: su Android 13 e oltre, prima di qualsiasi richiesta, il modulo risponde `denied` con `canAskAgain: true`. Un doppio tocco su "Attiva", anche nello stesso fotogramma, apre una sola richiesta.

**Canali Android.** `appuntamenti` ("Conferme, spostamenti e annullamenti dei tuoi appuntamenti") e `promemoria`, con importanza predefinita: il cliente li regola dalle impostazioni del sistema. Si creano prima della richiesta del permesso (su Android 13 la richiesta compare solo dopo un canale) e a ogni registrazione. Sono gli stessi nomi che usa il postino (`channelId`).

**Registrazione** (`registraTelefono`). Con la sessione aperta, all'avvio, a ogni nuovo accesso e al ritorno in primo piano (al massimo ogni 10 minuti; subito se il permesso è cambiato dalle impostazioni, così il postino non crede attivo un telefono spento). Al ritorno in primo piano la fa solo il gestore: la schermata "Notifiche" del profilo rilegge il permesso per mostrarlo ma non registra (prima lo faceva anche lei, e un cambio metteva in coda due registrazioni); registra solo dopo il suo "Attiva le notifiche". Le registrazioni vanno una alla volta, in coda:

- permesso concesso: token di Expo Push Service (serve il progetto EAS, vedi sotto; niente token su simulatori ed emulatori, né oltre 10 secondi di attesa) e `registra_dispositivo(token, piattaforma)`, che aggiorna "ultimo uso" e prende il token anche se era di un altro account. Il token si ricorda sul telefono;
- permesso spento: il token ricordato si toglie dal server (`delete` su `dispositivi_notifiche`, la RLS permette solo i propri), così il postino scrive per email (T2-11);
- token in sospeso di un altro account (uscita senza rete, poi entra qualcun altro): la RLS lo nasconde e un `delete` risponderebbe "riuscito" senza toccare nulla, quindi prima lo si prende con `registra_dispositivo` e poi lo si toglie (`togliSospeso`), sia col permesso spento sia dopo una registrazione con un token diverso;
- uscita arrivata mentre si registrava (token o rete lenti): un contatore di "giri" se ne accorge, il token appena registrato si toglie di nuovo e non si ricorda (esito `superato`). Il giro si legge quando la registrazione **entra in coda**, non quando parte: una registrazione che aspettava il suo turno dietro una lenta e trova il cliente già uscito non parte nemmeno (`superato` senza chiamate). Prima leggeva il giro dopo l'uscita e rimetteva il token sull'account appena chiuso.

Niente di questo ferma l'app: in produzione gli errori restano silenziosi e si riprova al giro dopo; in sviluppo (`__DEV__`) finiscono in `console.warn` con la causa (permesso illeggibile, `EAS_PROJECT_ID` mancante, token non arrivato, server che rifiuta).

**Uscita** (`togliTelefono`, chiamato da `esciDalDispositivo` prima di chiudere la sessione). "Esci" chiude le sessioni su tutti i telefoni, quindi si tolgono dal server **tutti** i telefoni dell'account (`delete` per `utente_id`), aspettando al massimo 3 secondi: uscire non resta mai appeso. Se poi l'uscita da tutti non riesce e resta solo quella locale, gli altri telefoni si registrano di nuovo al loro prossimo avvio o ritorno in primo piano; se non si riesce a uscire nemmeno da qui, questo telefono si registra di nuovo subito. Senza rete il token di questo telefono resta "in sospeso"; al prossimo accesso, se il telefono si registra di nuovo il token passa al nuovo account, altrimenti si riprende e si toglie (sopra). **Rischio residuo (R-17):** se nessuno rientra su quel telefono, i messaggi dell'account uscito senza rete continuano ad arrivarci finché il token non scade lato server (180 giorni senza uso) o il servizio push non lo dichiara non valido. Toglierlo senza sessione richiederebbe una funzione del database aperta a chi non ha fatto l'accesso: non c'è, per ora; stesso limite per una sessione chiusa dal server (account bloccato). Con l'eliminazione dell'account i telefoni spariscono in cascata e il token ricordato si dimentica (`dimenticaTelefono`). All'uscita e all'eliminazione le notifiche già arrivate si tolgono dallo schermo (`dismissAllNotificationsAsync`): barbiere e ora non restano visibili a chi usa il telefono dopo.

**Notifiche con l'app aperta.** Si mostrano (banner, elenco e suono), tranne conferma, spostamento e disdetta di un appuntamento che il cliente ha appena prenotato, spostato o disdetto da questo telefono, nei 5 minuti dopo: l'app ha già detto l'esito. `ricordaEsitoMostrato` si chiama solo dove l'esito si vede davvero, nelle callback di `mutate` del passo 2 (prenotazione e spostamento) e del dettaglio (disdetta), mai nell'`onSuccess` degli hook: TanStack Query non chiama le callback di `mutate` di una schermata smontata, e se il cliente non ha visto l'esito la notifica deve arrivare. Sugli altri telefoni del cliente arrivano normalmente. Restano comunque nell'elenco delle notifiche, come ricevuta.

**Notifica arrivata o toccata.** Elenco, card della Home e dettaglio si rileggono (`invalidaDopoModifica`): un appuntamento annullato dal salone non mostra più "Sposta". **App in sfondo.** Una notifica che arriva con l'app in sfondo non passa dal gestore delle notifiche in arrivo: per questo al ritorno in primo piano (con la sessione aperta) il gestore invalida sempre `['appuntamenti']`. Si rileggono solo le letture sullo schermo (le altre si segnano vecchie), con `cancelRefetch: false` per non ripetere quella che il ritorno in primo piano ha già avviato: al massimo una lettura piccola per ritorno. Leggere prima le notifiche presenti (`getPresentedNotificationsAsync`) sarebbe costato meno solo a volte e avrebbe perso quelle già tolte dal centro notifiche. La schermata "Sposta", con la cache vecchia, aspetta la rilettura prima di fissare l'appuntamento ([prenotazione](prenotazione.md#spostare-e-riprenotare-pr-9)). **Tocco su una notifica.** Anche quella che apre l'app da chiusa (`useLastNotificationResponse`), una volta sola per risposta: si riconosce da identificativo e ora di arrivo (`${identifier}|${date}`), non dal solo identificativo, perché su iPhone conferma, promemoria e annullamento dello stesso appuntamento hanno lo stesso (il postino usa l'id dell'appuntamento come collapse id) e un secondo tocco, ore dopo, su un altro messaggio va aperto. Se i dati sono un tipo conosciuto e un uuid, si apre `/appuntamenti/<id>` con l'elenco sotto (`withAnchor`); qualsiasi altra cosa si ignora, e mai un percorso preso dalla notifica. Il dettaglio controlla da sé l'accesso (chi è uscito passa dal benvenuto) e che l'appuntamento sia del cliente ("Non lo trovo" altrimenti).

**Progetto EAS e Firebase.** Il token di Expo chiede l'id del progetto EAS: si passa con la variabile `EAS_PROJECT_ID` quando si costruisce l'app (`app.config.ts` lo mette in `extra.eas.projectId`; non è un segreto), in `.env.local` in locale e tra le variabili del progetto su EAS per le build nel cloud (con `app.config.ts` dinamico `eas init` non lo scrive da solo). Senza, l'app funziona ma non registra nessun telefono. Su Android serve anche il file `google-services.json` del progetto Firebase (FCM): si carica su EAS come variabile di tipo file `GOOGLE_SERVICES_JSON` e `app.config.ts` lo passa ad `android.googleServicesFile`; non va in git (`.gitignore`). Su EAS vanno caricate anche le credenziali FCM v1 (chiave del service account) per l'invio. Prima della prima build con le notifiche va acceso "Enhanced Security for Push Notifications" nel progetto Expo (il postino manda il suo token d'accesso).

**Come si prova.** I test (`src/__tests__/notifiche/`) fingono il modulo nativo: permesso nei tre stati, canali prima della richiesta, token, simulatore, progetto mancante, Expo che non risponde, server che rifiuta, permesso spento con e senza rete, uscita con server che non risponde (3 secondi), schermata con "Attiva", "Non ora", doppio tocco, tasto indietro e permesso già deciso, tocco con tipi e id manomessi, primo piano. Per tutti gli altri test `jest.setup.js` mette un finto minimo di `expo-notifications` (il layout di base imposta il gestore appena caricato). Casi aggiunti dopo la revisione della PR: Android 13 prima della richiesta (`denied` con `canAskAgain`), sospeso di un altro account ripreso e tolto, uscita durante la registrazione, uscita che toglie tutti i telefoni dell'account, link diretto senza sessione, due tocchi nello stesso fotogramma. Dopo la revisione di fine tappa 2: registrazione in coda prima dell'uscita, secondo tocco su un'altra notifica dello stesso appuntamento, rilettura al ritorno in primo piano, notifica di conferma che arriva se il cliente ha lasciato il passo 2 prima della risposta. La prova vera serve una build di sviluppo su un telefono Android 13 o più recente (`eas build --profile development`, con `EAS_PROJECT_ID`, `GOOGLE_SERVICES_JSON` e le credenziali FCM): la spiegazione compare, la richiesta del sistema si apre, la notifica di conferma arriva e il tocco apre il dettaglio.

## Cosa manca

- La prova su un telefono vero (serve il progetto EAS con le credenziali FCM, T1-02): con la prova della tappa.
- Le notifiche sul sito non ci sono (T2-03): chi usa solo il sito riceve le email.
- Chi ha già una sessione aperta prima dell'aggiornamento che porta le notifiche non passa da "Ti avvisiamo noi": nessun cliente vero ha ancora l'app, quindi non serve; dal profilo, "Notifiche", si attivano comunque ([accesso](accesso.md#notifiche-del-profilo)).
- La prova a mano del `.ics` di annullamento su Google Calendar e Calendario Apple (l'evento sparisce), con screenshot: serve un indirizzo vero e Sweego configurato, quindi si fa con la prova della tappa 3. I test controllano il file contro un testo fisso, lo stesso UID della conferma e il tipo MIME.
- L'allarme sul tetto delle email (evento `tetto_email` e conteggio del giorno oltre 80) arriva con la PR 9 della tappa 3 (T3-14).
- Tappa 3: quando il salone sposterà un appuntamento, la notifica `spostata` arrivata entro 5 minuti da un'azione del cliente sullo stesso appuntamento resterebbe senza banner (solo nell'elenco). Da rivedere con il gestionale, distinguendo chi ha fatto il cambio.
