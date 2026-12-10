# Backend (Supabase)

Come è fatto il backend, dove sta ogni pezzo e come si lavora sul database. Il perché delle scelte è in [ADR 0002](../adr/0002-backend-in-docker-permessi-nel-database.md).

## In breve

- Il backend è **Supabase**: Postgres, login (Auth), API REST generata dal database, file (Storage), Realtime e funzioni server. Gira **tutto in Docker**: in locale con la CLI di Supabase, in produzione con il compose di `infra/` su una VPS, dietro Cloudflare Tunnel (installazione non ancora fatta: [messa in produzione](produzione.md)).
- Lo schema del database è scritto in **migrazioni SQL numerate** in `supabase/migrations/`. Il database si ricostruisce sempre da zero applicandole in ordine: nessuna modifica fatta a mano sopra.
- **I permessi stanno nel database** (Row Level Security, RLS): ogni tabella esposta all'API dice riga per riga chi può leggere e scrivere. L'app non può scavalcarli, anche se qualcuno ne modifica il codice.
- Ogni regola di permesso ha **test automatici** (pgTAP) in `supabase/tests/database/`, che girano in CI a ogni PR.

## Cartelle e file

| Percorso                    | Contenuto                                                                |
| --------------------------- | ------------------------------------------------------------------------ |
| `supabase/config.jsonc`     | configurazione dello stack locale (porte, Auth, Storage, servizi attivi) |
| `supabase/migrations/`      | migrazioni SQL, una per file, applicate in ordine                        |
| `supabase/tests/aiuti.psql` | aiuti per i test: creare utenti, agire come un utente o come visitatore  |
| `supabase/tests/database/`  | test pgTAP, un file per area                                             |
| `scripts/supabase.js`       | lancia la CLI di Supabase del progetto con la telemetria spenta          |

La CLI di Supabase è una dipendenza di sviluppo con versione bloccata (`supabase` in `package.json`), aggiornata da Renovate. Non serve installarla a parte.

## Chi è chi: ruoli

| Ruolo            | Come si riconosce                                                                   | Cosa può fare (oggi)                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visitatore       | nessun account (ruolo Postgres `anon`)                                              | legge solo i dati pubblici del salone (barbieri e servizi attivi, orari, impostazioni)                                                              |
| **Cliente**      | ha un account e nessuna riga in `ruoli_utente`                                      | il proprio profilo, i propri appuntamenti (prenota e disdice), i dati pubblici del salone                                                           |
| **Proprietario** | riga `proprietario` in `ruoli_utente`                                               | legge e modifica tutto: profili (il consenso solo per revocarlo), dati del salone, appuntamenti                                                     |
| **Barbiere**     | riga `barbiere` in `ruoli_utente` e account collegato in `private.account_barbieri` | vede i propri appuntamenti, i profili dei propri clienti, le proprie assenze e le chiusure del salone; non modifica niente (decisione aperta F1-07) |

Un barbiere ha accesso ai propri dati solo se ha **tutte e tre** le cose: il ruolo `barbiere`, l'account collegato in `private.account_barbieri` e la scheda `attivo`. Togliendo il ruolo o disattivandolo, perde subito l'accesso. Vede l'intera riga del profilo dei clienti con un appuntamento non annullato con lui (anche data di nascita e consenso): se servirà restringerla, si passerà a una vista con meno colonne (F1-07).

I ruoli si assegnano solo dal server (SQL con l'utente `postgres` o la chiave segreta), mai dall'app: nessuna policy permette di scrivere in `ruoli_utente`. Il primo proprietario si assegna così, dopo che si è registrato:

```sql
insert into public.ruoli_utente (utente_id, ruolo)
select id, 'proprietario' from auth.users where email = 'email-del-proprietario@example.com';
```

Un barbiere che entra nell'app (F1-07) ha il ruolo `barbiere` e il suo account collegato alla sua scheda in `private.account_barbieri`, una tabella che l'API non espone e che nessun ruolo dell'app legge (la usa solo `private.barbiere_corrente()`):

```sql
insert into public.ruoli_utente (utente_id, ruolo)
select id, 'barbiere' from auth.users where email = 'email-del-barbiere@example.com';
insert into private.account_barbieri (barbiere_id, utente_id)
select b.id, u.id from public.barbieri b, auth.users u
where b.nome = 'Nome del barbiere' and u.email = 'email-del-barbiere@example.com';
```

Le policy controllano il ruolo con funzioni nello schema `private` (non esposto dall'API): `private.ha_ruolo(ruolo)` e `private.e_proprietario()`. I ruoli **non** si leggono mai dai metadati dell'utente, che il cliente può modificare.

## Tabelle

### `profili`

Un profilo per account, creato da solo alla registrazione da un trigger su `auth.users`.

| Colonna                                           | Note                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `id`                                              | lo stesso id dell'account; se l'account si cancella, il profilo sparisce                        |
| `nome`, `cognome`                                 | dalla registrazione (email) o dal provider (Google, Apple: `given_name`, `family_name`)         |
| `data_nascita`                                    | facoltativa nel database (Google e Apple non la danno): l'app la chiede dopo                    |
| `telefono`                                        | facoltativo                                                                                     |
| `consenso_promozioni`                             | consenso ad auguri e sconti, mai obbligatorio; `consenso_promozioni_il` ne registra la data     |
| `promemoria_giorno_prima`, `promemoria_ora_prima` | i due promemoria dell'appuntamento, accesi di partenza; il cliente li spegne dal profilo (0022) |

Con la registrazione via email l'app passa nome, cognome, data di nascita e consenso nei metadati dell'account; il trigger li copia nel profilo. Valori non validi non bloccano la registrazione: una data impossibile o nel futuro lascia il campo vuoto, un nome o cognome oltre 80 caratteri viene tagliato.

| Chi          | Legge              | Modifica                                                                     |
| ------------ | ------------------ | ---------------------------------------------------------------------------- |
| Visitatore   | niente             | niente                                                                       |
| Cliente      | il proprio profilo | il proprio: nome, cognome, data di nascita, telefono, consenso, promemoria   |
| Proprietario | tutti              | tutti, stessi campi; il consenso alle promozioni può solo toglierlo (revoca) |

Il consenso alle promozioni lo **dà** solo il cliente, dall'app. La **revoca** invece la può registrare anche il salone (proprietario, o il server per una richiesta arrivata via email): il GDPR vuole che revocare sia sempre facile. Ogni cambio aggiorna `consenso_promozioni_il`.

Nessuno crea o cancella profili dall'API: nascono con l'account e spariscono con lui.

### Dati del salone (`impostazioni_salone`, `barbieri`, `servizi`, `barbieri_servizi`, `orari_settimanali`, `chiusure`)

Sono i dati di dominio: nel codice non c'è nessun valore vero, si inseriscono e si cambiano dal gestionale. In locale `supabase/seed.sql` carica dati di prova (barbieri e servizi finti) a ogni `npm run db:reset`; non va mai usato in produzione.

| Tabella               | Cosa contiene                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `impostazioni_salone` | una sola riga: fuso orario, passo degli orari (ogni 15 minuti), giorni prenotabili in anticipo (60), preavviso minimo per prenotare (30 minuti, da 0 a 7 giorni e sempre meno dei giorni prenotabili, T2-05), ore limite per disdire o spostare (3, F1-04), modifiche al giorno per cliente (10, T2-06), ore dei promemoria (alle 18:00 del giorno prima e 60 minuti prima, da 15 a 720, T2-07) e i contatti del salone (vedi sotto) |
| `barbieri`            | nome, specialità, foto (`foto_percorso`, percorso nel bucket `salone-pubblico`), ordine, attivo; tutta leggibile dall'API (si può usare `select *`)                                                                                                                                                                                                                                                                                  |
| `servizi`             | nome, descrizione, durata in minuti, prezzo in centesimi, ordine, attivo                                                                                                                                                                                                                                                                                                                                                             |
| `barbieri_servizi`    | quali barbieri fanno quali servizi                                                                                                                                                                                                                                                                                                                                                                                                   |
| `orari_settimanali`   | fasce orarie per giorno (1 = lunedì): più fasce nello stesso giorno = pausa; senza barbiere = orario del salone per la Home. Le fasce dello stesso barbiere non si sovrappongono, sono al minuto esatto (niente secondi) e la fine può essere 24:00 (mezzanotte)                                                                                                                                                                     |
| `chiusure`            | ferie, malattie, chiusure straordinarie: un periodo, per un barbiere o (senza barbiere) per tutto il salone, con un motivo                                                                                                                                                                                                                                                                                                           |

Barbieri e servizi disattivati spariscono dall'app ma restano nel database (storico degli appuntamenti). Tutti, anche senza account, leggono i dati attivi; le chiusure le vede solo lo staff, perché il motivo può essere personale. Solo il proprietario scrive.

#### Contatti del salone (migrazione 0013)

Colonne di `impostazioni_salone`, tutte facoltative: un contatto che manca non compare nell'app. Le legge chiunque (sono pubblici per natura), le modifica solo il proprietario. L'`update` su questa tabella è concesso **colonna per colonna**: una colonna nuova va aggiunta al `grant`, altrimenti nemmeno il proprietario la può cambiare (la fotografia dei permessi, `0006_permessi.test.sql`, elenca le colonne aggiornabili).

| Colonna                     | Formato richiesto dal database                                                                                          | Uso nell'app                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `indirizzo`                 | una riga (niente a capo, tabulazioni o caratteri invisibili), fino a 200 caratteri                                      | card indirizzo, "Indicazioni"     |
| `citta`                     | una riga, fino a 80 caratteri (con il CAP se serve)                                                                     | card indirizzo                    |
| `telefono`, `whatsapp`      | formato internazionale senza spazi: `+`, prefisso del paese (mai 0), da 8 a 15 cifre in tutto (`+390212345678`)         | `tel:` e `https://wa.me/<numero>` |
| `instagram`                 | nome utente senza `@`: lettere, cifre, `.` e `_`, fino a 30; il punto non può stare all'inizio, alla fine o due di fila | `https://instagram.com/<nome>`    |
| `latitudine`, `longitudine` | nei limiti (±90, ±180), **insieme o nessuna delle due**; NaN e infinito rifiutati                                       | indicazioni stradali più precise  |

Un trigger toglie gli spazi ai bordi dei testi (anche lo spazio non separabile) e tratta il testo vuoto come contatto assente (`null`), così l'app non deve distinguere tra `''` e `null`. Un valore fuori formato riceve l'errore Postgres `23514` (vincolo di controllo), anche dal proprietario.

#### Foto dei barbieri (Storage, migrazione 0013)

Le foto stanno nel bucket di Storage **`salone-pubblico`**, cartella `barbieri/`; nel database c'è solo il percorso (`barbieri.foto_percorso`, per esempio `barbieri/3f2a9c.webp`).

| Regola                                                                    | Chi la fa rispettare                                                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Chiunque legge una foto conoscendone il percorso                          | bucket pubblico: `/storage/v1/object/public/salone-pubblico/…`                                                                 |
| Nessun visitatore o cliente elenca i file del bucket                      | nessuna policy `select` per loro su `storage.objects` (il bucket pubblico basta per leggere)                                   |
| Solo il proprietario carica e cancella, solo in `barbieri/`               | policy su `storage.objects` (provate in pgTAP)                                                                                 |
| Nome semplice ed estensione `.jpg`, `.jpeg`, `.png` o `.webp` (minuscola) | policy di caricamento e controllo `foto_percorso_valido` su `barbieri` (stessa espressione: niente `..`, niente sottocartelle) |
| Solo JPEG, PNG e WebP, al massimo 5 MB                                    | il **servizio Storage** al caricamento (limiti del bucket), non Postgres: provato via HTTP in `db:stress`                      |
| Una foto non si sovrascrive né si rinomina                                | nessuna policy `update`: anche un caricamento con `x-upsert` è rifiutato                                                       |

**Ogni foto nuova ha un nome nuovo** (per esempio un identificativo casuale): Cloudflare tiene in cache i percorsi pubblici e non li svuota da solo, quindi riusare un nome mostrerebbe a lungo la foto vecchia. Il file vecchio si cancella dopo aver aggiornato `foto_percorso` (lo farà il gestionale, tappa 3; oggi a mano): una foto ancora indicata da un barbiere non si può cancellare (policy di cancellazione), così l'app non resta con un'immagine rotta. Lo Storage si fida del tipo dichiarato dal caricamento (`content-type`): chi carica è solo il proprietario, e l'app mostra le foto attraverso la trasformazione delle immagini, che non apre un file che non è un'immagine.

L'app chiede le foto **in misura ridotta** con `/storage/v1/render/image/public/salone-pubblico/<percorso>?width=…&height=…`: la trasformazione (imgproxy) toglie anche i metadati EXIF. È accesa in produzione (`infra/compose.yml`) e in locale (`supabase/config.jsonc`, `image_transformation`).

Il bucket lo crea la **migrazione**, così è uguale in locale, in CI e in produzione. In locale `supabase/config.jsonc` lo dichiara di nuovo solo per caricare le foto di prova del seed (`supabase/foto-di-prova/barbieri/`); limiti e tipi devono restare uguali alla migrazione, e la prova di robustezza lo controlla. La tabella `storage.buckets` la crea il servizio Storage: la CLI la prepara già con `db start`, in produzione le migrazioni si lanciano con lo stack avviato (se manca, la 0013 si ferma con un errore chiaro).

### `appuntamenti`

| Colonna                            | Note                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `cliente_id`                       | il cliente con account; vuoto per chi non ha l'app o se l'account è stato cancellato        |
| `nome_cliente`, `telefono_cliente` | per chi non ha l'app, scritti dal salone                                                    |
| `barbiere_id`, `servizio_id`       | con chi e cosa                                                                              |
| `periodo`                          | intervallo `[inizio, fine)` con fuso orario                                                 |
| `prezzo_centesimi`                 | il prezzo al momento della prenotazione: se il listino cambia, l'appuntamento resta com'era |
| `stato`                            | `prenotato`, `annullato`, `svolto`, `mancato`                                               |
| `motivo_annullamento`              | perché è annullato: `disdetta_cliente`, `spostato`, `salone`, `account_eliminato` (0021)    |
| `sostituisce_id`                   | per uno spostamento: l'appuntamento vecchio che questo sostituisce (0021)                   |

**Niente doppi appuntamenti.** Il vincolo `niente_sovrapposizioni` impedisce nel database due appuntamenti non annullati dello stesso barbiere che si sovrappongono. Se due clienti prendono lo stesso orario nello stesso momento, il primo passa e il secondo riceve l'errore Postgres `23P01`: l'app gli mostra che l'orario è appena stato preso. Vale anche per il proprietario. Un secondo vincolo, `niente_sovrapposizioni_cliente`, impedisce allo **stesso cliente** due appuntamenti sovrapposti anche con barbieri diversi (stesso errore `23P01`); non vale per gli appuntamenti senza account (`cliente_id` vuoto).

**Come prenota il cliente.** L'app fa un insert con barbiere, servizio e solo l'inizio (`periodo = [inizio,)`). Un trigger (`private.prepara_appuntamento`) decide tutto il resto e controlla le regole; se una non va, l'errore ha codice `P0001`, un messaggio in italiano e nell'hint un codice stabile che l'app traduce:

| Hint                                                                                       | Quando                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `servizio_non_disponibile`                                                                 | servizio o barbiere disattivato, o il barbiere non fa quel servizio                                                                                                                                                              |
| `nel_passato`                                                                              | l'inizio è già passato                                                                                                                                                                                                           |
| `troppo_avanti`                                                                            | oltre i giorni prenotabili, contati in ora locale del salone (adesso più N giorni)                                                                                                                                               |
| `troppo_presto`                                                                            | l'inizio è dentro il preavviso minimo (`minuti_preavviso`, migrazione 0020)                                                                                                                                                      |
| `orario_non_valido`                                                                        | manca l'inizio, ha secondi o frazioni, non cade sul passo contato dall'inizio della fascia (apertura 9:00 e passo 15: 9:00, 9:15… mai 9:07), o cade in un'ora locale che il cambio dell'ora salta o ripete (vedi "Orari liberi") |
| `fuori_orario`                                                                             | fuori dalle fasce del barbiere, anche solo per la fine                                                                                                                                                                           |
| `chiuso`                                                                                   | durante una chiusura del barbiere o del salone                                                                                                                                                                                   |
| `gia_prenotato`                                                                            | il cliente ha già un appuntamento futuro per lo stesso servizio                                                                                                                                                                  |
| `stesso_orario`, `appuntamento_cambiato`, `non_trovato`, `non_annullabile`, `oltre_limite` | spostamento e disdetta (vedi sotto)                                                                                                                                                                                              |
| `troppe_modifiche`                                                                         | il cliente ha già fatto `max_modifiche_giornaliere` prenotazioni, spostamenti o disdette nelle ultime 24 ore (T2-06, migrazione 0021)                                                                                            |

Fine, prezzo, stato e cliente li scrive il trigger, qualunque cosa mandi l'app. Il proprietario (e il server, cioè chi non passa dall'API con un account) può inserire appuntamenti senza questi controlli, per esempio fuori orario o per chi non ha l'app; i vincoli sulle sovrapposizioni valgono comunque. Un token di accesso senza utente non è mai trattato come il salone: viene respinto. Ogni appuntamento ha inizio e fine finiti e dura al massimo 12 ore (vincolo `periodo_ragionevole`, anche per il proprietario): per assenze lunghe si usano le chiusure.

**Come disdice il cliente.** Con la funzione `annulla_appuntamento(appuntamento_id)` (via API: `rpc`). Funziona solo sui propri appuntamenti ancora `prenotato` e futuri, e solo fino a `ore_limite_modifica` ore prima; oltre, l'hint è `oltre_limite` e l'app mostra i pulsanti per chiamare o scrivere al salone. Un orario disdetto torna subito libero. Scrive il motivo `disdetta_cliente`. Conta nel limite contro gli abusi ma non si ferma mai: fermarla terrebbe occupato un orario che il cliente vuole liberare (R-07).

**Come sposta il cliente** (migrazione 0021). Con `sposta_appuntamento(appuntamento_id, nuovo_inizio, nuovo_barbiere)` (`nuovo_barbiere` vuoto = lo stesso). Il servizio non cambia (T2-04): per un altro servizio si disdice e si prenota. In una sola transazione la funzione controlla che l'appuntamento sia del cliente, `prenotato`, futuro ed entro il limite di ore (stessi codici della disdetta: `non_trovato`, `non_annullabile`, `oltre_limite`), annulla il vecchio con motivo `spostato` e inserisce il nuovo come una prenotazione del cliente: stesso trigger, stesse regole e stessi errori, prezzo del listino di adesso (R-22), limite contro gli abusi, `sostituisce_id` che punta al vecchio. Se un controllo fallisce (orario preso nel frattempo, fuori orario, troppe modifiche) l'errore annulla tutto e il vecchio resta com'era: l'orario vecchio si libera solo se il nuovo è confermato. Il nuovo può sovrapporsi al vecchio (spostare di un quarto d'ora), perché i vincoli e la regola `gia_prenotato` ignorano gli annullati. Restituisce l'id del nuovo: per dire "il prezzo ora è 24 €" l'app rilegge l'appuntamento (il prezzo riparte dal listino e un prezzo concordato con il salone si perde, come nome e telefono scritti dal salone). Altri errori: `stesso_orario` (stessa ora e stesso barbiere), `orario_non_valido` senza orario, `appuntamento_cambiato` (il salone ha cambiato barbiere all'appuntamento proprio in quel momento: l'app rilegge e il cliente riprova). Un orario preso dà lo stesso `23P01` della prenotazione, con il nome del vincolo ma senza il dettaglio di Postgres, che mostrerebbe inizio e fine dell'appuntamento di un altro cliente. Con il barbiere vecchio disattivato e nessun barbiere nuovo l'errore è `servizio_non_disponibile`: l'app fa scegliere un altro barbiere. Se il proprietario sposta un suo appuntamento personale, il trigger lo tratta da salone (niente controlli di orario) e il nuovo resta suo.

**Motivo dell'annullamento.** Lo scrivono solo le funzioni e i trigger, mai l'API (le due colonne nuove sono fuori dai grant, R-19): `disdetta_cliente` (`annulla_appuntamento`), `spostato` (`sposta_appuntamento`), `account_eliminato` (`elimina_account`), `salone` (il proprietario annulla dal gestionale senza motivo e il trigger di aggiornamento lo mette da sé). Ogni annullato ha un motivo e solo gli annullati ce l'hanno (vincolo `motivo_se_e_solo_se_annullato`; gli annullati di prima della 0021 hanno preso `salone`, e così un appuntamento che il salone inserisce già annullato). Un appuntamento che torna attivo perde il motivo, ma uno spostato non torna attivo (`spostato_non_riattivabile`): il suo sostituto esiste già, e il salone modifica quello. All'eliminazione dell'account anche i collegamenti `sostituisce_id` si tolgono, come nome e telefono. Serve ai testi delle notifiche e allo storico del cliente ("spostato" invece di due appuntamenti scollegati). Ogni appuntamento ha al massimo un sostituto (indice unico su `sostituisce_id`) e non sostituisce se stesso.

**Limite contro gli abusi** (T2-06, migrazione 0021). `impostazioni_salone.max_modifiche_giornaliere` (10, da 1 a 100, lo cambia il proprietario): quante prenotazioni, spostamenti e disdette il cliente può fare in 24 ore. Si contano le righe che ci sono già (`private.modifiche_recenti`: appuntamenti creati dal cliente, più le sue disdette), sotto il lock del cliente, così due richieste insieme non passano tutte e due al confine. Oltre il limite prenotazioni e spostamenti si fermano con `troppe_modifiche` e l'app invita a chiamare il salone; la disdetta mai. Uno spostamento conta una volta (il nuovo appuntamento). Il salone non ha limite.

**Gli appuntamenti del cliente.** `miei_appuntamenti()` restituisce tutti gli appuntamenti del cliente collegato, dal più recente: inizio, fine, stato, motivo, `sostituisce_id`, prezzo, servizio e barbiere con nome e se sono ancora attivi (anche se disattivati, che la RLS nasconderebbe), e `modificabile_fino` (inizio meno `ore_limite_modifica`, vuoto se non è più prenotato): l'app lo mostra e non calcola il limite da sola. Solo righe con `cliente_id = auth.uid()` (anche per staff e proprietario: solo i loro appuntamenti personali); senza utente `42501`. Nei tipi generati (`database.types.ts`) le colonne del risultato risultano tutte non vuote, ma `motivo_annullamento`, `sostituisce_id` e `modificabile_fino` spesso lo sono: l'app le tratta come facoltative. L'elenco non è paginato: un cliente ha pochi appuntamenti l'anno.

**Ordine dei lock** (R-06). Ogni funzione che scrive appuntamenti prende i lock sempre nello stesso ordine: le righe di `profili` (`elimina_account` le blocca `for update`, spostamento e disdetta `for key share`), poi il lock del cliente, poi quelli dei barbieri in ordine di id, e solo dopo legge `for update` e scrive le righe. Così spostamenti, disdette, prenotazioni ed eliminazione dell'account si mettono in fila invece di finire in stallo (`40P01`). La prova di robustezza lo controlla: togliendo il lock sul profilo, lo scenario "spostamenti e disdette durante l'eliminazione dell'account" va in stallo. Le modifiche del proprietario dal gestionale (tappa 3) dovranno passare da una funzione che segue lo stesso ordine; oggi un suo `update` diretto in contemporanea con prenotazioni sovrapposte può, raramente, ricevere `40P01` e va ripetuto.

| Chi          | Legge                             | Scrive                                                                                        |
| ------------ | --------------------------------- | --------------------------------------------------------------------------------------------- |
| Visitatore   | niente                            | niente                                                                                        |
| Cliente      | i propri                          | prenota per sé (insert), disdice con `annulla_appuntamento`, sposta con `sposta_appuntamento` |
| Barbiere     | i propri (dove è lui il barbiere) | niente, per ora (F1-07)                                                                       |
| Proprietario | tutti                             | tutto                                                                                         |

Le regole sull'orario (tutte tranne `gia_prenotato` e le sovrapposizioni) stanno in una funzione sola, `private.orario_prenotabile(barbiere, servizio, inizio)`, che restituisce il codice del primo controllo che non passa: il trigger la chiama e trasforma il codice nel suo messaggio.

### Orari liberi (`orari_liberi`, `primi_posti_liberi`, migrazione 0020)

Il cliente non vede gli appuntamenti degli altri, quindi gli orari liberi li calcola il server. Le due funzioni si chiamano via API (`rpc`), solo con un account (decisione T2-10: il visitatore passa dall'accesso prima di prenotare, e l'occupazione dei barbieri non si legge in massa). Restituiscono solo coppie **barbiere e inizio**: niente nomi, niente durate degli altri, niente motivi delle chiusure.

| Funzione                                                | Cosa restituisce                                                                                                                                                                                                                                           |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orari_liberi(servizio, barbiere, dal, giorni, ignora)` | gli orari liberi del servizio, in ordine di tempo; `barbiere` vuoto = "Chiunque" (tutti i barbieri attivi che lo fanno); `dal` è una data locale del salone (vuota = oggi); `giorni` da 1 a 14 (di partenza 14)                                            |
| `primi_posti_liberi(servizio, barbiere, ignora)`        | una riga per barbiere (uno solo, o tutti con `barbiere` vuoto) con il suo primo orario libero entro i giorni prenotabili; un barbiere senza posti non ha righe. Serve a "Primo posto libero", a "Chiunque" e a "Nessun posto libero nei prossimi N giorni" |

`ignora` è un appuntamento del cliente da non contare, per lo spostamento: vale solo se è suo e `prenotato`, altrimenti l'errore è `non_trovato` (così nessuno ricava giorno, ora e barbiere di un appuntamento altrui passandone l'id). Errori `P0001` con hint stabili: `servizio_non_disponibile` (servizio inesistente o spento, barbiere spento o che non fa quel servizio), `parametri_non_validi` (giorni fuori da 1–14, data nel passato o assurda), `non_trovato`; senza utente `42501`.

Un orario è libero se: il servizio è attivo e il barbiere attivo lo fa; cade sul passo contato dall'inizio della fascia ed è al minuto esatto; l'appuntamento intero sta in una sola fascia del barbiere (al massimo fino alle 24:00; due fasce attaccate, per esempio 12:00–12:20 e 12:20–12:50, non si scavalcano); non tocca una chiusura del barbiere o del salone; non si sovrappone a un appuntamento non annullato dello stesso barbiere né del cliente stesso (come i due vincoli); è dopo il preavviso e non oltre i giorni prenotabili. La regola "un solo appuntamento futuro per servizio" (`gia_prenotato`) riguarda il cliente e non l'orario: gli orari liberi non la applicano, e l'app segna il servizio già prenotato al passo 1 (revisione del piano, R-02).

**Ora legale.** Gli orari si generano in ora locale del salone (`fuso_orario`) e si convertono in istanti. Un'ora locale che non esiste (ultima domenica di marzo, dalle 2:00 alle 3:00) o che esiste due volte (ultima domenica di ottobre, dalle 2:00 alle 3:00) non si genera, e il trigger rifiuta un inizio che cade lì con `orario_non_valido`. Da sola Postgres sposterebbe l'ora inesistente in avanti (2:30 → 3:30) e per quella doppia sceglierebbe la seconda: il controllo è esplicito, in `private.ora_locale_valida(ora_locale, fuso)`, ed è lo stesso nelle due parti. La durata si conta in minuti veri: un servizio di 15 minuti che inizia alle 1:45 del giorno dell'ora legale finisce alle 3:00. Il test pgTAP prende il primo cambio dell'ora entro 300 giorni, a Roma o, se è troppo lontano, a Sydney (stagioni al contrario), così non invecchia. I giorni prenotabili si contano in ora locale (adesso più N giorni sul calendario del salone), così non dipendono dal fuso della sessione del database.

**Una sola fonte delle regole, provata.** Il trigger controlla un orario alla volta con `private.orario_prenotabile`; gli orari liberi si calcolano a insiemi (`private.orari_liberi_periodo`), perché una funzione chiamata per ogni candidato non sta nei tempi (con "Chiunque" e 14 giorni sono circa 2.000 candidati). Le due parti condividono gli aiuti per l'ora legale e per i limiti, e la garanzia è l'**equivalenza provata**: nei test pgTAP (`0011_orari_liberi.test.sql`, anche nei due giorni del cambio dell'ora) e nella prova di robustezza su decine di casi casuali, ogni orario mostrato si prenota e ogni orario non mostrato è rifiutato, provando un inizio ogni 5 minuti per ogni barbiere. Chi cambia una regola la cambia in tutte e due e lancia `db:test` e `db:stress`.

**Prestazioni.** Appuntamenti, chiusure e appuntamenti del cliente nel periodo richiesto si leggono una volta sola e si uniscono per barbiere in un multirange (`range_agg`); ogni candidato si controlla in memoria contro quello. Prima c'era una sottoquery per candidato: con lo storico pieno l'ottimizzatore sceglieva a volte un piano da un secondo invece di 50 ms, e il piano non deve dipendere dalle sue stime. Con 6 barbieri, 14 giorni, metà degli orari presi e 20.000 appuntamenti di storico, "Chiunque" risponde in circa 10 ms sul database locale (soglia nella prova: 150 ms); `primi_posti_liberi` senza nessun posto libero in 60 giorni in circa 75 ms (soglia: 300 ms), in 365 giorni prenotabili in circa 450 ms (soglia: 1 s). Cerca una settimana alla volta e si ferma appena ha trovato un posto per ogni barbiere che può averne (attivo, con una fascia lunga almeno quanto il servizio). Le funzioni girano con `jit = off` (la compilazione JIT di Postgres costava da sola più di mezzo secondo a chiamata) e con `statement_timeout = 3s`, così una richiesta non tiene occupato il database.

**Una prenotazione alla volta per barbiere.** Il trigger prende un lock di transazione (`pg_advisory_xact_lock`) per il cliente e poi uno per il barbiere. L'ordine vale per tutto il database: prima le righe dei profili, poi il lock del cliente, poi i lock dei barbieri in ordine di id, poi la scrittura delle righe; chi aggiunge una funzione che scrive appuntamenti (spostamento, disdetta, modifiche del proprietario) lo rispetta, altrimenti due sessioni possono aspettarsi a vicenda. Un solo `insert` con più righe prende i lock riga per riga e può ancora finire in `40P01`: l'app inserisce sempre una riga alla volta, il gestionale ripete l'operazione. Senza i lock, due prenotazioni simultanee dello stesso barbiere che si sovrappongono solo in parte controllavano il vincolo di esclusione aspettandosi a vicenda, e Postgres ne annullava una con `40P01` (stallo) invece di `23P01`: l'app avrebbe mostrato un errore generico invece di "Questo orario è appena stato preso". Trovato dalla prova di robustezza; ora il secondo aspetta il primo e riceve `23P01`.

**Errori `23P01` distinguibili.** Un orario preso nel frattempo da un altro dà `23P01` con il vincolo `niente_sovrapposizioni` nel messaggio; un altro appuntamento dello stesso cliente a quell'ora dà `23P01` con `niente_sovrapposizioni_cliente`. L'app li distingue dal nome del vincolo (revisione del piano, R-01): il primo è "Questo orario è appena stato preso", il secondo "Hai già un appuntamento a quell'ora".

### Scarico dei dati personali (`esporta_miei_dati`, migrazione 0014)

Il GDPR (articoli 15 e 20, decisione T1-06) dà a ogni persona il diritto di ricevere **tutti** i dati personali che il salone tiene su di lei, in un formato leggibile da una macchina. La funzione `esporta_miei_dati()` (via API: `rpc`, solo `POST`) restituisce un JSON con i dati dell'account collegato e solo quelli. La possono chiamare tutti gli account (clienti, barbieri, proprietario); il visitatore no. Un token senza utente o di un account che non c'è più (eliminato anche un attimo prima) riceve l'errore `42501`.

È `security definer` perché deve leggere `auth.users`, identità, sessioni e i nomi di barbieri e servizi disattivati, che la RLS nasconde al cliente; ogni parte è filtrata su `auth.uid()` ed è letta in una sola istruzione, quindi tutte le parti fotografano lo stesso istante anche se l'account si sta eliminando in parallelo.

| Chiave del file    | Contenuto                                                                                                                                                                                      |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `versione`         | `2` dalla 0022 (prima `1`): se il formato cambia, si alza e l'app lo sa; una chiave aggiunta (come il motivo dell'annullamento nella 0021) non cambia la versione                              |
| `generato_il`      | quando è stato prodotto                                                                                                                                                                        |
| `fuso_orario`      | il fuso del salone: tutte le date del file sono in quel fuso, con lo scostamento (`2027-01-15T10:00:00+01:00`)                                                                                 |
| `account`          | email, quando è stata confermata, telefono di Auth, cambi di email o telefono in attesa di conferma, data di creazione, ultimo accesso, dati mandati alla registrazione o dati da Google/Apple |
| `modi_di_accesso`  | per ognuno (email, Google, Apple): email, quando è stato collegato, ultimo accesso, dati ricevuti dal fornitore                                                                                |
| `sessioni_aperte`  | dispositivi con una sessione: apertura, ultimo uso, dispositivo (user agent), indirizzo IP                                                                                                     |
| `registro_accessi` | eventi di Auth della persona (accessi, uscite, codici): quando, cosa, indirizzo IP                                                                                                             |
| `profilo`          | nome, cognome, data di nascita, telefono, consenso ad auguri e sconti con la sua data, preferenze dei promemoria                                                                               |
| `dispositivi`      | i telefoni registrati per le notifiche: piattaforma, quando è stato registrato, ultimo uso (mai il token, versione 2)                                                                          |
| `ruoli_nel_salone` | `proprietario` o `barbiere`, se ci sono                                                                                                                                                        |
| `scheda_barbiere`  | per un barbiere: nome, specialità, foto, attivo, quando è stata collegata all'account                                                                                                          |
| `appuntamenti`     | quelli in cui è il cliente, in ordine di data: servizio e barbiere (anche disattivati), inizio, fine, stato, prezzo, annullamento con il motivo, nome e telefono scritti dal salone            |

Elenchi sempre presenti (vuoti, mai `null`). Mai nel file: `creato_da` degli appuntamenti, password cifrate e token, appuntamenti di altri (anche quelli che un barbiere ha in agenda o che il proprietario ha creato), appuntamenti rimasti senza account. Gli appuntamenti non hanno note: il salone non tiene annotazioni sui clienti (decisione di Matteo, migrazione 0015).

Il registro degli accessi di Auth (`auth.audit_log_entries`) non ha un indice sull'utente e non se ne può aggiungere uno (la tabella è di Auth): lo scarico lo legge tutto. Con 200.000 voci lo scarico resta sotto i 200 ms (prova di robustezza); in produzione il registro non cresce oltre 90 giorni, perché ogni notte se ne cancellano le voci più vecchie ([pulizia del registro](produzione.md#pulizia-del-registro-degli-accessi), decisione T1-10).

### Telefoni per le notifiche (`dispositivi_notifiche`, migrazione 0022)

Le notifiche push passano da Expo Push Service (T2-01): ogni telefono dove il cliente ha dato il permesso ha un token (`ExponentPushToken[…]` o `ExpoPushToken[…]`). La tabella `dispositivi_notifiche` tiene token, piattaforma (`ios` o `android`: sul sito niente push, T2-03), data di registrazione e ultimo uso, collegati al profilo.

- **Registrazione** solo con `registra_dispositivo(token, piattaforma)`, a ogni avvio dell'app con permesso concesso e sessione aperta: aggiorna l'ultimo uso, controlla il formato del token (`token_non_valido`) e lo prende anche se era di un altro account, perché il token identifica il telefono e non la persona: se sullo stesso telefono entra un altro account, il vecchio non riceve più niente. Tiene al massimo 10 telefoni per account, togliendo quelli usati meno di recente (R-08). Blocca prima il profilo e poi prende il lock del cliente (ordine dei lock della 0021), così il tetto regge anche con registrazioni in parallelo.
- **Lettura e rimozione**: il cliente vede e toglie solo i propri, con un normale `delete` dall'API; niente `insert` o `update` diretti. L'app toglie il token all'uscita (prima di chiudere la sessione) e all'avvio se trova il permesso spento, così il server sa che a quel telefono non arriva niente e scrive per email (T2-11). Rischio residuo (R-17): se l'app esce senza rete e nessuno rientra, il telefono riceve ancora i messaggi finché il token non scade o si pulisce.
- **Eliminazione dell'account**: i telefoni spariscono in cascata con il profilo. I token che il servizio push dichiara non validi e quelli non usati da 180 giorni si cancellano con la coda delle notifiche (migrazione 0023, T2-08).
- **Scarico dei dati** (versione 2): piattaforma e date, mai il token, che non serve alla persona ed è una credenziale per mandarle notifiche.

### Account eliminati (`private.account_eliminati`, migrazione 0016)

Un backup contiene anche chi ha eliminato l'account dopo quella copia: ripristinandolo, quegli account tornerebbero in vita e il diritto alla cancellazione (art. 17 GDPR) sarebbe annullato (decisione VPS-05). Per questo il database tiene un elenco minimo degli account eliminati: **solo l'id e la data**, nessun altro dato.

- Lo riempie un trigger `after delete` su `auth.users`, quindi vale per ogni strada: il cliente dall'app (`elimina_account`), lo staff eliminato dal pannello o dall'API di amministrazione di Auth. Un'eliminazione annullata o rifiutata non lascia tracce; se lo stesso id si elimina due volte resta la prima data.
- I passi dell'eliminazione stanno in `private.cancella_account(utente)`: blocca il profilo, annulla gli appuntamenti futuri, toglie nome e telefono da quelli del cliente, pulisce il registro degli accessi, cancella l'account (a cascata sessioni, identità, profilo, ruoli e collegamento del barbiere). `elimina_account()` controlla chi chiede e poi chiama questa.
- `private.riapplica_eliminazioni()` rifà quei passi per ogni account dell'elenco che esiste ancora e dice quanti ne ha tolti. La chiama solo `infra/scripts/ripristina.sh` ([produzione](produzione.md#backup-e-ripristino)).
- Nessun accesso dall'API (schema `private`, RLS senza policy, nessun permesso); in produzione la pulizia notturna toglie le righe più vecchie di 90 giorni.

### `ruoli_utente`

`utente_id` + `ruolo` (`proprietario` o `barbiere`). Ognuno legge i propri ruoli, il proprietario tutti; nessuno scrive dall'API.

## Lavorare sul database in locale

Serve **Docker Desktop** acceso (vedi [sviluppo locale](sviluppo-locale.md)).

| Comando                         | Cosa fa                                                                 |
| ------------------------------- | ----------------------------------------------------------------------- |
| `npm run db:avvia`              | avvia tutto Supabase in Docker e applica le migrazioni                  |
| `npm run db:stato`              | indirizzi e chiavi locali (API, Studio, database, email di prova)       |
| `npm run db:ferma`              | ferma i container (i dati restano)                                      |
| `npm run db:applica`            | applica solo le migrazioni nuove, senza toccare i dati                  |
| `npm run db:reset`              | **cancella i dati locali** e ricostruisce il database dalle migrazioni  |
| `npm run db:test`               | esegue i test pgTAP                                                     |
| `npm run db:controlli`          | controlli di sicurezza e prestazioni di Supabase; fallisce sugli avvisi |
| `npm run db:stress`             | prova di robustezza: sessioni in parallelo, dati casuali, invarianti    |
| `npm run db:migrazione -- nome` | crea un nuovo file di migrazione vuoto con il timestamp giusto          |

Con lo stack avviato: Studio (pannello) su <http://127.0.0.1:54323>, API su <http://127.0.0.1:54321>, Postgres su `127.0.0.1:54322` (utente e password `postgres`), email di prova (casella locale che raccoglie tutte le email inviate) su <http://127.0.0.1:54324>. Sono valori solo locali: in produzione nessuno di questi è pubblico.

### Aggiungere una migrazione

1. Chiedi al coordinatore il numero (blocchi riservati per thread; vedi sotto).
2. `npm run db:migrazione -- 0012_nome_breve` crea `supabase/migrations/<timestamp>_0012_nome_breve.sql`. Non creare né rinominare i file a mano.
3. Scrivi l'SQL. Ogni tabella nuova in `public`: `enable row level security`, `revoke all … from anon, authenticated`, poi solo i `grant` e le policy che servono, con un commento sul perché.
4. Applica con `npm run db:applica` (solo le migrazioni nuove) o ricostruisci da zero con `npm run db:reset`.
5. Scrivi i test in `supabase/tests/database/` (un caso per ogni ruolo: chi può e chi non può) e lancia `npm run db:test`, `npm run db:controlli` e `npm run db:stress`. Prova anche i casi rari (confini, valori assurdi, ora legale, cancellazioni a cascata) in `0007_casi_limite.test.sql`, e se la regola può subire corse tra sessioni aggiungi uno scenario e un'invariante alla prova di robustezza. Se aggiungi una tabella, una funzione in `public` o un grant, aggiorna anche `0006_permessi.test.sql`: è la fotografia dei permessi dell'API e fallisce apposta finché non la aggiorni.
6. Aggiorna questa pagina.

Una migrazione già unita su `main` non si modifica più: si corregge con una migrazione nuova.

### Numeri delle migrazioni

Il nome del file è `<timestamp>_<numero>_<nome>.sql`. Il numero a quattro cifre lo assegna il coordinatore, così thread in parallelo non si sovrappongono.

| Blocco    | Thread                     | Usati                                                                                                                                                                                      |
| --------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0001–0009 | Fondamenta del backend     | 0001 ruoli dello staff, 0002 profili, 0003 salone, 0004 appuntamenti, 0005 eliminazione dell'account                                                                                       |
| 0010–0012 | Revisione delle fondamenta | 0010 correzioni di prenotazioni e consenso, 0011 account dei barbieri nello schema `private`, 0012 robustezza                                                                              |
| 0013–0019 | Tappa 1                    | 0013 contatti e foto del salone, 0014 scarico dei dati personali, 0015 niente note sugli appuntamenti, 0016 elenco degli account eliminati                                                 |
| 0020–0029 | Tappa 2                    | 0020 orari liberi e preavviso; 0021 spostamento, motivo, limite contro gli abusi, `miei_appuntamenti`; 0022 telefoni per le notifiche, preferenze e ore dei promemoria, scarico versione 2 |
| 0030–     | libero                     |                                                                                                                                                                                            |

### Come sono fatti i test

Ogni file di test apre una transazione, toglie i dati di prova del seed (`tests.svuota_salone()`), include `supabase/tests/aiuti.psql`, crea gli utenti che servono e chiude con `rollback`: il database resta pulito. Gli aiuti principali:

- `tests.crea_utente(email, metadati)`: crea un account come farebbe Auth (e quindi il profilo);
- `tests.assegna_ruolo(utente, ruolo)` e `tests.collega_barbiere(barbiere, utente)`;
- `tests.come(utente)` / `tests.come_anonimo()`: da quel punto le query girano con i permessi di quell'utente; `tests.come_amministratore()` torna all'amministratore.

I file di test: `0001`–`0004` una per area (ruoli e profili, salone, appuntamenti, eliminazione dell'account), `0005` le correzioni della revisione, `0006` la fotografia dei permessi dell'API, `0007` i casi rari (pause e confini delle fasce, confini delle chiusure, chiusure di tutto il salone, cambio dell'ora legale, periodi vuoti o infiniti, disdette impossibili, cancellazioni a cascata, impostazioni assurde, metadati strani alla registrazione), `0008` contatti e foto del salone (formati e confini, numeri senza prefisso o con emoji, coordinate a metà o fuori scala, Instagram con caratteri vietati, percorsi fuori cartella o con `..`, policy di Storage per ogni ruolo), `0009` lo scarico dei dati (ogni ruolo riceve solo i propri, formato stabile, date nel fuso del salone con ora legale e solare, nome e telefono con caratteri strani, nessun dato di altri, errori senza account), `0010` l'elenco degli account eliminati (ogni strada di eliminazione, eliminazioni annullate o rifiutate, nessun accesso dall'API, nuova eliminazione dopo un ripristino con appuntamenti, registro e id mai esistiti, seconda volta senza effetti), `0011` gli orari liberi (ruoli, colonne restituite, fasce strane e mezzanotte, chiusure, appuntamenti propri e altrui, `ignora` di altri, parametri assurdi, preavviso al minuto esatto, giorni prenotabili 1, 60 e 365, le due domeniche del cambio dell'ora, fuso del salone diverso da quello della sessione, primi posti oltre i 14 giorni o assenti, equivalenza con il trigger), `0012` lo spostamento (riuscito, sovrapposto al vecchio, con un altro barbiere, prezzo del momento; rifiutato per appuntamento altrui, inesistente o annullato, orario preso da altri o dal cliente stesso, fuori fascia, fuori passo, barbiere che non fa il servizio, servizio disattivato, oltre il limite di ore o senza limite, dentro il preavviso, con i secondi, verso un barbiere inesistente o disattivato, stesso orario, senza orario, sempre con il vecchio intatto e senza il dettaglio dell'errore; il proprietario che sposta un suo appuntamento), `0013` i telefoni per le notifiche (chi registra, legge e toglie; token passato a un altro account; tetto di 10 con l'uscita del meno usato; token malformati, troppo lunghi, con spazi o caratteri strani; piattaforma web; scritture dirette rifiutate; preferenze e ore dei promemoria; scarico versione 2 senza token; cascata all'eliminazione), le colonne scritte solo dalle funzioni, i motivi dell'annullamento, uno spostato che non torna attivo, il limite contro gli abusi (la disdetta mai fermata, il salone senza limite, lo spostamento contato una volta, i confini esatti delle 24 ore con il limite a 1), `miei_appuntamenti` ed eliminazione dell'account con il motivo.

Le policy di Storage si provano in pgTAP scrivendo direttamente in `storage.objects` come l'utente: per le cancellazioni serve `set_config('storage.allow_delete_query', 'true', true)`, che è ciò che fa il servizio Storage (un trigger di Storage rifiuta ogni altro delete diretto).

### Prova di robustezza

I test pgTAP girano dentro una transazione sola, quindi non vedono le corse tra clienti diversi. Per quelle c'è `npm run db:stress` (`scripts/stress-db.js`, con gli scenari del salone in `scripts/stress-salone.js`, dello scarico dei dati in `scripts/stress-scarico.js`, dell'elenco degli account eliminati in `scripts/stress-eliminati.js`, degli orari liberi in `scripts/stress-prenotazione.js` e dello spostamento in `scripts/stress-spostamento.js` e dei telefoni per le notifiche in `scripts/stress-dispositivi.js`): apre tante sessioni vere in parallelo sul database locale, con i permessi di clienti e proprietario, e poi controlla che le regole non siano mai state violate. Le foto passano dal servizio Storage vero (HTTP, con token firmati con il segreto **locale**), quindi serve lo stack avviato con lo Storage (`npm run db:avvia`; in CI il job Database avvia database, API e Storage). Lavora solo su dati suoi (barbieri "Stress …", utenti `@stress.test`, file `barbieri/stress-…`) e li cancella alla fine. Gira anche in CI.

| Scenario                          | Cosa deve succedere                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 40 clienti sullo stesso orario    | uno solo lo prende, gli altri ricevono `23P01`, nessuno stallo (`40P01`)                                                                                                                                                                                                                                                                                                                                 |
| stesso cliente da 20 sessioni     | un solo appuntamento per servizio; mai due poltrone nello stesso momento                                                                                                                                                                                                                                                                                                                                 |
| 10 disdette simultanee            | ne passa una                                                                                                                                                                                                                                                                                                                                                                                             |
| eliminazione durante prenotazioni | nessun appuntamento futuro resta senza cliente                                                                                                                                                                                                                                                                                                                                                           |
| operazioni casuali                | 8 sessioni × 300 tra prenotazioni (anche con orari e dati sbagliati), disdette e inserimenti del salone: solo i rifiuti previsti                                                                                                                                                                                                                                                                         |
| invarianti finali                 | nessuna sovrapposizione per barbiere o cliente, prezzo e durata dal servizio, orari sul passo e dentro le fasce, mai nelle chiusure, mai due appuntamenti attivi collegati da `sostituisce_id`, ogni spostato con il suo sostituto, mai dentro il preavviso, mai in un'ora saltata o ripetuta dal cambio dell'ora, date di disdetta coerenti, nessun account dell'elenco degli eliminati ancora presente |
| contatti del salone               | 8 sessioni del proprietario con valori validi e non validi e 4 clienti insieme: solo rifiuti dei controlli, nessun valore dei clienti, coordinate sempre insieme                                                                                                                                                                                                                                         |
| foto, via HTTP allo Storage       | 10 caricamenti dello stesso file: uno passa, 9 ricevono 409; niente sovrascrittura; cancellazioni e caricamenti mescolati: database e file sempre coerenti                                                                                                                                                                                                                                               |
| limiti del bucket, via HTTP       | testo, SVG, GIF rifiutati (415), oltre 5 MB rifiutato (413), 5 MB esatti accettati; fuori da `barbieri/`, clienti e visitatori rifiutati (403); misura ridotta                                                                                                                                                                                                                                           |
| scarico dei dati                  | con 1.000 appuntamenti e 200.000 voci nel registro degli accessi sotto i 200 ms; 30 clienti insieme ricevono ognuno solo i propri dati; durante l'eliminazione dell'account o il file solo suo o "Account non trovato"                                                                                                                                                                                   |
| account eliminati                 | 4 clienti premono "Elimina account" da due dispositivi insieme, 2 vengono eliminati dal pannello mentre lo fanno dall'app: ognuno è nell'elenco una volta sola, nessun errore                                                                                                                                                                                                                            |
| prestazioni                       | con 20.000 appuntamenti di storico le query frequenti restano sotto i 100 ms                                                                                                                                                                                                                                                                                                                             |
| equivalenza degli orari liberi    | 30 casi casuali (fusi con ora legale di 30 minuti o a mezzanotte, passi, preavvisi, fasce fino a mezzanotte o attaccate, chiusure, appuntamenti, giorni del cambio dell'ora): ogni orario mostrato si prenota, ogni altro è rifiutato                                                                                                                                                                    |
| orari liberi sotto carico         | 30 clienti leggono e prenotano insieme: chi perde riceve `23P01`; gli orari letti dopo non toccano mai un appuntamento confermato                                                                                                                                                                                                                                                                        |
| spostamenti in parallelo          | lo stesso appuntamento da 20 sessioni: ne passa uno; spostamento contro disdetta: vince uno solo; 10 clienti verso lo stesso orario: uno lo prende, gli altri tengono il loro; spostamenti e disdette durante l'eliminazione dell'account e scambi di orario tra due clienti: mai `40P01`; 10 prenotazioni insieme con il limite a 3: mai più di 3                                                       |
| telefoni per le notifiche         | 30 telefoni dello stesso account insieme: ne restano 10; lo stesso telefono da tre account insieme: una riga sola; registrazioni durante l'eliminazione dell'account: nessun telefono senza account, mai `40P01`                                                                                                                                                                                         |
| prestazioni degli orari liberi    | "Chiunque" con 6 barbieri per 14 giorni sotto i 150 ms; `primi_posti_liberi` senza posti sotto i 300 ms (60 giorni) e sotto 1 s (365 giorni)                                                                                                                                                                                                                                                             |

Si regola con `STRESS_SESSIONI`, `STRESS_GIRI` e `STRESS_EQUIVALENZE` (casi casuali degli orari liberi; per esempio `STRESS_GIRI=2000 npm run db:stress` per una prova lunga).

## Produzione

Il backend di produzione è in `infra/`: Supabase ridotto in Docker (stesse immagini del self-hosting ufficiale), raggiungibile da internet solo attraverso Cloudflare Tunnel e solo sui percorsi dell'API; database e Studio mai pubblici. Le migrazioni si applicano con `infra/scripts/migrazioni.sh` (registrate nella stessa tabella della CLI, mai il seed); backup e ripristino hanno script propri, provati. Installazione, impostazioni di Auth da ripetere nel compose, backup e aggiornamenti: [messa in produzione](produzione.md).
