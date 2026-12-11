-- 0025 · Correzioni della revisione critica del database della tappa 2
-- (report: handoff/tappa-2/REVISIONE-database.md, punti D-01–D-06).
--
-- Ordine dei lock per i telefoni (vale per ogni funzione nuova che li tocca): prima la riga di
-- dispositivi_notifiche, poi le righe che dipendono da lei o che si bloccano dopo (ricevute_push,
-- coda_notifiche). È l'ordine delle cascate di Postgres (cancellando un telefono si cancellano
-- dopo le sue ricevute) e quello di segna_inviata (telefoni, poi la riga della coda).

-- ---------------------------------------------------------------------------------------------
-- D-01 · Eliminazione dell'account: blocca i telefoni subito dopo il profilo.
-- Prima annullava gli appuntamenti futuri (e con loro bloccava i promemoria in coda) e solo alla
-- fine, cancellando l'account, toccava i telefoni. Il postino che chiudeva un promemoria in invio
-- faceva l'opposto (telefoni con segna_inviata, poi la riga della coda): stallo 40P01, riprodotto
-- e l'eliminazione dell'account falliva. Ora i telefoni si bloccano per primi, come fa il postino.
-- Il resto è uguale alla 0021.
create or replace function private.cancella_account(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ogni nuovo appuntamento per questo cliente controlla il profilo (chiave esterna) e quindi
  -- aspetta questo lock: da qui in poi nessuna prenotazione sua può arrivare di nascosto.
  -- Spostamenti e disdette bloccano il profilo per primi (for key share) e aspettano anche loro.
  perform 1 from public.profili where id = utente for update;

  -- Poi i telefoni, prima di toccare appuntamenti e coda (D-01): il postino blocca i telefoni
  -- (segna_inviata) e poi la riga della coda; qui la riga della coda si blocca annullando gli
  -- appuntamenti, quindi i telefoni vanno presi prima.
  perform 1 from public.dispositivi_notifiche where utente_id = utente order by id for update;

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'account_eliminato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  -- Nome e telefono scritti dal salone e i collegamenti tra spostamenti: dopo l'eliminazione gli
  -- appuntamenti restano solo come storico anonimo del salone, non ricollegabili tra loro.
  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, sostituisce_id = null
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli, telefoni e
  -- coda (trigger togli_coda_del_profilo); negli appuntamenti cliente_id diventa vuoto. Il
  -- trigger della 0016 lo annota.
  delete from auth.users where id = utente;
end;
$$;

revoke all on function private.cancella_account(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- D-02 · Ricevuta chiusa con il telefono da togliere: prima il telefono, poi la ricevuta.
-- Prima cancellava la ricevuta e poi il telefono; il cliente che toglie il telefono (o il
-- postino con togli_token, o l'eliminazione dell'account) cancella il telefono e a cascata le
-- sue ricevute: ordine opposto, stallo 40P01 riprodotto. Cancellando il telefono la ricevuta se
-- ne va a cascata.
create or replace function private.chiudi_ricevuta(ticket text, togli_dispositivo boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispositivo uuid;
begin
  if coalesce(togli_dispositivo, false) then
    select r.dispositivo_id into dispositivo
    from private.ricevute_push r where r.ticket = chiudi_ricevuta.ticket;
    if dispositivo is not null then
      delete from public.dispositivi_notifiche where id = dispositivo;
    end if;
  end if;
  -- Senza togli_dispositivo, o se il telefono era già stato tolto: resta da togliere la ricevuta.
  delete from private.ricevute_push r where r.ticket = chiudi_ricevuta.ticket;
end;
$$;

revoke all on function private.chiudi_ricevuta(text, boolean) from public, anon, authenticated;
grant execute on function private.chiudi_ricevuta(text, boolean) to postino;

-- D-02 · Pulizia: i telefoni prima delle ricevute, per lo stesso ordine. Il resto è uguale.
create or replace function private.pulisci_notifiche()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  messaggi integer;
  ricevute integer;
  dispositivi integer;
begin
  delete from public.dispositivi_notifiche where ultimo_uso < now() - interval '180 days';
  get diagnostics dispositivi = row_count;
  delete from private.ricevute_push where creata_il < now() - interval '24 hours';
  get diagnostics ricevute = row_count;
  delete from private.coda_notifiche
  where chiuso_il < now() - interval '30 days' and stato in ('inviata', 'fallita', 'annullata');
  get diagnostics messaggi = row_count;
  -- Per sicurezza: righe di un destinatario che non c'è più (il trigger sul profilo le toglie già).
  delete from private.coda_notifiche c
  where not exists (select 1 from public.profili p where p.id = c.destinatario_id);
  return jsonb_build_object('messaggi', messaggi, 'ricevute', ricevute, 'dispositivi', dispositivi);
end;
$$;

revoke all on function private.pulisci_notifiche() from public, anon, authenticated;
grant execute on function private.pulisci_notifiche() to postino;

-- ---------------------------------------------------------------------------------------------
-- D-03 · Tempi massimi per il postino. Il ruolo non ne aveva: un postino bloccato a metà di una
-- transazione (rete caduta, processo appeso) teneva i lock sulle righe della coda e faceva
-- aspettare, fino al tempo massimo dell'API (8 s), l'eliminazione dell'account e gli annullamenti.
-- Valgono per le connessioni aperte dopo la migrazione.
alter role postino set statement_timeout = '30s';
alter role postino set lock_timeout = '10s';
alter role postino set idle_in_transaction_session_timeout = '60s';

-- ---------------------------------------------------------------------------------------------
-- D-04 · statement_timeout dentro una funzione non vale per l'istruzione che la chiama (Postgres
-- lo legge all'inizio dell'istruzione): il "3 s" di orari_liberi e primi_posti_liberi non
-- proteggeva niente. Il limite vero è quello del ruolo dell'API (authenticated: 8 s); si toglie
-- l'impostazione inutile, che dava una garanzia falsa.
alter function public.orari_liberi(uuid, uuid, date, integer, uuid) reset statement_timeout;
alter function public.primi_posti_liberi(uuid, uuid, uuid) reset statement_timeout;

-- ---------------------------------------------------------------------------------------------
-- D-05 · Indice doppio: appuntamenti_creato_da_idx (creato_da) è il prefisso di
-- appuntamenti_creato_da_il_idx (creato_da, creato_il) della 0021, che serve anche la chiave
-- esterna verso auth.users. Uno in meno da aggiornare a ogni prenotazione.
drop index public.appuntamenti_creato_da_idx;

-- ---------------------------------------------------------------------------------------------
-- D-06 · Il proprietario non cancella un appuntamento ancora da fare: lo annulla.
-- Cancellando la riga, la coda dei messaggi se ne andava a cascata: il cliente non riceveva
-- nessun avviso e i promemoria sparivano, contro la regola "ogni strada avvisa il cliente"
-- (ADR 0005). Annullato, passato, svolto o mancato si cancella come prima.
drop policy "appuntamenti: il proprietario cancella" on public.appuntamenti;

create policy "appuntamenti: il proprietario cancella"
on public.appuntamenti for delete to authenticated
using (
  (select private.e_proprietario())
  and (stato <> 'prenotato' or lower(periodo) <= now())
);
