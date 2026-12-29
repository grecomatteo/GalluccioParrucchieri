-- Fasce che cominciano o finiscono in un'ora locale saltata dal cambio dell'ora (migrazione 0045):
-- prima la fascia diventava un intervallo rovesciato e orari_liberi andava in errore. Fusi provati:
-- Europe/Rome (salto di un'ora alle 2), America/Santiago (salto a mezzanotte) e
-- Australia/Lord_Howe (salto di mezz'ora alle 2). I giorni del salto si calcolano dalla tabella dei
-- fusi di Postgres: il test non dipende dalla data in cui gira. Fra un salto e il prossimo passano
-- anche 371 giorni: le conversioni si provano sempre, gli orari liberi (al più 366 giorni da oggi)
-- si saltano nei pochi giorni in cui il salto di quel fuso è più lontano.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(18);

update public.impostazioni_salone
set giorni_prenotabili = 365, passo_minuti = 15, minuti_preavviso = 60, fuso_orario = 'Europe/Rome';

-- Il primo giorno (da dopodomani in poi) in cui l'orologio salta avanti, per ogni fuso.
create temp table salti as
select distinct on (fuso) fuso, g as giorno
from unnest(array['Europe/Rome', 'America/Santiago', 'Australia/Lord_Howe']) fuso,
     generate_series(current_date + 2, current_date + 380, interval '1 day') d,
     lateral (select d::date as g) gg
where ((g + 1)::timestamp at time zone fuso) - (g::timestamp at time zone fuso) < interval '24 hours'
order by fuso, g;
select giorno as roma from salti where fuso = 'Europe/Rome' \gset
select giorno as santiago from salti where fuso = 'America/Santiago' \gset
select giorno as lord_howe from salti where fuso = 'Australia/Lord_Howe' \gset
select bool_or(giorno <= current_date + 363) filter (where fuso = 'Europe/Rome') as vicino_roma,
       bool_or(giorno <= current_date + 363) filter (where fuso = 'America/Santiago') as vicino_santiago,
       bool_or(giorno <= current_date + 363) filter (where fuso = 'Australia/Lord_Howe') as vicino_lord_howe
from salti \gset
grant select on salti to authenticated;

select is((select count(*) from salti), 3::bigint, 'c''è un giorno del salto per ognuno dei tre fusi');

-- ---------------------------------------------------------------------------------------------
-- private.istante_locale: un'ora che esiste come prima, una saltata al momento del salto.
select is(private.istante_locale(:'roma'::date + time '01:30', 'Europe/Rome'),
  (:'roma'::date + time '01:30') at time zone 'Europe/Rome', 'Roma, 1:30 (esiste): la conversione di sempre');
select is(private.istante_locale(:'roma'::date + time '02:30', 'Europe/Rome'),
  (:'roma'::date + time '03:00') at time zone 'Europe/Rome', 'Roma, 2:30 (saltata): il momento del salto, le 3:00');
select is(private.istante_locale(:'santiago'::date + time '00:30', 'America/Santiago'),
  (:'santiago'::date + time '01:00') at time zone 'America/Santiago', 'Santiago, 0:30 (saltata): le 1:00');
select is(private.istante_locale(:'lord_howe'::date + time '02:15', 'Australia/Lord_Howe'),
  (:'lord_howe'::date + time '02:30') at time zone 'Australia/Lord_Howe', 'Lord Howe, 2:15 (saltata): le 2:30');

-- Proprietà, ogni 5 minuti dei tre giorni del salto: l'istante non torna mai indietro quando l'ora
-- avanza, e per un'ora saltata è il primo minuto in cui l'orologio la supera.
create temp table prova_istanti as
select s.fuso, l, private.istante_locale(l, s.fuso) as i
from salti s, generate_series(s.giorno::timestamp, s.giorno + time '23:55', interval '5 minutes') l;
select is((select count(*) from (
    select i < lag(i) over (partition by fuso order by l) as indietro from prova_istanti) x where indietro),
  0::bigint, 'proprietà: l''istante non torna mai indietro quando l''ora locale avanza');
select is((select count(*) from prova_istanti
           where (i at time zone fuso) <> l
             and not ((i at time zone fuso) > l and ((i - interval '1 minute') at time zone fuso) < l)),
  0::bigint, 'proprietà: un''ora saltata vale il primo minuto in cui l''orologio la supera');
select is((select count(*) from prova_istanti where (i at time zone fuso) <> l),
  30::bigint, 'proprietà: le ore saltate provate sono 12 a Roma, 12 a Santiago e 6 a Lord Howe');

-- ---------------------------------------------------------------------------------------------
-- private.fascia_istanti: niente più intervalli rovesciati.
select is(private.fascia_istanti(:'santiago', '00:30', '01:15', 'America/Santiago'),
  tstzrange((:'santiago'::date + time '01:00') at time zone 'America/Santiago',
            (:'santiago'::date + time '01:15') at time zone 'America/Santiago'),
  'Santiago, fascia 0:30–1:15: dalle 1:00 alle 1:15 (prima era un errore)');
select is(isempty(private.fascia_istanti(:'santiago', '00:00', '00:45', 'America/Santiago')), true,
  'Santiago, fascia tutta dentro il salto: vuota');
select is(private.fascia_istanti(:'roma', '01:00', '04:00', 'Europe/Rome'),
  tstzrange((:'roma'::date + time '01:00') at time zone 'Europe/Rome',
            (:'roma'::date + time '04:00') at time zone 'Europe/Rome'),
  'Roma, fascia notturna che attraversa il salto: come prima');
select is((select count(*) from salti s,
             generate_series(0, 94) a, generate_series(1, 95) b,
             lateral (select private.fascia_istanti(s.giorno, time '00:00' + a * interval '15 minutes',
                                                    time '00:00' + b * interval '15 minutes', s.fuso) as f) x
           where a < b and (isempty(x.f) or lower(x.f) is not null) is not true),
  0::bigint, 'ogni fascia di ogni giorno del salto, ogni 15 minuti: un intervallo valido');

-- ---------------------------------------------------------------------------------------------
-- Orari liberi e prenotazione nei giorni del salto, con una fascia che comincia nell'ora saltata.
select tests.crea_utente('anna@example.com') as anna \gset
insert into public.barbieri (nome, ordine) values ('Notte', 1) returning id as notte \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'notte', :'taglio');
-- Il salto è sempre di domenica in questi fusi; le fasce valgono per tutti e tre.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
values (:'notte', 7, '00:30', '02:00'), (:'notte', 7, '02:15', '04:00');

create function pg_temp.ore(giorno date, fuso text) returns text language sql as $$
  select coalesce(string_agg(to_char(o.inizio at time zone fuso, 'HH24:MI'), ' ' order by o.inizio), '')
  from public.orari_liberi((select id from public.servizi), (select id from public.barbieri), giorno, 1) o;
$$;
-- Equivalenza con il trigger, un inizio ogni 5 minuti del giorno.
create function pg_temp.equivalenza(giorno date, fuso text) returns setof text language plpgsql as $$
declare
  t timestamptz;
  mostrato boolean;
  accettato boolean;
begin
  for t in select generate_series(giorno::timestamp at time zone fuso,
                                  ((giorno + 1)::timestamp at time zone fuso) - interval '1 minute',
                                  interval '5 minutes') loop
    mostrato := exists (select 1 from public.orari_liberi((select id from public.servizi), null, giorno, 1) o
                        where o.inizio = t);
    begin
      insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
      values ((select id from public.barbieri), (select id from public.servizi), tstzrange(t, null, '[)'));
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
grant execute on all functions in schema pg_temp to authenticated;

\if :vicino_santiago
update public.impostazioni_salone set fuso_orario = 'America/Santiago';
select tests.come(:'anna');
select is(pg_temp.ore(:'santiago', 'America/Santiago'), '01:00 01:30 02:15 02:45 03:00 03:30',
  'Santiago: dopo il salto di mezzanotte gli orari dalle 1:00, senza errore');
select is_empty(format($$select * from pg_temp.equivalenza(%L, 'America/Santiago')$$, :'santiago'),
  'Santiago: equivalenza con il trigger nel giorno del salto');
select tests.come_amministratore();
\else
select skip('il salto di America/Santiago è oltre i giorni prenotabili', 2);
\endif

\if :vicino_lord_howe
update public.impostazioni_salone set fuso_orario = 'Australia/Lord_Howe';
select tests.come(:'anna');
-- La fascia 0:30–2:00 finisce proprio all'ora saltata: le 1:30 non escono perché la fine (le 2:00)
-- l'orologio la segna come 2:30, oltre la fascia; il trigger fa lo stesso (orario_prenotabile, 0026).
select is(pg_temp.ore(:'lord_howe', 'Australia/Lord_Howe'), '00:30 01:00 02:30 03:00 03:30',
  'Lord Howe: la fascia delle 2:15 comincia alle 2:30, dopo il salto di mezz''ora');
select is_empty(format($$select * from pg_temp.equivalenza(%L, 'Australia/Lord_Howe')$$, :'lord_howe'),
  'Lord Howe: equivalenza con il trigger nel giorno del salto');
select tests.come_amministratore();
\else
select skip('il salto di Australia/Lord_Howe è oltre i giorni prenotabili', 2);
\endif

\if :vicino_roma
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';
select tests.come(:'anna');
select is(pg_temp.ore(:'roma', 'Europe/Rome'), '00:30 01:00 03:00 03:30',
  'Roma: la fascia delle 2:15 comincia alle 3:00');
select is_empty(format($$select * from pg_temp.equivalenza(%L, 'Europe/Rome')$$, :'roma'),
  'Roma: equivalenza con il trigger nel giorno del salto');
select tests.come_amministratore();
\else
select skip('il salto di Europe/Rome è oltre i giorni prenotabili', 2);
\endif

select * from finish();
rollback;
