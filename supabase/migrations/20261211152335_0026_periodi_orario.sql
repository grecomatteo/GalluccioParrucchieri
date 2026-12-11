-- 0026 · Periodi di orario
-- Fino alla 0025 ogni barbiere (e il salone) aveva una sola settimana tipo, sempre valida: le
-- chiusure potevano togliere ore ma non aggiungerne, quindi "Luigi a dicembre senza pausa" o un
-- orario estivo non si potevano scrivere. Un periodo di orario è una settimana tipo con date di
-- inizio e fine, per un barbiere o per il salone (barbiere vuoto, solo per l'orario mostrato in
-- Home, come le fasce del salone di oggi).
--
-- Regole (decise nel thread "Personalizzare orari e pause per periodo", 11/12/2026):
-- - le fasce senza periodo sono l'orario base, valido sempre;
-- - in un giorno coperto da uno o più periodi del barbiere vale solo il periodo più corto (un
--   giorno singolo batte il mese, il mese batte la stagione); a parità di durata il più recente;
--   il periodo sostituisce tutta la giornata: un giorno del periodo senza fasce è un giorno di riposo;
-- - le chiusure si applicano sopra, come prima;
-- - gli appuntamenti già presi non cambiano quando cambia l'orario (scelta di Matteo, 11/12):
--   public.appuntamenti_fuori_orario li elenca per il gestionale.
--
-- Una sola regola per le fasce: private.fasce_effettive. La usano il trigger delle prenotazioni
-- (attraverso private.orario_prenotabile), il calcolo degli orari liberi, l'orario della Home e
-- l'elenco degli appuntamenti fuori orario. L'equivalenza della prova di robustezza ora genera
-- anche periodi casuali sovrapposti.

create table public.periodi_orario (
  id uuid primary key default gen_random_uuid(),
  barbiere_id uuid references public.barbieri (id) on delete cascade,
  nome text not null default '' check (char_length(nome) <= 60),
  -- Giorni locali del salone, fine esclusa (daterange è sempre '[)': '[2026-12-01,2027-01-01)').
  -- Al massimo un anno: un orario che vale per sempre è l'orario base. Date finite e tra il 2000 e
  -- il 2100 (niente infinity né anni assurdi); il case fa i controlli prima della sottrazione, che
  -- con una data infinita darebbe un errore interno (22008) invece del 23514.
  validita daterange not null check (
    case
      when isempty(validita) or lower(validita) is null or upper(validita) is null then false
      when not isfinite(lower(validita)) or not isfinite(upper(validita)) then false
      when lower(validita) < date '2000-01-01' or upper(validita) > date '2101-01-01' then false
      else upper(validita) - lower(validita) <= 366
    end
  ),
  creato_il timestamptz not null default now()
);

comment on table public.periodi_orario is
  'Settimane tipo valide solo tra due date, per un barbiere o per il salone. Vince il periodo più corto.';
comment on column public.periodi_orario.barbiere_id is 'Vuoto = orario del salone mostrato in Home.';
comment on column public.periodi_orario.validita is
  'Giorni locali del salone in cui vale, fine esclusa. Al massimo 366 giorni.';

create index periodi_orario_barbiere_idx on public.periodi_orario (barbiere_id);
create index periodi_orario_validita_idx on public.periodi_orario using gist (validita);

-- Il barbiere di un periodo non cambia: le sue fasce lo copiano (vedi sotto).
create function private.controlla_periodo_orario()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.barbiere_id is distinct from old.barbiere_id then
    raise exception 'Il barbiere di un periodo non si cambia: creane uno nuovo'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger controlla_periodo_orario
before update on public.periodi_orario
for each row execute function private.controlla_periodo_orario();

-- Le fasce di un periodo. Vuoto = orario base.
alter table public.orari_settimanali
  add column periodo_id uuid references public.periodi_orario (id) on delete cascade;

comment on column public.orari_settimanali.periodo_id is
  'Periodo di orario a cui appartiene la fascia; vuoto = orario base, valido sempre.';

create index orari_settimanali_periodo_idx on public.orari_settimanali (periodo_id);

-- Le fasce non si sovrappongono dentro la stessa settimana tipo (base o periodo).
alter table public.orari_settimanali drop constraint orari_senza_sovrapposizioni;
alter table public.orari_settimanali
  add constraint orari_senza_sovrapposizioni exclude using gist (
    (coalesce(barbiere_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    (coalesce(periodo_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    giorno_settimana with =,
    int4range(
      (extract(epoch from inizio))::integer,
      (extract(epoch from fine))::integer
    ) with &&
  );

-- Una fascia di un periodo ha lo stesso barbiere del periodo: altrimenti il periodo di Luigi
-- potrebbe cambiare l'orario di un altro. security definer: il controllo legge il periodo anche
-- quando chi scrive non lo vede (un cliente che prova a scrivere riceve così il 42501 della policy).
create function private.controlla_fascia_periodo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  del_periodo uuid;
begin
  if new.periodo_id is not null then
    select p.barbiere_id into del_periodo from public.periodi_orario p where p.id = new.periodo_id;
    if del_periodo is distinct from new.barbiere_id then
      raise exception 'La fascia deve avere lo stesso barbiere del suo periodo'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger controlla_fascia_periodo
before insert or update on public.orari_settimanali
for each row execute function private.controlla_fascia_periodo();

-- Le fasce che valgono davvero, giorno per giorno, per i barbieri indicati (un elemento vuoto
-- nell'elenco = il salone), dal giorno p_dal al giorno p_al compresi (date locali del salone).
-- Per ogni barbiere e giorno si sceglie la settimana tipo: il periodo più corto che copre il
-- giorno, a parità il più recente; nessun periodo = orario base. Poi le fasce di quel giorno
-- della settimana. È l'unico posto in cui si decide quale orario vale.
-- Gira con i diritti di chi la chiama: la chiamano solo funzioni security definer.
create function private.fasce_effettive(p_barbieri uuid[], p_dal date, p_al date)
returns table (barbiere_id uuid, giorno date, inizio time, fine time)
language sql
stable
set search_path = ''
as $$
  with chi as (
    select distinct u.id from unnest(p_barbieri) u (id)
  ),
  giorni as (
    select d::date as giorno from generate_series(p_dal::timestamp, p_al::timestamp, interval '1 day') d
  ),
  scelta as (
    select distinct on (chi.id, g.giorno) chi.id as barbiere_id, g.giorno, p.id as periodo_id
    from chi
    cross join giorni g
    -- Uguaglianza su coalesce (zero = il salone): una chiave usabile dall'hash join, come sotto.
    left join public.periodi_orario p
      on coalesce(p.barbiere_id, '00000000-0000-0000-0000-000000000000'::uuid)
         = coalesce(chi.id, '00000000-0000-0000-0000-000000000000'::uuid)
     and p.validita @> g.giorno
    order by chi.id, g.giorno,
             upper(p.validita) - lower(p.validita) nulls last, p.creato_il desc, p.id desc
  )
  -- La prima condizione è una chiave vera (uguaglianza, usabile da hash e merge join): il periodo,
  -- o il barbiere per l'orario base, o zero per l'orario base del salone. Gli id sono uuid casuali
  -- di due tabelle diverse, e le due condizioni esatte che seguono restano comunque. Con il solo
  -- "is not distinct from" Postgres incrociava ogni giorno con tutte le fasce di quel giorno della
  -- settimana (revisione, M1: con cinque anni di periodi da 23 a 151 ms su 366 giorni).
  select s.barbiere_id, s.giorno, o.inizio, o.fine
  from scelta s
  join public.orari_settimanali o
    on coalesce(o.periodo_id, o.barbiere_id, '00000000-0000-0000-0000-000000000000'::uuid)
       = coalesce(s.periodo_id, s.barbiere_id, '00000000-0000-0000-0000-000000000000'::uuid)
   and o.barbiere_id is not distinct from s.barbiere_id
   and o.periodo_id is not distinct from s.periodo_id
   and o.giorno_settimana = extract(isodow from s.giorno)::smallint;
$$;

-- Le regole sull'orario di una prenotazione del cliente (sostituisce la versione della 0020).
-- Cambia solo la ricerca della fascia: ora passa da private.fasce_effettive.
create or replace function private.orario_prenotabile(p_barbiere uuid, p_servizio uuid, p_inizio timestamptz)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  s public.servizi;
  imp public.impostazioni_salone;
  fine timestamptz;
  inizio_locale timestamp;
  fine_locale timestamp;
  inizio_fascia time;
begin
  select * into s from public.servizi where id = p_servizio;
  select * into imp from public.impostazioni_salone;

  if s.id is null or not s.attivo or not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    where b.id = p_barbiere and b.attivo and bs.servizio_id = s.id
  ) then
    return 'servizio_non_disponibile';
  end if;

  if p_inizio is null then
    return 'orario_non_valido';
  end if;
  if p_inizio <= now() then
    return 'nel_passato';
  end if;
  if p_inizio < now() + make_interval(mins => imp.minuti_preavviso) then
    return 'troppo_presto';
  end if;
  if p_inizio > private.limite_prenotazioni(imp.fuso_orario, imp.giorni_prenotabili) then
    return 'troppo_avanti';
  end if;

  fine := p_inizio + make_interval(mins => s.durata_minuti);
  inizio_locale := p_inizio at time zone imp.fuso_orario;
  fine_locale := fine at time zone imp.fuso_orario;

  -- La fascia del giorno, secondo l'orario che vale quel giorno, che contiene tutto
  -- l'appuntamento (le fasce di una settimana tipo non si sovrappongono, quindi al massimo una).
  -- La fine si confronta come data e ora, così una fascia "fino alle 24:00" vale fino all'ultimo
  -- minuto (un appuntamento che finisce alle 24:00 è dentro).
  select f.inizio into inizio_fascia
  from private.fasce_effettive(array[p_barbiere], inizio_locale::date, inizio_locale::date) f
  where f.inizio <= inizio_locale::time
    and fine_locale <= f.giorno + f.fine;

  if inizio_fascia is null then
    return 'fuori_orario';
  end if;

  -- Al minuto esatto, sul passo contato dall'inizio della fascia, mai in un'ora locale saltata o
  -- ripetuta dal cambio dell'ora.
  if p_inizio <> date_trunc('minute', p_inizio)
     or (extract(epoch from (inizio_locale::time - inizio_fascia))::integer % (imp.passo_minuti * 60)) <> 0
     or not private.ora_locale_valida(inizio_locale, imp.fuso_orario) then
    return 'orario_non_valido';
  end if;

  if exists (
    select 1
    from public.chiusure c
    where (c.barbiere_id is null or c.barbiere_id = p_barbiere)
      and c.periodo && tstzrange(p_inizio, fine, '[)')
  ) then
    return 'chiuso';
  end if;

  return null;
end;
$$;

-- Gli orari liberi a insiemi (sostituisce la versione della 0020). Cambiano solo i candidati:
-- le fasce vengono da private.fasce_effettive, giorno per giorno, invece che dalla settimana base.
create or replace function private.orari_liberi_periodo(
  p_servizio uuid,
  p_barbiere uuid,
  p_dal date,
  p_al date,
  p_cliente uuid,
  p_ignora uuid,
  p_escludi uuid[] default '{}'
)
returns table (barbiere_id uuid, inizio timestamptz)
language sql
stable
set search_path = ''
set jit = off
as $$
  with imp as (
    select i.fuso_orario as fuso,
           i.passo_minuti as passo,
           now() + make_interval(mins => i.minuti_preavviso) as primo,
           private.limite_prenotazioni(i.fuso_orario, i.giorni_prenotabili) as ultimo
    from public.impostazioni_salone i
  ),
  srv as (
    select make_interval(mins => s.durata_minuti) as durata
    from public.servizi s
    where s.id = p_servizio and s.attivo
  ),
  brb as (
    select b.id, b.ordine
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id and bs.servizio_id = p_servizio
    where b.attivo
      and (p_barbiere is null or b.id = p_barbiere)
      and b.id <> all (p_escludi)
  ),
  -- Un giorno è "stabile" se lo scostamento dal tempo universale è lo stesso da tre ore prima
  -- dell'inizio a tre ore dopo la fine: lì nessuna ora locale manca o si ripete, e il controllo
  -- completo (private.ora_locale_valida, lo stesso del trigger) serve solo nei giorni del cambio.
  giorni as (
    select d::date as giorno,
           (a at time zone imp.fuso) - (a at time zone 'UTC')
             = (z at time zone imp.fuso) - (z at time zone 'UTC') as stabile
    from imp,
         generate_series(p_dal::timestamp, p_al::timestamp, interval '1 day') d,
         lateral (select (d at time zone imp.fuso) - interval '3 hours' as a,
                         ((d + interval '1 day') at time zone imp.fuso) + interval '3 hours' as z) e
  ),
  fasce as (
    select f.* from private.fasce_effettive(
      (select coalesce(array_agg(brb.id), '{}') from brb), p_dal, p_al) f
  ),
  candidati as (
    select brb.id as barbiere_id, brb.ordine, f.fine as fine_fascia, g.giorno, g.stabile,
           g.giorno + f.inizio + make_interval(mins => k * imp.passo) as locale
    from imp
    cross join brb
    join fasce f on f.barbiere_id = brb.id
    join giorni g on g.giorno = f.giorno
    cross join lateral generate_series(
      0, (extract(epoch from (f.fine - f.inizio))::integer / 60) / imp.passo
    ) k
  ),
  istanti as (
    select c.*, c.locale at time zone imp.fuso as t, srv.durata
    from candidati c, imp, srv
  ),
  -- Quello che occupa il periodo richiesto, letto una volta sola e unito per barbiere in un
  -- multirange (appuntamenti, chiusure del barbiere, chiusure del salone, appuntamenti del
  -- cliente): il controllo per ogni orario diventa un confronto in memoria e il piano non dipende
  -- dalle stime dell'ottimizzatore. La finestra copre con margine tutti gli orari candidati.
  finestra as (
    select tstzrange((p_dal - 1)::timestamp at time zone imp.fuso,
                     (p_al + 2)::timestamp at time zone imp.fuso, '[)') as r
    from imp
  ),
  occupati as (
    select a.barbiere_id, range_agg(a.periodo) as m
    from public.appuntamenti a, finestra f
    where a.barbiere_id in (select brb.id from brb)
      and a.stato <> 'annullato'
      and a.periodo && f.r
      and a.id is distinct from p_ignora
    group by a.barbiere_id
  ),
  chiusi as (
    select c.barbiere_id, range_agg(c.periodo) as m
    from public.chiusure c, finestra f
    where (c.barbiere_id is null or c.barbiere_id in (select brb.id from brb))
      and c.periodo && f.r
    group by c.barbiere_id
  ),
  del_cliente as (
    select range_agg(a.periodo) as m
    from public.appuntamenti a, finestra f
    where a.cliente_id = p_cliente
      and a.stato <> 'annullato'
      and a.periodo && f.r
      and a.id is distinct from p_ignora
  )
  select x.barbiere_id, x.t
  from istanti x
  cross join imp
  cross join del_cliente dc
  left join occupati ob on ob.barbiere_id = x.barbiere_id
  left join chiusi cb on cb.barbiere_id = x.barbiere_id
  left join chiusi cs on cs.barbiere_id is null
  cross join lateral (select tstzrange(x.t, x.t + x.durata, '[)') as r) q
  where x.t > now()
    and x.t >= imp.primo
    and x.t <= imp.ultimo
    and x.t = date_trunc('minute', x.t)
    and x.locale::date = x.giorno
    and ((x.t + x.durata) at time zone imp.fuso) <= x.giorno + x.fine_fascia
    and (x.stabile or private.ora_locale_valida(x.locale, imp.fuso))
    and not coalesce(ob.m && q.r, false)
    and not coalesce(cb.m && q.r, false)
    and not coalesce(cs.m && q.r, false)
    and not coalesce(dc.m && q.r, false)
  order by x.t, x.ordine, x.barbiere_id;
$$;

-- Il primo orario libero di ogni barbiere (sostituisce la versione della 0020). Cambia solo la
-- scelta dei barbieri da cercare: contano anche le fasce dei periodi che toccano i giorni
-- prenotabili. Contarne uno in più allunga solo la ricerca; dimenticarne uno la sbaglierebbe.
-- Niente statement_timeout nella funzione: dentro non vale (0025, D-04).
create or replace function public.primi_posti_liberi(
  servizio uuid,
  barbiere uuid default null,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  imp public.impostazioni_salone;
  giorno date;
  ultimo date;
  da_trovare integer;
  trovati uuid[] := '{}';
  inizi timestamptz[] := '{}';
  r record;
begin
  perform private.controlla_richiesta_orari(servizio, barbiere, ignora);
  select * into imp from public.impostazioni_salone;
  giorno := (now() at time zone imp.fuso_orario)::date;
  ultimo := (private.limite_prenotazioni(imp.fuso_orario, imp.giorni_prenotabili)
             at time zone imp.fuso_orario)::date;

  -- Si cercano solo i barbieri che hanno almeno una fascia lunga quanto il servizio, nell'orario
  -- base o in un periodo che tocca i giorni prenotabili: per gli altri nessun giorno può avere un
  -- posto, e la ricerca durerebbe tutti i giorni prenotabili.
  select count(*) into da_trovare
  from public.barbieri b
  join public.barbieri_servizi bs on bs.barbiere_id = b.id and bs.servizio_id = servizio
  join public.servizi s on s.id = bs.servizio_id
  where b.attivo and (primi_posti_liberi.barbiere is null or b.id = primi_posti_liberi.barbiere)
    and exists (
      select 1
      from public.orari_settimanali o
      left join public.periodi_orario p on p.id = o.periodo_id
      where o.barbiere_id = b.id
        and (o.periodo_id is null or p.validita && daterange(giorno, ultimo, '[]'))
        and o.fine - o.inizio >= make_interval(mins => s.durata_minuti)
    );

  while giorno <= ultimo and cardinality(trovati) < da_trovare loop
    for r in
      select distinct on (x.barbiere_id) x.barbiere_id, x.inizio
      from private.orari_liberi_periodo(servizio, primi_posti_liberi.barbiere, giorno,
                                        least(giorno + 6, ultimo), (select auth.uid()),
                                        ignora, trovati) x
      order by x.barbiere_id, x.inizio
    loop
      trovati := trovati || r.barbiere_id;
      inizi := inizi || r.inizio;
    end loop;
    giorno := giorno + 7;
  end loop;

  return query
    select t.b, t.i
    from unnest(trovati, inizi) as t (b, i)
    join public.barbieri b on b.id = t.b
    order by t.i, b.ordine, t.b;
end;
$$;

-- L'orario del salone che vale davvero, giorno per giorno, per la Home e il profilo: da un giorno
-- locale (vuoto = oggi) per 1–31 giorni. Lo leggono anche i visitatori, come le fasce di prima.
-- Le chiusure del salone si tolgono dalle fasce (revisione, B3): un giorno chiuso (una festività)
-- non ha righe, una chiusura di mezza giornata accorcia la fascia. Il motivo non esce mai.
-- security definer: periodi e chiusure li legge solo lo staff; da qui escono solo date e ore.
create function public.orari_salone(dal date default null, giorni integer default 7)
returns table (giorno date, giorno_settimana smallint, inizio time, fine time)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
begin
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  dal := coalesce(dal, oggi);
  if giorni is null or giorni not between 1 and 31 or dal < oggi - 366 or dal > oggi + 366 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  return query
    with f as (
      select x.giorno as g, x.inizio as i, x.fine as e
      from private.fasce_effettive(array[null::uuid], dal, dal + giorni - 1) x
    ),
    -- Le chiusure del salone in ora locale. Nell'ora ripetuta del ritorno all'ora solare l'inizio
    -- locale può venire dopo la fine: least e greatest tengono l'intervallo valido.
    chiuso as (
      select range_agg(tsrange(least(lower(c.periodo) at time zone fuso, upper(c.periodo) at time zone fuso),
                               greatest(lower(c.periodo) at time zone fuso, upper(c.periodo) at time zone fuso))) as m
      from public.chiusure c
      where c.barbiere_id is null
        and c.periodo && tstzrange((dal - 1)::timestamp at time zone fuso,
                                   (dal + giorni + 1)::timestamp at time zone fuso)
    ),
    pezzi as (
      select f.g, unnest(tsmultirange(tsrange(f.g + f.i, f.g + f.e))
                         - coalesce(chiuso.m, '{}'::tsmultirange)) as r
      from f cross join chiuso
    )
    select p.g, extract(isodow from p.g)::smallint, lower(p.r)::time,
           case when upper(p.r) = (p.g + 1)::timestamp then time '24:00' else upper(p.r)::time end
    from pezzi p
    order by p.g, lower(p.r);
end;
$$;

comment on function public.orari_salone(date, integer) is
  'Orario del salone giorno per giorno (periodi compresi, chiusure del salone tolte), da un giorno locale per 1–31 giorni.';

-- Gli appuntamenti prenotati, da adesso a N giorni, che non stanno più dentro l'orario del loro
-- barbiere (cambiato dopo la prenotazione, o inseriti dal salone fuori orario): li mostra il
-- gestionale, che decide se spostarli, annullarli o tenerli. dal_salone: senza cliente con account
-- (al banco, o dal server) o inserito da qualcun altro (revisione, B1) (scelta di Matteo, 11/12/2026). Le
-- chiusure hanno il loro flusso (F1-13) e qui non contano. Solo lo staff (F1-07).
create function public.appuntamenti_fuori_orario(giorni integer default 60)
returns table (appuntamento_id uuid, barbiere_id uuid, inizio timestamptz, fine timestamptz,
               dal_salone boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
begin
  if not ((select private.e_proprietario()) or (select private.barbiere_corrente()) is not null) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if giorni is null or giorni not between 1 and 366 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;

  return query
    with fasce as (
      select f.* from private.fasce_effettive(
        (select coalesce(array_agg(b.id), '{}') from public.barbieri b), oggi, oggi + giorni) f
    )
    select a.id, a.barbiere_id, lower(a.periodo), upper(a.periodo),
           (a.cliente_id is null or a.creato_da is distinct from a.cliente_id)
    from public.appuntamenti a
    where a.stato = 'prenotato'
      and upper(a.periodo) > now()
      and lower(a.periodo) < (oggi + giorni)::timestamp at time zone fuso
      and not exists (
        select 1 from fasce f
        where f.barbiere_id = a.barbiere_id
          and f.giorno = (lower(a.periodo) at time zone fuso)::date
          and f.inizio <= (lower(a.periodo) at time zone fuso)::time
          and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
      )
    order by lower(a.periodo), a.barbiere_id;
end;
$$;

comment on function public.appuntamenti_fuori_orario(integer) is
  'Appuntamenti prenotati nei prossimi N giorni fuori dall''orario del barbiere. Solo staff.';

-- Permessi.
alter table public.periodi_orario enable row level security;
revoke all on table public.periodi_orario from anon, authenticated;
grant select on table public.periodi_orario to authenticated;
grant insert (barbiere_id, nome, validita), update (nome, validita), delete
  on table public.periodi_orario to authenticated;

-- Come le chiusure (revisione, M3): il nome può dire il motivo di un'assenza, quindi il barbiere
-- legge solo i propri periodi e quelli del salone; gli orari che ne escono restano pubblici.
create policy "periodi: il proprietario tutti, il barbiere i propri e quelli del salone"
on public.periodi_orario for select to authenticated
using (
  (select private.e_proprietario())
  or (barbiere_id is null and (select private.barbiere_corrente()) is not null)
  or barbiere_id = (select private.barbiere_corrente())
);
create policy "periodi: il proprietario inserisce"
on public.periodi_orario for insert to authenticated with check ((select private.e_proprietario()));
create policy "periodi: il proprietario modifica"
on public.periodi_orario for update to authenticated
using ((select private.e_proprietario())) with check ((select private.e_proprietario()));
create policy "periodi: il proprietario cancella"
on public.periodi_orario for delete to authenticated using ((select private.e_proprietario()));

revoke all on function private.controlla_periodo_orario() from public, anon, authenticated;
revoke all on function private.controlla_fascia_periodo() from public, anon, authenticated;
revoke all on function private.fasce_effettive(uuid[], date, date) from public, anon, authenticated;
revoke all on function public.orari_salone(date, integer) from public;
revoke all on function public.appuntamenti_fuori_orario(integer) from public, anon;
grant execute on function public.orari_salone(date, integer) to anon, authenticated;
grant execute on function public.appuntamenti_fuori_orario(integer) to authenticated;
