-- 0062 · Tempi che non dipendono dalle statistiche (revisione critica della tappa 4, R1).
--
-- 1. fine_giornata: dopo un grosso inserimento (il riempimento della 0053, il ripristino di un
--    backup) e fino al primo analyze, Postgres crede quasi vuota private.movimenti_carta e, per ogni
--    appuntamento della giornata, ne rileggeva l'indice intero: 60 righe × 20.000 movimenti, 400-600 ms
--    invece di 5. Ora ogni riga cerca i suoi dati dagli indici, qualunque cosa creda.
-- 2. private.orari_liberi_periodo: in SQL si pianifica da capo a ogni chiamata, e per un giorno solo
--    il piano costa due terzi del tempo. In PL/pgSQL il piano, lo stesso, resta nella sessione:
--    PostgREST le riusa, quindi agenda di oggi e orari liberi di pochi giorni rispondono prima.
-- 3. appuntamenti_fuori_orario: calcolava un anno di orari per ogni barbiere mai esistito, anche
--    disattivato. Ora solo per chi ha appuntamenti futuri, e nei giorni in cui li ha.

create or replace function public.fine_giornata(giorno date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  proprietario boolean := coalesce((select private.e_proprietario()), false);
  barbiere uuid := (select private.barbiere_corrente());
  fuso text;
  oggi date;
  finestra tstzrange;
  rimasti integer;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  -- Gli stessi confini dell'agenda.
  if giorno is null or giorno not between oggi - 3660 and oggi + 3660 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  finestra := tstzrange(giorno::timestamp at time zone fuso, (giorno + 1)::timestamp at time zone fuso);
  rimasti := private.giorni_per_confermare(giorno);

  return (
    with miei as (
      select a.*, lower(a.periodo) as inizio
      from public.appuntamenti a
      where a.stato <> 'annullato' and a.periodo && finestra and lower(a.periodo) <@ finestra
        and a.barbiere_id = any (case when proprietario then array(select b.id from public.barbieri b)
                                      else array[barbiere] end)
    )
    select jsonb_build_object(
      'giorno', giorno,
      'si_puo', giorno <= oggi and rimasti >= 0,
      'giorni_rimasti', rimasti,
      'non_iniziati', count(*) filter (where m.inizio > now()),
      'appuntamenti', coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id,
          'inizio', m.inizio,
          'fine', upper(m.periodo),
          'barbiere_id', m.barbiere_id,
          'barbiere', b.nome,
          'cliente_id', coalesce(p.id, k.id),
          'cliente', case when p.id is not null then private.nome_breve(p.nome, p.cognome)
                          when k.id is not null then private.nome_breve_scheda(k.nome, k.cognome) end,
          'servizio', s.nome,
          'stato', m.stato,
          'confermato', m.stato = 'svolto' or m.confermato_il is not null,
          -- Venuto, dà un timbro? No senza cliente, no a carta piena (T4-01), e no se il suo
          -- timbro è già stato consumato. Per chi è già svolto vale quello che è successo.
          'prende_timbro', coalesce(p.id, k.id) is not null
            and case when m.stato = 'svolto' then coalesce(t.quantita = 1, true)
                     else t.quantita is null and piena.si is null end,
          'carta_piena', case when m.stato = 'svolto' then coalesce(t.quantita = 0, false)
                              else t.quantita is null and piena.si is not null end,
          'versione', m.aggiornato_il)
        order by m.inizio, b.ordine, m.id) filter (where m.inizio <= now()), '[]'::jsonb))
    from miei m
    join public.barbieri b on b.id = m.barbiere_id
    join public.servizi s on s.id = m.servizio_id
    -- Ogni riga cerca i suoi dati da sola, dagli indici ("offset 0" impedisce a Postgres di
    -- riscriverle come join): il tempo non dipende da quante righe crede ci siano nelle tabelle.
    left join lateral (
      select x.id, x.nome, x.cognome from public.profili x where x.id = m.cliente_id offset 0
    ) p on true
    left join lateral (
      select x.id, x.nome, x.cognome from public.clienti_senza_app x where x.id = m.cliente_senza_app_id offset 0
    ) k on true
    -- Il movimento vivo di questo appuntamento, uno al più (indice unico).
    left join lateral (
      select x.quantita from private.movimenti_carta x
      where x.appuntamento_id = m.id and x.tipo = 'taglio' and x.annullato_il is null offset 0
    ) t on true
    left join lateral (
      select x.id from public.carte x where x.cliente_id = m.cliente_id
      union all
      select x.id from public.carte x where x.cliente_senza_app_id = m.cliente_senza_app_id
    ) c on true
    left join lateral (
      select true as si from public.premi x where x.carta_id = c.id and x.stato = 'pronto' limit 1
    ) piena on true
  );
end;
$$;

-- Il corpo è quello della 0040.
create or replace function private.orari_liberi_periodo(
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
language plpgsql
stable
set search_path = ''
set jit = off
-- Il piano di sempre: una funzione SQL non guarda i valori dei parametri quando pianifica, e il corpo
-- è scritto per non averne bisogno. Così il piano si fa una volta sola, alla prima chiamata.
set plan_cache_mode = force_generic_plan
as $$
#variable_conflict use_column
begin
  return query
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
end;
$$;

-- Come la 0043, ma legge gli orari solo dove servono.
create or replace function public.appuntamenti_fuori_orario(
  giorni integer default 60,
  dopo_inizio timestamptz default null,
  dopo_id uuid default null,
  quanti integer default 500
)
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
  -- Null per il proprietario (anche se è pure barbiere): vede tutti. Per il barbiere, lui solo.
  solo uuid;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if giorni is null or giorni not between 1 and 366
     or quanti is null or quanti not between 1 and 1000
     or (dopo_inizio is null) <> (dopo_id is null) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  if not (select private.e_proprietario()) then
    solo := private.barbiere_corrente();
    -- Staff senza scheda attiva (barbiere disattivato con il ruolo ancora dato): niente righe.
    if solo is null then
      return;
    end if;
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;

  return query
    with da_giudicare as materialized (
      select a.id, a.barbiere_id, a.periodo, a.cliente_id, a.creato_da,
             (lower(a.periodo) at time zone fuso)::date as giorno
      from public.appuntamenti a
      where a.stato = 'prenotato'
        and not a.fuori_orario_ok
        and (solo is null or a.barbiere_id = solo)
        and upper(a.periodo) > now()
        and lower(a.periodo) < (oggi + giorni)::timestamp at time zone fuso
        and (appuntamenti_fuori_orario.dopo_inizio is null
             or (lower(a.periodo), a.id) > (appuntamenti_fuori_orario.dopo_inizio, appuntamenti_fuori_orario.dopo_id))
    ),
    -- Gli orari solo di chi ha appuntamenti da giudicare e solo per i loro giorni: con tutti i
    -- barbieri su un anno intero, anche chi non lavora più qui costava quanto gli altri.
    fasce as (
      select f.* from private.fasce_effettive(
        (select coalesce(array_agg(distinct d.barbiere_id), '{}') from da_giudicare d),
        (select min(d.giorno) from da_giudicare d), (select max(d.giorno) from da_giudicare d)) f
    )
    select a.id, a.barbiere_id, lower(a.periodo), upper(a.periodo),
           (a.cliente_id is null or a.creato_da is distinct from a.cliente_id)
    from da_giudicare a
    where not exists (
        select 1 from fasce f
        where f.barbiere_id = a.barbiere_id
          and f.giorno = a.giorno
          and f.inizio <= (lower(a.periodo) at time zone fuso)::time
          and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
      )
    order by lower(a.periodo), a.id
    limit quanti;
end;
$$;

-- Chi parte da un database appena riempito ha subito statistiche vere.
analyze public.carte;
analyze public.premi;
analyze private.movimenti_carta;
