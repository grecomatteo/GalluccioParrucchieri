-- 0016 · Gli account eliminati non tornano con un ripristino
-- Decisione VPS-05 (10/12/2026). Un backup contiene anche gli account eliminati dopo quella
-- copia: ripristinandolo tornerebbero in vita, e il diritto alla cancellazione (art. 17 GDPR)
-- sarebbe annullato senza che nessuno se ne accorga. Qui si tiene un elenco minimo degli
-- account eliminati (solo id e data, nessun altro dato), riempito da un trigger su auth.users
-- (vale per ogni strada: l'app, il pannello, l'API di amministrazione). Dopo un ripristino,
-- infra/scripts/ripristina.sh carica gli elenchi dei backup più recenti e chiama
-- private.riapplica_eliminazioni(), che rifà l'eliminazione degli account ancora presenti.

create table private.account_eliminati (
  id uuid primary key,
  eliminato_il timestamptz not null default now()
);

comment on table private.account_eliminati is
  'Account eliminati: solo id e data, per rifare l''eliminazione dopo un ripristino (VPS-05). '
  'Si conservano quanto la copia di backup più lunga, poi la pulizia notturna li toglie.';

-- Nessun accesso dall'API: la scrivono solo il trigger e le funzioni qui sotto.
alter table private.account_eliminati enable row level security;
revoke all on table private.account_eliminati from public, anon, authenticated;

-- Annota ogni account eliminato. Se lo stesso id torna con un ripristino e si elimina di nuovo,
-- resta la data della prima eliminazione.
create function private.annota_account_eliminato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.account_eliminati (id) values (old.id) on conflict (id) do nothing;
  return null;
end;
$$;

revoke all on function private.annota_account_eliminato() from public, anon, authenticated;

create trigger annota_account_eliminato
after delete on auth.users
for each row execute function private.annota_account_eliminato();

-- I passi dell'eliminazione, uguali per il cliente che la chiede dall'app e per il ripristino.
create function private.cancella_account(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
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

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli;
  -- negli appuntamenti cliente_id diventa vuoto. Il trigger qui sopra lo annota.
  delete from auth.users where id = utente;
end;
$$;

revoke all on function private.cancella_account(uuid) from public, anon, authenticated;

-- Eliminazione dall'app: stessi controlli della 0015, i passi ora in private.cancella_account.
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

  perform private.cancella_account(utente);
end;
$$;

-- Dopo un ripristino: rifà l'eliminazione di ogni account dell'elenco che il backup ha riportato.
-- Vale anche per lo staff (se è nell'elenco, era stato eliminato). Restituisce quanti ne ha tolti.
create function private.riapplica_eliminazioni()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid;
  quanti integer := 0;
begin
  for utente in
    select e.id
    from private.account_eliminati e
    join auth.users u on u.id = e.id
    order by e.eliminato_il, e.id
  loop
    perform private.cancella_account(utente);
    quanti := quanti + 1;
  end loop;
  return quanti;
end;
$$;

revoke all on function private.riapplica_eliminazioni() from public, anon, authenticated;
