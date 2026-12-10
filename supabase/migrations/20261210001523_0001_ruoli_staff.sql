-- 0001 · Ruoli dello staff
-- Chi non ha righe qui è un cliente. Proprietario e barbiere sono ruoli assegnati a mano
-- (per ora solo via SQL dal server; il gestionale arriverà in una tappa successiva).
-- I controlli dei permessi usano funzioni nello schema "private", che l'API non espone.

create extension if not exists btree_gist with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create type public.ruolo_staff as enum ('proprietario', 'barbiere');

create table public.ruoli_utente (
  utente_id uuid not null references auth.users (id) on delete cascade,
  ruolo public.ruolo_staff not null,
  assegnato_il timestamptz not null default now(),
  primary key (utente_id, ruolo)
);

comment on table public.ruoli_utente is
  'Ruoli dello staff. Chi non compare qui è un cliente. Si assegnano solo dal server.';

alter table public.ruoli_utente enable row level security;

-- Vero se l'utente collegato ha il ruolo indicato.
-- security definer: legge ruoli_utente senza passare dalle sue policy (eviterebbe la ricorsione).
create function private.ha_ruolo(ruolo_richiesto public.ruolo_staff)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ruoli_utente r
    where r.utente_id = (select auth.uid())
      and r.ruolo = ruolo_richiesto
  );
$$;

create function private.e_proprietario()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.ha_ruolo('proprietario');
$$;

revoke all on function private.ha_ruolo(public.ruolo_staff) from public;
revoke all on function private.e_proprietario() from public;
grant execute on function private.ha_ruolo(public.ruolo_staff) to authenticated, service_role;
grant execute on function private.e_proprietario() to authenticated, service_role;

-- Accesso via API: nessuno scrive, si legge il proprio ruolo; il proprietario li vede tutti.
revoke all on table public.ruoli_utente from anon, authenticated;
grant select on table public.ruoli_utente to authenticated;

create policy "ruoli: ognuno vede i propri, il proprietario tutti"
on public.ruoli_utente
for select
to authenticated
using (utente_id = (select auth.uid()) or (select private.e_proprietario()));
