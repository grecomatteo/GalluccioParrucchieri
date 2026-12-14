-- Appuntamenti fissi (tappa 3, PR 6; T3-07).
--
-- Una serie è un appuntamento che si ripete ogni 1–4 settimane, lo stesso giorno della settimana
-- alla stessa ora locale del salone (uguale anche quando cambia l'ora legale), fino a una data
-- entro 12 mesi. La crea lo staff (crea_serie) dopo l'anteprima (anteprima_serie): si creano solo
-- le date libere, in una transazione; quelle in una chiusura, occupate, fuori orario (senza la
-- conferma) o con un'ora che quel giorno non esiste si saltano con il motivo.
--
-- Un solo messaggio al cliente per la serie (serie_creata, serie_cambiata, serie_fermata), mai uno
-- per data: il trigger della coda riconosce gli appuntamenti della serie dai dati (serie_id
-- all'inserimento, motivo "serie" all'annullamento), non da variabili di sessione. I promemoria
-- arrivano per ogni appuntamento come sempre.
--
-- "Questo e i successivi" (cambia_serie): la serie vecchia finisce il giorno prima, i suoi
-- appuntamenti futuri da quel giorno si annullano con motivo "serie" e ne nasce una nuova
-- (sostituisce_id), tutto in una transazione. ferma_serie annulla i futuri e chiude la serie.
--
-- Ordine dei lock (come salone_nuovo_appuntamento): profilo del cliente (for key share) e suo lock,
-- account dello staff, lock dei barbieri in ordine di id, poi le righe (serie e appuntamenti).

-- ---------------------------------------------------------------------------------------------
-- Tipi

alter type public.motivo_annullamento add value if not exists 'serie';
alter type private.tipo_notifica add value if not exists 'serie_creata';
alter type private.tipo_notifica add value if not exists 'serie_cambiata';
alter type private.tipo_notifica add value if not exists 'serie_fermata';

-- ---------------------------------------------------------------------------------------------
-- Tabella

create table public.serie_appuntamenti (
  id uuid primary key default gen_random_uuid(),
  -- Il cliente: con l'app o una scheda senza app. Eliminato il cliente, la serie resta senza
  -- nessun dato suo (cadenza, barbiere, servizio) e la pulizia notturna la toglie. Non in cascata:
  -- l'eliminazione annulla gli appuntamenti e, se fossero stati scritti nella stessa transazione,
  -- Postgres ricontrollerebbe il loro serie_id verso una serie appena cancellata (come creato_da
  -- nella 0030).
  cliente_id uuid references public.profili (id) on delete set null,
  cliente_senza_app_id uuid references public.clienti_senza_app (id) on delete set null,
  servizio_id uuid not null references public.servizi (id),
  barbiere_id uuid not null references public.barbieri (id),
  -- 1 = lunedì, come orari_settimanali.
  giorno_settimana smallint not null check (giorno_settimana between 1 and 7),
  ora time not null check (ora = date_trunc('minute', ora)),
  ogni_settimane smallint not null check (ogni_settimane between 1 and 4),
  dal date not null,
  fino_al date not null,
  -- Lo staff che l'ha creata; null se l'account non c'è più.
  creata_da uuid references auth.users (id) on delete set null,
  creata_il timestamptz not null default now(),
  fermata_il timestamptz,
  -- La serie che questa sostituisce ("Questo e i successivi").
  sostituisce_id uuid references public.serie_appuntamenti (id) on delete set null,
  constraint un_cliente_della_serie check ((cliente_id is not null)::int + (cliente_senza_app_id is not null)::int <= 1),
  constraint fino_entro_12_mesi check (fino_al <= (dal + interval '12 months')::date),
  -- Una serie cambiata dalla prima data finisce prima di cominciare: solo se è fermata.
  constraint fino_dopo_dal check (fino_al >= dal or fermata_il is not null)
);

comment on table public.serie_appuntamenti is
  'Appuntamenti fissi (0036): ogni N settimane, stesso giorno e ora locale, fino a una data entro '
  '12 mesi. Scritti e letti solo dalle funzioni dello staff (nessun grant all''API).';

create index serie_appuntamenti_cliente_idx on public.serie_appuntamenti (cliente_id) where cliente_id is not null;
create index serie_appuntamenti_scheda_idx on public.serie_appuntamenti (cliente_senza_app_id)
  where cliente_senza_app_id is not null;
create index serie_appuntamenti_sostituisce_idx on public.serie_appuntamenti (sostituisce_id)
  where sostituisce_id is not null;
create index serie_appuntamenti_fino_idx on public.serie_appuntamenti (fino_al);

alter table public.serie_appuntamenti enable row level security;
revoke all on table public.serie_appuntamenti from public, anon, authenticated;

alter table public.appuntamenti
  add column serie_id uuid references public.serie_appuntamenti (id) on delete set null;
create index appuntamenti_serie_idx on public.appuntamenti (serie_id, lower(periodo)) where serie_id is not null;

comment on column public.appuntamenti.serie_id is
  'L''appuntamento fisso a cui appartiene (0036). Lo scrivono solo le funzioni delle serie (nessun grant).';

-- ---------------------------------------------------------------------------------------------
-- Coda: un messaggio per la serie, nessuno per data

-- Come la 0035, più: un inserimento con serie_id non manda la conferma (solo i promemoria) e un
-- annullamento con motivo "serie" non manda niente: il messaggio unico lo scrivono le funzioni.
create or replace function private.accoda_notifiche()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tipo private.tipo_notifica;
  canale private.canale_notifica := 'push_o_email';
  promemoria boolean := false;
begin
  -- Le notifiche ai barbieri (0034), prima dei ritorni anticipati dei messaggi al cliente.
  perform private.accoda_avvisi_staff(case when tg_op = 'UPDATE' then old end, new);

  if tg_op = 'UPDATE' then
    perform private.togli_promemoria(new.id, 'appuntamento cambiato');

    if old.stato = 'prenotato' and old.cliente_id is not null
       and new.cliente_id is distinct from old.cliente_id and lower(old.periodo) > now() then
      insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
      values (old.cliente_id, 'annullata_dal_salone', 'push_e_email', old.id, old.periodo);
      perform pg_notify('coda_notifiche', '');
    end if;
  end if;

  if new.cliente_id is null or lower(new.periodo) <= now() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.stato <> 'prenotato' then
      return null;
    end if;
    tipo := case when new.serie_id is not null then null
                 when new.sostituisce_id is not null then 'spostata'
                 else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      when new.motivo_annullamento in ('spostato', 'account_eliminato', 'serie') then
        return null;
      when new.motivo_annullamento = 'chiusura' then
        tipo := 'annullata_per_chiusura';
        canale := 'push_e_email';
      else
        tipo := 'annullata_dal_salone';
        canale := 'push_e_email';
    end case;
  elsif new.stato = 'prenotato' then
    if old.stato = 'mancato' and new.cliente_id is not distinct from old.cliente_id
       and new.periodo is not distinct from old.periodo
       and new.barbiere_id is not distinct from old.barbiere_id then
      -- "Era venuto": il cliente l'aveva già, nessun messaggio; tornano solo i promemoria.
      tipo := null;
    elsif old.stato <> 'prenotato' or new.cliente_id is distinct from old.cliente_id then
      tipo := 'confermata';
    elsif new.servizio_id is distinct from old.servizio_id then
      -- Il salone ha cambiato il servizio (con o senza orario): un solo messaggio, col servizio.
      tipo := 'modificata_dal_salone';
      canale := 'push_e_email';
    else
      tipo := 'spostata';
      canale := 'push_e_email';
    end if;
    promemoria := true;
  else
    return null;
  end if;

  if tipo is not null then
    insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
    values (new.cliente_id, tipo, canale, new.id, new.periodo);
  end if;
  if promemoria then
    perform private.crea_promemoria(new);
  end if;
  perform pg_notify('coda_notifiche', '');
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Le date di una serie

-- Le date dalla prima a fino_al ogni N settimane, con l'esito di ciascuna. Una sola fonte delle
-- regole: le fasce e l'ora valida le dice private.orario_salone (come per lo staff), le chiusure
-- e le sovrapposizioni gli stessi dati che controllano trigger e vincoli. Esiti, in quest'ordine:
-- ora_non_valida (ora locale inesistente o doppia quel giorno), chiuso (tutto il salone),
-- assente (il barbiere), occupato (il barbiere o il cliente hanno già un appuntamento; "con" dice
-- chi, nome breve), fuori_orario, libero. p_sostituisce: la serie che si sta cambiando, i cui
-- appuntamenti da p_da in poi non contano (si annullano nella stessa transazione).
create function private.date_serie(
  p_cliente uuid,
  p_scheda uuid,
  p_servizio uuid,
  p_barbiere uuid,
  p_primo_giorno date,
  p_ora time,
  p_ogni integer,
  p_fino_al date,
  p_sostituisce uuid default null,
  p_da timestamptz default null
)
returns table (giorno date, periodo tstzrange, esito text, con text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
  durata integer := (select s.durata_minuti from public.servizi s where s.id = p_servizio);
begin
  return query
  with date as (
    select g::date as giorno, (g::date + p_ora) as locale
    from generate_series(p_primo_giorno::timestamp, p_fino_al::timestamp,
                         make_interval(days => 7 * p_ogni)) g
  ), periodi as (
    select d.giorno, d.locale,
           tstzrange(d.locale at time zone fuso,
                     (d.locale at time zone fuso) + make_interval(mins => durata), '[)') as periodo
    from date d
  )
  select p.giorno, p.periodo,
    case
      when not private.ora_locale_valida(p.locale, fuso) then 'ora_non_valida'
      when exists (select 1 from public.chiusure c where c.barbiere_id is null and c.periodo && p.periodo)
        then 'chiuso'
      when exists (select 1 from public.chiusure c where c.barbiere_id = p_barbiere and c.periodo && p.periodo)
        then 'assente'
      when o.id is not null then 'occupato'
      else coalesce(
        case private.orario_salone(p_barbiere, p_servizio, p.periodo, false, true)
          when 'fuori_orario' then 'fuori_orario'
          when 'nel_passato' then 'passato'
          when 'servizio_non_disponibile' then 'servizio_non_disponibile'
          when 'orario_non_valido' then 'ora_non_valida'
        end, 'libero')
    end,
    case when o.id is not null then
      case when o.cliente_id is not null then private.nome_breve(pc.nome, pc.cognome)
           when o.cliente_senza_app_id is not null then private.nome_breve(k.nome, k.cognome)
           else 'Cliente' end
    end
  from periodi p
  left join lateral (
    select a.id, a.cliente_id, a.cliente_senza_app_id
    from public.appuntamenti a
    where a.stato <> 'annullato' and a.periodo && p.periodo
      and (a.barbiere_id = p_barbiere
           or (p_cliente is not null and a.cliente_id = p_cliente)
           or (p_scheda is not null and a.cliente_senza_app_id = p_scheda))
      and not (p_sostituisce is not null and a.serie_id = p_sostituisce
               and a.stato = 'prenotato' and lower(a.periodo) >= p_da and lower(a.periodo) > now())
    order by lower(a.periodo), a.id
    limit 1
  ) o on true
  left join public.profili pc on pc.id = o.cliente_id
  left join public.clienti_senza_app k on k.id = o.cliente_senza_app_id
  order by p.giorno;
end;
$$;
revoke all on function private.date_serie(uuid, uuid, uuid, uuid, date, time, integer, date, uuid, timestamptz)
  from public, anon, authenticated;

-- I controlli comuni ai parametri di anteprima, creazione e cambio. Restituisce il primo giorno e
-- l'ora locali. Errori: parametri_non_validi, nel_passato, servizio_non_disponibile, non_trovato.
create function private.controlla_serie(
  p_cliente uuid,
  p_scheda uuid,
  p_servizio uuid,
  p_barbiere uuid,
  p_inizio timestamptz,
  p_ogni integer,
  p_fino_al date,
  out primo_giorno date,
  out ora time
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
begin
  if (p_cliente is not null)::int + (p_scheda is not null)::int <> 1
     or p_servizio is null or p_barbiere is null or p_inizio is null or p_ogni is null or p_fino_al is null
     or not isfinite(p_inizio) or not isfinite(p_fino_al)
     or p_ogni not between 1 and 4
     or p_inizio <> date_trunc('minute', p_inizio) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  primo_giorno := (p_inizio at time zone fuso)::date;
  ora := (p_inizio at time zone fuso)::time;
  if p_fino_al < primo_giorno or p_fino_al > (primo_giorno + interval '12 months')::date then
    perform private.rifiuta('parametri_non_validi', 'La serie arriva al massimo a 12 mesi dalla prima data');
  end if;
  if p_inizio <= now() then
    perform private.rifiuta('nel_passato', 'La prima data è già passata');
  end if;
  if not exists (
    select 1 from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    join public.servizi s on s.id = bs.servizio_id
    where b.id = p_barbiere and b.attivo and s.id = p_servizio and s.attivo
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;
  if p_cliente is not null and not exists (select 1 from public.profili p where p.id = p_cliente) then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  if p_scheda is not null and not exists (select 1 from public.clienti_senza_app k where k.id = p_scheda) then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
end;
$$;
revoke all on function private.controlla_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Anteprima

create function public.anteprima_serie(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  sostituisce uuid default null
)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c record;
  da timestamptz;
  righe json;
  conti json;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select * into c from private.controlla_serie(anteprima_serie.cliente_id, anteprima_serie.cliente_senza_app_id,
         anteprima_serie.servizio_id, anteprima_serie.barbiere_id, inizio, ogni_settimane, fino_al);
  if sostituisce is not null then
    if not exists (select 1 from public.serie_appuntamenti s where s.id = sostituisce) then
      perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
    end if;
    da := c.primo_giorno::timestamp at time zone (select i.fuso_orario from public.impostazioni_salone i);
  end if;

  select coalesce(json_agg(json_build_object(
           'giorno', d.giorno, 'inizio', lower(d.periodo), 'fine', upper(d.periodo),
           'esito', d.esito, 'con', d.con) order by d.giorno), '[]'::json),
         json_build_object(
           'libero', count(*) filter (where d.esito = 'libero'),
           'fuori_orario', count(*) filter (where d.esito = 'fuori_orario'),
           'saltate', count(*) filter (where d.esito not in ('libero', 'fuori_orario')))
  into righe, conti
  from private.date_serie(anteprima_serie.cliente_id, anteprima_serie.cliente_senza_app_id,
         anteprima_serie.servizio_id, anteprima_serie.barbiere_id, c.primo_giorno, c.ora,
         ogni_settimane, fino_al, sostituisce, da) d;

  return json_build_object(
    'giorno_settimana', extract(isodow from c.primo_giorno)::int,
    'ora', to_char(c.ora, 'HH24:MI'),
    'ogni_settimane', ogni_settimane,
    'dal', c.primo_giorno,
    'fino_al', fino_al,
    'conteggi', conti,
    'date', righe);
end;
$$;

comment on function public.anteprima_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, uuid) is
  'Staff (0036): le date di un appuntamento fisso con l''esito di ciascuna, prima di salvarlo.';
revoke all on function public.anteprima_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, uuid) from public, anon;
grant execute on function public.anteprima_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Creazione (comune a crea e cambia)

-- Sotto i lock già presi da chi chiama: scrive la serie e gli appuntamenti delle date libere (e
-- di quelle fuori orario, con la conferma), con il marcatore del salone. Nessuna data: errore.
-- Restituisce la serie, quanti appuntamenti, il primo creato e le date saltate.
create function private.scrivi_serie(
  p_cliente uuid,
  p_scheda uuid,
  p_servizio uuid,
  p_barbiere uuid,
  p_inizio timestamptz,
  p_ogni integer,
  p_fino_al date,
  p_fuori_orario_ok boolean,
  p_sostituisce uuid,
  out serie uuid,
  out creati integer,
  out primo uuid,
  out saltate json
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  s public.servizi;
  d record;
  nuovo uuid;
  lista jsonb := '[]'::jsonb;
begin
  select * into c from private.controlla_serie(p_cliente, p_scheda, p_servizio, p_barbiere, p_inizio, p_ogni, p_fino_al);
  select * into s from public.servizi x where x.id = p_servizio;

  insert into public.serie_appuntamenti (cliente_id, cliente_senza_app_id, servizio_id, barbiere_id,
    giorno_settimana, ora, ogni_settimane, dal, fino_al, creata_da, sostituisce_id)
  values (p_cliente, p_scheda, p_servizio, p_barbiere, extract(isodow from c.primo_giorno)::smallint,
    c.ora, p_ogni, c.primo_giorno, p_fino_al, (select auth.uid()), p_sostituisce)
  returning id into serie;

  creati := 0;
  perform private.inizia_operazione_salone();
  for d in
    select * from private.date_serie(p_cliente, p_scheda, p_servizio, p_barbiere, c.primo_giorno, c.ora,
                                     p_ogni, p_fino_al)
  loop
    if d.esito = 'libero' or (d.esito = 'fuori_orario' and p_fuori_orario_ok) then
      insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo,
        stato, prezzo_centesimi, fuori_orario_ok, serie_id)
      values (p_cliente, p_scheda, p_barbiere, p_servizio, d.periodo, 'prenotato', s.prezzo_centesimi,
        d.esito = 'fuori_orario', serie)
      returning id into nuovo;
      creati := creati + 1;
      primo := coalesce(primo, nuovo);
    else
      lista := lista || jsonb_build_object('giorno', d.giorno, 'esito', d.esito);
    end if;
  end loop;
  perform private.finisci_operazione_salone();

  if creati = 0 then
    perform private.rifiuta('nessuna_data', 'Nessuna data libera: l''appuntamento fisso non si crea');
  end if;
  saltate := lista::json;
end;
$$;
revoke all on function private.scrivi_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, uuid)
  from public, anon, authenticated;

-- Il messaggio unico al cliente con l'app, legato a un appuntamento della serie.
create function private.avvisa_serie(p_tipo private.tipo_notifica, p_appuntamento uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
begin
  select * into a from public.appuntamenti x where x.id = p_appuntamento;
  if a.id is null or a.cliente_id is null or lower(a.periodo) <= now() then
    return;
  end if;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
  values (a.cliente_id, p_tipo, 'push_o_email', a.id, a.periodo);
  perform pg_notify('coda_notifiche', '');
end;
$$;
revoke all on function private.avvisa_serie(private.tipo_notifica, uuid) from public, anon, authenticated;

-- I lock di una serie: cliente (profilo e lock), account dello staff, barbieri in ordine di id.
create function private.blocca_serie(p_cliente uuid, p_barbieri uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b uuid;
begin
  if p_cliente is not null then
    perform 1 from public.profili p where p.id = p_cliente for key share;
    if not found then
      perform private.rifiuta('non_trovato', 'Cliente non trovato');
    end if;
    perform pg_advisory_xact_lock(hashtextextended(p_cliente::text, 0));
  end if;
  perform private.blocca_staff();
  for b in select distinct x from unnest(p_barbieri) x where x is not null order by x loop
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || b::text, 0));
  end loop;
end;
$$;
revoke all on function private.blocca_serie(uuid, uuid[]) from public, anon, authenticated;

create function public.crea_serie(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  fuori_orario_ok boolean default false
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  perform private.blocca_serie(crea_serie.cliente_id, array[crea_serie.barbiere_id]);
  select * into r from private.scrivi_serie(crea_serie.cliente_id, crea_serie.cliente_senza_app_id, crea_serie.servizio_id,
         crea_serie.barbiere_id, inizio, ogni_settimane, fino_al, coalesce(fuori_orario_ok, false), null);
  perform private.avvisa_serie('serie_creata', r.primo);
  return json_build_object('serie_id', r.serie, 'creati', r.creati, 'saltate', r.saltate);
end;
$$;

comment on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean) is
  'Staff (0036): crea un appuntamento fisso con le sole date libere e un messaggio al cliente.';
revoke all on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean) from public, anon;
grant execute on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Cambiare e fermare

-- Blocca una serie per cambiarla o fermarla: lock nell'ordine, poi la riga. La serie deve esserci,
-- non fermata, e avere date dal giorno indicato in poi.
create function private.blocca_serie_esistente(p_serie uuid, p_da date, p_barbiere_nuovo uuid)
returns public.serie_appuntamenti
language plpgsql
security definer
set search_path = ''
as $$
declare
  letta public.serie_appuntamenti;
  s public.serie_appuntamenti;
begin
  select * into letta from public.serie_appuntamenti x where x.id = p_serie;
  if letta.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
  end if;
  perform private.blocca_serie(letta.cliente_id, array[letta.barbiere_id, p_barbiere_nuovo]);
  select * into s from public.serie_appuntamenti x where x.id = p_serie for update;
  if s.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
  end if;
  if s.cliente_id is distinct from letta.cliente_id or s.barbiere_id is distinct from letta.barbiere_id then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento fisso è appena cambiato: riprova');
  end if;
  if s.fermata_il is not null or p_da > s.fino_al then
    perform private.rifiuta('serie_finita', 'Questo appuntamento fisso è già finito');
  end if;
  -- Già cambiata ("questo e i successivi"): si lavora sulla serie nuova, che continua quella vecchia;
  -- cambiare o fermare la vecchia lascerebbe la nuova attiva (due serie, o uno stop a metà).
  if exists (select 1 from public.serie_appuntamenti n where n.sostituisce_id = s.id) then
    perform private.rifiuta('serie_sostituita', 'Questo appuntamento fisso è stato cambiato: modifica quello nuovo');
  end if;
  return s;
end;
$$;
revoke all on function private.blocca_serie_esistente(uuid, date, uuid) from public, anon, authenticated;

-- Annulla con motivo "serie" gli appuntamenti da fare della serie da un istante in poi (mai quelli
-- già iniziati) e accorcia la serie al giorno prima. Restituisce quanti e il primo annullato.
create function private.chiudi_serie(p_serie public.serie_appuntamenti, p_da date, out annullati integer, out primo uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  da timestamptz := p_da::timestamp at time zone (select i.fuso_orario from public.impostazioni_salone i);
begin
  select x.id into primo
  from public.appuntamenti x
  where x.serie_id = p_serie.id and x.stato = 'prenotato' and lower(x.periodo) >= da and lower(x.periodo) > now()
  order by lower(x.periodo), x.id
  limit 1;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set stato = 'annullato', motivo_annullamento = 'serie'
  where x.serie_id = p_serie.id and x.stato = 'prenotato' and lower(x.periodo) >= da and lower(x.periodo) > now();
  get diagnostics annullati = row_count;
  perform private.finisci_operazione_salone();

  update public.serie_appuntamenti x
  set fino_al = least(x.fino_al, p_da - 1),
      fermata_il = case when p_da - 1 < x.dal then now() else x.fermata_il end
  where x.id = p_serie.id;
end;
$$;
revoke all on function private.chiudi_serie(public.serie_appuntamenti, date) from public, anon, authenticated;

create function public.cambia_serie(
  serie_id uuid,
  da_data date,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  fuori_orario_ok boolean default false
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.serie_appuntamenti;
  vecchi record;
  r record;
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if serie_id is null or da_data is null or inizio is null or not isfinite(da_data)
     or not isfinite(inizio) or (inizio at time zone fuso)::date < da_data then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  s := private.blocca_serie_esistente(cambia_serie.serie_id, da_data, cambia_serie.barbiere_id);
  select * into vecchi from private.chiudi_serie(s, da_data);
  select * into r from private.scrivi_serie(s.cliente_id, s.cliente_senza_app_id, cambia_serie.servizio_id,
         cambia_serie.barbiere_id, inizio, ogni_settimane, fino_al, coalesce(fuori_orario_ok, false), s.id);
  perform private.avvisa_serie('serie_cambiata', r.primo);
  return json_build_object('serie_id', r.serie, 'creati', r.creati, 'annullati', vecchi.annullati,
                           'saltate', r.saltate);
end;
$$;

comment on function public.cambia_serie(uuid, date, uuid, uuid, timestamptz, integer, date, boolean) is
  'Staff (0036): "Questo e i successivi". La serie finisce il giorno prima, ne nasce una nuova; un messaggio.';
revoke all on function public.cambia_serie(uuid, date, uuid, uuid, timestamptz, integer, date, boolean) from public, anon;
grant execute on function public.cambia_serie(uuid, date, uuid, uuid, timestamptz, integer, date, boolean) to authenticated;

create function public.ferma_serie(serie_id uuid, da_data date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.serie_appuntamenti;
  r record;
  da date := coalesce(da_data, (now() at time zone (select i.fuso_orario from public.impostazioni_salone i))::date);
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if serie_id is null or not isfinite(da) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  s := private.blocca_serie_esistente(ferma_serie.serie_id, da, null);
  select * into r from private.chiudi_serie(s, da);
  update public.serie_appuntamenti x set fermata_il = now() where x.id = s.id;
  perform private.avvisa_serie('serie_fermata', r.primo);
  return r.annullati;
end;
$$;

comment on function public.ferma_serie(uuid, date) is
  'Staff (0036): annulla gli appuntamenti futuri di un appuntamento fisso (dal giorno dato) con un messaggio.';
revoke all on function public.ferma_serie(uuid, date) from public, anon;
grant execute on function public.ferma_serie(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Lotto del postino

-- Come la 0034, più: colonna serie (cadenza e fine, solo per i messaggi della serie) e lo scarto
-- dei messaggi di una serie già cambiata o fermata. Cambia il tipo restituito: si ricrea.
drop function private.prendi_lotto(integer);
create function private.prendi_lotto(quanti integer default 100)
returns table (
  id bigint,
  presa uuid,
  tipo private.tipo_notifica,
  appuntamento_id uuid,
  inizio timestamptz,
  fine timestamptz,
  servizio text,
  barbiere text,
  fuso_orario text,
  tentativi smallint,
  dispositivi jsonb,
  email text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text,
  cliente text,
  serie jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  questa_presa uuid := gen_random_uuid();
  presi bigint[];
begin
  quanti := least(greatest(coalesce(quanti, 100), 1), 500);

  update private.coda_notifiche c
  set stato = case when c.tentativi + 1 < 4 then 'in_attesa'::private.stato_notifica
                   when c.push_fatta or c.email_fatta then 'inviata'
                   else 'fallita' end,
      tentativi = c.tentativi + 1,
      preso_il = null,
      presa = null,
      chiuso_il = case when c.tentativi + 1 >= 4 then now() end,
      errore = 'presa scaduta'
  where c.id in (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_invio' and x.preso_il < now() - interval '10 minutes'
    for update skip locked
  );

  with scelti as (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now()
    order by x.invia_dopo, x.id
    limit quanti
    for update skip locked
  ), aggiornati as (
    update private.coda_notifiche c
    set stato = 'in_invio', preso_il = now(), presa = questa_presa
    from scelti
    where c.id = scelti.id
    returning c.id
  )
  select coalesce(array_agg(aggiornati.id), '{}') into presi from aggiornati;

  if cardinality(presi) = 0 then
    return;
  end if;

  update private.coda_notifiche c
  set stato = 'annullata', preso_il = null, presa = null, chiuso_il = now(), errore = v.scarto
  from (
    select c2.id,
      case
        when p.id is null then 'destinatario assente'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id)
          then 'appuntamento cambiato'
        -- Conferme, spostamenti e modifiche del salone (0033) raccontano un orario: se l'appuntamento è stato annullato,
        -- spostato o è passato a un altro cliente, il messaggio giusto è un altro (già in coda).
        when c2.tipo in ('confermata', 'spostata', 'modificata_dal_salone')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id
                  -- Un cambio del solo servizio lascia uguale l'orario: lo dice il messaggio più
                  -- nuovo dello stesso appuntamento, che legge già il servizio di adesso (0033).
                  or exists (select 1 from private.coda_notifiche n
                             where n.appuntamento_id = c2.appuntamento_id
                               and n.destinatario_id = c2.destinatario_id
                               and n.tipo in ('confermata', 'spostata', 'modificata_dal_salone')
                               and n.id > c2.id))
          then 'appuntamento cambiato'
        -- Notifiche ai barbieri (0034): "nuova" e "spostata" raccontano un orario; se nel frattempo
        -- lo staff ha annullato o spostato l'appuntamento (e le azioni dello staff non avvisano),
        -- o il cliente ha eliminato l'account, il messaggio è falso. Solo l'inizio: un cambio di
        -- servizio del salone non lo invalida. La disdetta racconta l'appuntamento vecchio e parte.
        when c2.tipo in ('staff_nuova', 'staff_spostata')
             and (a.stato is distinct from 'prenotato' or lower(a.periodo) is distinct from lower(c2.periodo_previsto))
          then 'appuntamento cambiato'
        -- Notifiche ai barbieri (0034): preferenza spenta, o l'account non è più collegato a quella
        -- scheda con un ruolo (accesso tolto, scheda passata a un altro).
        when c2.tipo = 'staff_nuova' and not p.avvisi_staff_prenotazioni then 'avviso spento'
        when c2.tipo in ('staff_spostata', 'staff_disdetta') and not p.avvisi_staff_modifiche then 'avviso spento'
        when c2.tipo in ('staff_nuova', 'staff_spostata', 'staff_disdetta')
             and not exists (select 1 from private.account_barbieri ab
                             join public.ruoli_utente r on r.utente_id = ab.utente_id
                             where ab.utente_id = c2.destinatario_id and ab.barbiere_id = a.barbiere_id)
          then 'non più dello staff'
        -- Appuntamenti fissi (0036): un messaggio di serie creata o cambiata è superato se la serie
        -- nel frattempo è stata fermata o cambiata dalla prima data (parte il messaggio più nuovo).
        -- Scartato solo se alla serie non resta niente da fare: se il cambio o lo stop partono da
        -- una data futura, le date di prima ci sono e il cliente deve saperlo.
        when c2.tipo in ('serie_creata', 'serie_cambiata')
             and not exists (select 1 from public.appuntamenti x
                             where x.serie_id = a.serie_id and x.stato = 'prenotato' and lower(x.periodo) > now())
          then 'serie cambiata'
        when c2.tipo = 'promemoria_giorno_prima' and not p.promemoria_giorno_prima then 'promemoria spento'
        when c2.tipo = 'promemoria_ora_prima' and not p.promemoria_ora_prima then 'promemoria spento'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (now() > c2.previsto_il + interval '30 minutes' or now() >= lower(c2.periodo_previsto))
          then 'promemoria in ritardo'
        -- Un postino rimasto fermo per ore non manda "confermata" per un appuntamento già iniziato.
        when not c2.push_fatta and not c2.email_fatta and now() >= lower(c2.periodo_previsto)
          then 'appuntamento passato'
        when not c2.push_fatta and not c2.email_fatta
             and not exists (select 1 from public.dispositivi_notifiche d where d.utente_id = c2.destinatario_id)
             and (c2.canale = 'push' or nullif(u.email, '') is null)
          then 'nessun modo di recapito'
      end as scarto
    from private.coda_notifiche c2
    left join public.profili p on p.id = c2.destinatario_id
    left join public.appuntamenti a on a.id = c2.appuntamento_id
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi)
  ) v
  where c.id = v.id and v.scarto is not null;

  -- Un canale già fatto e l'altro non più possibile (telefoni tolti, email assente): la riga è
  -- arrivata per la parte che poteva, si chiude come inviata con l'errore che aveva.
  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now()
  from (
    select c2.id from private.coda_notifiche c2
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi) and c2.stato = 'in_invio' and c2.presa = questa_presa
      and (c2.push_fatta or c2.email_fatta)
      and (c2.push_fatta or not exists (select 1 from public.dispositivi_notifiche d
                                        where d.utente_id = c2.destinatario_id))
      and (c2.email_fatta or nullif(u.email, '') is null)
  ) v
  where c.id = v.id;

  return query
  select c.id, c.presa, c.tipo, c.appuntamento_id, lower(c.periodo_previsto), upper(c.periodo_previsto),
         s.nome, b.nome, imp.fuso_orario, c.tentativi,
         case when c.push_fatta then '[]'::jsonb else coalesce(d.lista, '[]'::jsonb) end,
         case when c.email_fatta then null
              when c.canale = 'push_e_email' or (c.canale = 'push_o_email' and d.lista is null)
              then nullif(u.email, '') end,
         imp.indirizzo, imp.citta, imp.telefono,
         -- Il nome breve del cliente solo nelle notifiche ai barbieri ("Marco R."), mai negli altri.
         case when c.tipo in ('staff_nuova', 'staff_spostata', 'staff_disdetta') then
           coalesce(nullif(concat_ws(' ', btrim(pc.nome), upper(left(nullif(btrim(pc.cognome), ''), 1)) || '.'), ''),
                    'Un cliente') end,
         -- Cadenza e fine dell'appuntamento fisso, solo nei messaggi della serie (0036).
         case when c.tipo in ('serie_creata', 'serie_cambiata', 'serie_fermata') then
           (select jsonb_build_object('ogni_settimane', sa.ogni_settimane, 'fino_al', sa.fino_al)
            from public.serie_appuntamenti sa where sa.id = a.serie_id) end
  from private.coda_notifiche c
  join public.appuntamenti a on a.id = c.appuntamento_id
  join public.servizi s on s.id = a.servizio_id
  join public.barbieri b on b.id = a.barbiere_id
  cross join public.impostazioni_salone imp
  left join auth.users u on u.id = c.destinatario_id
  left join public.profili pc on pc.id = a.cliente_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('dispositivo_id', dn.id, 'token', dn.token) order by dn.ultimo_uso desc, dn.id) as lista
    from public.dispositivi_notifiche dn
    where dn.utente_id = c.destinatario_id
  ) d on true
  where c.id = any (presi) and c.stato = 'in_invio' and c.presa = questa_presa
  order by c.invia_dopo, c.id;
end;
$$;
revoke all on function private.prendi_lotto(integer) from public, anon, authenticated;
grant execute on function private.prendi_lotto(integer) to postino;


-- ---------------------------------------------------------------------------------------------
-- Agenda e dettaglio: l'appuntamento fisso

-- Come la 0031: serie_id dell'appuntamento al posto di null.
create or replace function public.agenda_salone(dal date, giorni integer default 1, barbieri uuid[] default null)
returns json
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  fuso text;
  oggi date;
  da timestamptz;
  fino timestamptz;
  scelti uuid[];
  liberi json[] := '{}';
  r record;
  risultato json;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  -- Dieci anni avanti e indietro bastano a ogni uso vero; un anno assurdo non costa niente al
  -- database e riceve un errore chiaro.
  if dal is null or giorni is null or giorni not between 1 and 7
     or dal not between oggi - 3660 and oggi + 3660
     or coalesce(cardinality(barbieri), 0) > 50 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  -- Giorni locali del salone: nei giorni del cambio dell'ora la finestra dura 23 o 25 ore.
  da := dal::timestamp at time zone fuso;
  fino := (dal + giorni)::timestamp at time zone fuso;

  select coalesce(array_agg(b.id order by b.ordine, b.id), '{}') into scelti
  from public.barbieri b
  where case
    when barbieri is null or cardinality(barbieri) = 0 then
      b.attivo or exists (
        select 1 from public.appuntamenti x
        where x.barbiere_id = b.id and x.stato <> 'annullato' and x.periodo && tstzrange(da, fino))
    else b.id = any (barbieri)
  end;

  -- Il primo posto libero di oggi, dal momento attuale, con le regole del salone (niente
  -- preavviso), per il servizio attivo più breve di ogni barbiere. Una chiamata per servizio, non
  -- per barbiere (di solito una sola: il servizio più breve lo fanno tutti), perché ogni chiamata
  -- di private.orari_liberi_periodo costa soprattutto la pianificazione (regola 16).
  if oggi >= dal and oggi < dal + giorni then
    for r in
      select m.servizio, array_agg(m.barbiere) as chi
      from (
        select b.id as barbiere, (
          select s.id from public.servizi s
          join public.barbieri_servizi bs on bs.servizio_id = s.id and bs.barbiere_id = b.id
          where s.attivo
          order by s.durata_minuti, s.ordine, s.id
          limit 1) as servizio
        from public.barbieri b
        where b.id = any (scelti) and b.attivo
      ) m
      where m.servizio is not null
      group by m.servizio
    loop
      liberi := liberi || array(
        select json_build_object('barbiere_id', x.barbiere_id, 'inizio', min(x.inizio))
        from private.orari_liberi_periodo(
               r.servizio, null, oggi, oggi, null, null,
               (select coalesce(array_agg(b.id), '{}') from public.barbieri b where b.id <> all (r.chi)),
               true) x
        group by x.barbiere_id);
    end loop;
  end if;

  -- json e non jsonb, e le espressioni scritte qui invece che in funzioni di aiuto: con una
  -- settimana piena (500 appuntamenti) il JSON binario e le chiamate per riga costavano più di
  -- tutta la lettura (regola 16).
  with fasce as materialized (
    -- Anche il giorno prima: un appuntamento iniziato prima della mezzanotte si giudica sull'orario
    -- del giorno in cui comincia.
    select f.* from private.fasce_effettive(scelti, dal - 1, dal + giorni - 1) f
  ),
  app as (
    select a.id, a.barbiere_id, lower(a.periodo) as inizio, upper(a.periodo) as fine, a.stato,
           a.servizio_id, s.nome as servizio,
           -- Nome e iniziale del cognome ("Luca B."), o solo il nome. Le schede senza app spostate
           -- dalla 0030 hanno nome e cognome insieme in nome: prima parola e iniziale dell'ultima
           -- ("Franco Pace" -> "Franco P."), mai il cognome intero nell'agenda.
           case when a.cliente_id is not null then
                  nullif(concat_ws(' ', nullif(btrim(p.nome), ''),
                    case when nullif(btrim(p.cognome), '') is not null
                         then upper(left(btrim(p.cognome), 1)) || '.' end), '')
                when k.cognome is not null then k.nome || ' ' || upper(left(k.cognome, 1)) || '.'
                when k.id is not null then
                  (select concat_ws(' ', m[1], upper(m[2]) || '.')
                   from regexp_match(k.nome, '^(\S+)(?:.*\s(\S))?') m)
                end as cliente,
           case when a.cliente_id is not null then 'app'
                when a.cliente_senza_app_id is not null then 'senza_app'
                else 'anonimo' end as tipo_cliente,
           a.serie_id as serie_id,
           -- Fuori orario: non sta tutto dentro una fascia del giorno locale in cui comincia (le
           -- fasce non si sovrappongono, quindi al più una corrisponde).
           f.barbiere_id is null as fuori_orario
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    left join public.profili p on p.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
    left join fasce f
      on f.barbiere_id = a.barbiere_id
     and f.giorno = (lower(a.periodo) at time zone fuso)::date
     and f.inizio <= (lower(a.periodo) at time zone fuso)::time
     and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
    where a.barbiere_id = any (scelti)
      and a.stato <> 'annullato'
      and a.periodo && tstzrange(da, fino, '[)')
  )
  select json_build_object(
    'dal', dal,
    'giorni', giorni,
    'fuso_orario', fuso,
    'barbieri', coalesce((
      select json_agg(json_build_object(
          'id', b.id, 'nome', b.nome, 'foto_percorso', b.foto_percorso, 'ordine', b.ordine,
          'attivo', b.attivo) order by b.ordine, b.id)
      from public.barbieri b where b.id = any (scelti)), '[]'::json),
    'appuntamenti', coalesce((select json_agg(a order by a.inizio, a.barbiere_id) from app a), '[]'::json),
    'fasce', coalesce((
      select json_agg(json_build_object(
          'barbiere_id', f.barbiere_id, 'giorno', f.giorno, 'inizio', f.inizio, 'fine', f.fine)
        order by f.giorno, f.barbiere_id, f.inizio)
      from fasce f where f.giorno >= dal), '[]'::json),
    'chiusure', coalesce((
      select json_agg(json_build_object(
          'id', c.id, 'barbiere_id', c.barbiere_id,
          'inizio', lower(c.periodo), 'fine', upper(c.periodo))
        order by lower(c.periodo), c.id)
      from public.chiusure c
      where (c.barbiere_id is null or c.barbiere_id = any (scelti))
        and c.periodo && tstzrange(da, fino, '[)')), '[]'::json),
    'liberi', to_json(liberi)
  )
  into risultato;

  return risultato;
end;
$$;


-- Come la 0038: serie_id e la serie.
create or replace function public.appuntamento_salone(appuntamento_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  risultato jsonb;
  -- Il telefono del cliente: al proprietario sempre, al barbiere solo per gli appuntamenti futuri
  -- o finiti da al più 30 giorni (chiamare chi è in ritardo, chi non è venuto, chi va spostato).
  -- Per quelli più vecchi al barbiere non serve, e l'agenda di dieci anni non diventa una rubrica.
  proprietario boolean := coalesce((select private.e_proprietario()), false);
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;

  select jsonb_build_object(
    'id', a.id,
    'barbiere_id', a.barbiere_id,
    'barbiere', b.nome,
    'servizio_id', a.servizio_id,
    'servizio', s.nome,
    'prezzo_centesimi', a.prezzo_centesimi,
    'inizio', lower(a.periodo),
    'fine', upper(a.periodo),
    'stato', a.stato,
    'motivo_annullamento', a.motivo_annullamento,
    'annullato_il', a.annullato_il,
    'creato_il', a.creato_il,
    'aggiornato_il', a.aggiornato_il,
    'serie_id', a.serie_id,
    -- L'appuntamento fisso (0036): cadenza, fine e quanti ne restano, per "Finisce il …: rinnova".
    'serie', (
      select jsonb_build_object(
        'id', sa.id, 'giorno_settimana', sa.giorno_settimana, 'ora', to_char(sa.ora, 'HH24:MI'),
        'ogni_settimane', sa.ogni_settimane, 'dal', sa.dal, 'fino_al', sa.fino_al,
        'fermata_il', sa.fermata_il,
        'sostituita_da', (select n.id from public.serie_appuntamenti n where n.sostituisce_id = sa.id),
        'prossimi', (select count(*) from public.appuntamenti x
                     where x.serie_id = sa.id and x.stato = 'prenotato' and lower(x.periodo) > now()),
        'ultimo', (select max(lower(x.periodo)) from public.appuntamenti x
                   where x.serie_id = sa.id and x.stato = 'prenotato'))
      from public.serie_appuntamenti sa where sa.id = a.serie_id),
    'fuori_orario', not exists (
      select 1
      from private.fasce_effettive(array[a.barbiere_id],
             (lower(a.periodo) at time zone fuso)::date,
             (lower(a.periodo) at time zone fuso)::date) f
      where f.inizio <= (lower(a.periodo) at time zone fuso)::time
        and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine),
    'fuori_orario_ok', a.fuori_orario_ok,
    'cliente', case
      when a.cliente_id is not null then jsonb_build_object(
        'tipo', 'app',
        'id', p.id,
        'nome', p.nome,
        'cognome', p.cognome,
        'telefono', case when proprietario or upper(a.periodo) > now() - interval '30 days' then p.telefono end,
        'cliente_dal', p.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_id = a.cliente_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_id = a.cliente_id and x.stato = 'mancato'))
      when a.cliente_senza_app_id is not null then jsonb_build_object(
        'tipo', 'senza_app',
        'id', k.id,
        'nome', k.nome,
        'cognome', k.cognome,
        'telefono', case when proprietario or upper(a.periodo) > now() - interval '30 days' then k.telefono end,
        'cliente_dal', k.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'mancato'))
      else jsonb_build_object('tipo', 'anonimo')
    end,
    'storico', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'autore', h.autore,
          -- Nome e iniziale di chi dello staff l'ha fatto; null se l'account non c'è più.
          'chi', case when h.autore = 'staff' then (
            select btrim(coalesce(pr.nome, '') || ' ' || coalesce(left(pr.cognome, 1) || '.', ''))
            from public.profili pr where pr.id = h.utente_id) end,
          'prima', case when h.prima is not null then h.prima || jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.prima ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.prima ->> 'servizio_id')::uuid)) end,
          'dopo', h.dopo || jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.dopo ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.dopo ->> 'servizio_id')::uuid)))
        order by h.creato_il, h.id)
      from private.storico_appuntamenti h
      where h.appuntamento_id = a.id), '[]'::jsonb)
  )
  into risultato
  from public.appuntamenti a
  join public.barbieri b on b.id = a.barbiere_id
  join public.servizi s on s.id = a.servizio_id
  left join public.profili p on p.id = a.cliente_id
  left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
  where a.id = appuntamento_salone.appuntamento_id;

  if risultato is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  return risultato;
end;
$$;


-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati

-- Come la 0034, più la chiave appuntamenti_fissi (versione 3: chiave nuova, niente di tolto).
create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
-- Volatile (il predefinito): imposta il fuso orario per la durata della chiamata.
-- security definer: deve leggere auth.users, le identità, le sessioni e i nomi di barbieri e
-- servizi disattivati, che la RLS nasconde al cliente. Ogni lettura è filtrata su auth.uid().
security definer
set search_path = ''
-- Le date escono nel fuso del salone (impostato più sotto); questo valore e quello impostato
-- dentro valgono solo per la durata della funzione.
set "TimeZone" = 'UTC'
as $$
declare
  utente uuid := (select auth.uid());
  fuso text;
  risultato jsonb;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  select fuso_orario into fuso from public.impostazioni_salone;
  perform pg_catalog.set_config('TimeZone', coalesce(fuso, 'UTC'), true);

  -- Una sola istruzione: tutte le parti vedono lo stesso istante del database, anche se in
  -- parallelo l'account si sta eliminando.
  select jsonb_build_object(
    'versione', 3,
    'generato_il', now(),
    'fuso_orario', coalesce(fuso, 'UTC'),
    'account', jsonb_build_object(
      'email', u.email,
      'email_confermata_il', u.email_confirmed_at,
      'telefono', u.phone,
      -- Cambi di email o telefono chiesti e non ancora confermati.
      'nuova_email_da_confermare', nullif(u.email_change, ''),
      'nuovo_telefono_da_confermare', nullif(u.phone_change, ''),
      'creato_il', u.created_at,
      'ultimo_accesso_il', u.last_sign_in_at,
      -- Quello che l'app ha mandato alla registrazione (nome, cognome, data di nascita,
      -- consenso) o che ha dato Google o Apple (nome, foto del profilo).
      'dati_di_registrazione', coalesce(u.raw_user_meta_data, '{}'::jsonb)
    ),
    'modi_di_accesso', coalesce((
      select jsonb_agg(jsonb_build_object(
          'modo', i.provider,
          'email', i.email,
          'collegato_il', i.created_at,
          'ultimo_accesso_il', i.last_sign_in_at,
          'dati_del_fornitore', coalesce(i.identity_data, '{}'::jsonb)
        ) order by i.created_at)
      from auth.identities i
      where i.user_id = u.id
    ), '[]'::jsonb),
    'sessioni_aperte', coalesce((
      select jsonb_agg(jsonb_build_object(
          'aperta_il', s.created_at,
          'ultimo_uso_il', coalesce(s.refreshed_at at time zone 'UTC', s.updated_at),
          'dispositivo', s.user_agent,
          'indirizzo_ip', host(s.ip)
        ) order by s.created_at)
      from auth.sessions s
      where s.user_id = u.id
    ), '[]'::jsonb),
    'registro_accessi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'il', a.created_at,
          'azione', a.payload ->> 'action',
          'indirizzo_ip', nullif(a.ip_address, '')
        ) order by a.created_at)
      from auth.audit_log_entries a
      where a.payload ->> 'actor_id' = u.id::text
    ), '[]'::jsonb),
    'profilo', (
      select jsonb_build_object(
        'nome', p.nome,
        'cognome', p.cognome,
        'data_nascita', p.data_nascita,
        'telefono', p.telefono,
        'consenso_promozioni', p.consenso_promozioni,
        'consenso_promozioni_il', p.consenso_promozioni_il,
        'promemoria_giorno_prima', p.promemoria_giorno_prima,
        'promemoria_ora_prima', p.promemoria_ora_prima,
        'avvisi_staff_prenotazioni', p.avvisi_staff_prenotazioni,
        'avvisi_staff_modifiche', p.avvisi_staff_modifiche,
        'creato_il', p.creato_il,
        'aggiornato_il', p.aggiornato_il
      )
      from public.profili p
      where p.id = u.id
    ),
    -- I telefoni registrati per le notifiche, senza il token: alla persona non serve ed è una
    -- credenziale per mandarle notifiche.
    'dispositivi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'piattaforma', d.piattaforma,
          'registrato_il', d.creato_il,
          'ultimo_uso', d.ultimo_uso
        ) order by d.creato_il, d.id)
      from public.dispositivi_notifiche d
      where d.utente_id = u.id
    ), '[]'::jsonb),
    -- Tutti i messaggi conservati (i chiusi si cancellano dopo 30 giorni, T2-08), anche i
    -- promemoria in attesa: tipo, canale, stato e quando. Niente testo dell'errore, che riguarda
    -- il servizio e non la persona.
    'messaggi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tipo', q.tipo,
          'canale', q.canale,
          'stato', q.stato,
          'previsto_il', q.previsto_il,
          'chiuso_il', q.chiuso_il,
          'creato_il', q.creato_il
        ) order by q.creato_il, q.id)
      from private.coda_notifiche q
      where q.destinatario_id = u.id
    ), '[]'::jsonb),
    -- L'avviso di inattività, se c'è (0029): da quando l'account si elimina e se l'email è
    -- partita. Niente testo dell'errore, che riguarda il servizio e non la persona.
    'avviso_inattivita', (
      select jsonb_build_object(
        'ultima_attivita_il', v.attivita_il,
        'eliminazione_dal', v.cancellazione_dal,
        'stato', v.stato,
        'creato_il', v.creato_il,
        'chiuso_il', v.chiuso_il
      )
      from private.avvisi_inattivita v
      where v.utente_id = u.id
    ),
    'ruoli_nel_salone', coalesce((
      select jsonb_agg(r.ruolo order by r.ruolo)
      from public.ruoli_utente r
      where r.utente_id = u.id
    ), '[]'::jsonb),
    -- Per chi è collegato a una scheda (un barbiere, o il proprietario che è anche barbiere): la
    -- scheda (nome, specialità, foto) e quando è stata collegata.
    'scheda_barbiere', (
      select jsonb_build_object(
        'nome', b.nome,
        'specialita', b.specialita,
        'foto_percorso', b.foto_percorso,
        'attivo', b.attivo,
        'collegata_il', ab.collegato_il
      )
      from private.account_barbieri ab
      join public.barbieri b on b.id = ab.barbiere_id
      where ab.utente_id = u.id
    ),
    -- Le modifiche agli appuntamenti fatte da questo account come staff (registro della 0032;
    -- art. 15: chi lavora nel salone ritrova le proprie azioni). Gli appuntamenti si indicano
    -- con giorno, barbiere e servizio, senza dati del cliente.
    'registro_modifiche', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'appuntamento_id', h.appuntamento_id,
          -- Come il resto del file: date nel fuso del salone, nomi di barbiere e servizio.
          'prima', case when h.prima is not null then jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.prima ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.prima ->> 'servizio_id')::uuid),
            'inizio', to_jsonb((h.prima ->> 'inizio')::timestamptz),
            'stato', h.prima -> 'stato',
            'motivo', h.prima -> 'motivo') end,
          'dopo', jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.dopo ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.dopo ->> 'servizio_id')::uuid),
            'inizio', to_jsonb((h.dopo ->> 'inizio')::timestamptz),
            'stato', h.dopo -> 'stato',
            'motivo', h.dopo -> 'motivo'))
        order by h.creato_il, h.id)
      from private.storico_appuntamenti h
      where h.utente_id = u.id), '[]'::jsonb),
    -- Il registro degli accessi dello staff (0037, T3-13), solo le righe che riguardano questo
    -- account: l'accesso dato o tolto a lui e quelli dati o tolti da lui. Niente id di altre
    -- persone: per le azioni fatte da lui basta sapere cosa e quando, come nel registro sopra.
    'registro_accessi_staff', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', g.il,
          'azione', g.azione,
          'riguarda_me', g.utente_id is not distinct from u.id,
          'fatto_da_me', g.fatto_da is not distinct from u.id,
          'prima', case when g.prima is not null then jsonb_build_object(
            'proprietario', g.prima -> 'proprietario',
            'barbiere', (select x.nome from public.barbieri x where x.id = (g.prima ->> 'barbiere_id')::uuid)) end,
          'dopo', case when g.dopo is not null then jsonb_build_object(
            'proprietario', g.dopo -> 'proprietario',
            'barbiere', (select x.nome from public.barbieri x where x.id = (g.dopo ->> 'barbiere_id')::uuid)) end)
        order by g.il, g.id)
      from private.storico_staff g
      where g.utente_id = u.id or g.fatto_da = u.id), '[]'::jsonb),
    -- Gli appuntamenti in cui la persona è il cliente, con i nomi di barbiere e servizio anche
    -- se disattivati. Nome e telefono scritti dal salone sono dati sulla persona.
    'appuntamenti', coalesce((
      select jsonb_agg(jsonb_build_object(
          'servizio', s.nome,
          'barbiere', b.nome,
          'inizio', lower(ap.periodo),
          'fine', upper(ap.periodo),
          'stato', ap.stato,
          'prezzo_centesimi', ap.prezzo_centesimi,
          'annullato_il', ap.annullato_il,
          'motivo_annullamento', ap.motivo_annullamento,
          'nome_scritto_dal_salone', ap.nome_cliente,
          'telefono_scritto_dal_salone', ap.telefono_cliente,
          'creato_il', ap.creato_il,
          'aggiornato_il', ap.aggiornato_il
        ) order by lower(ap.periodo))
      from public.appuntamenti ap
      join public.servizi s on s.id = ap.servizio_id
      join public.barbieri b on b.id = ap.barbiere_id
      where ap.cliente_id = u.id
    ), '[]'::jsonb),
    -- Gli appuntamenti fissi del cliente (0036, T3-07): cadenza, ora, barbiere, servizio, fino a.
    'appuntamenti_fissi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'servizio', s.nome,
          'barbiere', b.nome,
          'giorno_settimana', sa.giorno_settimana,
          'ora', to_char(sa.ora, 'HH24:MI'),
          'ogni_settimane', sa.ogni_settimane,
          'dal', sa.dal,
          'fino_al', sa.fino_al,
          'fermata_il', sa.fermata_il,
          'creata_il', sa.creata_il
        ) order by sa.dal, sa.creata_il)
      from public.serie_appuntamenti sa
      join public.servizi s on s.id = sa.servizio_id
      join public.barbieri b on b.id = sa.barbiere_id
      where sa.cliente_id = u.id
    ), '[]'::jsonb)
  )
  into risultato
  from auth.users u
  where u.id = utente;

  -- Token valido ma account che non c'è più (eliminato nel frattempo).
  if risultato is null then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;

  return risultato;
end;
$$;


-- ---------------------------------------------------------------------------------------------
-- Pulizia

-- Le serie finite da più di 24 mesi (come lo storico degli appuntamenti) e quelle rimaste senza
-- cliente (account o scheda eliminati): gli appuntamenti restano, senza collegamento. Al massimo
-- 1000 per notte.
create function private.pulisci_serie()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolte integer;
begin
  delete from public.serie_appuntamenti s
  where s.id in (
    select x.id from public.serie_appuntamenti x
    where x.fino_al < (now() - interval '24 months')::date
       or (x.cliente_id is null and x.cliente_senza_app_id is null)
    order by x.fino_al
    limit 1000
  );
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;
revoke all on function private.pulisci_serie() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Prenotazione del cliente

-- Come la 0032, con una sola differenza: la regola "un solo appuntamento futuro per servizio" non
-- conta le date di un appuntamento fisso, altrimenti il cliente non potrebbe spostarne nessuna
-- dall'app (revisione della PR 6).
create or replace function private.prepara_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  utente uuid := (select auth.uid());
  inizio timestamptz := lower(new.periodo);
  codice text;
  server boolean;
  staff boolean;
  salone boolean;
begin
  select * into s from public.servizi where id = new.servizio_id;

  if not exists (select 1 from public.impostazioni_salone) then
    raise exception 'Impostazioni del salone mancanti' using errcode = 'P0001';
  end if;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio inesistente');
  end if;

  new.creato_da := utente;
  new.creato_il := now();
  new.aggiornato_il := now();
  new.annullato_il := null;
  -- Il salone può inserire un appuntamento già annullato (per lo storico): motivo "salone".
  new.motivo_annullamento := case when new.stato = 'annullato' then 'salone'::public.motivo_annullamento end;
  if new.prezzo_centesimi is null then
    new.prezzo_centesimi := s.prezzo_centesimi;
  end if;
  if upper(new.periodo) is null and inizio is not null then
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');
  end if;

  server := coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated';
  staff := not server and (select private.operazione_salone()) and (select private.e_staff());
  salone := server or staff or (select private.e_proprietario());
  if not salone then
    if utente is null then
      raise exception 'Accesso richiesto' using errcode = '42501';
    end if;
    -- Una scheda senza app, o un'operazione del salone, sono solo dello staff: chi non lo è più
    -- (account eliminato o collegamento tolto a metà operazione) riceve un errore chiaro, invece
    -- del vincolo un_cliente_solo o di un appuntamento intestato a sé al posto del cliente.
    if new.cliente_senza_app_id is not null or (select private.operazione_salone()) then
      raise exception 'Solo il salone' using errcode = '42501';
    end if;
    new.cliente_id := utente;
  end if;

  -- Lock prima di scrivere (prova di robustezza della tappa 2): profilo e cliente li ha già presi
  -- chi chiama (funzioni del salone, sposta_appuntamento), i lock sono rientranti. Ordine: cliente,
  -- poi barbiere.
  if new.cliente_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('barbiere:' || new.barbiere_id::text, 0));

  if server then
    return new;
  end if;

  -- Le chiusure valgono per ogni utente dell'API, proprietario compreso (B2). Per il cliente le
  -- controlla orario_prenotabile più sotto, con il suo messaggio.
  if salone and new.stato = 'prenotato' and private.in_chiusura(new.barbiere_id, new.periodo) then
    perform private.rifiuta_orario_salone('chiuso', new.barbiere_id);
  end if;

  if staff then
    -- Lo staff dentro una funzione: niente preavviso, giorni prenotabili, "un solo appuntamento
    -- per servizio" né limite contro gli abusi; le fasce sì, salvo conferma.
    -- fuori_orario_ok resta scritto solo se l'orario è davvero fuori dalla fascia: così "Tieni"
    -- (0037) non trova confermato un appuntamento che diventa fuori orario dopo.
    codice := private.orario_salone(new.barbiere_id, new.servizio_id, new.periodo, false, true);
    if codice is null then
      new.fuori_orario_ok := false;
    elsif not (codice = 'fuori_orario' and new.fuori_orario_ok) then
      perform private.rifiuta_orario_salone(codice, new.barbiere_id);
    end if;
    return new;
  end if;

  if salone then
    -- Il proprietario sulle policy dirette (Studio dell'app, interventi a mano): come prima.
    return new;
  end if;

  -- Da qui: prenotazione del cliente dall'app (anche di un barbiere per sé).
  if inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  new.nome_cliente := null;
  new.telefono_cliente := null;
  new.stato := 'prenotato';
  new.motivo_annullamento := null;
  new.fuori_orario_ok := false;
  new.prezzo_centesimi := s.prezzo_centesimi;
  new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');

  -- Limite contro gli abusi (T2-06), contato sotto il lock del cliente preso sopra.
  if private.modifiche_recenti(new.cliente_id)
     >= (select max_modifiche_giornaliere from public.impostazioni_salone) then
    perform private.rifiuta('troppe_modifiche',
      'Hai fatto troppe modifiche nelle ultime 24 ore: chiama o scrivi al salone');
  end if;

  codice := private.orario_prenotabile(new.barbiere_id, new.servizio_id, inizio);
  if codice is not null then
    perform private.rifiuta(codice, case codice
      when 'servizio_non_disponibile' then 'Questo barbiere non fa questo servizio'
      when 'nel_passato' then 'L''orario è già passato'
      when 'troppo_presto' then 'Questo orario è troppo vicino: scegline uno più avanti'
      when 'troppo_avanti' then 'Non si può ancora prenotare così avanti'
      when 'fuori_orario' then 'Il barbiere non lavora in questo orario'
      when 'chiuso' then 'Il salone o il barbiere è chiuso in questo orario'
      else 'Orario non previsto'
    end);
  end if;

  -- Un solo appuntamento futuro per servizio (proposta dei requisiti): evita i doppioni.
  -- È una regola sul cliente, non sull'orario: orari_liberi non la applica (R-02).
  -- Il lock del cliente, preso sopra, serializza le prenotazioni dello stesso cliente.
  if exists (
    select 1
    from public.appuntamenti a
    where a.cliente_id = new.cliente_id
      and a.servizio_id = new.servizio_id
      and a.stato = 'prenotato'
      and upper(a.periodo) > now()
      -- Le date di un appuntamento fisso (0036) non contano: il cliente deve poterne spostare una
      -- dall'app (sposta_appuntamento inserisce il nuovo come una prenotazione sua).
      and a.serie_id is null
  ) then
    perform private.rifiuta('gia_prenotato', 'Hai già un appuntamento per questo servizio');
  end if;

  return new;
end;
$$;
