-- 0002 · Profili
-- Un profilo per ogni account, creato da solo alla registrazione (email, Google o Apple).
-- L'email resta in auth.users; qui ci sono i dati che il cliente vede e modifica.

create table public.profili (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '' check (char_length(nome) <= 80),
  cognome text not null default '' check (char_length(cognome) <= 80),
  data_nascita date check (data_nascita >= date '1900-01-01'),
  telefono text check (telefono ~ '^\+?[0-9 ]{6,20}$'),
  consenso_promozioni boolean not null default false,
  consenso_promozioni_il timestamptz,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

comment on table public.profili is
  'Dati personali di ogni account. Creato alla registrazione, cancellato con l''account.';
comment on column public.profili.consenso_promozioni is
  'Consenso facoltativo ad auguri e sconti (GDPR): mai obbligatorio, revocabile dal profilo.';
comment on column public.profili.consenso_promozioni_il is
  'Quando il consenso è stato dato o tolto l''ultima volta (prova del consenso).';

alter table public.profili enable row level security;

-- Converte una data scritta come AAAA-MM-GG; null se manca o non è valida.
create function private.data_o_null(testo text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if testo is null or testo !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  return testo::date;
exception when others then
  return null;
end;
$$;

-- Crea il profilo quando nasce un account.
-- Con email e password i dati arrivano dai metadati della registrazione (nome, cognome,
-- data_nascita, consenso_promozioni); con Google e Apple da quelli del provider.
-- I metadati li scrive il cliente: si usano solo come valori iniziali del profilo, mai per i permessi.
create function private.crea_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nascita date := private.data_o_null(meta ->> 'data_nascita');
  consenso boolean := coalesce(meta ->> 'consenso_promozioni', '') = 'true';
begin
  if nascita is not null and (nascita < date '1900-01-01' or nascita > current_date) then
    nascita := null;
  end if;

  insert into public.profili (id, nome, cognome, data_nascita, consenso_promozioni, consenso_promozioni_il)
  values (
    new.id,
    left(trim(coalesce(meta ->> 'nome', meta ->> 'given_name', split_part(meta ->> 'full_name', ' ', 1), '')), 80),
    left(trim(coalesce(meta ->> 'cognome', meta ->> 'family_name', '')), 80),
    nascita,
    consenso,
    case when consenso then now() end
  );
  return new;
end;
$$;

revoke all on function private.crea_profilo() from public;
revoke all on function private.data_o_null(text) from public;

create trigger crea_profilo_alla_registrazione
after insert on auth.users
for each row execute function private.crea_profilo();

-- Aggiorna aggiornato_il e registra quando cambia il consenso.
create function private.profilo_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.aggiornato_il := now();
  if new.consenso_promozioni is distinct from old.consenso_promozioni then
    -- Il consenso lo dà o lo toglie solo il cliente: neanche il proprietario può cambiarlo,
    -- altrimenti la data registrata non proverebbe più niente.
    if old.id is distinct from (select auth.uid()) then
      raise exception 'Il consenso alle promozioni lo cambia solo il cliente'
        using errcode = 'insufficient_privilege';
    end if;
    new.consenso_promozioni_il := now();
  end if;
  if new.data_nascita is not null and new.data_nascita > current_date then
    raise exception 'La data di nascita non può essere nel futuro'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.profilo_prima_di_aggiornare() from public;

create trigger profilo_prima_di_aggiornare
before update on public.profili
for each row execute function private.profilo_prima_di_aggiornare();

-- Accesso via API: si legge e si modifica solo il proprio profilo (solo i campi del cliente);
-- il proprietario li vede e li corregge tutti. Nessuno inserisce o cancella dall'API.
revoke all on table public.profili from anon, authenticated;
grant select on table public.profili to authenticated;
grant update (nome, cognome, data_nascita, telefono, consenso_promozioni)
  on table public.profili to authenticated;

create policy "profili: il cliente vede il proprio, il proprietario tutti"
on public.profili
for select
to authenticated
using (id = (select auth.uid()) or (select private.e_proprietario()));

create policy "profili: il cliente modifica il proprio, il proprietario tutti"
on public.profili
for update
to authenticated
using (id = (select auth.uid()) or (select private.e_proprietario()))
with check (id = (select auth.uid()) or (select private.e_proprietario()));
