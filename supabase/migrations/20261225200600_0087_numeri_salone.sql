-- 0087 · Numeri del salone (T5-10): appuntamenti, non venuti, clienti nuovi e carte completate per
-- settimana, mese o anno, con il confronto a parità di tempo trascorso. Solo conteggi: nessun importo,
-- e per barbiere solo quanti appuntamenti (art. 4 dello Statuto dei lavoratori).

-- Senza, ogni lettura scorreva tutti gli appuntamenti del salone.
create index appuntamenti_inizio_idx on public.appuntamenti (lower(periodo)) where stato <> 'annullato';

-- `adesso` si passa solo nelle prove: l'app chiama numeri_salone.
create function private.numeri_salone_alle(periodo text, giorno date, adesso timestamptz)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  fuso text;
  locale timestamp;
  passo interval;
  -- Primo giorno del periodo, del successivo e del precedente.
  da date;
  dopo date;
  prima date;
  t_da timestamptz;
  t_dopo timestamptz;
  t_prima timestamptz;
  -- Fin dove arriva il confronto: la stessa ora della settimana (o del mese) prima.
  fino timestamptz;
  -- Da dove si conta il tempo trascorso: nell'anno dal mese, o dopo un 29 febbraio slitterebbe di un giorno.
  inizio timestamp;
  finito boolean;
  primo date;
  confronta boolean;
  risposta jsonb;
begin
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  locale := adesso at time zone fuso;
  giorno := coalesce(giorno, locale::date);
  passo := case periodo when 'settimana' then interval '1 week' when 'mese' then interval '1 month'
                        when 'anno' then interval '1 year' end;
  -- Prima del 2000 il salone non aveva l'app, e le date estreme non si possono spostare di un anno.
  if passo is null or giorno < '2000-01-01' or giorno > locale::date + 366 then
    perform private.rifiuta('parametri_non_validi', 'Periodo non valido');
  end if;
  da := date_trunc(case periodo when 'settimana' then 'week' when 'mese' then 'month' else 'year' end, giorno::timestamp)::date;
  if da > locale::date then
    perform private.rifiuta('parametri_non_validi', 'Periodo non valido');
  end if;
  dopo := (da + passo)::date;
  prima := (da - passo)::date;
  -- Prima le date del salone, poi gli istanti: la settimana del cambio dell'ora dura 167 o 169 ore.
  t_da := private.istante_locale(da::timestamp, fuso);
  t_dopo := private.istante_locale(dopo::timestamp, fuso);
  t_prima := private.istante_locale(prima::timestamp, fuso);
  finito := t_dopo <= adesso;
  inizio := case when periodo = 'anno' then date_trunc('month', locale) else da::timestamp end;
  -- Il 31 marzo si confronta con tutto febbraio, non con i primi giorni di marzo.
  fino := case when finito then t_da
               else private.istante_locale(least(inizio - passo + (locale - inizio),
                 case when periodo = 'anno' then inizio - passo + interval '1 month' else da::timestamp end), fuso) end;

  select (min(lower(a.periodo)) at time zone fuso)::date into primo
  from public.appuntamenti a where a.stato <> 'annullato' and lower(a.periodo) <= adesso;
  confronta := coalesce(primo < da, false);

  with righe as materialized (
    select a.stato, lower(a.periodo) as inizio, upper(a.periodo) as fine, a.barbiere_id, a.servizio_id,
           a.cliente_id, a.cliente_senza_app_id, lower(a.periodo) >= t_da as ora
    from public.appuntamenti a
    where a.stato <> 'annullato' and lower(a.periodo) >= t_prima and lower(a.periodo) < t_dopo
      and lower(a.periodo) <= adesso and (lower(a.periodo) >= t_da or lower(a.periodo) <= fino)
  ), primi as materialized (
    -- La prima volta di chi compare qui, in ordine dall'indice: con min() un anno costava cinque volte.
    select case when c.cliente_id is not null then
             (select lower(x.periodo) from public.appuntamenti x
              where x.cliente_id = c.cliente_id and x.stato = 'svolto' order by x.periodo limit 1)
           else (select lower(x.periodo) from public.appuntamenti x
                 where x.cliente_senza_app_id = c.cliente_senza_app_id and x.stato = 'svolto' order by x.periodo limit 1) end as il
    from (select distinct r.cliente_id, r.cliente_senza_app_id from righe r
          where r.stato = 'svolto' and num_nonnulls(r.cliente_id, r.cliente_senza_app_id) = 1) c
  ), gruppi as materialized (
    -- Gli appuntamenti si scorrono una volta sola: i conti sotto sommano poche centinaia di gruppi.
    select r.ora, r.stato, r.barbiere_id, r.servizio_id, r.stato = 'prenotato' and r.fine <= adesso as da_confermare,
           case when periodo = 'anno' then date_part('month', r.inizio at time zone fuso)
                else date_part('isodow', r.inizio at time zone fuso) end::integer as posto, count(*) as quanti
    from righe r group by 1, 2, 3, 4, 5, 6
  ), totali as (
    select o.ora, jsonb_build_object(
        'appuntamenti', coalesce(sum(r.quanti), 0),
        'svolti', coalesce(sum(r.quanti) filter (where r.stato = 'svolto'), 0),
        'mancati', coalesce(sum(r.quanti) filter (where r.stato = 'mancato'), 0),
        'da_confermare', coalesce(sum(r.quanti) filter (where r.da_confermare), 0),
        'clienti_nuovi', (select count(*) from primi p
                          where case when o.ora then p.il >= t_da and p.il < t_dopo else p.il >= t_prima and p.il < t_da and p.il <= fino end))
      || (select jsonb_build_object('carte_completate', count(*), 'carte_usate', count(*) filter (where m.stato = 'usato'))
          from public.premi m
          where m.stato <> 'tolto' and m.pronto_il <= adesso
            and m.pronto_il >= case when o.ora then t_da else t_prima end
            and m.pronto_il < case when o.ora then t_dopo else t_da end and (o.ora or m.pronto_il <= fino)) as conti
    from (values (true), (false)) o (ora) left join gruppi r on r.ora = o.ora
    group by o.ora
  ), servizi as (
    select r.servizio_id, s.nome, coalesce(sum(r.quanti) filter (where r.ora), 0) as ora,
           coalesce(sum(r.quanti) filter (where not r.ora), 0) as prima,
           row_number() over (order by coalesce(sum(r.quanti) filter (where r.ora), 0) desc, sum(r.quanti) desc, s.nome, r.servizio_id) as posto
    from gruppi r join public.servizi s on s.id = r.servizio_id
    group by r.servizio_id, s.nome
  )
  select jsonb_build_object(
    'periodo', periodo, 'da', da, 'a', dopo - 1, 'finito', finito, 'adesso', adesso, 'primo_giorno', primo,
    'totali', (select t.conti from totali t where t.ora),
    'confronto', case when confronta then jsonb_build_object(
      'da', prima, 'a', da - 1, 'fino_a', case when not finito then fino end,
      'totali', (select t.conti from totali t where not t.ora)) end,
    'per_giorno', case when periodo <> 'anno' then (
      select jsonb_agg(jsonb_build_object('giorno_settimana', g.n, 'appuntamenti', coalesce(x.ora, 0),
                                          'prima', case when confronta then coalesce(x.prima, 0) end) order by g.n)
      from generate_series(1, 7) g (n)
      left join (select r.posto as n, sum(r.quanti) filter (where r.ora) as ora, sum(r.quanti) filter (where not r.ora) as prima
                 from gruppi r group by 1) x on x.n = g.n) end,
    'per_mese', case when periodo = 'anno' then (
      select jsonb_agg(jsonb_build_object('mese', g.n, 'appuntamenti', coalesce(x.ora, 0),
                                          'prima', case when confronta then coalesce(x.prima, 0) end) order by g.n)
      from generate_series(1, 12) g (n)
      left join (select r.posto as n, sum(r.quanti) filter (where r.ora) as ora, sum(r.quanti) filter (where not r.ora) as prima
                 from gruppi r group by 1) x on x.n = g.n) end,
    'per_barbiere', coalesce((
      select jsonb_agg(jsonb_build_object('barbiere_id', x.barbiere_id, 'nome', b.nome, 'appuntamenti', x.ora,
                                          'prima', case when confronta then x.prima end)
                       order by x.ora desc, b.nome, b.id)
      from (select r.barbiere_id, coalesce(sum(r.quanti) filter (where r.ora), 0) as ora,
                   coalesce(sum(r.quanti) filter (where not r.ora), 0) as prima
            from gruppi r group by 1) x
      join public.barbieri b on b.id = x.barbiere_id), '[]'),
    -- I primi otto e, se ce ne sono, tutti gli altri insieme (senza id né nome).
    'per_servizio', coalesce((
      select jsonb_agg(jsonb_build_object('servizio_id', x.servizio_id, 'nome', x.nome, 'appuntamenti', x.ora,
                                          'prima', case when confronta then x.prima end) order by x.posto)
      from (select s.servizio_id, s.nome, s.ora, s.prima, s.posto from servizi s where s.posto <= 8
            union all
            select null, null, sum(s.ora)::bigint, sum(s.prima)::bigint, 9 from servizi s where s.posto > 8 having count(*) > 0) x), '[]'))
  into risposta;
  return risposta;
end;
$$;
comment on function private.numeri_salone_alle(text, date, timestamptz) is
  'I conti di numeri_salone a un istante dato, per le prove (0087).';

create function public.numeri_salone(periodo text, giorno date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  return private.numeri_salone_alle(periodo, giorno, now());
end;
$$;
comment on function public.numeri_salone(text, date) is
  'Proprietario: i conteggi di una settimana, un mese o un anno e il confronto a parità di tempo (0087). Nessun importo.';

revoke all on function private.numeri_salone_alle(text, date, timestamptz) from public, anon, authenticated;
revoke all on function public.numeri_salone(text, date) from public, anon;
grant execute on function public.numeri_salone(text, date) to authenticated;
