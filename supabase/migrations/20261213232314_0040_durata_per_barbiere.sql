-- Durata per barbiere e niente buchi inutilizzabili (tappa 3; T3-16).
--
-- 1. Durata per barbiere. barbieri_servizi.durata_minuti (facoltativa): se c'è vale per quel
--    barbiere, altrimenti vale la durata del servizio. Il prezzo resta quello del servizio, uguale
--    per tutti (decisione di Matteo). private.durata(barbiere, servizio) è l'unico punto che la
--    calcola: prenotazione del cliente, orari liberi (anche "Chiunque", barbiere per barbiere),
--    appuntamenti dello staff, cambio di barbiere dello staff e appuntamenti fissi.
--    Gli appuntamenti già presi restano come sono: il periodo è scritto nella riga.
--
-- 2. Niente buchi inutilizzabili. Per il cliente un orario si offre (e si prenota) solo se lascia,
--    prima e dopo, nello spazio libero del barbiere in cui cade, o niente o almeno il servizio
--    più breve di quel barbiere, partendo da un orario della griglia (ogni passo dall'inizio della
--    fascia). Lo spazio libero è la fascia di lavoro del giorno meno appuntamenti e chiusure (del
--    barbiere e del salone). Gli avanzi inevitabili non contano (prima del primo orario della
--    griglia, dopo l'ultimo in cui il servizio ci sta, prima di adesso); se lo spazio è troppo
--    corto per non lasciare avanzi (nessun orario prenotabile dello spazio li lascia tutti utili) vanno
--    bene il primo e l'ultimo orario prenotabili (un avanzo solo invece di due, e lo spazio resta
--    prenotabile: dove il servizio ci sta, almeno un orario esce sempre). Dettagli in
--    private.buco_inutile.
--    La regola è una sola funzione (private.buco_inutile) usata da orari_liberi e dal trigger:
--    l'equivalenza "un orario mostrato si prenota, uno non mostrato no" resta provata (0011,
--    0017, db:stress). Lo staff non ha il vincolo: orari_liberi_salone dice per ogni orario se
--    lascia un buco (lascia_buco), l'app lo segnala e lo staff prenota lo stesso.
--
-- 3. Gli orari liberi dicono anche la fine (fine), che con la durata per barbiere l'app non può
--    più calcolare dal servizio.

-- ---------------------------------------------------------------------------------------------
-- Durata per barbiere

alter table public.barbieri_servizi
  add column durata_minuti integer check (durata_minuti between 5 and 480);

comment on column public.barbieri_servizi.durata_minuti is
  'Durata in minuti del servizio per questo barbiere (0040); vuota = la durata del servizio.';

-- La durata in minuti di un servizio per un barbiere: la sua, se c'è, altrimenti quella del
-- servizio. Null se il servizio non esiste.
create function private.durata(p_barbiere uuid, p_servizio uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(bs.durata_minuti, s.durata_minuti)
  from public.servizi s
  left join public.barbieri_servizi bs on bs.servizio_id = s.id and bs.barbiere_id = p_barbiere
  where s.id = p_servizio;
$$;
revoke all on function private.durata(uuid, uuid) from public, anon, authenticated;

-- Il servizio attivo più breve di un barbiere, con la sua durata: la misura del buco utile.
create function private.durata_minima(p_barbiere uuid)
returns interval
language sql
stable
set search_path = ''
as $$
  select make_interval(mins => min(coalesce(bs.durata_minuti, s.durata_minuti)))
  from public.barbieri_servizi bs
  join public.servizi s on s.id = bs.servizio_id and s.attivo
  where bs.barbiere_id = p_barbiere;
$$;
revoke all on function private.durata_minima(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- La regola dei buchi

-- true se l'appuntamento (p_periodo) lascia, nello spazio libero in cui cade (p_libero), un avanzo
-- che nessun cliente potrebbe prenotare. Un avanzo serve se ci sta il servizio più breve del
-- barbiere (p_minimo) partendo da un orario della griglia (ogni p_passo da p_griglia, l'inizio
-- della fascia): con durate che non sono multipli del passo non basta che sia lungo abbastanza.
-- Avanzi inevitabili non contano: prima del primo orario della griglia nello spazio (o se lo
-- spazio comincia nel passato, prima del primo orario da adesso) e dopo l'ultimo orario in cui il
-- servizio ci sta ancora.
-- Se nessun orario dello spazio che chi prenota può scegliere (da p_prenotabile: per il cliente
-- adesso più il preavviso, per lo staff adesso) lascia avanzi tutti utili, vanno bene il primo e
-- l'ultimo di quegli orari: un avanzo solo invece di due, e lo spazio resta prenotabile. Così in
-- uno spazio in cui il servizio ci sta almeno un orario esce sempre (revisione critica della
-- 0040: prima "troppo corto" si misurava in minuti e non sulla griglia, e uno spazio di 40–55
-- minuti con la barba da 20 e il passo di 15 non offriva nessun orario). Basta guardare tre
-- orari: il primo prenotabile, l'ultimo e il primo che lascia prima almeno il servizio più breve;
-- dopo di lui l'avanzo dopo può solo accorciarsi.
-- I conti sono in secondi dall'inizio della griglia, senza funzioni di aiuto: si chiama per molti
-- orari, e una funzione SQL con search_path fisso non viene espansa (costava metà del tempo di
-- "Chiunque").
-- La usano gli orari liberi e il trigger, con gli stessi argomenti: è l'unica fonte della regola.
create function private.buco_inutile(
  p_libero tstzrange,
  p_periodo tstzrange,
  p_griglia timestamptz,
  p_passo interval,
  p_minimo interval,
  p_prenotabile timestamptz
)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  passo float8;
  minimo float8;
  durata float8;
  fine_spazio float8;
  primo float8;
  primo_prenotabile float8;
  ultimo float8;
  s float8;
  n integer := 0;
begin
  if p_minimo is null or p_passo is null or p_passo <= interval '0' or p_libero is null then
    return false;
  end if;
  passo := extract(epoch from p_passo);
  minimo := extract(epoch from p_minimo);
  durata := extract(epoch from upper(p_periodo) - lower(p_periodo));
  fine_spazio := extract(epoch from upper(p_libero) - p_griglia);
  -- Il primo orario della griglia nello spazio da adesso, il primo che chi prenota può scegliere e
  -- l'ultimo in cui il servizio ci sta.
  primo := passo * ceil(extract(epoch from greatest(lower(p_libero), now()) - p_griglia) / passo);
  primo_prenotabile := passo * ceil(extract(epoch from greatest(lower(p_libero), now(), p_prenotabile) - p_griglia) / passo);
  ultimo := passo * floor((fine_spazio - durata) / passo);

  -- Gli orari da guardare: questo, poi i tre che dicono se ce n'è uno migliore.
  foreach s in array array[
    extract(epoch from lower(p_periodo) - p_griglia)::float8,
    primo_prenotabile,
    ultimo,
    passo * ceil(greatest(primo_prenotabile, primo + minimo) / passo)
  ] loop
    n := n + 1;
    -- Avanzi tutti utili: prima niente, inevitabile o almeno il servizio più breve; dopo niente,
    -- inevitabile o almeno il servizio più breve dal primo orario della griglia dopo la fine.
    if s <= ultimo
       and (s <= primo or primo + minimo <= s)
       and (s >= ultimo or passo * ceil((s + durata) / passo) + minimo <= fine_spazio) then
      -- Questo orario va bene; se è uno degli altri, ce n'è uno migliore: questo lascia un buco.
      return n > 1;
    end if;
  end loop;
  -- Spazio troppo corto: il primo o l'ultimo orario possibile.
  s := extract(epoch from lower(p_periodo) - p_griglia);
  return not (s <= primo_prenotabile or s >= ultimo);
end;
$$;
revoke all on function private.buco_inutile(tstzrange, tstzrange, timestamptz, interval, interval, timestamptz)
  from public, anon, authenticated;

-- La fascia di lavoro (come intervallo di istanti) di un giorno locale: inizio e fine locali
-- convertiti con il fuso del salone. La usano orari_liberi_periodo e lascia_buco nello stesso
-- modo, così lo spazio libero è lo stesso nei due calcoli.
create function private.fascia_istanti(p_giorno date, p_inizio time, p_fine time, p_fuso text)
returns tstzrange
language sql
immutable
set search_path = ''
as $$
  select tstzrange((p_giorno + p_inizio) at time zone p_fuso, (p_giorno + p_fine) at time zone p_fuso, '[)');
$$;
revoke all on function private.fascia_istanti(date, time, time, text) from public, anon, authenticated;

-- Per il trigger: true se l'appuntamento del cliente, così com'è, lascia un buco inutilizzabile
-- nello spazio libero del barbiere. Va chiamata sotto il lock del barbiere, prima dell'inserimento
-- (l'appuntamento non è ancora nella tabella). Se l'orario non sta in uno spazio libero (fuori
-- fascia, sovrapposto) risponde false: quei casi li fermano le altre regole e i vincoli.
create function private.lascia_buco(p_barbiere uuid, p_periodo tstzrange)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
  imp public.impostazioni_salone;
  inizio_locale timestamp;
  fascia tstzrange;
  libero tstzrange;
begin
  inizio_locale := lower(p_periodo) at time zone fuso;
  select private.fascia_istanti(f.giorno, f.inizio, f.fine, fuso) into fascia
  from private.fasce_effettive(array[p_barbiere], inizio_locale::date, inizio_locale::date) f
  where f.inizio <= inizio_locale::time
    and (upper(p_periodo) at time zone fuso) <= f.giorno + f.fine;
  if fascia is null then
    return false;
  end if;

  select u into libero
  from unnest(
    tstzmultirange(fascia)
    - coalesce((select range_agg(a.periodo) from public.appuntamenti a
                where a.barbiere_id = p_barbiere and a.stato <> 'annullato' and a.periodo && fascia),
               '{}'::tstzmultirange)
    - coalesce((select range_agg(c.periodo) from public.chiusure c
                where (c.barbiere_id is null or c.barbiere_id = p_barbiere) and c.periodo && fascia),
               '{}'::tstzmultirange)
  ) u
  where u @> p_periodo;
  if libero is null then
    return false;
  end if;

  -- Chiamata solo per il cliente: il primo orario che può scegliere è adesso più il preavviso,
  -- come negli orari liberi.
  select * into imp from public.impostazioni_salone;
  return private.buco_inutile(libero, p_periodo, lower(fascia), make_interval(mins => imp.passo_minuti),
                              private.durata_minima(p_barbiere),
                              now() + make_interval(mins => imp.minuti_preavviso));
end;
$$;
revoke all on function private.lascia_buco(uuid, tstzrange) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Prenotazione del cliente

-- Come la 0026: la fine con la durata del barbiere.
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

  fine := p_inizio + make_interval(mins => private.durata(p_barbiere, s.id));
  inizio_locale := p_inizio at time zone imp.fuso_orario;
  fine_locale := fine at time zone imp.fuso_orario;

  -- La fascia del giorno che contiene tutto l'appuntamento (al massimo una); la fine si confronta
  -- come data e ora, così una fascia "fino alle 24:00" vale fino all'ultimo minuto.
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

-- Come la 0036: durata del barbiere e, per il cliente, la regola dei buchi (lascia_buco).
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
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => private.durata(new.barbiere_id, s.id)), '[)');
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
  new.periodo := tstzrange(inizio, inizio + make_interval(mins => private.durata(new.barbiere_id, s.id)), '[)');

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

  -- Niente buchi inutilizzabili (0040): l'orario non lascia, prima o dopo, uno spazio libero più
  -- corto del servizio più breve del barbiere. Le stesse regole di orari_liberi, sotto il lock
  -- del barbiere: se nel frattempo è stato preso un orario vicino, il cliente lo sa qui.
  if private.lascia_buco(new.barbiere_id, new.periodo) then
    perform private.rifiuta('lascia_buco', 'Questo orario non è più disponibile: scegline un altro');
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

-- ---------------------------------------------------------------------------------------------
-- Orari liberi

-- Sostituisce la versione della 0030. Cambiano tre cose:
-- - la durata è quella di ogni barbiere (con "Chiunque" ognuno la sua);
-- - esce anche la fine, e lascia_buco: per il cliente (p_salone false) gli orari che lasciano un
--   buco inutilizzabile non escono; per lo staff escono tutti, con lascia_buco vero dove serve;
-- - lo spazio libero di ogni fascia (fascia meno appuntamenti e chiusure) si calcola una volta
--   per barbiere e fascia, e ogni orario lo trova con un confronto in memoria.
drop function private.orari_liberi_periodo(uuid, uuid, date, date, uuid, uuid, uuid[], boolean);

create function private.orari_liberi_periodo(
  p_servizio uuid,
  p_barbiere uuid,
  p_dal date,
  p_al date,
  p_cliente uuid,
  p_ignora uuid,
  p_escludi uuid[] default '{}',
  p_salone boolean default false
)
returns table (barbiere_id uuid, inizio timestamptz, fine timestamptz, lascia_buco boolean)
language sql
stable
set search_path = ''
set jit = off
as $$
  with imp as (
    select i.fuso_orario as fuso,
           i.passo_minuti as passo,
           case when p_salone then now()
                else now() + make_interval(mins => i.minuti_preavviso) end as primo,
           case when p_salone then 'infinity'::timestamptz
                else private.limite_prenotazioni(i.fuso_orario, i.giorni_prenotabili) end as ultimo
    from public.impostazioni_salone i
  ),
  brb as (
    select b.id, b.ordine,
           make_interval(mins => coalesce(bs.durata_minuti, s.durata_minuti)) as durata,
           private.durata_minima(b.id) as minimo
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id and bs.servizio_id = p_servizio
    join public.servizi s on s.id = bs.servizio_id and s.attivo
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
    select f.*, private.fascia_istanti(f.giorno, f.inizio, f.fine, imp.fuso) as istanti
    from imp, private.fasce_effettive(
      (select coalesce(array_agg(brb.id), '{}') from brb), p_dal, p_al) f
  ),
  candidati as (
    select brb.id as barbiere_id, brb.ordine, brb.durata, brb.minimo, f.fine as fine_fascia,
           f.istanti as fascia, g.giorno, g.stabile,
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
    select c.*, c.locale at time zone imp.fuso as t
    from candidati c, imp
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
  ),
  -- Lo spazio libero di ogni fascia di ogni barbiere: la fascia meno quello che la occupa.
  -- Lo stesso calcolo di private.lascia_buco, che lo fa per una fascia sola nel trigger.
  spazi as (
    select f.barbiere_id, f.istanti as fascia,
           tstzmultirange(f.istanti)
             - coalesce(ob.m, '{}'::tstzmultirange)
             - coalesce(cb.m, '{}'::tstzmultirange)
             - coalesce(cs.m, '{}'::tstzmultirange) as liberi
    from fasce f
    left join occupati ob on ob.barbiere_id = f.barbiere_id
    left join chiusi cb on cb.barbiere_id = f.barbiere_id
    left join chiusi cs on cs.barbiere_id is null
  ),
  validi as (
    select x.barbiere_id, x.ordine, x.t, q.r, x.minimo, x.fascia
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
  ),
  -- Le finestre libere una per riga, unite agli orari con un hash join su barbiere e fascia (una
  -- sottoquery per orario costava tre volte il resto della funzione).
  finestre as (
    select sp.barbiere_id, sp.fascia, u as w
    from spazi sp, unnest(sp.liberi) u
  ),
  con_buco as (
    select v.*,
           case
             -- Scorciatoia: con almeno il servizio più breve più un passo da tutte e due le parti
             -- gli avanzi servono di sicuro (buco_inutile darebbe false): niente chiamata.
             when lower(v.r) - greatest(lower(fn.w), now()) >= v.minimo + make_interval(mins => imp.passo)
              and upper(fn.w) - upper(v.r) >= v.minimo + make_interval(mins => imp.passo) then false
             else coalesce(private.buco_inutile(fn.w, v.r, lower(v.fascia), make_interval(mins => imp.passo),
                                                v.minimo, imp.primo), false)
           end as buco
    from validi v
    cross join imp
    left join finestre fn on fn.barbiere_id = v.barbiere_id and fn.fascia = v.fascia and fn.w @> v.r
  )
  select c.barbiere_id, c.t, upper(c.r), c.buco
  from con_buco c
  where p_salone or not c.buco
  order by c.t, c.ordine, c.barbiere_id;
$$;

revoke all on function private.orari_liberi_periodo(uuid, uuid, date, date, uuid, uuid, uuid[], boolean)
  from public, anon, authenticated;

-- Come la 0020 (senza statement_timeout, 0025): esce anche la fine.
drop function public.orari_liberi(uuid, uuid, date, integer, uuid);

create function public.orari_liberi(
  servizio uuid,
  barbiere uuid default null,
  dal date default null,
  giorni integer default 14,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz, fine timestamptz)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  fuso text;
  oggi date;
begin
  perform private.controlla_richiesta_orari(servizio, barbiere, ignora);
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  dal := coalesce(dal, oggi);
  if giorni is null or giorni not between 1 and 14 or dal < oggi or dal > oggi + 366 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  return query
    select x.barbiere_id, x.inizio, x.fine
    from private.orari_liberi_periodo(servizio, barbiere, dal, dal + giorni - 1,
                                      (select auth.uid()), ignora) x;
end;
$$;

comment on function public.orari_liberi(uuid, uuid, date, integer, uuid) is
  'Orari liberi (barbiere, inizio e fine) per un servizio, da un giorno locale per 1–14 giorni.';
revoke all on function public.orari_liberi(uuid, uuid, date, integer, uuid) from public, anon;
grant execute on function public.orari_liberi(uuid, uuid, date, integer, uuid) to authenticated;

-- Come la 0026: esce anche la fine, i barbieri da cercare si scelgono con la loro durata e i
-- giorni si cercano a blocchi che raddoppiano.
drop function public.primi_posti_liberi(uuid, uuid, uuid);

create function public.primi_posti_liberi(
  servizio uuid,
  barbiere uuid default null,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz, fine timestamptz)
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
  fini timestamptz[] := '{}';
  blocco integer := 7;
  r record;
begin
  perform private.controlla_richiesta_orari(servizio, barbiere, ignora);
  select * into imp from public.impostazioni_salone;
  giorno := (now() at time zone imp.fuso_orario)::date;
  ultimo := (private.limite_prenotazioni(imp.fuso_orario, imp.giorni_prenotabili)
             at time zone imp.fuso_orario)::date;

  -- Si cercano solo i barbieri che hanno almeno una fascia lunga quanto il servizio (con la loro
  -- durata), nell'orario base o in un periodo che tocca i giorni prenotabili: per gli altri nessun
  -- giorno può avere un posto, e la ricerca durerebbe tutti i giorni prenotabili.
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
        and o.fine - o.inizio >= make_interval(mins => coalesce(bs.durata_minuti, s.durata_minuti))
    );

  -- Una settimana alla volta, poi a blocchi che raddoppiano (fino a 8 settimane): di solito il
  -- primo posto è nella prima settimana; quando non c'è (salone chiuso a lungo) bastano poche
  -- chiamate invece di 52, e ogni chiamata costa soprattutto la pianificazione (0040).
  while giorno <= ultimo and cardinality(trovati) < da_trovare loop
    for r in
      select distinct on (x.barbiere_id) x.barbiere_id, x.inizio, x.fine
      from private.orari_liberi_periodo(servizio, primi_posti_liberi.barbiere, giorno,
                                        least(giorno + blocco - 1, ultimo), (select auth.uid()),
                                        ignora, trovati) x
      order by x.barbiere_id, x.inizio
    loop
      trovati := trovati || r.barbiere_id;
      inizi := inizi || r.inizio;
      fini := fini || r.fine;
    end loop;
    giorno := giorno + blocco;
    blocco := least(blocco * 2, 56);
  end loop;

  return query
    select t.b, t.i, t.f
    from unnest(trovati, inizi, fini) as t (b, i, f)
    join public.barbieri b on b.id = t.b
    order by t.i, b.ordine, t.b;
end;
$$;

comment on function public.primi_posti_liberi(uuid, uuid, uuid) is
  'Il primo orario libero (inizio e fine) di ogni barbiere che fa il servizio, entro i giorni prenotabili.';
revoke all on function public.primi_posti_liberi(uuid, uuid, uuid) from public, anon;
grant execute on function public.primi_posti_liberi(uuid, uuid, uuid) to authenticated;

-- Come la 0032: escono anche la fine e lascia_buco (l'orario lascerebbe un buco che un cliente
-- non potrebbe prenotare). Lo staff può prenotarlo lo stesso: l'app lo segnala.
drop function public.orari_liberi_salone(uuid, uuid, date, uuid);

create function public.orari_liberi_salone(
  servizio uuid,
  barbiere uuid,
  giorno date,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz, fine timestamptz, lascia_buco boolean)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  oggi date;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  oggi := (now() at time zone (select i.fuso_orario from public.impostazioni_salone i))::date;
  if giorno is null or giorno < oggi or giorno > oggi + 366 or barbiere is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  if not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    join public.servizi s on s.id = bs.servizio_id
    where b.id = orari_liberi_salone.barbiere and b.attivo
      and s.id = orari_liberi_salone.servizio and s.attivo
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;
  if ignora is not null and not exists (select 1 from public.appuntamenti a where a.id = ignora) then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;

  return query
    select x.barbiere_id, x.inizio, x.fine, x.lascia_buco
    from private.orari_liberi_periodo(servizio, barbiere, giorno, giorno, null, ignora, '{}', true) x;
end;
$$;

comment on function public.orari_liberi_salone(uuid, uuid, date, uuid) is
  'Orari liberi di un barbiere in un giorno per lo staff (0032), con fine e lascia_buco (0040).';
revoke all on function public.orari_liberi_salone(uuid, uuid, date, uuid) from public, anon;
grant execute on function public.orari_liberi_salone(uuid, uuid, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Funzioni del salone

-- Come la 0032: la durata del barbiere.
create or replace function public.salone_nuovo_appuntamento(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  nuovo_cliente jsonb,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  fuori_orario_ok boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  scheda uuid := salone_nuovo_appuntamento.cliente_senza_app_id;
  cliente uuid := salone_nuovo_appuntamento.cliente_id;
  id_nuovo uuid;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if (cliente is not null)::int + (scheda is not null)::int + (nuovo_cliente is not null)::int <> 1
     or servizio_id is null or barbiere_id is null or inizio is null
     or fuori_orario_ok is null
     or (nuovo_cliente is not null and (
          jsonb_typeof(nuovo_cliente) <> 'object'
          or jsonb_typeof(nuovo_cliente -> 'nome') is distinct from 'string'
          or (nuovo_cliente ? 'cognome' and jsonb_typeof(nuovo_cliente -> 'cognome') not in ('string', 'null'))
          or (nuovo_cliente ? 'telefono' and jsonb_typeof(nuovo_cliente -> 'telefono') not in ('string', 'null'))
          or (nuovo_cliente ? 'crea_comunque' and jsonb_typeof(nuovo_cliente -> 'crea_comunque') not in ('boolean', 'null'))
          or exists (select 1 from jsonb_object_keys(nuovo_cliente) k
                     where k not in ('nome', 'cognome', 'telefono', 'crea_comunque')))) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  select * into s from public.servizi x where x.id = salone_nuovo_appuntamento.servizio_id;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio non disponibile');
  end if;

  -- 1. Il cliente: profilo e lock, come sposta_appuntamento ed elimina_account.
  if cliente is not null then
    perform 1 from public.profili p where p.id = cliente for key share;
    if not found then
      perform private.rifiuta('non_trovato', 'Cliente non trovato');
    end if;
    perform pg_advisory_xact_lock(hashtextextended(cliente::text, 0));
  end if;
  -- 2. L'account dello staff, prima delle righe.
  perform private.blocca_staff();
  if scheda is not null then
    if not exists (select 1 from public.clienti_senza_app k where k.id = scheda) then
      perform private.rifiuta('non_trovato', 'Cliente non trovato');
    end if;
  elsif cliente is null then
    -- 3. La scheda nuova, sotto il lock del telefono.
    scheda := private.crea_cliente_senza_app(
      nuovo_cliente ->> 'nome',
      nuovo_cliente ->> 'cognome',
      nuovo_cliente ->> 'telefono',
      coalesce((nuovo_cliente ->> 'crea_comunque')::boolean, false));
  end if;

  -- 4. Il barbiere: il trigger prende il suo lock; il marcatore dice che è il salone.
  perform private.inizia_operazione_salone();
  insert into public.appuntamenti (
    cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato,
    prezzo_centesimi, fuori_orario_ok
  )
  values (
    cliente, scheda, salone_nuovo_appuntamento.barbiere_id, s.id,
    tstzrange(inizio, inizio + make_interval(mins => private.durata(salone_nuovo_appuntamento.barbiere_id, s.id)), '[)'), 'prenotato',
    s.prezzo_centesimi, salone_nuovo_appuntamento.fuori_orario_ok
  )
  returning id into id_nuovo;
  perform private.finisci_operazione_salone();
  return id_nuovo;
end;
$$;

-- Come la 0033: cambiare barbiere cambia la fine (durata del barbiere nuovo).
create or replace function public.salone_modifica_appuntamento(
  appuntamento_id uuid,
  inizio timestamptz,
  barbiere_id uuid,
  servizio_id uuid,
  fuori_orario_ok boolean,
  versione timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
  s public.servizi;
  durata interval;
  prezzo integer;
  nuovo_periodo tstzrange;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if appuntamento_id is null or inizio is null or barbiere_id is null or servizio_id is null
     or fuori_orario_ok is null or versione is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  a := private.blocca_appuntamento_salone(appuntamento_id, salone_modifica_appuntamento.barbiere_id);
  if a.aggiornato_il <> versione then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
  if a.stato <> 'prenotato' then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non è più da fare');
  end if;
  if lower(a.periodo) <= now() then
    perform private.rifiuta('gia_iniziato', 'È già iniziato: non si può più spostare');
  end if;

  -- Stesso servizio e stesso barbiere: la durata scritta resta (un appuntamento già preso non
  -- cambia se nel frattempo è cambiata la durata). Barbiere diverso: la durata di quel barbiere
  -- (0040), il prezzo resta. Servizio diverso: durata del barbiere e prezzo del servizio nuovo.
  if salone_modifica_appuntamento.servizio_id = a.servizio_id then
    if salone_modifica_appuntamento.barbiere_id = a.barbiere_id then
      durata := upper(a.periodo) - lower(a.periodo);
    else
      durata := make_interval(mins => private.durata(salone_modifica_appuntamento.barbiere_id, a.servizio_id));
    end if;
    prezzo := a.prezzo_centesimi;
  else
    select * into s from public.servizi x where x.id = salone_modifica_appuntamento.servizio_id;
    if s.id is null then
      perform private.rifiuta('servizio_non_disponibile', 'Servizio non disponibile');
    end if;
    durata := make_interval(mins => private.durata(salone_modifica_appuntamento.barbiere_id, s.id));
    prezzo := s.prezzo_centesimi;
  end if;
  nuovo_periodo := tstzrange(inizio, inizio + durata, '[)');

  if nuovo_periodo = a.periodo and salone_modifica_appuntamento.barbiere_id = a.barbiere_id
     and salone_modifica_appuntamento.servizio_id = a.servizio_id then
    -- Niente da cambiare: nessuna scrittura, nessun messaggio.
    return;
  end if;
  -- Come per un appuntamento nuovo: non più indietro di 15 minuti.
  if nuovo_periodo <> a.periodo and inizio < now() - interval '15 minutes' then
    perform private.rifiuta_orario_salone('nel_passato', salone_modifica_appuntamento.barbiere_id);
  end if;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set periodo = nuovo_periodo,
      barbiere_id = salone_modifica_appuntamento.barbiere_id,
      servizio_id = salone_modifica_appuntamento.servizio_id,
      prezzo_centesimi = prezzo,
      fuori_orario_ok = salone_modifica_appuntamento.fuori_orario_ok
  where x.id = a.id;
  perform private.finisci_operazione_salone();
end;
$$;

-- Come la 0036: le date della serie con la durata del barbiere.
create or replace function private.date_serie(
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
  durata integer := private.durata(p_barbiere, p_servizio);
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

-- Come la 0036: il servizio più breve di ogni barbiere per "liberi" con la sua durata.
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
          order by coalesce(bs.durata_minuti, s.durata_minuti), s.ordine, s.id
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

