-- 0011 · Il collegamento tra barbiere e account passa in una tabella privata
-- Revisione delle fondamenta, R-06: prima stava nella colonna barbieri.utente_id, nascosta con
-- grant per colonna; così "select *" su barbieri falliva per tutti (anche dall'app) e i tipi
-- generati mostravano una colonna che nessuno poteva leggere. Ora barbieri è tutta pubblica e il
-- collegamento sta nello schema private, che l'API non espone.

create table private.account_barbieri (
  barbiere_id uuid primary key references public.barbieri (id) on delete cascade,
  utente_id uuid not null unique references auth.users (id) on delete cascade,
  collegato_il timestamptz not null default now()
);

comment on table private.account_barbieri is
  'Account con cui un barbiere entra nell''app (decisione aperta F1-07). Si collega solo dal server.';

-- Nessun accesso diretto: la legge solo private.barbiere_corrente() (security definer).
alter table private.account_barbieri enable row level security;
revoke all on table private.account_barbieri from public, anon, authenticated;

insert into private.account_barbieri (barbiere_id, utente_id)
select id, utente_id from public.barbieri where utente_id is not null;

-- Il barbiere collegato all'account corrente: serve il collegamento, il ruolo "barbiere" e che
-- sia attivo. Togliendo il ruolo o disattivandolo, perde l'accesso.
create or replace function private.barbiere_corrente()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from private.account_barbieri ab
  join public.barbieri b on b.id = ab.barbiere_id
  where ab.utente_id = (select auth.uid())
    and b.attivo
    and private.ha_ruolo('barbiere');
$$;

alter table public.barbieri drop column utente_id;

-- Lettura: la tabella intera, non più colonna per colonna.
revoke select on table public.barbieri from anon, authenticated;
grant select on table public.barbieri to anon, authenticated;
