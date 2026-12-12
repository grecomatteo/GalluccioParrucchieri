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
2. Il postino si sveglia con il `NOTIFY` (e comunque ogni 30 secondi), prende un lotto con `prendi_lotto` e per ogni messaggio riceve tipo, orario, servizio, barbiere, fuso del salone, telefoni ed eventuale email. I promemoria non più validi (appuntamento cambiato, preferenza spenta, in ritardo di oltre 30 minuti) li scarta già il database.
3. Scrive i testi, spedisce a Expo fino a 100 notifiche per richiesta e chiude ogni messaggio nella sua transazione: `segna_inviata` con i ticket, o `segna_fallita`.
4. Ogni 5 minuti legge le ricevute dei ticket spediti da almeno 15 minuti: se Expo dice `DeviceNotRegistered` (app disinstallata, permesso tolto) il telefono si toglie.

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
| `src/configurazione.ts` | impostazioni e segreti dall'ambiente                                                                                   |
| `src/log.ts`            | log JSON senza dati personali                                                                                          |
| `src/salute.ts`         | controllo di salute di Docker                                                                                          |
| `test/`                 | test unitari (`*.test.ts`), servizio push finto, test d'integrazione con il database (`integrazione/`)                 |

## Le notifiche

| Tipo                      | Titolo                                | Testo (esempio)                                                                |
| ------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| `confermata`              | Prenotazione confermata               | Taglio con Luigi, domani alle 17:30.                                           |
| `spostata`                | Appuntamento spostato                 | Taglio con Luigi, ora è martedì 15 dicembre alle 10:00.                        |
| `disdetta`                | Appuntamento disdetto                 | Hai disdetto Taglio con Luigi, domani alle 17:30.                              |
| `annullata_dal_salone`    | Il salone ha annullato l'appuntamento | Taglio con Luigi, domani alle 17:30. Apri l'app per scegliere un altro orario. |
| `promemoria_giorno_prima` | Ci vediamo domani                     | Taglio con Luigi alle 17:30.                                                   |
| `promemoria_ora_prima`    | Ci vediamo oggi                       | Taglio con Luigi alle 17:30.                                                   |

- **Contenuto minimo**: servizio, nome del barbiere, giorno e ora. Mai cognome, prezzo, telefono o email: le notifiche si leggono anche sullo schermo bloccato (T2-01).
- **Date** nel fuso del salone (`impostazioni_salone.fuso_orario`), mai in quello del server: "oggi", "domani", poi "lunedì 14 dicembre", con l'anno solo se è un altro. "Oggi" e "domani" si calcolano al momento dell'invio. I test girano anche con il server in quattro fusi diversi (`npm run test:fusi`) e coprono le due domeniche del cambio dell'ora.
- **Dati della notifica**: solo `tipo` e `appuntamento_id`. L'app riconosce i tipi da un elenco chiuso e apre il dettaglio dell'appuntamento.
- **Canali Android**: `appuntamenti` (conferme, spostamenti, disdette, annullamenti) e `promemoria`. **L'app deve creare i canali con questi id** (PR 10 della tappa 2): su Android una notifica per un canale che non esiste non si vede.
- **Durata**: Expo e i servizi di Apple e Google tengono una notifica non consegnata (telefono spento) al massimo fino all'inizio dell'appuntamento; dopo non serve.
- **Sostituzione**: tutte le notifiche dello stesso appuntamento hanno lo stesso `collapseId`, così sul telefono l'ultima sostituisce la precedente.

## Esiti, tentativi e telefoni non validi

Il servizio push risponde con un ticket per telefono. Le regole sono in `src/esiti.ts`:

| Cosa succede                                                                                  | Cosa fa il postino                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| almeno un telefono ha un ticket valido (o l'email è partita)                                  | `segna_inviata` con i ticket; gli altri telefoni con errore non contano                                                                                                                        |
| ticket `DeviceNotRegistered`                                                                  | toglie il token (`togli_token`) prima di chiudere la riga; se nessun telefono era valido, riprova: al giro dopo il database sceglie l'email (se il messaggio la prevede) o scarta il messaggio |
| `429`, `5xx`, rete assente o lenta (15 s), risposta illeggibile, ticket `MessageRateExceeded` | `segna_fallita` con riprova: di nuovo dopo 1, 5 e 15 minuti, poi fallito                                                                                                                       |
| `401` o `403` (token d'accesso di Expo sbagliato o revocato)                                  | come sopra: si sistema la configurazione e i messaggi partono ai tentativi successivi                                                                                                          |
| `400` e altri errori della richiesta, ticket con altri errori                                 | se la richiesta aveva più messaggi, li rimanda uno per volta (un solo messaggio difettoso non fa perdere quelli degli altri clienti); poi `segna_fallita` senza riprova                        |
| riga con un tipo che il postino non conosce (enum del database più nuovo del codice)          | `segna_fallita` senza riprova; le altre righe del lotto partono                                                                                                                                |
| riga senza telefoni né email (telefono tolto proprio in mezzo)                                | `segna_fallita` senza riprova (`nessun destinatario`)                                                                                                                                          |
| `segna_inviata` o `segna_fallita` rispondono che la presa non vale più                        | niente: il promemoria è stato tolto perché l'appuntamento è cambiato, o la presa è scaduta e l'ha ripresa un altro postino. Finisce nel log come `presa_non_valida`                            |

- **Consegna "almeno una volta"**: se il postino cade dopo aver spedito e prima di segnare, la riga torna in coda dopo 10 minuti e il messaggio può arrivare due volte. Due postini insieme non prendono mai la stessa riga.
- **Push ed email insieme** (avvisi del salone): basta un canale riuscito per segnare inviato; riprovare rimanderebbe anche quello già arrivato.
- **Ricevute**: si leggono dopo 15 minuti e fino a 24 ore (poi Expo le cancella e la pulizia notturna le toglie). Una ricevuta non ancora pronta si riprova al controllo dopo. Al massimo 1000 per controllo, le più vecchie prima.
- **Errori a metà**: un errore del database su una riga non ferma le altre (la riga resta in invio e torna dopo 10 minuti); un errore della presa del lotto si registra e si riprova al giro dopo.

## Log

Una riga JSON per evento su stdout (`docker compose logs postino`). Avvio e collegamenti: `avviato`, `configurazione_non_valida`, `ascolto_attivo`, `ascolto_interrotto`, `ascolto_non_riuscito`, `collegamento_perso`. Messaggi: `giro`, `inviata`, `non_inviata`, `presa_non_valida`, `telefoni_tolti`, `gruppo_rifiutato`, `tipo_sconosciuto`, `chiusura_non_riuscita`, `giro_non_riuscito`. Email: `email_spente`, `smtp_configurazione` (livello `errore`). Ricevute: `ricevuta_con_errore`, `ricevute_non_lette`, `ricevuta_non_chiusa`. Chiusura: `chiusura`, `chiuso`, `chiusura_forzata`. Contengono id dei messaggi, tipi, conteggi, stati ed errori; **mai** email, token dei telefoni o testi dei messaggi. Gli errori che arrivano da fuori passano dalla stessa pulizia di `private.pulisci_errore` (email e token sostituiti, 300 caratteri al massimo). I test lo controllano.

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

I segreti si passano come file (`*_FILE`), montati dal compose da `/etc/galluccio/secrets/`; la variabile semplice è per le prove in locale. Senza un segreto il postino non parte e lo scrive nel log, senza mostrare valori. Il controllo di salute (`src/salute.ts`, nel `Dockerfile`) passa se un giro è riuscito negli ultimi tre intervalli (almeno 90 secondi). Su `SIGTERM` non prende altri lotti, finisce quello preso (al massimo 25 secondi), chiude i collegamenti ed esce. Docker aspetta di default solo 10 secondi prima di uccidere il processo: per questo il compose di produzione dà `stop_grace_period: 30s` e, con il file system in sola lettura, un `tmpfs` su `/tmp` per il file di salute. Come gira sulla VPS (servizio `postino` del compose, segreti, password del ruolo, pulizia notturna, cosa guardare se le notifiche non arrivano): [messa in produzione](produzione.md#postino-delle-notifiche).

## Come provarlo

Test unitari (testi, `.ics`, email contro un server SMTP finto, client Expo, esiti), typecheck e test con il server in altri fusi orari (li lancia anche `npm run verify` della radice):

```bash
npm run postino:verify
```

Test d'integrazione: database vero con le migrazioni del progetto, servizio push finto e server SMTP finto. Provano permessi del ruolo, conferma con più telefoni, `DeviceNotRegistered` con il passaggio all'email, email solo a chi non ha telefoni e avvisi del salone su telefono ed email, indirizzo rifiutato e server che chiede di riprovare, `429` e `5xx` con i tentativi, ricevute, appuntamento annullato tra la presa e l'invio, preferenza spenta, promemoria in ritardo, due postini insieme, e il servizio intero come processo (sveglia con `NOTIFY`, file di salute, `SIGTERM`, log senza dati personali). **Svuotano la coda delle notifiche del database locale.**

```bash
npm run db:avvia
npm run postino:integrazione
```

Il job **Postino** della CI fa le stesse cose. Per provare con un telefono vero: build di sviluppo con le notifiche (PR 10), token d'accesso di Expo, poi dalla cartella `servizi/postino`, con lo stack locale avviato e il ruolo `postino` con una password solo locale (`alter role postino login password '…'`):

```bash
POSTINO_DB_HOST=127.0.0.1 POSTINO_DB_PORT=54322 POSTINO_DB_PASSWORD=… EXPO_ACCESS_TOKEN=… npm run avvia
```

## Email

Le email partono da Sweego (VPS-02) solo quando il database le chiede (T2-11): conferma, spostamento e disdetta a chi non ha telefoni registrati, gli avvisi del salone sempre. I promemoria mai.

| Tipo                   | Oggetto                                              | Allegato           |
| ---------------------- | ---------------------------------------------------- | ------------------ |
| `confermata`           | Prenotazione confermata: domani alle 17:30           | `appuntamento.ics` |
| `spostata`             | Appuntamento spostato: lunedì 14 dicembre alle 10:00 | `appuntamento.ics` |
| `disdetta`             | Appuntamento disdetto                                | nessuno            |
| `annullata_dal_salone` | Il salone ha annullato il tuo appuntamento           | nessuno            |

- **Contenuto** (`src/email.ts`, testi in `src/testi.ts`): saluto, cosa è successo, servizio con il barbiere, data completa con l'anno ("sabato 12 dicembre 2026 alle 17:30"), indirizzo e telefono del salone, cosa fare (app o sito), firma e la riga "messaggio di servizio, non pubblicità". Testo semplice più HTML minimo con il logo nero allegato (`risorse/logo.png`, mostrato con `cid:`); niente immagini da internet, niente tracciamento. I nomi scritti dal gestionale passano dall'escape HTML.
- **Contatti del salone**: arrivano con il lotto (`prendi_lotto`, migrazione 0027), dalla riga di `impostazioni_salone` che il gestionale modifica. Se mancano, la riga dell'email si salta.
- **`.ics`** (`src/ics.ts`, RFC 5545): un evento con inizio e fine in UTC, luogo, nessun avviso. L'UID è l'id dell'appuntamento: se il salone sposta l'appuntamento, l'evento si aggiorna. Lo spostamento fatto dal cliente crea un appuntamento nuovo, quindi un evento nuovo: quello vecchio resta nel calendario e si toglie a mano (l'email dice il nuovo orario).
- **Errori** (`esitoErrore`): è definitivo solo ciò che riguarda quella email: una risposta `5xx` al destinatario (`RCPT TO`) o al messaggio (`DATA`), oppure un indirizzo non valido. Tutto il resto si riprova dopo 1, 5 e 15 minuti: `4xx`, rete, tempo scaduto (15 s per collegarsi, 30 s di silenzio), e gli errori che dipendono dalla nostra configurazione, cioè credenziali rifiutate (`EAUTH`) e `5xx` al saluto, all'accesso o sul mittente (`MAIL FROM`, per esempio dominio non verificato su Sweego). Questi ultimi scrivono anche `smtp_configurazione` nel log, di livello `errore`: è l'evento su cui mettere un allarme, perché dopo il quarto tentativo l'email è persa. Gli errori salvati e i log non contengono l'indirizzo.
- **Doppioni possibili**: se il collegamento cade dopo che Sweego ha già accettato il messaggio ma prima della conferma, il postino lo considera un errore temporaneo e lo rimanda. Capita di rado e un'email doppia è preferibile a una persa (consegna almeno una volta, come per le push).
- **Sicurezza**: STARTTLS obbligatorio sulla 587 (TLS diretto sulla 465), almeno TLS 1.2. Senza TLS solo verso un server finto su `127.0.0.1` (test).
- **Spente**: senza `POSTINO_SMTP_HOST` il postino parte lo stesso, scrive `email_spente` nel log e chiude i messaggi che possono arrivare solo per email come falliti (`email non configurata`).

## Cosa manca

- I canali Android `appuntamenti` e `promemoria` e la registrazione del telefono nell'app: PR 10 della tappa 2.
- Le notifiche sul sito non ci sono (T2-03): chi usa solo il sito riceve le email.
