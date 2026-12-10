-- 0004 · Appuntamenti
-- Il vincolo "niente_sovrapposizioni" impedisce nel database due appuntamenti dello stesso
-- barbiere nello stesso momento: se due clienti prenotano insieme, vince il primo e il secondo
-- riceve l'errore 23P01, qualunque cosa faccia l'app.
-- Il cliente prenota con un insert: un trigger calcola fine e prezzo dal servizio e controlla
-- orari, chiusure e limiti. Disdice con la funzione annulla_appuntamento. Il resto lo fa il salone.

create type public.stato_appuntamento as enum ('prenotato', 'annullato', 'svolto', 'mancato');

create table public.appuntamenti (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.profili (id) on delete set null,
  nome_cliente text check (char_length(nome_cliente) <= 120),
  telefono_cliente text check (telefono_cliente ~ '^\+?[0-9 ]{6,20}$'),
  barbiere_id uuid not null references public.barbieri (id) on delete restrict,
  servizio_id uuid not null references public.servizi (id) on delete restrict,
  periodo tstzrange not null,
  prezzo_centesimi integer not null check (prezzo_centesimi >= 0),
  stato public.stato_appuntamento not null default 'prenotato',
  note text not null default '' check (char_length(note) <= 500),
  creato_da uuid references auth.users (id) on delete set null,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  annullato_il timestamptz,
  constraint periodo_valido check (
    not isempty(periodo)
    and lower(periodo) is not null and upper(periodo) is not null
    and lower_inc(periodo) and not upper_inc(periodo)
  ),
  constraint niente_sovrapposizioni exclude using gist (
    barbiere_id with =,
    periodo with &&
  ) where (stato <> 'annullato')
);

comment on table public.appuntamenti is
  'Un servizio prenotato con un barbiere. Mai due appuntamenti attivi dello stesso barbiere sovrapposti.';
comment on column public.appuntamenti.cliente_id is
  'Cliente con account. Vuoto se inserito dal salone per chi non ha l''app o se l''account è stato cancellato.';
comment on column public.appuntamenti.nome_cliente is 'Nome per chi non ha account, scritto dal salone.';
comment on column public.appuntamenti.prezzo_centesimi is
  'Prezzo al momento della prenotazione: se il listino cambia, l''appuntamento resta com''era.';

create index appuntamenti_cliente_idx on public.appuntamenti (cliente_id, periodo);
create index appuntamenti_servizio_idx on public.appuntamenti (servizio_id);
create index appuntamenti_creato_da_idx on public.appuntamenti (creato_da);

-- Errore di prenotazione con un codice stabile nell'hint, che l'app traduce in un messaggio.
create function private.rifiuta(codice text, messaggio text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', messaggio using errcode = 'P0001', hint = codice;
end;
$$;

-- Prepara e controlla un nuovo appuntamento.
-- security definer: deve leggere chiusure e appuntamenti degli altri clienti, che il cliente
-- non vede; non restituisce niente di quei dati, al massimo un errore.
create function private.prepara_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  imp public.impostazioni_salone;
  inizio timestamptz := lower(new.periodo);
  fine timestamptz;
  inizio_locale timestamp;
  fine_locale timestamp;
  inizio_fascia time;
begin
  select * into s from public.servizi where id = new.servizio_id;
  select * into imp from public.impostazioni_salone;

  if imp.id is null then
    raise exception 'Impostazioni del salone mancanti' using errcode = 'P0001';
  end if;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio inesistente');
  end if;

  new.creato_da := (select auth.uid());
  new.creato_il := now();
  new.aggiornato_il := now();
  new.annullato_il := null;
  if new.prezzo_centesimi is null then
    new.prezzo_centesimi := s.prezzo_centesimi;
  end if;
  if upper(new.periodo) is null and inizio is not null then
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');
  end if;

  -- Il salone (proprietario o chi agisce lato server) inserisce liberamente: niente controlli
  -- di orario, così può gestire eccezioni. Il vincolo sulle sovrapposizioni vale comunque.
  if (select auth.uid()) is null or (select private.e_proprietario()) then
    return new;
  end if;

  -- Da qui: prenotazione del cliente dall'app.
  if inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  fine := inizio + make_interval(mins => s.durata_minuti);
  new.cliente_id := (select auth.uid());
  new.nome_cliente := null;
  new.telefono_cliente := null;
  new.stato := 'prenotato';
  new.prezzo_centesimi := s.prezzo_centesimi;
  new.periodo := tstzrange(inizio, fine, '[)');

  if not s.attivo or not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    where b.id = new.barbiere_id and b.attivo and bs.servizio_id = s.id
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;

  if inizio <= now() then
    perform private.rifiuta('nel_passato', 'L''orario è già passato');
  end if;
  if inizio > now() + make_interval(days => imp.giorni_prenotabili) then
    perform private.rifiuta('troppo_avanti', 'Non si può ancora prenotare così avanti');
  end if;

  inizio_locale := inizio at time zone imp.fuso_orario;
  fine_locale := fine at time zone imp.fuso_orario;

  -- La fascia oraria del barbiere che contiene tutto l'appuntamento.
  select o.inizio into inizio_fascia
  from public.orari_settimanali o
  where o.barbiere_id = new.barbiere_id
    and o.giorno_settimana = extract(isodow from inizio_locale)
    and o.inizio <= inizio_locale::time
    and o.fine >= fine_locale::time;

  if inizio_fascia is null or fine_locale::date <> inizio_locale::date then
    perform private.rifiuta('fuori_orario', 'Il barbiere non lavora in questo orario');
  end if;

  -- Gli orari partono dall'inizio della fascia, ogni passo_minuti (es. 9:00, 9:15, 9:30).
  if (extract(epoch from (inizio_locale::time - inizio_fascia))::integer % (imp.passo_minuti * 60)) <> 0 then
    perform private.rifiuta('orario_non_valido', 'Orario non previsto');
  end if;

  if exists (
    select 1
    from public.chiusure c
    where (c.barbiere_id is null or c.barbiere_id = new.barbiere_id)
      and c.periodo && new.periodo
  ) then
    perform private.rifiuta('chiuso', 'Il salone o il barbiere è chiuso in questo orario');
  end if;

  -- Un solo appuntamento futuro per servizio (proposta dei requisiti): evita i doppioni.
  -- Il lock serializza le prenotazioni dello stesso cliente.
  perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  if exists (
    select 1
    from public.appuntamenti a
    where a.cliente_id = new.cliente_id
      and a.servizio_id = new.servizio_id
      and a.stato = 'prenotato'
      and upper(a.periodo) > now()
  ) then
    perform private.rifiuta('gia_prenotato', 'Hai già un appuntamento per questo servizio');
  end if;

  return new;
end;
$$;

create trigger prepara_appuntamento
before insert on public.appuntamenti
for each row execute function private.prepara_appuntamento();

create function private.appuntamento_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.aggiornato_il := now();
  if new.stato = 'annullato' and old.stato <> 'annullato' then
    new.annullato_il := now();
  elsif new.stato <> 'annullato' then
    new.annullato_il := null;
  end if;
  return new;
end;
$$;

create trigger appuntamento_prima_di_aggiornare
before update on public.appuntamenti
for each row execute function private.appuntamento_prima_di_aggiornare();

-- Disdetta del cliente, entro il limite di ore delle impostazioni.
-- security definer perché il cliente non ha il permesso di update sulla tabella:
-- così può cambiare solo lo stato, solo dei propri appuntamenti, solo entro il limite.
create function public.annulla_appuntamento(appuntamento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
  limite integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  select * into a from public.appuntamenti
  where id = appuntamento_id and cliente_id = (select auth.uid())
  for update;

  if a.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  if a.stato <> 'prenotato' or lower(a.periodo) <= now() then
    perform private.rifiuta('non_annullabile', 'Questo appuntamento non si può più disdire');
  end if;

  select ore_limite_modifica into limite from public.impostazioni_salone;
  if limite is not null and lower(a.periodo) - now() < make_interval(hours => limite) then
    perform private.rifiuta('oltre_limite', 'Manca troppo poco: chiama o scrivi al salone');
  end if;

  update public.appuntamenti set stato = 'annullato' where id = a.id;
end;
$$;

revoke all on function public.annulla_appuntamento(uuid) from public, anon;
grant execute on function public.annulla_appuntamento(uuid) to authenticated;
revoke all on function private.rifiuta(text, text) from public;
revoke all on function private.prepara_appuntamento() from public;
revoke all on function private.appuntamento_prima_di_aggiornare() from public;

-- Permessi.
alter table public.appuntamenti enable row level security;
revoke all on table public.appuntamenti from anon, authenticated;

grant select on table public.appuntamenti to authenticated;
grant insert (cliente_id, nome_cliente, telefono_cliente, barbiere_id, servizio_id, periodo,
  prezzo_centesimi, stato, note) on table public.appuntamenti to authenticated;
-- Update e delete: solo il proprietario, via policy.
grant update (cliente_id, nome_cliente, telefono_cliente, barbiere_id, servizio_id, periodo,
  prezzo_centesimi, stato, note), delete on table public.appuntamenti to authenticated;

create policy "appuntamenti: il cliente i propri, il barbiere i suoi, il proprietario tutti"
on public.appuntamenti for select to authenticated
using (
  cliente_id = (select auth.uid())
  or barbiere_id = (select private.barbiere_corrente())
  or (select private.e_proprietario())
);

create policy "appuntamenti: il cliente prenota per sé, il proprietario per chiunque"
on public.appuntamenti for insert to authenticated
with check (cliente_id = (select auth.uid()) or (select private.e_proprietario()));

create policy "appuntamenti: il proprietario modifica"
on public.appuntamenti for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));

create policy "appuntamenti: il proprietario cancella"
on public.appuntamenti for delete to authenticated
using ((select private.e_proprietario()));

-- Il barbiere vede anche il profilo dei clienti che hanno un appuntamento (non annullato) con lui.
-- Una sola policy di lettura sui profili (più policy permissive rallentano ogni query).
drop policy "profili: il cliente vede il proprio, il proprietario tutti" on public.profili;
create policy "profili: il cliente il proprio, il barbiere i suoi clienti, il proprietario tutti"
on public.profili for select to authenticated
using (
  id = (select auth.uid())
  or (select private.e_proprietario())
  or exists (
    select 1 from public.appuntamenti a
    where a.cliente_id = profili.id
      and a.barbiere_id = (select private.barbiere_corrente())
      and a.stato <> 'annullato'
  )
);
