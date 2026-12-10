---
status: accepted
data: 2026-12-10
---

# Backend tutto in Docker, schema in migrazioni, permessi nel database

La VPS di Matteo ospita già altri servizi in Docker, e il backend deve convivere con loro senza installare niente direttamente sul sistema. Abbiamo scelto di far girare **Supabase interamente in Docker** in ogni ambiente: in locale con la **CLI di Supabase** (che avvia gli stessi container del self-hosting), in produzione con il compose ufficiale self-hosted, adattato alle convenzioni della VPS (rete, ingresso, segreti, backup) che raccogliamo prima dell'installazione; l'adattamento è in [ADR 0003](0003-ingresso-con-tunnel-e-supabase-ridotto.md).

Lo schema vive in **migrazioni SQL numerate** nella repo e i permessi sono **policy RLS nel database**, provate da **test pgTAP** in CI. I ruoli dello staff (proprietario, barbiere) stanno in una tabella (`ruoli_utente`) letta da funzioni `security definer` in uno schema non esposto (`private`); chi non ha ruoli è un cliente.

## Opzioni considerate

- **Postgres e servizi installati direttamente sulla VPS**: scartato, rompe l'uniformità con gli altri servizi e rende difficili aggiornamenti e rimozione.
- **Ruoli nei claim del token (hook di Auth o `app_metadata`)**: più veloce da leggere, ma un cambio di ruolo vale solo al rinnovo del token e serve un hook in più da mantenere. Con pochi utenti dello staff la tabella costa poco; si può passare all'hook più avanti senza cambiare le policy, sostituendo solo le funzioni in `private`.
- **Permessi controllati solo nell'app o in funzioni server**: scartato, chi usa direttamente l'API con la chiave pubblica li scavalcherebbe.
- **Schema dichiarativo (`supabase/schemas/`) invece di migrazioni scritte a mano**: rinviato. Le migrazioni numerate rendono esplicito l'ordine tra thread paralleli e sono quello che il coordinatore assegna.

## Conseguenze

- Per lavorare sul database in locale serve Docker Desktop; l'app senza backend si avvia anche senza.
- La CLI di Supabase è una dipendenza di sviluppo con versione bloccata, aggiornata da Renovate; la telemetria è spenta dal wrapper `scripts/supabase.js`.
- La CI ha un job in più (Database) che avvia Postgres, applica tutte le migrazioni da zero, esegue i test pgTAP e i controlli di sicurezza e prestazioni di Supabase.
- Ogni tabella nuova parte chiusa (RLS attiva, nessun permesso a `anon` e `authenticated`) e si apre solo con grant e policy espliciti e testati.
- Una migrazione unita su `main` non si modifica più.
