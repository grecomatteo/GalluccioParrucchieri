-- Periodi di orario (migrazione 0026): quale settimana tipo vale in un giorno (base, periodo,
-- periodo più corto, a parità il più recente, giorno di riposo), i confini delle date, i vincoli,
-- i permessi, l'orario del salone per la Home, gli appuntamenti rimasti fuori orario quando
-- l'orario cambia, l'ora legale dentro un periodo e l'equivalenza tra orari liberi e trigger.
-- L'equivalenza con periodi casuali sovrapposti e sotto carico è in npm run db:stress.
begin;
-- current_date nel fuso del salone: verso mezzanotte la data UTC è ancora quella di ieri.
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(68);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('eva@example.com') as eva \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('marco.staff@example.com') as marco_utente \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Paolo', 2) returning id as paolo \gset
insert into public.barbieri (nome, ordine) values ('Gino', 3) returning id as gino \gset
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 60, 4000) returning id as colore \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.barbieri_servizi
select b, s from unnest(array[:'marco', :'paolo']::uuid[]) b, unnest(array[:'taglio', :'colore', :'barba']::uuid[]) s;
insert into public.barbieri_servizi values (:'gino', :'taglio'), (:'gino', :'barba'), (:'gino', :'colore');

-- Orario base: Marco e Paolo dal lunedì al sabato 9–13 e 15–19 (pausa), domenica riposo.
-- Gino solo fasce di 20 minuti (nessun colore possibile con l'orario base).
-- Il salone: lunedì–sabato 9–19.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'marco', :'paolo']::uuid[]) b, generate_series(1, 6) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select :'gino', g, '09:00', '09:20' from generate_series(1, 7) g;
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select null, g, '09:00', '19:00' from generate_series(1, 6) g;

-- Giorno di riferimento: il primo lunedì fra almeno tre giorni. Il "mese" va dal lunedì per
-- 14 giorni (fine esclusa).
create temp table rif as
select current_date + 3 + (8 - extract(isodow from current_date + 3)::int) % 7 as giorno;
grant select on rif to authenticated, anon;
select giorno from rif \gset

create function pg_temp.alle(ore text, giorni int default 0) returns timestamptz language sql as
  $$ select ((giorno + giorni)::timestamp + ore::time) at time zone 'Europe/Rome' from rif $$;
create function pg_temp.prenota(barbiere uuid, servizio uuid, inizio timestamptz) returns void language sql as $$
  insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (barbiere, servizio, tstzrange(inizio, null, '[)'));
$$;
create function pg_temp.ore(servizio uuid, barbiere uuid, giorno date) returns text language sql as $$
  select coalesce(string_agg(to_char(inizio at time zone (select fuso_orario from public.impostazioni_salone), 'HH24:MI'),
                             ' ' order by inizio), '')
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
-- Equivalenza tra orari_liberi e trigger (come in 0011): un orario mostrato si prenota, uno non
-- mostrato è rifiutato. Restituisce i casi che non tornano.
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
-- Senza periodi non cambia niente.
select tests.come(:'anna');
select is(pg_temp.ore(:'colore', :'marco', :'giorno'),
  '09:00 09:15 09:30 09:45 10:00 10:15 10:30 10:45 11:00 11:15 11:30 11:45 12:00 15:00 15:15 15:30 15:45 16:00 16:15 16:30 16:45 17:00 17:15 17:30 17:45 18:00',
  'senza periodi vale l''orario base, con la pausa 13–15');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- "Marco senza pausa per due settimane": un periodo con 9–19 dal lunedì al sabato.
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'marco', 'Natale', daterange(:'giorno'::date, :'giorno'::date + 14))
returning id as natale \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
select :'marco', :'natale', g, '09:00', '19:00' from generate_series(1, 6) g;
select tests.come(:'anna');

select is(pg_temp.ore(:'barba', :'marco', :'giorno') like '%12:45 13:00 13:15%14:45 15:00%', true,
  'nel periodo Marco non fa la pausa: alle 13 e alle 14:45 è libero');
select is(pg_temp.ore(:'colore', :'paolo', :'giorno') like '%12:00 15:00%', true,
  'il periodo di Marco non tocca Paolo, che fa la pausa');
select is(pg_temp.ore(:'barba', :'marco', (:'giorno'::date - 1)), '',
  'il giorno prima del periodo vale l''orario base (domenica di riposo)');
select is(pg_temp.ore(:'colore', :'marco', (:'giorno'::date + 14)) like '%12:00 15:00%', true,
  'il giorno dopo la fine (esclusa) torna l''orario base con la pausa');
select is(pg_temp.ore(:'colore', :'marco', (:'giorno'::date + 13)), '',
  'una domenica del periodo senza fasce: nessun orario');
select lives_ok(format($$select pg_temp.prenota(%L, %L, %L)$$, :'marco', :'colore', pg_temp.alle('12:30')),
  'il cliente prenota alle 12:30 un colore che attraversa la vecchia pausa');
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'paolo', :'barba', pg_temp.alle('13:30'))),
  'fuori_orario', 'Paolo alle 13:30 resta fuori orario');
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'marco', :'barba', pg_temp.alle('19:00'))),
  'fuori_orario', 'anche nel periodo, dopo le 19 è fuori orario');
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'marco', :'barba', pg_temp.alle('10:00', 13))),
  'fuori_orario', 'la domenica del periodo, senza fasce, è fuori orario');

-- Un giorno solo dentro il periodo vince sul periodo (è più corto): mercoledì solo 10–12.
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'marco', 'Mercoledì corto', daterange(:'giorno'::date + 2, :'giorno'::date + 3))
returning id as corto \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (:'marco', :'corto', 3, '10:00', '12:00');
select tests.come(:'anna');
select is(pg_temp.ore(:'colore', :'marco', (:'giorno'::date + 2)), '10:00 10:15 10:30 10:45 11:00',
  'il giorno singolo vince sul periodo che lo contiene');
select is(pg_temp.ore(:'colore', :'marco', (:'giorno'::date + 1)) like '%12:00 12:15%', true,
  'il giorno prima resta nel periodo lungo');
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'marco', :'barba', pg_temp.alle('09:00', 2))),
  'fuori_orario', 'il trigger usa la stessa scelta: alle 9 del giorno corto è fuori orario');

-- Un periodo senza fasce in un giorno = riposo, anche se l'orario base lavora.
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'marco', 'Giovedì libero', daterange(:'giorno'::date + 3, :'giorno'::date + 4));
select tests.come(:'anna');
select is(pg_temp.ore(:'barba', :'marco', (:'giorno'::date + 3)), '',
  'un periodo senza fasce in quel giorno è un giorno di riposo');

-- Due periodi della stessa lunghezza che si sovrappongono: vince il più recente.
select tests.come_amministratore();
insert into public.periodi_orario (barbiere_id, nome, validita, creato_il)
values (:'paolo', 'Primo', daterange(:'giorno'::date, :'giorno'::date + 3), now() - interval '1 hour')
returning id as primo \gset
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'paolo', 'Secondo', daterange(:'giorno'::date + 1, :'giorno'::date + 4))
returning id as secondo \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (:'paolo', :'primo', 2, '08:00', '09:00'), (:'paolo', :'primo', 1, '08:00', '09:00'),
       (:'paolo', :'secondo', 2, '17:00', '18:00');
select tests.come(:'anna');
select is(pg_temp.ore(:'colore', :'paolo', (:'giorno'::date + 1)), '17:00',
  'a parità di durata vince il periodo più recente');
select is(pg_temp.ore(:'colore', :'paolo', :'giorno'), '08:00',
  'dove copre solo il primo, vale il primo');
select tests.come_amministratore();
-- Lo stesso confronto lato trigger: il periodo più vecchio non conta più il martedì.
select tests.come(:'anna');
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'paolo', :'barba', pg_temp.alle('08:00', 1))),
  'fuori_orario', 'il trigger sceglie lo stesso periodo degli orari liberi');

-- Eva, senza appuntamenti: Anna ha già un colore (gia_prenotato è una regola sul cliente).
select tests.come(:'eva');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 5)$$, :'colore', :'giorno'),
  'equivalenza con il trigger su cinque giorni con periodi annidati e sovrapposti (colore)');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 2)$$, :'barba', (:'giorno'::date + 1)),
  'equivalenza con il trigger con passo e durata diversi (barba)');

-- primi_posti_liberi: Gino con l'orario base non può fare il colore (fasce di 20 minuti), ma un
-- periodo con una fascia lunga lo rende possibile.
select is((select count(*)::int from public.primi_posti_liberi(:'colore', :'gino')), 0,
  'senza periodi Gino non ha posti per il colore');
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'gino', 'Turno lungo', daterange(:'giorno'::date + 4, :'giorno'::date + 5))
returning id as lungo \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (:'gino', :'lungo', 5, '14:00', '16:00');
select tests.come(:'anna');
select is((select inizio from public.primi_posti_liberi(:'colore', :'gino')), pg_temp.alle('14:00', 4),
  'primi_posti_liberi trova il posto che c''è solo nel periodo');

-- ---------------------------------------------------------------------------------------------
-- Vincoli.
select tests.come(:'luigi');
select throws_ok(format($$insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  values (%L, %L, 1, '20:00', '21:00')$$, :'paolo', :'natale'), '23514', null,
  'una fascia non può avere un barbiere diverso dal suo periodo');
select throws_ok(format($$insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  values (null, %L, 1, '20:00', '21:00')$$, :'natale'), '23514', null,
  'né diventare una fascia del salone');
select throws_ok(format($$insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  values (%L, %L, 1, '18:00', '20:00')$$, :'marco', :'natale'), '23P01', null,
  'due fasce dello stesso periodo non si sovrappongono');
select lives_ok(format($$insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  values (%L, %L, 1, '19:00', '20:00')$$, :'marco', :'natale'),
  'una fascia del periodo può stare accanto alle altre');
select throws_ok(format($$update public.periodi_orario set barbiere_id = %L where id = %L$$, :'paolo', :'natale'),
  '42501', null, 'il barbiere di un periodo non si cambia dall''API');
select tests.come_amministratore();
select throws_ok(format($$update public.periodi_orario set barbiere_id = %L where id = %L$$, :'paolo', :'natale'),
  '23514', null, 'e neanche da amministratore');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, %L))$$,
  :'marco', :'giorno', (:'giorno'::date + 367)), '23514', null, 'un periodo dura al massimo 366 giorni');
select lives_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, %L))$$,
  :'marco', '2027-01-01', '2028-01-01'), '366 giorni (un anno bisestile) si possono');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, %L))$$,
  :'marco', :'giorno', :'giorno'), '23514', null, 'un periodo vuoto no');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, null))$$,
  :'marco', :'giorno'), '23514', null, 'un periodo senza fine no');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, 'infinity'))$$,
  :'marco', :'giorno'), '23514', null, 'una fine infinita no (vincolo, non errore interno)');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange('-infinity', %L))$$,
  :'marco', :'giorno'), '23514', null, 'un inizio infinito no');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange('2200-01-01', '2200-02-01'))$$,
  :'marco'), '23514', null, 'anni assurdi no (oltre il 2100)');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange('1999-12-01', '2000-01-02'))$$,
  :'marco'), '23514', null, 'né prima del 2000');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, nome, validita) values (%L, repeat('x', 61), daterange(%L, %L))$$,
  :'marco', :'giorno', (:'giorno'::date + 1)), '23514', null, 'nome lungo al massimo 60 caratteri');

-- ---------------------------------------------------------------------------------------------
-- Permessi.
select tests.come(:'anna');
select is((select count(*)::int from public.periodi_orario), 0, 'il cliente non legge i periodi');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, %L))$$,
  :'marco', :'giorno', (:'giorno'::date + 1)), '42501', null, 'il cliente non crea periodi');
select throws_ok(format($$insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  values (%L, %L, 7, '09:00', '10:00')$$, :'marco', :'natale'), '42501', null,
  'il cliente non aggiunge fasce a un periodo');
select tests.come(:'marco_utente');
select is((select count(*)::int from public.periodi_orario where barbiere_id = :'marco'), 4,
  'il barbiere legge i propri periodi');
select is((select count(*)::int from public.periodi_orario where barbiere_id <> :'marco'), 0,
  'il barbiere non legge i periodi dei colleghi (il nome può dire il motivo di un''assenza)');
select throws_ok(format($$insert into public.periodi_orario (barbiere_id, validita) values (%L, daterange(%L, %L))$$,
  :'marco', :'giorno', (:'giorno'::date + 1)), '42501', null, 'il barbiere non crea periodi');
select is_empty(format($$update public.periodi_orario set nome = 'x' where id = %L returning id$$, :'natale'),
  'il barbiere non modifica i periodi');
select is_empty(format($$delete from public.periodi_orario where id = %L returning id$$, :'natale'),
  'il barbiere non cancella i periodi');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Orario del salone per la Home: base, poi un periodo del salone (Natale 9–20 anche la domenica).
select tests.come_anonimo();
select is((select string_agg(to_char(inizio, 'HH24:MI') || '-' || to_char(fine, 'HH24:MI'), ' ' order by giorno)
           from public.orari_salone(:'giorno', 7)),
  '09:00-19:00 09:00-19:00 09:00-19:00 09:00-19:00 09:00-19:00 09:00-19:00',
  'il visitatore legge l''orario del salone: base, domenica chiuso');
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (null, 'Natale salone', daterange(:'giorno'::date + 5, :'giorno'::date + 7))
returning id as natale_salone \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (null, :'natale_salone', 6, '09:00', '20:00'), (null, :'natale_salone', 7, '10:00', '13:00');
select tests.come_anonimo();
select results_eq(format($$select giorno_settimana::int, to_char(inizio, 'HH24:MI') || '-' || to_char(fine, 'HH24:MI')
                   from public.orari_salone(%L, 7) where giorno >= %L$$, :'giorno', (:'giorno'::date + 5)),
  $$values (6, '09:00-20:00'), (7, '10:00-13:00')$$,
  'nel periodo del salone la Home mostra il suo orario, domenica compresa');
select tests.come(:'marco_utente');
select is((select count(*)::int from public.periodi_orario where barbiere_id is null), 1,
  'il barbiere legge i periodi del salone');
-- Chiusure del salone (una festività il martedì, mezza giornata il mercoledì, una che attraversa la
-- mezzanotte tra giovedì e venerdì) e una di un barbiere, che non conta per l'orario del salone.
select tests.come_amministratore();
insert into public.chiusure (barbiere_id, periodo, motivo) values
  (null, tstzrange(pg_temp.alle('00:00', 1), pg_temp.alle('00:00', 2)), 'Festa'),
  (null, tstzrange(pg_temp.alle('13:00', 2), pg_temp.alle('23:00', 2)), 'Pomeriggio'),
  (null, tstzrange(pg_temp.alle('18:00', 3), pg_temp.alle('10:30', 4)), 'Notte'),
  (:'marco', tstzrange(pg_temp.alle('00:00', 0), pg_temp.alle('00:00', 1)), 'Personale');
select tests.come_anonimo();
select results_eq(format($$select (giorno - %L::date)::int, to_char(inizio, 'HH24:MI') || '-' || to_char(fine, 'HH24:MI')
                   from public.orari_salone(%L, 5)$$, :'giorno', :'giorno'),
  $$values (0, '09:00-19:00'), (2, '09:00-13:00'), (3, '09:00-18:00'), (4, '10:30-19:00')$$,
  'la Home toglie le chiusure del salone: festività, mezza giornata, attraverso la mezzanotte; non quelle di un barbiere');
select tests.come_amministratore();
delete from public.chiusure;
select tests.come_anonimo();
select is(pg_get_function_result('public.orari_salone(date, integer)'::regprocedure),
  'TABLE(giorno date, giorno_settimana smallint, inizio time without time zone, fine time without time zone)',
  'orari_salone restituisce solo date e ore, mai nomi dei periodi');
select is(pg_temp.hint_di('select * from public.orari_salone(null, 32)'), 'parametri_non_validi',
  'al massimo 31 giorni');
select is(pg_temp.hint_di('select * from public.orari_salone(null, 0)'), 'parametri_non_validi',
  'almeno un giorno');
select is((select count(*)::int from public.orari_salone()), (
  select count(*)::int from generate_series(current_date, current_date + 6, interval '1 day') d
  where extract(isodow from d) < 7 or d::date between :'giorno'::date + 5 and :'giorno'::date + 6),
  'senza parametri: i prossimi sette giorni da oggi');
select tests.come(:'anna');
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'paolo', :'barba', pg_temp.alle('19:00', 5))),
  'fuori_orario', 'l''orario del salone non apre i barbieri: conta solo il loro orario');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Appuntamenti già presi quando cambia l'orario (scelta di Matteo: restano, il gestionale li elenca).
-- Anna ha il colore alle 12:30 del lunedì nel periodo di Marco senza pausa.
select tests.come(:'marco_utente');
select is_empty('select * from public.appuntamenti_fuori_orario()',
  'finché l''orario non cambia, nessun appuntamento fuori orario');
select tests.come(:'luigi');
-- Il salone inserisce fuori orario di proposito (eccezione), dal server senza account (B1) e un
-- appuntamento poi annullato.
select tests.come_amministratore();
insert into public.appuntamenti (barbiere_id, servizio_id, cliente_senza_app_id, periodo)
values (:'paolo', :'barba', tests.crea_senza_app('Dal server'), tstzrange(pg_temp.alle('20:30'), pg_temp.alle('20:45')));
select tests.come(:'luigi');
insert into public.appuntamenti (barbiere_id, servizio_id, cliente_senza_app_id, periodo)
values (:'paolo', :'barba', tests.crea_senza_app('Al banco'), tstzrange(pg_temp.alle('20:00'), pg_temp.alle('20:15')));
insert into public.appuntamenti (barbiere_id, servizio_id, cliente_senza_app_id, periodo, stato)
values (:'paolo', :'barba', tests.crea_senza_app('Annullato'), tstzrange(pg_temp.alle('21:00'), pg_temp.alle('21:15')), 'annullato');
-- Luigi toglie il periodo: torna la pausa, l'appuntamento di Anna resta ma è fuori orario.
delete from public.periodi_orario where id = :'natale';
select is((select count(*)::int from public.orari_settimanali where periodo_id = :'natale'), 0,
  'cancellando il periodo spariscono le sue fasce');
select is((select stato::text from public.appuntamenti where cliente_id = :'anna'), 'prenotato',
  'l''appuntamento già preso resta prenotato');
select results_eq($$select barbiere_id, to_char(inizio at time zone 'Europe/Rome', 'HH24:MI'), dal_salone
                   from public.appuntamenti_fuori_orario() order by inizio$$,
  format($$values (%L::uuid, '12:30', false), (%L::uuid, '20:00', true), (%L::uuid, '20:30', true)$$, :'marco', :'paolo', :'paolo'),
  'il proprietario vede gli appuntamenti fuori orario, con chi li ha inseriti (anche dal server); gli annullati no');
select tests.come(:'marco_utente');
select results_eq($$select barbiere_id, to_char(inizio at time zone 'Europe/Rome', 'HH24:MI'), dal_salone
                   from public.appuntamenti_fuori_orario() order by inizio$$,
  format($$values (%L::uuid, '12:30', false)$$, :'marco'),
  'il barbiere vede solo i suoi (0043)');
select tests.come(:'anna');
select throws_ok('select * from public.appuntamenti_fuori_orario()', '42501', null,
  'il cliente non legge gli appuntamenti fuori orario');
select tests.come(:'luigi');
select is(pg_temp.hint_di('select * from public.appuntamenti_fuori_orario(0)'), 'parametri_non_validi',
  'almeno un giorno');
select is((select count(*)::int from public.appuntamenti_fuori_orario(1)), 0,
  'solo i giorni richiesti (il lunedì di riferimento è più avanti)');

-- Cancellando un barbiere spariscono i suoi periodi.
select tests.come_amministratore();
delete from public.appuntamenti where barbiere_id = :'gino';
delete from public.barbieri where id = :'gino';
select is((select count(*)::int from public.periodi_orario where id = :'lungo'), 0,
  'i periodi di un barbiere cancellato spariscono con lui');

-- ---------------------------------------------------------------------------------------------
-- Ora legale dentro un periodo: la prossima domenica del passaggio all'ora legale a Roma (o a
-- Sydney se è troppo lontana), con un periodo di un giorno che fa lavorare Paolo di notte 1–4.
create temp table cambio as
select fuso, giorno
from (
  select z.preferenza, z.fuso, g as giorno
  from (values (1, 'Europe/Rome'), (2, 'Australia/Sydney')) z (preferenza, fuso),
       generate_series(0, 298) n, lateral (select current_date + 2 + n as g) gg,
       lateral (select g::timestamp - (g::timestamp at time zone z.fuso at time zone 'UTC') as prima,
                       (g + 1)::timestamp - ((g + 1)::timestamp at time zone z.fuso at time zone 'UTC') as dopo) o
  where dopo > prima
  order by z.preferenza, g
  limit 1
) x;
select fuso as fuso_legale, giorno as legale from cambio \gset
-- E la prossima domenica del ritorno all'ora solare, con la stessa preferenza.
create temp table cambio_solare as
select fuso, giorno
from (
  select z.preferenza, z.fuso, g as giorno
  from (values (1, 'Europe/Rome'), (2, 'Australia/Sydney')) z (preferenza, fuso),
       generate_series(0, 298) n, lateral (select current_date + 2 + n as g) gg,
       lateral (select g::timestamp - (g::timestamp at time zone z.fuso at time zone 'UTC') as prima,
                       (g + 1)::timestamp - ((g + 1)::timestamp at time zone z.fuso at time zone 'UTC') as dopo) o
  where dopo < prima
  order by z.preferenza, g
  limit 1
) x;
select fuso as fuso_solare, giorno as solare from cambio_solare \gset
update public.impostazioni_salone set giorni_prenotabili = 365, fuso_orario = :'fuso_legale';
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'paolo', 'Notte', daterange(:'legale'::date, :'legale'::date + 1)) returning id as notte \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (:'paolo', :'notte', 7, '01:00', '04:00');
select tests.come(:'anna');
select is(pg_temp.ore(:'barba', :'paolo', :'legale'), '01:00 01:15 01:30 01:45 03:00 03:15 03:30 03:45',
  format('periodo nel giorno dell''ora legale (%s): dalle 2 alle 3 nessun orario', :'fuso_legale'));
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'paolo', :'barba',
                                 (:'legale'::date + time '03:00') at time zone :'fuso_legale')),
  'nessun errore', 'il trigger accetta le 3:00 del periodo notturno');
select tests.come(:'eva');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'barba', :'legale'),
  'equivalenza con il trigger nel giorno dell''ora legale dentro un periodo');

-- Ritorno all'ora solare: dalle 2 alle 3 l'ora c'è due volte, nessun orario.
select tests.come_amministratore();
update public.impostazioni_salone set fuso_orario = :'fuso_solare';
select tests.come(:'luigi');
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'paolo', 'Notte solare', daterange(:'solare'::date, :'solare'::date + 1)) returning id as notte_solare \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (:'paolo', :'notte_solare', 7, '01:00', '04:00');
select tests.come(:'eva');
select is(pg_temp.ore(:'barba', :'paolo', :'solare'), '01:00 01:15 01:30 01:45 03:00 03:15 03:30 03:45',
  format('periodo nel giorno del ritorno all''ora solare (%s): dalle 2 alle 3 nessun orario', :'fuso_solare'));
select is(pg_temp.hint_di(format($$select pg_temp.prenota(%L, %L, %L)$$, :'paolo', :'barba',
                                 (:'solare'::date + time '02:30') at time zone :'fuso_solare')),
  'orario_non_valido', 'il trigger rifiuta le 2:30 ripetute anche dentro il periodo');
select is_empty(format($$select * from pg_temp.equivalenza(%L, %L, 1)$$, :'colore', :'solare'),
  'equivalenza con il trigger nel giorno dell''ora solare dentro un periodo');

select * from finish();
rollback;
