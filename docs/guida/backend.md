# Backend (Supabase)

Come è fatto il backend, dove sta ogni pezzo e come si lavora sul database. Il perché delle scelte è in [ADR 0002](../adr/0002-backend-in-docker-permessi-nel-database.md).

## In breve

- Il backend è **Supabase**: Postgres, login (Auth), API REST generata dal database, file (Storage), Realtime e funzioni server. Gira **tutto in Docker**: in locale con la CLI di Supabase, in produzione sulla VPS di Matteo accanto agli altri servizi (installazione non ancora fatta, vedi BE-01 in [decisioni aperte](../decisioni-aperte.md)).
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

| Ruolo            | Come si riconosce                              | Cosa può fare (oggi)                                           |
| ---------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| Visitatore       | nessun account (ruolo Postgres `anon`)         | niente sui dati personali                                      |
| **Cliente**      | ha un account e nessuna riga in `ruoli_utente` | legge e modifica solo il proprio profilo                       |
| **Proprietario** | riga `proprietario` in `ruoli_utente`          | legge e corregge tutti i profili, vede i ruoli                 |
| **Barbiere**     | riga `barbiere` in `ruoli_utente`              | per ora come un cliente; i permessi arrivano con il calendario |

I ruoli si assegnano solo dal server (SQL con l'utente `postgres` o la chiave segreta), mai dall'app: nessuna policy permette di scrivere in `ruoli_utente`. Il primo proprietario si assegna così, dopo che si è registrato:

```sql
insert into public.ruoli_utente (utente_id, ruolo)
select id, 'proprietario' from auth.users where email = 'email-del-proprietario@example.com';
```

Le policy controllano il ruolo con funzioni nello schema `private` (non esposto dall'API): `private.ha_ruolo(ruolo)` e `private.e_proprietario()`. I ruoli **non** si leggono mai dai metadati dell'utente, che il cliente può modificare.

## Tabelle

### `profili`

Un profilo per account, creato da solo alla registrazione da un trigger su `auth.users`.

| Colonna               | Note                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `id`                  | lo stesso id dell'account; se l'account si cancella, il profilo sparisce                    |
| `nome`, `cognome`     | dalla registrazione (email) o dal provider (Google, Apple: `given_name`, `family_name`)     |
| `data_nascita`        | facoltativa nel database (Google e Apple non la danno): l'app la chiede dopo                |
| `telefono`            | facoltativo                                                                                 |
| `consenso_promozioni` | consenso ad auguri e sconti, mai obbligatorio; `consenso_promozioni_il` ne registra la data |

Con la registrazione via email l'app passa nome, cognome, data di nascita e consenso nei metadati dell'account; il trigger li copia nel profilo. Valori non validi non bloccano la registrazione: una data impossibile o nel futuro lascia il campo vuoto, un nome o cognome oltre 80 caratteri viene tagliato.

| Chi          | Legge              | Modifica                                                                           |
| ------------ | ------------------ | ---------------------------------------------------------------------------------- |
| Visitatore   | niente             | niente                                                                             |
| Cliente      | il proprio profilo | il proprio: nome, cognome, data di nascita, telefono, consenso                     |
| Proprietario | tutti              | tutti, stessi campi tranne il consenso alle promozioni, che cambia solo il cliente |

Nessuno crea o cancella profili dall'API: nascono con l'account e spariscono con lui.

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
| `npm run db:migrazione -- nome` | crea un nuovo file di migrazione vuoto con il timestamp giusto          |

Con lo stack avviato: Studio (pannello) su <http://127.0.0.1:54323>, API su <http://127.0.0.1:54321>, Postgres su `127.0.0.1:54322` (utente e password `postgres`), email di prova (casella locale che raccoglie tutte le email inviate) su <http://127.0.0.1:54324>. Sono valori solo locali: in produzione nessuno di questi è pubblico.

### Aggiungere una migrazione

1. Chiedi al coordinatore il numero (blocchi riservati per thread; vedi sotto).
2. `npm run db:migrazione -- 0012_nome_breve` crea `supabase/migrations/<timestamp>_0012_nome_breve.sql`. Non creare né rinominare i file a mano.
3. Scrivi l'SQL. Ogni tabella nuova in `public`: `enable row level security`, `revoke all … from anon, authenticated`, poi solo i `grant` e le policy che servono, con un commento sul perché.
4. Applica con `npm run db:applica` (solo le migrazioni nuove) o ricostruisci da zero con `npm run db:reset`.
5. Scrivi i test in `supabase/tests/database/` (un caso per ogni ruolo: chi può e chi non può) e lancia `npm run db:test` e `npm run db:controlli`.
6. Aggiorna questa pagina.

Una migrazione già unita su `main` non si modifica più: si corregge con una migrazione nuova.

### Numeri delle migrazioni

Il nome del file è `<timestamp>_<numero>_<nome>.sql`. Il numero a quattro cifre lo assegna il coordinatore, così thread in parallelo non si sovrappongono.

| Blocco    | Thread                 | Usati                                |
| --------- | ---------------------- | ------------------------------------ |
| 0001–0009 | Fondamenta del backend | 0001 ruoli dello staff, 0002 profili |
| 0010–     | libero                 |                                      |

### Come sono fatti i test

Ogni file di test apre una transazione, include `supabase/tests/aiuti.psql`, crea gli utenti che servono e chiude con `rollback`: il database resta pulito. Gli aiuti principali:

- `tests.crea_utente(email, metadati)`: crea un account come farebbe Auth (e quindi il profilo);
- `tests.assegna_ruolo(utente, ruolo)`;
- `tests.come(utente)` / `tests.come_anonimo()`: da quel punto le query girano con i permessi di quell'utente; `reset role` torna all'amministratore.

## Produzione

Ancora da installare. Sarà lo stesso Supabase in Docker (compose ufficiale self-hosted), con le convenzioni della VPS che ospita già altri servizi: reverse proxy, rete Docker, segreti, backup, Tailscale. Le domande sono state passate alla chat che gestisce la VPS (BE-01). Solo l'API sarà raggiungibile da internet, in HTTPS; database e Studio solo da rete privata.
