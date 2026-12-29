-- Durata per barbiere e niente buchi inutilizzabili (migrazione 0040): la colonna e chi la scrive;
-- la durata del barbiere negli orari liberi (anche "Chiunque" e il primo posto libero), nella
-- prenotazione del cliente, negli appuntamenti dello staff, nel cambio di barbiere e negli
-- appuntamenti fissi; gli appuntamenti già presi non cambiano. La regola dei buchi: casi della
-- funzione, giornata vuota, accanto a un appuntamento, spazio troppo corto, fine fascia, rifiuto
-- del trigger con il suo codice, staff senza vincolo ma con l'avviso, equivalenza con il trigger
-- anche nei giorni del cambio dell'ora. Le corse tra prenotazioni vicine sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(61);

update public.impostazioni_salone
set giorni_prenotabili = 365, passo_minuti = 15, minuti_preavviso = 60, fuso_orario = 'Europe/Rome';

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('eva@example.com') as eva \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

-- Il caso del salone: tre barbieri fanno il taglio in 30 minuti, uno (Lento) in 45. Paolo fa anche
-- la barba (20 minuti): il suo servizio più breve è quello.
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Paolo', 2) returning id as paolo \gset
insert into public.barbieri (nome, ordine) values ('Lento', 3) returning id as lento \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 20, 1000) returning id as barba \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id, durata_minuti) values
  (:'marco', :'taglio', null), (:'paolo', :'taglio', null), (:'paolo', :'barba', null),
  (:'lento', :'taglio', 45);
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'marco', :'paolo', :'lento']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);
-- Lento la domenica anche di notte, 1–4, per il cambio dell'ora.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
values (:'lento', 7, '01:00', '04:00');

-- Il primo lunedì fra almeno tre giorni, e le prossime domeniche del cambio dell'ora a Roma
-- (entro i 365 giorni prenotabili: fra una e la stessa dell'anno dopo ne passano anche 371, e in quei
-- pochi giorni la prova si salta).
create temp table rif as
select current_date + 3 + (8 - extract(isodow from current_date + 3)::int) % 7 as giorno;
select giorno from rif \gset
create temp table cambi_ora as
select distinct on (tipo) tipo, g as giorno
from generate_series(0, 362) n, lateral (select current_date + 2 + n as g) gg,
     lateral (select g::timestamp - (g::timestamp at time zone 'Europe/Rome' at time zone 'UTC') as prima,
                     (g + 1)::timestamp - ((g + 1)::timestamp at time zone 'Europe/Rome' at time zone 'UTC') as dopo) o,
     lateral (select case when dopo > prima then 'legale' else 'solare' end as tipo) t
where prima <> dopo
order by tipo, g;
select max(giorno) filter (where tipo = 'legale') as legale, max(giorno) filter (where tipo = 'solare') as solare,
       count(*) filter (where tipo = 'legale') > 0 as prova_legale,
       count(*) filter (where tipo = 'solare') > 0 as prova_solare
from cambi_ora \gset
grant select on rif, cambi_ora to authenticated;

create function pg_temp.alle(ore text, giorni int default 0) returns timestamptz language sql as
  $$ select ((giorno + giorni)::timestamp + ore::time) at time zone 'Europe/Rome' from rif $$;
create function pg_temp.prenota(barbiere uuid, servizio uuid, inizio timestamptz) returns void language sql as $$
  insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (barbiere, servizio, tstzrange(inizio, null, '[)'));
$$;
create function pg_temp.ore(servizio uuid, barbiere uuid, giorno date) returns text language sql as $$
  select coalesce(string_agg(to_char(inizio at time zone 'Europe/Rome', 'HH24:MI'), ' ' order by inizio), '')
  from public.orari_liberi(servizio, barbiere, giorno, 1);
$$;
create function pg_temp.hint_di(sql text) returns text language plpgsql as $$
declare h text;
begin
  execute sql;
  return 'nessun errore';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return h;
end;
$$;
-- Equivalenza tra orari_liberi e trigger (come in 0011), ogni 5 minuti, per ogni barbiere.
create function pg_temp.equivalenza(servizio uuid, dal date, giorni int)
returns setof text
language plpgsql
as $$
declare
  b uuid;
  t timestamptz;
  mostrato boolean;
  accettato boolean;
begin
  for b in select bs.barbiere_id from public.barbieri_servizi bs where bs.servizio_id = servizio loop
    for t in select generate_series((dal::timestamp at time zone 'Europe/Rome'),
                                    ((dal + giorni)::timestamp at time zone 'Europe/Rome') - interval '1 minute',
                                    interval '5 minutes') loop
      mostrato := exists (select 1 from public.orari_liberi(servizio, null, dal, giorni) o
                          where o.barbiere_id = b and o.inizio = t);
      begin
        perform pg_temp.prenota(b, servizio, t);
        raise exception using errcode = 'P0002', message = 'annulla';
      exception when others then
        accettato := (sqlstate = 'P0002');
      end;
      if mostrato <> accettato then
        return next format('%s %s mostrato=%s accettato=%s', b, t, mostrato, accettato);
      end if;
    end loop;
  end loop;
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Equivalenza per lo spostamento: ogni orario mostrato con ignora si sposta, ogni altro no.
create function pg_temp.equivalenza_sposta(app uuid, servizio uuid, barbiere uuid, giorno date)
returns setof text
language plpgsql
as $$
declare
  t timestamptz;
  mostrato boolean;
  accettato boolean;
  attuale timestamptz := (select lower(periodo) from public.appuntamenti where id = app);
  attuale_barbiere uuid := (select barbiere_id from public.appuntamenti where id = app);
begin
  for t in select generate_series((giorno::timestamp at time zone 'Europe/Rome'),
                                  ((giorno + 1)::timestamp at time zone 'Europe/Rome') - interval '1 minute',
                                  interval '5 minutes') loop
    continue when t = attuale and barbiere = attuale_barbiere;
    mostrato := exists (select 1 from public.orari_liberi(servizio, barbiere, giorno, 1, app) o where o.inizio = t);
    begin
      perform public.sposta_appuntamento(app, t, barbiere);
      raise exception using errcode = 'P0002', message = 'annulla';
    exception when others then
      accettato := (sqlstate = 'P0002');
    end;
    if mostrato <> accettato then
      return next format('%s mostrato=%s accettato=%s', t, mostrato, accettato);
    end if;
  end loop;
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- La colonna e chi la scrive.
select has_column('public', 'barbieri_servizi', 'durata_minuti', 'barbieri_servizi ha la durata del barbiere');
select throws_ok(format('update public.barbieri_servizi set durata_minuti = 4 where barbiere_id = %L', :'marco'),
  '23514', null, 'una durata sotto i 5 minuti è rifiutata');
select throws_ok(format('update public.barbieri_servizi set durata_minuti = 481 where barbiere_id = %L', :'marco'),
  '23514', null, 'una durata sopra le 8 ore è rifiutata');
select tests.come(:'anna');
update public.barbieri_servizi set durata_minuti = 5 where barbiere_id = :'lento';
select tests.come_amministratore();
select is((select durata_minuti from public.barbieri_servizi where barbiere_id = :'lento'), 45,
  'il cliente non cambia la durata di un barbiere');
select tests.come(:'luigi');
update public.barbieri_servizi set durata_minuti = 25 where barbiere_id = :'paolo' and servizio_id = :'barba';
select tests.come_amministratore();
select is((select durata_minuti from public.barbieri_servizi where barbiere_id = :'paolo' and servizio_id = :'barba'), 25,
  'il proprietario la cambia');
update public.barbieri_servizi set durata_minuti = null where barbiere_id = :'paolo' and servizio_id = :'barba';

select is(private.durata(:'lento', :'taglio'), 45, 'durata: quella del barbiere, se c''è');
select is(private.durata(:'marco', :'taglio'), 30, 'durata: altrimenti quella del servizio');
select is(private.durata_minima(:'paolo'), interval '20 minutes', 'il servizio più breve di Paolo è la barba');
select is(private.durata_minima(:'lento'), interval '45 minutes', 'il servizio più breve di Lento è il suo taglio');

-- ---------------------------------------------------------------------------------------------
-- La regola, da sola: un lunedì lontano, griglia ogni 15 minuti dalle 9.
create function pg_temp.r(da text, a text) returns tstzrange language sql as
  $$ select tstzrange(('2030-01-07 ' || da)::timestamptz, ('2030-01-07 ' || a)::timestamptz) $$;
create function pg_temp.buco(libero tstzrange, periodo tstzrange, minimo int) returns boolean language sql as
  $$ select private.buco_inutile(libero, periodo, '2030-01-07 09:00'::timestamptz, interval '15 minutes',
                                 make_interval(mins => minimo), now()) $$;
select is(pg_temp.buco(pg_temp.r('09:00', '13:00'), pg_temp.r('09:00', '09:30'), 30), false,
  'regola: attaccato all''inizio, il resto serve');
select is(pg_temp.buco(pg_temp.r('09:00', '13:00'), pg_temp.r('09:15', '09:45'), 30), true,
  'regola: 15 minuti prima con il servizio più breve di 30 sono un buco');
select is(pg_temp.buco(pg_temp.r('09:00', '13:00'), pg_temp.r('09:45', '10:15'), 30), false,
  'regola: 45 minuti prima, un servizio da 30 ci sta');
select is(pg_temp.buco(pg_temp.r('09:20', '13:00'), pg_temp.r('09:45', '10:05'), 20), true,
  'regola: 25 minuti prima sono lunghi abbastanza ma nessun orario della griglia li usa (9:30 + 20 > 9:45)');
select is(pg_temp.buco(pg_temp.r('09:20', '13:00'), pg_temp.r('09:30', '09:50'), 20), false,
  'regola: il primo orario della griglia nello spazio va bene (l''avanzo prima è inevitabile)');
select is(pg_temp.buco(pg_temp.r('09:20', '10:10'), pg_temp.r('09:30', '10:00'), 20), false,
  'regola: l''unico orario possibile in uno spazio stretto va bene');
select is(pg_temp.buco(pg_temp.r('10:30', '11:15'), pg_temp.r('10:45', '11:15'), 30), false,
  'regola: spazio troppo corto, l''ultimo orario possibile va bene');
select is(pg_temp.buco(pg_temp.r('09:00', '11:00'), pg_temp.r('09:15', '09:45'), 30), true,
  'regola: spazio non troppo corto, nel mezzo con un avanzo inutile no');
-- Spazi in cui il servizio ci sta una volta sola ma non lascia avanzi utili (revisione critica
-- della 0040): prima non usciva nessun orario, ora il primo e l'ultimo.
select is(pg_temp.buco(pg_temp.r('10:00', '10:40'), pg_temp.r('10:00', '10:20'), 20), false,
  'regola: barba da 20 in uno spazio di 40 minuti, il primo orario va bene');
select is(pg_temp.buco(pg_temp.r('10:00', '10:40'), pg_temp.r('10:15', '10:35'), 20), false,
  'regola: e anche l''ultimo');
select is(pg_temp.buco(pg_temp.r('10:00', '11:00'), pg_temp.r('10:00', '10:40'), 20), false,
  'regola: sfumatura da 40 in uno spazio di 60 minuti, il primo orario va bene');
select is(pg_temp.buco(pg_temp.r('10:00', '11:00'), pg_temp.r('10:15', '10:55'), 20), false,
  'regola: e anche l''ultimo');
-- Proprietà, su più di 40.000 spazi (passo, durata, servizio più breve, inizio e lunghezza dello
-- spazio): dove il servizio ci sta almeno un orario esce, e un orario che lascia un avanzo
-- inutile esce solo se nessun orario dello spazio li lascia tutti utili.
create temp table spazi_prova as
with par as (
  select p, d, m, o, l
  from unnest(array[5, 10, 15, 20, 30, 45, 60]) p, unnest(array[20, 30, 40, 45, 50, 60, 90]) d,
       unnest(array[15, 20, 30, 45]) m, generate_series(0, 55, 5) o, generate_series(15, 300, 5) l
  where m <= d and o < p and l >= d
), base as (select '2030-01-07 08:00+00'::timestamptz g)
select p, d, m, o, l, s,
  private.buco_inutile(tstzrange(g + make_interval(mins => 180 + o), g + make_interval(mins => 180 + o + l)),
    tstzrange(s, s + make_interval(mins => d)), g, make_interval(mins => p), make_interval(mins => m), now()) as buco,
  -- Avanzi tutti utili, contati a parte in minuti dall'inizio della griglia: primo orario, ultimo,
  -- avanzo prima e primo orario dopo la fine.
  (x.k <= x.primo or x.primo + m <= x.k)
    and (x.k >= x.ultimo or p * ceil((x.k + d)::numeric / p) + m <= 180 + o + l) as utili
from par, base,
  lateral generate_series(g + make_interval(mins => p * ceil((180 + o)::numeric / p)::int),
                          g + make_interval(mins => 180 + o + l - d), make_interval(mins => p)) s,
  lateral (select extract(epoch from s - g) / 60 as k,
                  p * ceil((180 + o)::numeric / p) as primo,
                  p * floor((180 + o + l - d)::numeric / p) as ultimo) x;
select is((select count(*) from (select 1 from spazi_prova group by p, d, m, o, l having bool_and(buco)) x),
  0::bigint, 'proprietà: in ogni spazio in cui il servizio ci sta esce almeno un orario');
select is((select count(*) from (select 1 from spazi_prova group by p, d, m, o, l
                                 having bool_or(utili) and bool_or(not buco and not utili)) x),
  0::bigint, 'proprietà: se un orario lascia avanzi tutti utili, escono solo orari così');
-- Vicino ad adesso conta il primo orario che il cliente può scegliere (preavviso): con il solo
-- orario senza avanzi inutili dentro il preavviso, escono gli altri due estremi.
select is((select count(*) from (
    select 1
    from unnest(array[5, 10, 15, 30]) p, unnest(array[20, 30, 45, 60]) d, unnest(array[20, 30, 45]) m,
         generate_series(0, 60, 7) x, generate_series(20, 200, 5) l,
         lateral (select date_trunc('hour', now()) - interval '2 hours' as g, now() as t) b,
         lateral generate_series(b.g + make_interval(secs => 60 * p * ceil(extract(epoch from b.t + interval '30 minutes' - b.g) / (60 * p))),
                                 b.t + make_interval(mins => l - d), make_interval(mins => p)) s
    where m <= d
    group by p, d, m, x, l
    having bool_and(private.buco_inutile(tstzrange(b.t - make_interval(mins => x), b.t + make_interval(mins => l)),
             tstzrange(s, s + make_interval(mins => d)), b.g, make_interval(mins => p), make_interval(mins => m),
             b.t + interval '30 minutes'))) x),
  0::bigint, 'proprietà: anche negli spazi cominciati nel passato, con il preavviso');

-- Uno spazio cominciato due ore fa: conta da adesso. g è il primo quarto d'ora da adesso.
select to_timestamp(ceil(extract(epoch from now()) / 900) * 900) as g \gset
select is(private.buco_inutile(tstzrange(:'g'::timestamptz - interval '2 hours', :'g'::timestamptz + interval '5 hours'),
    tstzrange(:'g', :'g'::timestamptz + interval '30 minutes'),
    date_trunc('day', now()), interval '15 minutes', interval '30 minutes', now()),
  false, 'regola: in uno spazio cominciato nel passato il primo orario da adesso va bene');
select is(private.buco_inutile(tstzrange(:'g'::timestamptz - interval '2 hours', :'g'::timestamptz + interval '5 hours'),
    tstzrange(:'g'::timestamptz + interval '15 minutes', :'g'::timestamptz + interval '45 minutes'),
    date_trunc('day', now()), interval '15 minutes', interval '30 minutes', now()),
  true, 'regola: e quello dopo lascerebbe un quarto d''ora inutile');

-- ---------------------------------------------------------------------------------------------
-- Orari liberi con la durata del barbiere e senza buchi.
select tests.come(:'anna');
select is(pg_temp.ore(:'taglio', :'marco', :'giorno'),
  '09:00 09:30 09:45 10:00 10:15 10:30 10:45 11:00 11:15 11:30 11:45 12:00 12:30 15:00 15:30 15:45 16:00 16:15 16:30 16:45 17:00 17:15 17:30 17:45 18:00 18:30',
  'Marco, giornata vuota: niente 9:15 né 12:15 (lascerebbero 15 minuti)');
select is(pg_temp.ore(:'taglio', :'lento', :'giorno'),
  '09:00 09:45 10:00 10:15 10:30 10:45 11:00 11:15 11:30 12:15 15:00 15:45 16:00 16:15 16:30 16:45 17:00 17:15 17:30 18:15',
  'Lento, giornata vuota: 45 minuti, e gli avanzi sono nulli o di almeno 45');
select ok((select bool_and(o.fine - o.inizio = interval '45 minutes')
           from public.orari_liberi(:'taglio', :'lento', :'giorno', 1) o),
  'gli orari di Lento finiscono dopo 45 minuti');
select ok((select bool_and(o.fine - o.inizio = case when o.barbiere_id = :'lento' then interval '45 minutes'
                                                    else interval '30 minutes' end)
           and count(distinct o.barbiere_id) = 3
           from public.orari_liberi(:'taglio', null, :'giorno', 1) o),
  'Chiunque: ogni barbiere con la sua durata');
select ok((select bool_and(o.fine - o.inizio = case when o.barbiere_id = :'lento' then interval '45 minutes'
                                                    else interval '30 minutes' end)
           and count(*) = 3
           from public.primi_posti_liberi(:'taglio') o),
  'primo posto libero: la fine con la durata di ogni barbiere');

-- La prenotazione del cliente.
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'lento', :'taglio', pg_temp.alle('09:00')),
  'anna prenota il taglio con Lento alle 9');
select tests.come_amministratore();
select is((select upper(periodo) - lower(periodo) from public.appuntamenti where cliente_id = :'anna'),
  interval '45 minutes', 'l''appuntamento dura 45 minuti');
select is((select prezzo_centesimi from public.appuntamenti where cliente_id = :'anna'), 1800,
  'il prezzo è quello del servizio, uguale per tutti');
select tests.come_amministratore();
select id as anna_app from public.appuntamenti where cliente_id = :'anna' \gset
select tests.come(:'anna');
select is_empty(format($$select * from pg_temp.equivalenza_sposta(%L, %L, %L, %L)$$, :'anna_app', :'taglio', :'lento', :'giorno'),
  'spostamento con Lento: lo spazio si calcola senza l''appuntamento da spostare, come nel trigger');
select is_empty(format($$select * from pg_temp.equivalenza_sposta(%L, %L, %L, %L)$$, :'anna_app', :'taglio', :'marco', :'giorno'),
  'spostamento su Marco: durata e buchi di Marco');
select tests.come(:'bruno');
select ok(pg_temp.ore(:'taglio', :'lento', :'giorno') like '09:45 10:30 %',
  'dopo l''appuntamento delle 9: attaccato (9:45) o dopo almeno 45 minuti (10:30)');
select is(pg_temp.hint_di(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', pg_temp.alle('09:15'))),
  'lascia_buco', 'il trigger rifiuta le 9:15 con Marco (lascia_buco)');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', pg_temp.alle('12:15')),
  'P0001', 'Questo orario non è più disponibile: scegline un altro', 'e le 12:15 (15 minuti prima della chiusura)');
select tests.come_amministratore();

-- Uno spazio troppo corto tra due appuntamenti del salone: 10:30–11:15 per Marco (45 minuti).
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Primo'), :'marco', :'taglio', tstzrange(pg_temp.alle('10:00', 1), pg_temp.alle('10:30', 1))),
       (tests.crea_senza_app('Secondo'), :'marco', :'taglio', tstzrange(pg_temp.alle('11:15', 1), pg_temp.alle('11:45', 1)));
select tests.come(:'eva');
select ok(pg_temp.ore(:'taglio', :'marco', (:'giorno'::date + 1)) like '09:00 09:30 10:30 10:45 11:45 %',
  'spazio troppo corto: attaccato a un''estremità (10:30 o 10:45), mai 9:15 o 9:45');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 2)$$, :'taglio', :'giorno'),
  'equivalenza con il trigger per il taglio: durata per barbiere e buchi, con appuntamenti');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', (:'giorno'::date + 1)),
  'equivalenza con il trigger per la barba');

-- Uno spazio di 40 minuti tra due appuntamenti di Paolo: la barba (20) esce alle 10:00 e alle 10:15.
select tests.come_amministratore();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Terzo'), :'paolo', :'taglio', tstzrange(pg_temp.alle('09:30', 4), pg_temp.alle('10:00', 4))),
       (tests.crea_senza_app('Quarto'), :'paolo', :'taglio', tstzrange(pg_temp.alle('10:40', 4), pg_temp.alle('11:10', 4)));
select tests.come(:'eva');
select ok(pg_temp.ore(:'barba', :'paolo', (:'giorno'::date + 4)) like '09:00 10:00 10:15 11:15 %',
  'spazio di 40 minuti: la barba esce al primo e all''ultimo orario (prima non usciva)');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', (:'giorno'::date + 4)),
  'equivalenza con il trigger nello spazio stretto');

-- Una chiusura come bordo dello spazio: Marco assente fino alle 10:10.
select tests.come_amministratore();
insert into public.chiusure (barbiere_id, periodo) values (:'marco', tstzrange(pg_temp.alle('09:00', 3), pg_temp.alle('10:10', 3)));
select tests.come(:'eva');
select ok(pg_temp.ore(:'taglio', :'marco', (:'giorno'::date + 3)) like '10:15 10:45 11:00 %',
  'dopo una chiusura alle 10:10: 10:15 (primo orario), non 10:30 (resterebbero 10:15–10:30), sì 10:45');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'taglio', (:'giorno'::date + 3)),
  'equivalenza con il trigger con una chiusura come bordo');

-- Il cambio dell'ora: la notte di Lento, dalle 1 alle 4, il giorno dell'ora legale dura due ore.
\if :prova_legale
select ok(pg_temp.ore(:'taglio', :'lento', :'legale') like '01:00 03:15 %',
  'ora legale: 1:00 e 3:15 (45 minuti veri), niente buchi nella notte accorciata');
select is((select o.fine - o.inizio from public.orari_liberi(:'taglio', :'lento', :'legale', 1) o
           order by o.inizio limit 1), interval '45 minutes',
  'ora legale: la fine è 45 minuti dopo, anche se l''orologio salta un''ora');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'taglio', :'legale'),
  'equivalenza con il trigger nel giorno dell''ora legale');
\else
select skip('la prossima ora legale è oltre i giorni prenotabili', 3);
\endif
\if :prova_solare
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'taglio', :'solare'),
  'equivalenza con il trigger nel giorno dell''ora solare');
\else
select skip('la prossima ora solare è oltre i giorni prenotabili', 1);
\endif
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Lo staff: nessun vincolo, l'avviso sì.
select tests.come(:'luigi');
select is((select o.lascia_buco from public.orari_liberi_salone(:'taglio', :'marco', (:'giorno'::date + 2)) o
           where o.inizio = pg_temp.alle('09:15', 2)), true, 'staff: le 9:15 escono, con lascia_buco');
select is((select o.lascia_buco from public.orari_liberi_salone(:'taglio', :'marco', (:'giorno'::date + 2)) o
           where o.inizio = pg_temp.alle('09:00', 2)), false, 'staff: le 9:00 senza avviso');
select is((select o.fine - o.inizio from public.orari_liberi_salone(:'taglio', :'lento', (:'giorno'::date + 2)) o
           limit 1), interval '45 minutes', 'staff: la fine con la durata del barbiere');
select public.salone_nuovo_appuntamento(null, null, '{"nome": "Walter"}', :'taglio', :'marco',
  pg_temp.alle('09:15', 2)) as walter \gset
select is((select upper(periodo) - lower(periodo) from public.appuntamenti where id = :'walter'),
  interval '30 minutes', 'staff: prenota le 9:15 lo stesso, 30 minuti con Marco');

-- Cambio di barbiere: la fine cambia con la durata del nuovo, il prezzo no.
select public.salone_modifica_appuntamento(:'walter', pg_temp.alle('10:00', 2), :'lento', :'taglio', false,
  (select aggiornato_il from public.appuntamenti where id = :'walter'));
select is((select upper(periodo) - lower(periodo) from public.appuntamenti where id = :'walter'),
  interval '45 minutes', 'passato a Lento: 45 minuti');
select is((select prezzo_centesimi from public.appuntamenti where id = :'walter'), 1800, 'il prezzo resta');
select tests.come_amministratore();
update public.barbieri_servizi set durata_minuti = 50 where barbiere_id = :'lento';
select tests.come(:'luigi');
select public.salone_modifica_appuntamento(:'walter', pg_temp.alle('11:00', 2), :'lento', :'taglio', false,
  (select aggiornato_il from public.appuntamenti where id = :'walter'));
select is((select upper(periodo) - lower(periodo) from public.appuntamenti where id = :'walter'),
  interval '45 minutes', 'stesso barbiere, solo l''ora: la durata scritta resta anche se intanto è cambiata');
select public.salone_modifica_appuntamento(:'walter', pg_temp.alle('11:00', 2), :'paolo', :'barba', false,
  (select aggiornato_il from public.appuntamenti where id = :'walter'));
select is((select array[extract(epoch from upper(periodo) - lower(periodo))::int / 60, prezzo_centesimi]
           from public.appuntamenti where id = :'walter'), array[20, 1000],
  'servizio diverso: durata del barbiere e prezzo del servizio nuovo');
select tests.come_amministratore();
select is((select upper(periodo) - lower(periodo) from public.appuntamenti where cliente_id = :'anna'),
  interval '45 minutes', 'gli appuntamenti già presi non cambiano quando cambia la durata');
update public.barbieri_servizi set durata_minuti = 45 where barbiere_id = :'lento';

-- ---------------------------------------------------------------------------------------------
-- Appuntamenti fissi con la durata del barbiere.
select tests.crea_senza_app('Fisso') as fisso \gset
select tests.come(:'luigi');
select ok((select count(*) = 4 and bool_and((d ->> 'fine')::timestamptz - (d ->> 'inizio')::timestamptz = interval '45 minutes')
           from json_array_elements(public.anteprima_serie(null, :'fisso', :'taglio', :'lento',
             pg_temp.alle('15:00', 3), 1, (:'giorno'::date + 24)) -> 'date') d),
  'anteprima della serie con Lento: ogni data dura 45 minuti');
select public.crea_serie(null, :'fisso', :'taglio', :'lento', pg_temp.alle('15:00', 3), 1, (:'giorno'::date + 24)) ->> 'serie_id' as serie \gset
select tests.come_amministratore();
select ok((select count(*) = 4 and bool_and(upper(periodo) - lower(periodo) = interval '45 minutes')
           from public.appuntamenti where serie_id = :'serie'),
  'le quattro date della serie con Lento durano 45 minuti');

select * from finish();
rollback;
