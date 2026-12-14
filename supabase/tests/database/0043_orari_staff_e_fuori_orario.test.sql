-- Orari dei barbieri solo allo staff e fuori orario del barbiere (migrazione 0043): chi legge quali
-- righe di orari_settimanali (visitatore, cliente, barbiere, barbiere disattivato, proprietario
-- anche barbiere), che il cliente prenoti e veda gli orari liberi come prima, e che il barbiere
-- riceva i suoi appuntamenti fuori orario anche quando quelli di un collega sono più del taglio.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(23);

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi_utente \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('ex@example.com', '{"nome": "Ex"}') as ex_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
update auth.users set email_confirmed_at = now();

insert into public.barbieri (nome, ordine) values ('Luigi', 1) returning id as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 2) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gianni', 3) returning id as gianni \gset
insert into public.barbieri (nome, ordine, attivo) values ('Ex', 4, false) returning id as ex \gset

select tests.assegna_ruolo(:'luigi_utente', 'proprietario');
select tests.assegna_ruolo(:'luigi_utente', 'barbiere');
select tests.collega_barbiere(:'luigi', :'luigi_utente');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
-- Ex: ruolo di barbiere ancora dato, scheda disattivata.
select tests.assegna_ruolo(:'ex_utente', 'barbiere');
select tests.collega_barbiere(:'ex', :'ex_utente');

insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi select b, :'taglio' from unnest(array[:'luigi', :'marco', :'gianni']::uuid[]) b;

-- Salone e barbieri tutti i giorni 9–19 (base); in più un periodo del salone e uno di Marco.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '09:00', '19:00'
from unnest(array[null, :'luigi', :'marco', :'gianni', :'ex']::uuid[]) b, generate_series(1, 7) g;

select (now() at time zone 'Europe/Rome')::date + 40 as dal_periodo \gset
insert into public.periodi_orario (barbiere_id, nome, validita)
values (null, 'Natale', daterange(:'dal_periodo'::date, :'dal_periodo'::date + 3, '[)'))
returning id as natale \gset
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'marco', 'Visita', daterange(:'dal_periodo'::date, :'dal_periodo'::date + 1, '[)'))
returning id as visita \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
select null, :'natale', g, '10:00', '13:00' from generate_series(1, 7) g;
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
select :'marco', :'visita', g, '15:00', '19:00' from generate_series(1, 7) g;

-- ---------------------------------------------------------------------------------------------
-- Chi legge quali orari

select tests.come_anonimo();
select is((select count(*)::int from public.orari_settimanali), 7, 'visitatore: solo l''orario base del salone');
select is((select count(*)::int from public.orari_settimanali where barbiere_id is not null), 0,
  'visitatore: nessuna fascia dei barbieri');
select is((select count(*)::int from public.orari_settimanali where periodo_id is not null), 0,
  'visitatore: nessuna fascia dei periodi');
select lives_ok('select * from public.orari_salone()', 'visitatore: orari_salone funziona ancora');

select tests.come(:'anna');
select is((select count(*)::int from public.orari_settimanali), 7, 'cliente: solo l''orario base del salone');
select ok((select count(*) > 0 from public.orari_liberi(:'taglio', :'marco', (now() at time zone 'Europe/Rome')::date + 2, 1)),
  'cliente: vede ancora gli orari liberi di Marco');
select ok((select count(*) > 0 from public.primi_posti_liberi(:'taglio')),
  'cliente: vede ancora i primi posti liberi');

-- Il cliente prenota come prima: il trigger legge le fasce del barbiere da security definer.
select lives_ok(format($$insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange((%L::date + time '11:00') at time zone 'Europe/Rome',
          (%L::date + time '11:30') at time zone 'Europe/Rome', '[)'))$$,
  :'anna', :'marco', :'taglio', (now() at time zone 'Europe/Rome')::date + 3,
  (now() at time zone 'Europe/Rome')::date + 3), 'cliente: prenota come prima');

select tests.come(:'marco_utente');
select is((select count(*)::int from public.orari_settimanali where barbiere_id = :'marco'), 14,
  'barbiere: le sue fasce, base e del periodo');
select is((select count(*)::int from public.orari_settimanali where barbiere_id is null), 14,
  'barbiere: quelle del salone, base e del periodo');
select is((select count(*)::int from public.orari_settimanali where barbiere_id in (:'luigi', :'gianni', :'ex')), 0,
  'barbiere: niente fasce dei colleghi');

select tests.come(:'ex_utente');
select is((select count(*)::int from public.orari_settimanali), 7, 'barbiere disattivato: come un cliente');

select tests.come(:'luigi_utente');
select is((select count(*)::int from public.orari_settimanali), 49, 'proprietario: tutte le fasce');
-- La scrittura diretta del proprietario funziona ancora (with check e returning).
select lives_ok(format($$update public.orari_settimanali set fine = '18:00'
  where barbiere_id = %L and giorno_settimana = 7 and periodo_id is null$$, :'gianni'),
  'proprietario: aggiorna le fasce di un barbiere');
select is((select fine from public.orari_settimanali where barbiere_id = :'gianni' and giorno_settimana = 7),
  time '18:00', 'proprietario: e le rilegge');

-- Il barbiere non scrive nemmeno le sue (le policy di scrittura non cambiano).
select tests.come(:'marco_utente');
update public.orari_settimanali set fine = '18:00' where barbiere_id = :'marco' and periodo_id is null;
select tests.come_amministratore();
select is((select count(*)::int from public.orari_settimanali where barbiere_id = :'marco' and fine = '18:00'), 0,
  'barbiere: non cambia le sue fasce');

-- ---------------------------------------------------------------------------------------------
-- Fuori orario: il barbiere riceve i suoi anche dopo tanti di un collega

select tests.come_amministratore();
-- Gianni: 30 appuntamenti fuori orario (alle 20, fuori dalle 9–19) nei prossimi giorni.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select null, :'gianni', :'taglio',
       tstzrange(((now() at time zone 'Europe/Rome')::date + g + time '20:00') at time zone 'Europe/Rome',
                 ((now() at time zone 'Europe/Rome')::date + g + time '20:30') at time zone 'Europe/Rome', '[)')
from generate_series(1, 30) g;
-- Marco: uno solo fuori orario, più avanti di tutti quelli di Gianni.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (null, :'marco', :'taglio',
        tstzrange(((now() at time zone 'Europe/Rome')::date + 35 + time '20:00') at time zone 'Europe/Rome',
                  ((now() at time zone 'Europe/Rome')::date + 35 + time '20:30') at time zone 'Europe/Rome', '[)'))
returning id as fuori_marco \gset

select tests.come(:'marco_utente');
select results_eq(format('select appuntamento_id from public.appuntamenti_fuori_orario(366, null, null, 5)'),
  format('values (%L::uuid)', :'fuori_marco'), 'barbiere: il suo fuori orario anche col taglio a 5');
select is((select count(*)::int from public.appuntamenti_fuori_orario(366) where barbiere_id <> :'marco'), 0,
  'barbiere: nessuna riga dei colleghi');

select tests.come(:'ex_utente');
select throws_ok('select * from public.appuntamenti_fuori_orario(366)', '42501', null,
  'barbiere disattivato con il ruolo: non è più staff');

select tests.come(:'luigi_utente');
select is((select count(*)::int from public.appuntamenti_fuori_orario(366)), 31,
  'proprietario anche barbiere: tutti');
select is((select count(*)::int from public.appuntamenti_fuori_orario(366, null, null, 5)), 5,
  'proprietario: il taglio vale ancora');

select tests.come(:'anna');
select throws_ok('select * from public.appuntamenti_fuori_orario()', '42501', null, 'cliente: no');
select tests.come_anonimo();
select throws_ok('select * from public.appuntamenti_fuori_orario()', '42501', null, 'visitatore: no');

select * from finish();
rollback;
