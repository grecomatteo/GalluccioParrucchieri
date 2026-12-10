-- 0015 · Niente note sugli appuntamenti
-- Decisione di Matteo del 10/12/2026: il salone non tiene note sui clienti negli appuntamenti
-- (prima c'era una colonna di testo libero, mai usata dall'app). Meno dati personali da
-- custodire, niente annotazioni che il cliente leggerebbe nello scarico dei suoi dati.

-- Eliminazione dell'account come nella 0012, senza più la nota da svuotare.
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
  set nome_cliente = null, telefono_cliente = null
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple) e profilo;
  -- negli appuntamenti cliente_id diventa vuoto.
  delete from auth.users where id = utente;
end;
$$;

-- Con la colonna spariscono anche i suoi grant di insert e update per colonna.
alter table public.appuntamenti drop column note;
