-- 0012 · Robustezza: problemi trovati dalla prova di robustezza e dai test dei casi rari

-- Eliminazione dell'account senza corse con le prenotazioni in corso.
-- Trovato dalla prova di robustezza (npm run db:stress): se il cliente eliminava l'account mentre
-- un'altra sua sessione stava prenotando, la prenotazione confermata tra l'annullamento dei futuri
-- e la cancellazione dell'account restava "prenotato" senza cliente, occupando l'orario per nessuno.
-- Ora la funzione blocca subito il profilo (for update): le prenotazioni già in corso finiscono
-- prima (e vengono annullate), quelle nuove aspettano e poi falliscono perché il profilo non c'è più.

create or replace function public.elimina_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  if exists (select 1 from public.ruoli_utente where utente_id = utente) then
    raise exception 'Gli account dello staff si eliminano dal salone, non dall''app'
      using errcode = 'P0001', hint = 'account_staff';
  end if;

  -- Ogni nuovo appuntamento per questo cliente controlla il profilo (chiave esterna) e quindi
  -- aspetta questo lock: da qui in poi nessuna prenotazione sua può arrivare di nascosto.
  perform 1 from public.profili where id = utente for update;

  update public.appuntamenti
  set stato = 'annullato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, note = ''
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple) e profilo;
  -- negli appuntamenti cliente_id diventa vuoto.
  delete from auth.users where id = utente;
end;
$$;

-- Un appuntamento ha sempre un inizio e una fine veri (niente "infinito") e dura al massimo
-- 12 ore: un errore del gestionale non deve poter bloccare un barbiere per sempre.
-- Per ferie e assenze lunghe ci sono le chiusure.
alter table public.appuntamenti
  add constraint periodo_ragionevole check (
    isfinite(lower(periodo)) and isfinite(upper(periodo))
    and upper(periodo) - lower(periodo) <= interval '12 hours'
  );
