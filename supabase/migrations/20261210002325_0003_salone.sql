-- 0003 · Il salone: impostazioni, barbieri, servizi, orari, chiusure
-- Sono i dati di dominio: nessun valore vero qui dentro, si inseriscono e si cambiano dal
-- gestionale. Tutti li leggono (servono alla Home e alla prenotazione, anche senza account);
-- solo il proprietario li modifica. Le chiusure le vede solo lo staff (il motivo può essere personale).

-- Impostazioni generali: una sola riga.
create table public.impostazioni_salone (
  id boolean primary key default true check (id),
  fuso_orario text not null default 'Europe/Rome',
  passo_minuti integer not null default 15 check (passo_minuti between 5 and 60),
  giorni_prenotabili integer not null default 60 check (giorni_prenotabili between 1 and 365),
  ore_limite_modifica integer default 3 check (ore_limite_modifica between 0 and 168),
  aggiornato_il timestamptz not null default now()
);

comment on table public.impostazioni_salone is
  'Regole del salone modificabili dal gestionale. Una sola riga.';
comment on column public.impostazioni_salone.passo_minuti is
  'Ogni quanti minuti può iniziare un appuntamento (es. 15: 9:00, 9:15, 9:30).';
comment on column public.impostazioni_salone.giorni_prenotabili is
  'Fino a quanti giorni avanti il cliente può prenotare.';
comment on column public.impostazioni_salone.ore_limite_modifica is
  'Fino a quante ore prima il cliente disdice da solo; null = sempre. Decisione aperta F1-04 (proposta 3).';

insert into public.impostazioni_salone default values;

-- Controlla che il fuso orario esista, senza vincoli non immutabili nella tabella.
create function private.controlla_impostazioni()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.fuso_orario) then
    raise exception 'Fuso orario sconosciuto: %', new.fuso_orario using errcode = 'check_violation';
  end if;
  new.aggiornato_il := now();
  return new;
end;
$$;

create trigger controlla_impostazioni
before insert or update on public.impostazioni_salone
for each row execute function private.controlla_impostazioni();

create table public.barbieri (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid unique references auth.users (id) on delete set null,
  nome text not null check (char_length(nome) between 1 and 60),
  specialita text not null default '' check (char_length(specialita) <= 200),
  foto_percorso text check (char_length(foto_percorso) <= 300),
  ordine integer not null default 0,
  attivo boolean not null default true,
  creato_il timestamptz not null default now()
);

comment on table public.barbieri is 'I barbieri del salone, nell''ordine in cui li mostra l''app.';
comment on column public.barbieri.utente_id is
  'Account del barbiere, se entra nell''app (decisione aperta F1-07). Non esposto dall''API.';
comment on column public.barbieri.foto_percorso is 'Percorso della foto nello Storage.';

create table public.servizi (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 80),
  descrizione text not null default '' check (char_length(descrizione) <= 500),
  durata_minuti integer not null check (durata_minuti between 5 and 480),
  prezzo_centesimi integer not null check (prezzo_centesimi >= 0),
  ordine integer not null default 0,
  attivo boolean not null default true,
  creato_il timestamptz not null default now()
);

comment on table public.servizi is 'Servizi prenotabili, con durata e prezzo (in centesimi di euro).';

-- Quali barbieri fanno quali servizi.
create table public.barbieri_servizi (
  barbiere_id uuid not null references public.barbieri (id) on delete cascade,
  servizio_id uuid not null references public.servizi (id) on delete cascade,
  primary key (barbiere_id, servizio_id)
);

create index barbieri_servizi_servizio_idx on public.barbieri_servizi (servizio_id);

-- Orari settimanali. Più fasce nello stesso giorno = pausa in mezzo (es. 9–13 e 15–19).
-- barbiere_id vuoto = orario del salone mostrato in Home; quello di ogni barbiere decide
-- quando si può prenotare con lui.
create table public.orari_settimanali (
  id uuid primary key default gen_random_uuid(),
  barbiere_id uuid references public.barbieri (id) on delete cascade,
  giorno_settimana smallint not null check (giorno_settimana between 1 and 7),
  inizio time not null,
  fine time not null,
  check (fine > inizio),
  constraint orari_senza_sovrapposizioni exclude using gist (
    (coalesce(barbiere_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    giorno_settimana with =,
    int4range(
      (extract(epoch from inizio))::integer,
      (extract(epoch from fine))::integer
    ) with &&
  )
);

create index orari_settimanali_barbiere_idx on public.orari_settimanali (barbiere_id, giorno_settimana);

comment on column public.orari_settimanali.giorno_settimana is '1 = lunedì … 7 = domenica.';
comment on column public.orari_settimanali.barbiere_id is 'Vuoto = orario generale del salone.';

-- Chiusure e assenze: ferie, malattia, chiusura straordinaria.
-- barbiere_id vuoto = chiuso tutto il salone.
create table public.chiusure (
  id uuid primary key default gen_random_uuid(),
  barbiere_id uuid references public.barbieri (id) on delete cascade,
  periodo tstzrange not null check (
    not isempty(periodo) and lower(periodo) is not null and upper(periodo) is not null
  ),
  motivo text not null default '' check (char_length(motivo) <= 200),
  creato_il timestamptz not null default now()
);

create index chiusure_periodo_idx on public.chiusure using gist (periodo);
create index chiusure_barbiere_idx on public.chiusure (barbiere_id);

-- Il barbiere collegato all'account corrente, se c'è: serve sia il collegamento in barbieri,
-- sia il ruolo "barbiere", sia che sia attivo. Togliendo il ruolo o disattivandolo, perde l'accesso.
create function private.barbiere_corrente()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.barbieri b
  where b.utente_id = (select auth.uid())
    and b.attivo
    and private.ha_ruolo('barbiere');
$$;

revoke all on function private.barbiere_corrente() from public;
grant execute on function private.barbiere_corrente() to authenticated, service_role;
revoke all on function private.controlla_impostazioni() from public;
-- Le policy di lettura pubblica chiamano e_proprietario() anche per i visitatori (risponde falso).
grant execute on function private.e_proprietario() to anon;
grant execute on function private.ha_ruolo(public.ruolo_staff) to anon;

-- Permessi.
alter table public.impostazioni_salone enable row level security;
alter table public.barbieri enable row level security;
alter table public.servizi enable row level security;
alter table public.barbieri_servizi enable row level security;
alter table public.orari_settimanali enable row level security;
alter table public.chiusure enable row level security;

revoke all on table public.impostazioni_salone, public.barbieri, public.servizi,
  public.barbieri_servizi, public.orari_settimanali, public.chiusure
  from anon, authenticated;

-- Lettura pubblica (utente_id dei barbieri escluso).
grant select on table public.impostazioni_salone, public.servizi, public.barbieri_servizi,
  public.orari_settimanali to anon, authenticated;
grant select (id, nome, specialita, foto_percorso, ordine, attivo, creato_il)
  on table public.barbieri to anon, authenticated;
grant select on table public.chiusure to authenticated;

-- Scrittura: il controllo vero è nelle policy (solo proprietario).
grant update (fuso_orario, passo_minuti, giorni_prenotabili, ore_limite_modifica)
  on table public.impostazioni_salone to authenticated;
grant insert (nome, specialita, foto_percorso, ordine, attivo),
  update (nome, specialita, foto_percorso, ordine, attivo), delete
  on table public.barbieri to authenticated;
grant insert, update, delete on table public.servizi, public.barbieri_servizi,
  public.orari_settimanali, public.chiusure to authenticated;

create policy "impostazioni: tutti leggono"
on public.impostazioni_salone for select to anon, authenticated using (true);
create policy "impostazioni: il proprietario modifica"
on public.impostazioni_salone for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));

-- Barbieri e servizi disattivati restano visibili solo al proprietario (storico, riattivazione).
create policy "barbieri: tutti vedono gli attivi, il proprietario tutti"
on public.barbieri for select to anon, authenticated
using (attivo or (select private.e_proprietario()));
create policy "barbieri: il proprietario inserisce"
on public.barbieri for insert to authenticated with check ((select private.e_proprietario()));
create policy "barbieri: il proprietario modifica"
on public.barbieri for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));
create policy "barbieri: il proprietario cancella"
on public.barbieri for delete to authenticated using ((select private.e_proprietario()));

create policy "servizi: tutti vedono gli attivi, il proprietario tutti"
on public.servizi for select to anon, authenticated
using (attivo or (select private.e_proprietario()));
create policy "servizi: il proprietario inserisce"
on public.servizi for insert to authenticated with check ((select private.e_proprietario()));
create policy "servizi: il proprietario modifica"
on public.servizi for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));
create policy "servizi: il proprietario cancella"
on public.servizi for delete to authenticated using ((select private.e_proprietario()));

create policy "barbieri_servizi: tutti leggono"
on public.barbieri_servizi for select to anon, authenticated using (true);
create policy "barbieri_servizi: il proprietario inserisce"
on public.barbieri_servizi for insert to authenticated with check ((select private.e_proprietario()));
create policy "barbieri_servizi: il proprietario modifica"
on public.barbieri_servizi for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));
create policy "barbieri_servizi: il proprietario cancella"
on public.barbieri_servizi for delete to authenticated using ((select private.e_proprietario()));

create policy "orari: tutti leggono"
on public.orari_settimanali for select to anon, authenticated using (true);
create policy "orari: il proprietario inserisce"
on public.orari_settimanali for insert to authenticated with check ((select private.e_proprietario()));
create policy "orari: il proprietario modifica"
on public.orari_settimanali for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));
create policy "orari: il proprietario cancella"
on public.orari_settimanali for delete to authenticated using ((select private.e_proprietario()));

create policy "chiusure: il proprietario tutte, il barbiere le proprie e quelle del salone"
on public.chiusure for select to authenticated
using (
  (select private.e_proprietario())
  or (barbiere_id is null and (select private.barbiere_corrente()) is not null)
  or barbiere_id = (select private.barbiere_corrente())
);
create policy "chiusure: il proprietario inserisce"
on public.chiusure for insert to authenticated with check ((select private.e_proprietario()));
create policy "chiusure: il proprietario modifica"
on public.chiusure for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));
create policy "chiusure: il proprietario cancella"
on public.chiusure for delete to authenticated using ((select private.e_proprietario()));
