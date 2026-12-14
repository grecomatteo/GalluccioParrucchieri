-- Orari liberi (migrazione 0020): chi può chiederli, cosa restituiscono, le regole sull'orario
-- (fasce, passo, chiusure, preavviso, giorni prenotabili, ora legale, mezzanotte) e
-- l'equivalenza con il trigger: un orario mostrato si prenota, uno non mostrato no.
-- L'equivalenza su impostazioni casuali e sotto carico è in npm run db:stress.
begin;
-- current_date nel fuso del salone: verso mezzanotte la data UTC è ancora quella di ieri.
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(73);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('eva@example.com') as eva \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Paolo', 2) returning id as paolo \gset
insert into public.barbieri (nome, ordine) values ('Gino', 3) returning id as gino \gset
insert into public.barbieri (nome, ordine, attivo) values ('Spento', 4, false) returning id as spento \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 60, 4000) returning id as colore \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, attivo) values ('Vecchio', 30, 1000, false) returning id as vecchio \gset
-- Marco e Paolo fanno tutto; Gino solo taglio e barba; lo Spento fa tutto ma è disattivato.
insert into public.barbieri_servizi
select b, s from unnest(array[:'marco', :'paolo', :'spento']::uuid[]) b,
                 unnest(array[:'taglio', :'colore', :'barba', :'vecchio']::uuid[]) s;
insert into public.barbieri_servizi values (:'gino', :'taglio'), (:'gino', :'barba');
-- Marco e Paolo: tutti i giorni 9–13 e 15–19; Marco la domenica anche di notte, 1–4, per l'ora legale.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'marco', :'paolo', :'spento']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
values (:'marco', 7, '01:00', '04:00');
-- Gino, tutti i giorni, fasce strane: il passo non divide la fascia (9–10:10), una fascia di un
-- solo passo (11–11:30), una più corta del taglio (12–12:20) seguita subito da un'altra (12:20–12:50),
-- una che arriva a mezzanotte (24:00).
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select :'gino', g, f.i, f.f
from generate_series(1, 7) g,
     (values (time '09:00', time '10:10'), (time '11:00', time '11:30'), (time '12:00', time '12:20'),
             (time '12:20', time '12:50'), (time '23:00', time '24:00')) f (i, f);

-- Un giorno di riferimento: il primo lunedì fra almeno tre giorni (così i tre giorni usati non
-- cadono di domenica, quando Marco lavora anche di notte). Poi le prossime due domeniche del cambio
-- dell'ora (ultima domenica di marzo e di ottobre), calcolate da oggi: il test non invecchia.
create temp table rif as
select current_date + 3 + (8 - extract(isodow from current_date + 3)::int) % 7 as giorno;
grant select on rif to authenticated;
select giorno from rif \gset
-- Per l'ora legale servono un giorno del passaggio all'ora legale e uno del ritorno all'ora solare
-- entro 300 giorni (dentro i 365 prenotabili per tutta la giornata, a qualunque ora giri il
-- test): Roma (fine marzo, fine ottobre) o, se il suo è troppo lontano, Sydney, che ha le
-- stagioni al contrario (inizio ottobre, inizio aprile). In tutti e due l'ora che manca o si
-- ripete è quella dalle 2 alle 3, di domenica.
create temp table cambi_ora as
select tipo, fuso, giorno
from (
  select distinct on (tipo) tipo, fuso, giorno
  from (
    select z.preferenza, z.fuso, g as giorno,
           case when dopo > prima then 'legale' else 'solare' end as tipo, prima, dopo
    from (values (1, 'Europe/Rome'), (2, 'Australia/Sydney')) z (preferenza, fuso),
         generate_series(0, 298) n, lateral (select current_date + 2 + n as g) gg,
         lateral (select g::timestamp - (g::timestamp at time zone z.fuso at time zone 'UTC') as prima,
                         (g + 1)::timestamp - ((g + 1)::timestamp at time zone z.fuso at time zone 'UTC') as dopo) o
    where prima <> dopo
  ) x
  order by tipo, preferenza, giorno
) y;
select fuso as fuso_legale, giorno as legale from cambi_ora where tipo = 'legale' \gset
select fuso as fuso_solare, giorno as solare from cambi_ora where tipo = 'solare' \gset


create function pg_temp.alle(ore text, giorni int default 0) returns timestamptz language sql as
  $$ select ((giorno + giorni)::timestamp + ore::time) at time zone 'Europe/Rome' from rif $$;
create function pg_temp.prenota(barbiere uuid, servizio uuid, inizio timestamptz) returns void language sql as $$
  insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (barbiere, servizio, tstzrange(inizio, null, '[)'));
$$;
-- Gli orari liberi di un giorno come ore locali del salone, per confrontarli facilmente.
create function pg_temp.ore(servizio uuid, barbiere uuid, giorno date) returns text language sql as $$
  select coalesce(string_agg(to_char(inizio at time zone (select fuso_orario from public.impostazioni_salone), 'HH24:MI'),
                             ' ' order by inizio), '')
  from public.orari_liberi(servizio, barbiere, giorno, 1);
$$;
-- L'hint di un errore (throws_ok controlla codice e messaggio, non l'hint).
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
-- Equivalenza tra orari_liberi e trigger: per ogni barbiere e ogni 5 minuti dei giorni indicati,
-- un orario restituito deve prenotarsi e uno non restituito deve essere rifiutato. Ogni tentativo
-- si annulla subito (sottotransazione). Restituisce i casi che non tornano (vuoto = equivalenti).
create function pg_temp.equivalenza(servizio uuid, dal date, giorni int)
returns setof text language plpgsql as $$
declare
  b uuid;
  t timestamptz;
  mostrato boolean;
  accettato boolean;
  fuso text := (select fuso_orario from public.impostazioni_salone);
begin
  for b in select bs.barbiere_id from public.barbieri_servizi bs where bs.servizio_id = servizio loop
    for t in select generate_series((dal::timestamp at time zone fuso),
                                    ((dal + giorni)::timestamp at time zone fuso) - interval '1 minute',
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

-- ---------------------------------------------------------------------------------------------
-- Chi può chiederli (T2-10) e cosa restituiscono.
select is(pg_get_function_result('public.orari_liberi(uuid, uuid, date, integer, uuid)'::regprocedure),
  'TABLE(barbiere_id uuid, inizio timestamp with time zone, fine timestamp with time zone)',
  'orari_liberi restituisce solo barbiere, inizio e fine (0040), nessun dato di altri');
select is(pg_get_function_result('public.primi_posti_liberi(uuid, uuid, uuid)'::regprocedure),
  'TABLE(barbiere_id uuid, inizio timestamp with time zone, fine timestamp with time zone)',
  'primi_posti_liberi restituisce solo barbiere, inizio e fine');

select tests.come_anonimo();
select throws_ok(format('select * from public.orari_liberi(%L)', :'taglio'), '42501', null,
  'il visitatore non legge gli orari liberi');
select throws_ok(format('select * from public.primi_posti_liberi(%L)', :'taglio'), '42501', null,
  'il visitatore non legge i primi posti liberi');
select tests.come_amministratore();

-- Un token "authenticated" senza utente è respinto.
select set_config('request.jwt.claims', '{"role": "authenticated"}', true), set_config('role', 'authenticated', true);
select throws_ok(format('select * from public.orari_liberi(%L)', :'taglio'), '42501', 'Accesso richiesto',
  'un token senza utente non legge gli orari');
select tests.come_amministratore();

select tests.come(:'anna');
select is(pg_temp.ore(:'taglio', :'marco', :'giorno'),
  '09:00 09:15 09:30 09:45 10:00 10:15 10:30 10:45 11:00 11:15 11:30 11:45 12:00 12:15 12:30 15:00 15:15 15:30 15:45 16:00 16:15 16:30 16:45 17:00 17:15 17:30 17:45 18:00 18:15 18:30',
  'il cliente vede gli orari del barbiere: niente pausa, l''ultimo finisce alla chiusura');
select tests.come(:'luigi');
select ok((select count(*) from public.orari_liberi(:'taglio', :'marco', :'giorno', 1)) = 30,
  'anche il proprietario li legge');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Fasce strane, passo, mezzanotte.
select tests.come(:'anna');
-- Con la regola dei buchi (0040) non cambia niente: gli avanzi qui sono inevitabili (10 minuti
-- prima delle 10:10 dopo l'ultimo orario in cui il taglio ci sta) o lunghi abbastanza.
select is(pg_temp.ore(:'taglio', :'gino', :'giorno'), '09:00 09:15 09:30 11:00 12:20 23:00 23:15 23:30',
  'passo che non divide la fascia, fascia di un solo passo, fascia più corta del servizio, fasce attaccate, mezzanotte');
select is(pg_temp.ore(:'barba', :'gino', :'giorno'),
  '09:00 09:15 09:30 09:45 11:00 11:15 12:00 12:20 12:35 23:00 23:15 23:30 23:45',
  'con la barba: anche l''ultimo quarto d''ora prima di mezzanotte (fine fascia 24:00)');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'gino', :'barba', pg_temp.alle('23:45')),
  'e il trigger accetta le 23:45 (finisce a mezzanotte)');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'gino', :'taglio', pg_temp.alle('12:00')),
  'P0001', 'Il barbiere non lavora in questo orario',
  'un servizio non scavalca due fasce attaccate (12:00–12:20 e 12:20–12:50)');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'gino', :'taglio', pg_temp.alle('09:45')),
  'P0001', 'Il barbiere non lavora in questo orario', 'il taglio delle 9:45 sforerebbe la fascia delle 10:10');
select tests.come_amministratore();
delete from public.appuntamenti where cliente_id = :'anna';

-- ---------------------------------------------------------------------------------------------
-- Chiusure, appuntamenti degli altri, appuntamenti del cliente stesso.
insert into public.chiusure (barbiere_id, periodo) values (:'paolo', tstzrange(pg_temp.alle('09:00'), pg_temp.alle('13:00')));
insert into public.chiusure (barbiere_id, periodo) values (null, tstzrange(pg_temp.alle('00:00', 1), pg_temp.alle('00:00', 2)));
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Al banco'), :'marco', :'colore', tstzrange(pg_temp.alle('10:00'), pg_temp.alle('11:00')));
select tests.come(:'anna');
select ok(pg_temp.ore(:'taglio', :'paolo', :'giorno') like '15:00 %'
          and pg_temp.ore(:'taglio', :'paolo', :'giorno') not like '%12:30%',
  'chiusura di mezza giornata: solo il pomeriggio');
select is(pg_temp.ore(:'taglio', :'marco', (:'giorno'::date + 1)), '', 'chiusura di tutto il salone: nessun orario');
select is(pg_temp.ore(:'taglio', :'gino', (:'giorno'::date + 1)), '', 'la chiusura del salone vale anche per gli altri barbieri');
select ok(pg_temp.ore(:'taglio', :'marco', :'giorno') like '%09:30 11:00%',
  'un appuntamento di un altro toglie gli orari che si sovrappongono (9:45–10:45), e basta');
select is(pg_temp.ore(:'taglio', :'marco', (:'giorno'::date + 2)),
  pg_temp.ore(:'taglio', :'paolo', (:'giorno'::date + 2)), 'un giorno normale: stessi orari per i due barbieri');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'colore', pg_temp.alle('16:00')),
  'anna prenota il colore con Paolo alle 16');
select ok(pg_temp.ore(:'taglio', :'marco', :'giorno') not like '%16:00%'
          and pg_temp.ore(:'taglio', :'marco', :'giorno') like '%15:30 17:00%',
  'i suoi appuntamenti tolgono gli orari anche con gli altri barbieri (non sta su due poltrone)');
select tests.come(:'bruno');
select ok(pg_temp.ore(:'taglio', :'marco', :'giorno') like '%16:00%',
  'a un altro cliente quegli orari di Marco restano liberi');
select tests.come_amministratore();

-- I due 23P01 si distinguono dal nome del vincolo (R-01).
select tests.come(:'bruno');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'taglio', pg_temp.alle('16:30')),
  '23P01', 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
  'orario preso da un altro: vincolo del barbiere');
select tests.come(:'anna');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', pg_temp.alle('16:30')),
  '23P01', 'conflicting key value violates exclusion constraint "niente_sovrapposizioni_cliente"',
  'il cliente ha già un altro servizio a quell''ora: vincolo del cliente');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Barbieri e servizi non disponibili, parametri assurdi.
select tests.come(:'anna');
select throws_ok(format('select * from public.orari_liberi(%L, %L)', :'taglio', :'spento'),
  'P0001', 'Questo barbiere non fa questo servizio', 'barbiere disattivato');
select throws_ok(format('select * from public.orari_liberi(%L, %L)', :'colore', :'gino'),
  'P0001', 'Questo barbiere non fa questo servizio', 'barbiere che non fa quel servizio');
select throws_ok(format('select * from public.orari_liberi(%L)', :'vecchio'),
  'P0001', 'Servizio non disponibile', 'servizio spento');
select throws_ok(format('select * from public.orari_liberi(%L)', gen_random_uuid()),
  'P0001', 'Servizio non disponibile', 'servizio inesistente');
select throws_ok('select * from public.orari_liberi(null)', 'P0001', 'Servizio non disponibile', 'servizio vuoto');
select is(pg_temp.hint_di(format('select * from public.orari_liberi(%L)', :'vecchio')), 'servizio_non_disponibile',
  'hint stabile: servizio_non_disponibile');
select ok(not exists (select 1 from public.orari_liberi(:'taglio', null, :'giorno', 14) where barbiere_id = :'spento'),
  'con "Chiunque" il barbiere disattivato non compare');
select ok((select count(distinct barbiere_id) from public.orari_liberi(:'taglio', null, :'giorno', 1)) = 3,
  'con "Chiunque" compaiono tutti i barbieri attivi che fanno il servizio');
select throws_ok(format('select * from public.orari_liberi(%L, null, null, 15)', :'taglio'),
  'P0001', 'Richiesta non valida', 'al massimo 14 giorni per chiamata');
select throws_ok(format('select * from public.orari_liberi(%L, null, null, 0)', :'taglio'),
  'P0001', 'Richiesta non valida', 'almeno un giorno');
select throws_ok(format('select * from public.orari_liberi(%L, null, null, null)', :'taglio'),
  'P0001', 'Richiesta non valida', 'giorni vuoto');
select throws_ok(format('select * from public.orari_liberi(%L, null, current_date - 2)', :'taglio'),
  'P0001', 'Richiesta non valida', 'un giorno nel passato');
select throws_ok(format('select * from public.orari_liberi(%L, null, %L)', :'taglio', '294276-12-31'),
  'P0001', 'Richiesta non valida', 'una data assurda');
select is(pg_temp.hint_di(format('select * from public.orari_liberi(%L, null, null, 15)', :'taglio')), 'parametri_non_validi',
  'hint stabile: parametri_non_validi');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- ignora: solo un appuntamento prenotato del chiamante (R-04).
select tests.come(:'bruno');
select pg_temp.prenota(:'marco', :'barba', pg_temp.alle('12:00', 2));
select id as di_bruno from public.appuntamenti where cliente_id = :'bruno' \gset
select tests.come(:'anna');
select throws_ok(format('select * from public.orari_liberi(%L, null, null, 14, %L)', :'taglio', :'di_bruno'),
  'P0001', 'Appuntamento non trovato', 'ignora con l''appuntamento di un altro cliente');
select throws_ok(format('select * from public.orari_liberi(%L, null, null, 14, %L)', :'taglio', gen_random_uuid()),
  'P0001', 'Appuntamento non trovato', 'ignora con un appuntamento inesistente');
select throws_ok(format('select * from public.primi_posti_liberi(%L, null, %L)', :'taglio', :'di_bruno'),
  'P0001', 'Appuntamento non trovato', 'anche primi_posti_liberi controlla ignora');
select id as di_anna from public.appuntamenti where cliente_id = :'anna' \gset
select ok(not exists (select 1 from public.orari_liberi(:'colore', :'paolo', :'giorno', 1) where inizio = pg_temp.alle('16:00')),
  'senza ignora, l''orario del proprio appuntamento non è libero');
select ok(exists (select 1 from public.orari_liberi(:'colore', :'paolo', :'giorno', 1, :'di_anna') where inizio = pg_temp.alle('16:00')),
  'con ignora sul proprio appuntamento compare (serve allo spostamento)');
select ok(exists (select 1 from public.orari_liberi(:'taglio', :'marco', :'giorno', 1, :'di_anna') where inizio = pg_temp.alle('16:15')),
  'e libera anche gli orari che si sovrapponevano con gli altri barbieri');
select annulla_appuntamento(:'di_anna');
select throws_ok(format('select * from public.orari_liberi(%L, null, null, 14, %L)', :'taglio', :'di_anna'),
  'P0001', 'Appuntamento non trovato', 'ignora con un proprio appuntamento annullato');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Preavviso (T2-05): troppo_presto al confine esatto.
-- Dopodomani alle 10:30 (il preavviso arriva al massimo a 7 giorni).
select ((current_date + 2)::timestamp + time '10:30') at time zone 'Europe/Rome' as fra_due_giorni \gset
select floor(extract(epoch from (:'fra_due_giorni'::timestamptz - now())) / 60)::int as preavviso_giusto \gset
update public.impostazioni_salone set minuti_preavviso = :preavviso_giusto;
select tests.come(:'eva');
select ok(exists (select 1 from public.orari_liberi(:'barba', :'paolo', current_date + 2, 1) where inizio = :'fra_due_giorni'),
  'preavviso fino all''orario esatto: l''orario compare');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'barba', :'fra_due_giorni'),
  'e si prenota');
select tests.come_amministratore();
delete from public.appuntamenti where cliente_id = :'eva';
update public.impostazioni_salone set minuti_preavviso = :preavviso_giusto + 1;
select tests.come(:'eva');
select ok(not exists (select 1 from public.orari_liberi(:'barba', :'paolo', current_date + 2, 1) where inizio = :'fra_due_giorni'),
  'un minuto di preavviso in più: l''orario non compare');
select is(pg_temp.hint_di(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'barba', :'fra_due_giorni')),
  'troppo_presto', 'e il trigger lo rifiuta con troppo_presto');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'barba', :'fra_due_giorni'),
  'P0001', 'Questo orario è troppo vicino: scegline uno più avanti', 'con un messaggio in italiano');
select is(pg_temp.hint_di(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'barba', now() - interval '1 hour')),
  'nel_passato', 'un orario passato resta nel_passato, non troppo_presto');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 0;
select tests.come(:'eva');
select ok((select min(inizio) from public.orari_liberi(:'barba', null, null, 2)) > now(),
  'preavviso 0: mai un orario già iniziato');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', current_date),
  'preavviso 0: oggi orari liberi e trigger coincidono, anche nei minuti appena passati e appena futuri');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 2000;
select tests.come(:'eva');
select ok((select min(inizio) from public.orari_liberi(:'barba', null, null, 4)) >= now() + interval '2000 minutes',
  'preavviso più lungo di un giorno: nessun orario prima');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 30;

-- ---------------------------------------------------------------------------------------------
-- Giorni prenotabili: 1, 60 (ultimo giorno), 365.
update public.impostazioni_salone set giorni_prenotabili = 1;
select tests.come(:'eva');
select ok((select max(inizio) from public.orari_liberi(:'barba', null, null, 14))
          <= ((now() at time zone 'Europe/Rome') + interval '1 day') at time zone 'Europe/Rome',
  'giorni prenotabili 1: niente oltre domani a quest''ora');
select tests.come_amministratore();
update public.impostazioni_salone set giorni_prenotabili = 60;
select tests.come(:'eva');
select ok((select max(inizio) from public.orari_liberi(:'barba', null, current_date + 55, 14))
          <= ((now() at time zone 'Europe/Rome') + interval '60 days') at time zone 'Europe/Rome'
      and (select count(*) from public.orari_liberi(:'barba', null, current_date + 55, 14)) > 0,
  'giorni prenotabili 60: orari fino all''ultimo istante prenotabile, non oltre');
select is((select count(*)::int from public.orari_liberi(:'barba', null, current_date + 62, 14)), 0,
  'oltre i giorni prenotabili: nessun orario, nessun errore');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', current_date + 60),
  'nell''ultimo giorno prenotabile orari liberi e trigger coincidono, anche al confine');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Ora legale (R-11): le ore locali che non esistono o esistono due volte non si generano e il
-- trigger le rifiuta. Marco la domenica lavora anche dalle 1 alle 4.
update public.impostazioni_salone set giorni_prenotabili = 365, fuso_orario = :'fuso_legale';
select tests.come(:'eva');
select is(pg_temp.ore(:'barba', :'marco', :'legale') like '01:00 01:15 01:30 01:45 03:00 03:15 03:30 03:45 09:00%', true,
  format('passaggio all''ora legale (%s): dalle 2 alle 3 non esiste, nessun orario', :'fuso_legale'));
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba',
                       (:'legale'::date + time '01:45') at time zone :'fuso_legale'),
  'le 1:45 del giorno dell''ora legale si prenotano (finiscono alle 3:00)');
select is((select upper(periodo) at time zone :'fuso_legale' from public.appuntamenti
           where cliente_id = :'eva' and stato = 'prenotato'),
  :'legale'::date + time '03:00', 'e durano 15 minuti veri: finiscono alle 3:00 locali');
select tests.come_amministratore();
delete from public.appuntamenti where cliente_id = :'eva';
select tests.come(:'eva');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', :'legale'),
  'equivalenza con il trigger nel giorno del passaggio all''ora legale');
select tests.come_amministratore();
update public.impostazioni_salone set fuso_orario = :'fuso_solare';
select tests.come(:'eva');
select is(pg_temp.ore(:'barba', :'marco', :'solare') like '01:00 01:15 01:30 01:45 03:00 03:15 03:30 03:45 09:00%', true,
  format('ritorno all''ora solare (%s): dalle 2 alle 3 c''è due volte, nessun orario', :'fuso_solare'));
-- Le 2:30 locali esistono due volte: la seconda è (2:30 come ora solare), la prima un'ora prima.
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba',
                        ((:'solare'::date + time '02:30') at time zone :'fuso_solare') - interval '1 hour'),
  'P0001', 'Orario non previsto', 'la prima delle due 2:30 è rifiutata');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba',
                        (:'solare'::date + time '02:30') at time zone :'fuso_solare'),
  'P0001', 'Orario non previsto', 'anche la seconda');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', :'solare'),
  'equivalenza con il trigger nel giorno del ritorno all''ora solare');
select tests.come_amministratore();
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';

-- ---------------------------------------------------------------------------------------------
-- Equivalenza in giorni qualunque: con chiusure, appuntamenti degli altri e del cliente stesso
-- (colore con Paolo), con il servizio da 60 minuti che scavalca la pausa.
update public.impostazioni_salone set giorni_prenotabili = 60;
select tests.come(:'eva');
select pg_temp.prenota(:'paolo', :'colore', pg_temp.alle('11:00', 2));
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 3)$$, :'taglio', :'giorno'),
  'equivalenza con il trigger per il taglio, tre giorni con chiusure e appuntamenti');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', :'giorno'),
  'equivalenza con il trigger per la barba');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Fuso del salone diverso da quello della sessione e del database.
update public.impostazioni_salone set fuso_orario = 'Asia/Kolkata';
set local timezone = 'Pacific/Honolulu';
-- Un giovedì (giorno di riferimento + 3): mai sulla chiusura del salone del giorno dopo il riferimento.
select :'giorno'::date + 3 as tra_dieci \gset
select tests.come(:'bruno');
select is((select min((inizio at time zone 'Asia/Kolkata')::time)
           from public.orari_liberi(:'barba', :'paolo', :'tra_dieci', 1)),
  time '09:00', 'gli orari seguono il fuso del salone (+5:30), non quello della sessione');
select is((select count(*)::int from public.orari_liberi(:'barba', :'paolo', :'tra_dieci', 1)), 32,
  'e sono tutti quelli delle due fasce');
select tests.come_amministratore();
set local timezone = 'Europe/Rome';
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';

-- ---------------------------------------------------------------------------------------------
-- Primi posti liberi (R-03): oltre i 14 giorni e senza nessun posto.
insert into public.chiusure (barbiere_id, periodo) values (:'paolo', tstzrange(now(), now() + interval '20 days'));
insert into public.chiusure (barbiere_id, periodo) values (:'gino', tstzrange(now(), now() + interval '400 days'));
select tests.come(:'anna');
select ok((select inizio from public.primi_posti_liberi(:'taglio', :'paolo')) >= now() + interval '20 days',
  'il primo posto di Paolo è dopo le sue ferie, oltre i 14 giorni di una chiamata');
select is((select count(*)::int from public.primi_posti_liberi(:'taglio', :'gino')), 0,
  'nessun posto nei giorni prenotabili: nessuna riga');
select is((select count(*)::int from public.primi_posti_liberi(:'taglio')), 2,
  'con "Chiunque": una riga per ogni barbiere con un posto (Marco e Paolo)');
select is((select array_agg(barbiere_id order by inizio) from public.primi_posti_liberi(:'taglio')),
  array[:'marco', :'paolo']::uuid[], 'in ordine di tempo');
select ok((select inizio from public.primi_posti_liberi(:'taglio', :'marco'))
          = (select min(inizio) from public.orari_liberi(:'taglio', :'marco')),
  'il primo posto è il primo degli orari liberi');
select tests.come_amministratore();

select * from finish();
rollback;
