-- Agenda dello staff (migrazione 0030): ruoli con mio_ruolo (anche proprietario e barbiere
-- insieme, barbiere disattivato, senza scheda, ruolo senza scheda e scheda senza ruolo), lettura
-- di tutti gli appuntamenti per i barbieri, profili dei clienti non più leggibili, agenda_salone
-- (solo il nome breve, annullati esclusi, 1–7 giorni, date assurde, giorni del cambio dell'ora,
-- appuntamento a cavallo della mezzanotte, fuori orario, chiusure senza motivo, posti liberi di
-- oggi senza preavviso), appuntamento_salone (telefono e conteggi, mai email o data di nascita),
-- chiusure_salone (il motivo solo al proprietario), eliminazione dell'account dello staff e
-- dell'ultimo proprietario, scarico versione 3. Le corse (due proprietari che si eliminano insieme)
-- e i tempi con 21.000 appuntamenti sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(77);

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com',
  '{"nome": "Anna", "cognome": "Rossi", "data_nascita": "1990-04-02", "consenso_promozioni": true}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "verdi"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi_utente \gset
select tests.crea_utente('sara@example.com', '{"nome": "Sara"}') as sara \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset
select tests.crea_utente('paolo@example.com') as paolo_utente \gset
select tests.crea_utente('senzascheda@example.com') as senza_scheda \gset
select tests.crea_utente('senzaruolo@example.com') as senza_ruolo \gset
update public.profili set telefono = '+393331234567' where id = :'anna';
update public.profili set telefono = '+393339999999' where id = :'marco_utente';

insert into public.barbieri (nome, ordine) values ('Luigi', 1) returning id as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 2) returning id as marco \gset
insert into public.barbieri (nome, ordine, attivo) values ('Paolo', 3, false) returning id as paolo \gset
insert into public.barbieri (nome, ordine) values ('Dario', 4) returning id as dario \gset
insert into public.barbieri (nome, ordine) values ('Ezio', 5) returning id as ezio \gset

-- Luigi è proprietario e barbiere con la sua scheda (B5); Sara è proprietaria senza scheda.
select tests.assegna_ruolo(:'luigi_utente', 'proprietario');
select tests.collega_barbiere(:'luigi', :'luigi_utente');
select tests.assegna_ruolo(:'sara', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.assegna_ruolo(:'paolo_utente', 'barbiere');
select tests.collega_barbiere(:'paolo', :'paolo_utente');
select tests.assegna_ruolo(:'senza_scheda', 'barbiere');
-- Un account collegato a una scheda ma senza nessun ruolo: non è staff.
select tests.collega_barbiere(:'ezio', :'senza_ruolo');

insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine) values ('Taglio', 30, 1800, 1) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine) values ('Barba', 15, 1000, 2) returning id as barba \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine, attivo) values ('Spento', 5, 500, 3, false) returning id as spento \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, s from unnest(array[:'luigi', :'marco', :'paolo', :'dario']::uuid[]) b,
                 unnest(array[:'taglio', :'barba', :'spento']::uuid[]) s;

-- Luigi, Marco e Paolo 9–13 e 15–19 tutti i giorni; Dario tutto il giorno (per i posti liberi di
-- oggi a qualunque ora giri il test); Ezio nessun orario.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'luigi', :'marco', :'paolo']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select :'dario', g, '00:00', '24:00' from generate_series(1, 7) g;

select (now() at time zone 'Europe/Rome')::date as oggi,
       (now() at time zone 'Europe/Rome')::date + 2 as dopodomani \gset

-- Gli appuntamenti (da amministratore, come il server): dopodomani Anna da Marco alle 10, un
-- cliente senza app da Luigi alle 11, uno anonimo da Luigi alle 16, uno annullato, uno fuori
-- orario alle 20 da Luigi; Bruno da Paolo (disattivato) alle 10.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio',
        tstzrange((:'dopodomani'::date + time '10:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '10:30') at time zone 'Europe/Rome'))
returning id as app_anna \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Franco', 'Pace', '+393471112223'), :'luigi', :'barba',
        tstzrange((:'dopodomani'::date + time '11:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '11:15') at time zone 'Europe/Rome'))
returning id as app_banco \gset
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'luigi', :'taglio',
        tstzrange((:'dopodomani'::date + time '16:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '16:30') at time zone 'Europe/Rome'))
returning id as app_anonimo \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'bruno', :'marco', :'taglio',
        tstzrange((:'dopodomani'::date + time '12:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '12:30') at time zone 'Europe/Rome'), 'annullato')
returning id as app_annullato \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'bruno', :'luigi', :'taglio',
        tstzrange((:'dopodomani'::date + time '20:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '20:30') at time zone 'Europe/Rome'))
returning id as app_fuori \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'bruno', :'paolo', :'taglio',
        tstzrange((:'dopodomani'::date + time '10:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '10:30') at time zone 'Europe/Rome'));
-- Lo storico di Anna: due tagli svolti e uno mancato.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
select :'anna', :'marco', :'taglio', tstzrange(t, t + interval '30 minutes'), s::public.stato_appuntamento
from (values (now() - interval '30 days', 'svolto'), (now() - interval '20 days', 'svolto'),
             (now() - interval '10 days', 'mancato')) x (t, s);
-- Marco assente dopodomani pomeriggio, per motivi personali; il salone chiuso fra dieci giorni.
insert into public.chiusure (barbiere_id, periodo, motivo)
values (:'marco', tstzrange((:'dopodomani'::date + time '15:00') at time zone 'Europe/Rome',
                            (:'dopodomani'::date + time '19:00') at time zone 'Europe/Rome'), 'Visita medica'),
       (null, tstzrange((:'oggi'::date + 10)::timestamp at time zone 'Europe/Rome',
                        (:'oggi'::date + 11)::timestamp at time zone 'Europe/Rome'), 'Festa');

-- ---------------------------------------------------------------------------------------------
-- Ruoli: mio_ruolo

select tests.come(:'anna');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  $$values (false, null::uuid)$$, 'mio_ruolo: un cliente non è staff');
select tests.come(:'luigi_utente');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  format('values (true, %L::uuid)', :'luigi'), 'mio_ruolo: Luigi è proprietario e barbiere con la sua scheda');
select tests.come(:'sara');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  $$values (true, null::uuid)$$, 'mio_ruolo: proprietaria senza scheda');
select tests.come(:'marco_utente');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  format('values (false, %L::uuid)', :'marco'), 'mio_ruolo: barbiere con la sua scheda');
select tests.come(:'paolo_utente');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  $$values (false, null::uuid)$$, 'mio_ruolo: un barbiere disattivato non è staff');
select tests.come(:'senza_scheda');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  $$values (false, null::uuid)$$, 'mio_ruolo: il ruolo di barbiere senza scheda non basta');
select tests.come(:'senza_ruolo');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  $$values (false, null::uuid)$$, 'mio_ruolo: una scheda collegata senza ruolo non basta');
select tests.come_anonimo();
select throws_ok('select * from public.mio_ruolo()', '42501', null, 'mio_ruolo: il visitatore non la chiama');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Policy: il barbiere non legge dall'API né gli appuntamenti né i profili dei clienti

select count(*)::int as totale from public.appuntamenti \gset
select tests.come(:'marco_utente');
select is_empty(format('select 1 from public.appuntamenti where cliente_id is distinct from %L', :'marco_utente'),
  'il barbiere non legge dalla tabella gli appuntamenti dei clienti: l''agenda arriva solo dalle funzioni');
select throws_ok('select 1 from public.clienti_senza_app', '42501', null,
  'il barbiere non scarica nomi e telefoni di chi non ha l''app (revisione della PR, T3-05)');
select results_eq('select id from public.profili', format('values (%L::uuid)', :'marco_utente'),
  'il barbiere legge solo il proprio profilo: niente data di nascita o consenso dei clienti');
select tests.come(:'luigi_utente');
select is((select count(*)::int from public.appuntamenti), :'totale'::int, 'il proprietario anche barbiere legge tutto');
select tests.come(:'paolo_utente');
select is((select count(*)::int from public.appuntamenti), 0, 'un barbiere disattivato non legge l''agenda');
select tests.come(:'senza_scheda');
select is((select count(*)::int from public.appuntamenti), 0, 'un barbiere senza scheda non legge l''agenda');
select tests.come(:'bruno');
select is((select count(*)::int from public.appuntamenti where cliente_id is distinct from :'bruno'), 0,
  'il cliente legge ancora solo i propri appuntamenti');
select tests.come(:'marco_utente');
update public.appuntamenti set stato = 'svolto' where id = :'app_banco';
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'app_banco'), 'prenotato',
  'il barbiere legge ma non modifica direttamente (scrive solo con le funzioni, dalla 0032)');

-- ---------------------------------------------------------------------------------------------
-- agenda_salone

select tests.come(:'anna');
select throws_ok(format('select public.agenda_salone(%L)', :'dopodomani'), '42501', 'Solo il salone',
  'agenda: un cliente non la legge');
select tests.come(:'paolo_utente');
select throws_ok(format('select public.agenda_salone(%L)', :'dopodomani'), '42501', 'Solo il salone',
  'agenda: un barbiere disattivato non la legge');
select tests.come(:'senza_scheda');
select throws_ok(format('select public.agenda_salone(%L)', :'dopodomani'), '42501', 'Solo il salone',
  'agenda: un barbiere senza scheda non la legge');
select tests.come_anonimo();
select throws_ok(format('select public.agenda_salone(%L)', :'dopodomani'), '42501', null,
  'agenda: il visitatore non la chiama');

select tests.come(:'marco_utente');
create temp table agenda_marco as select public.agenda_salone(:'dopodomani')::jsonb as j;
select tests.come_amministratore();
select is((select array_agg(k order by k) from agenda_marco, jsonb_object_keys(j) k),
  array['appuntamenti', 'barbieri', 'chiusure', 'dal', 'fasce', 'fuso_orario', 'giorni', 'liberi'],
  'agenda: le sezioni sono sempre queste');
select is((select array_agg(distinct k order by k) from agenda_marco,
             jsonb_array_elements(j -> 'appuntamenti') a, jsonb_object_keys(a) k),
  array['barbiere_id', 'cliente', 'fine', 'fuori_orario', 'id', 'inizio', 'serie_id', 'servizio',
        'servizio_id', 'stato', 'tipo_cliente'],
  'agenda: di un appuntamento solo questi campi (nessun dato del cliente oltre il nome breve)');
-- Su ogni testo del JSON tranne id e date: dentro un uuid casuale o tra i microsecondi di
-- un'ora potrebbe esserci "1990" e il test fallirebbe a caso.
select ok((select bool_and(v #>> '{}' !~ '\+39|anna@|1990|Rossi|Bianchi|Pace|Visita|Festa')
             from agenda_marco, jsonb_path_query(j, 'strict $.**') v
            where jsonb_typeof(v) = 'string'
              and v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              and v #>> '{}' !~ '^\d{4}-\d{2}-\d{2}([T ][0-9:.+-]+)?$'),
  'agenda: niente telefoni, email, date di nascita, cognomi interi né motivi delle chiusure');
select bag_eq($$select a ->> 'cliente' as c, a ->> 'tipo_cliente' as t, a ->> 'servizio' as s
  from agenda_marco, jsonb_array_elements(j -> 'appuntamenti') a$$,
  $$values ('Anna R.', 'app', 'Taglio'), ('Bruno V.', 'app', 'Taglio'), ('Franco P.', 'senza_app', 'Barba'),
           (null, 'anonimo', 'Taglio'), ('Bruno V.', 'app', 'Taglio')$$,
  'agenda: nome breve per tutti (anche il nome scritto dal salone), niente per gli anonimi');
select ok((select not (j -> 'appuntamenti') @> jsonb_build_array(jsonb_build_object('id', :'app_annullato'))
  from agenda_marco), 'agenda: gli annullati non ci sono');
select results_eq($$select (a ->> 'id')::uuid, (a ->> 'fuori_orario')::boolean
  from agenda_marco, jsonb_array_elements(j -> 'appuntamenti') a
  where (a ->> 'id')::uuid in ($$ || quote_literal(:'app_fuori') || ', ' || quote_literal(:'app_anna') || $$)
  order by a ->> 'inizio'$$,
  format('values (%L::uuid, false), (%L::uuid, true)', :'app_anna', :'app_fuori'),
  'agenda: fuori orario vero solo per l''appuntamento delle 20');
select results_eq($$select b ->> 'nome' from agenda_marco, jsonb_array_elements(j -> 'barbieri') b$$,
  $$values ('Luigi'), ('Marco'), ('Paolo'), ('Dario'), ('Ezio')$$,
  'agenda: i barbieri attivi più quelli disattivati con appuntamenti nei giorni chiesti, in ordine');
select results_eq($$select c ->> 'barbiere_id', array(select jsonb_object_keys(c) order by 1)
  from agenda_marco, jsonb_array_elements(j -> 'chiusure') c$$,
  format('values (%L, array[''barbiere_id'', ''fine'', ''id'', ''inizio''])', :'marco'),
  'agenda: le chiusure come intervalli, senza motivo');
select is((select count(*)::int from agenda_marco, jsonb_array_elements(j -> 'fasce') f
           where f ->> 'barbiere_id' = :'luigi'), 2, 'agenda: le fasce del giorno (Luigi con la pausa)');
select is((select j -> 'liberi' from agenda_marco), '[]'::jsonb, 'agenda: i posti liberi solo se c''è oggi');

select tests.come(:'luigi_utente');
select is((select jsonb_array_length(public.agenda_salone(:'dopodomani', 1, array[:'marco']::uuid[])::jsonb -> 'appuntamenti')),
  1, 'agenda: con l''elenco dei barbieri solo le loro colonne');
select is((select jsonb_array_length(public.agenda_salone(:'dopodomani', 1, array[:'paolo']::uuid[])::jsonb -> 'appuntamenti')),
  1, 'agenda: anche un barbiere disattivato, se chiesto (storico)');
select is((select jsonb_array_length(public.agenda_salone(:'oggi', 7)::jsonb -> 'appuntamenti')), 5,
  'agenda: una settimana intera in una chiamata');
select is((select public.agenda_salone(:'dopodomani', 1, '{}')::jsonb -> 'barbieri'),
  (select public.agenda_salone(:'dopodomani', 1, null)::jsonb -> 'barbieri'),
  'agenda: un elenco vuoto vale come nessun filtro, non come agenda vuota');
select is((select jsonb_array_length(public.agenda_salone(:'oggi', 7)::jsonb -> 'chiusure')), 1,
  'agenda: la chiusura del salone fra dieci giorni resta fuori dalla settimana');
select throws_ok(format('select public.agenda_salone(%L, 8)', :'oggi'), 'P0001', 'Richiesta non valida',
  'agenda: otto giorni no');
select throws_ok(format('select public.agenda_salone(%L, 0)', :'oggi'), 'P0001', 'Richiesta non valida',
  'agenda: zero giorni no');
select throws_ok('select public.agenda_salone(null)', 'P0001', 'Richiesta non valida', 'agenda: senza giorno no');
select throws_ok($$select public.agenda_salone('3000-01-01')$$, 'P0001', 'Richiesta non valida',
  'agenda: un anno assurdo riceve un errore chiaro');
select throws_ok($$select public.agenda_salone('infinity')$$, 'P0001', 'Richiesta non valida',
  'agenda: infinito no');
select throws_ok(format('select public.agenda_salone(%L, 1, array(select gen_random_uuid() from generate_series(1, 51)))', :'oggi'),
  'P0001', 'Richiesta non valida', 'agenda: un elenco di barbieri enorme no');
select tests.come_amministratore();

-- Posti liberi di oggi: dal momento attuale, senza preavviso (anche con il preavviso al massimo),
-- per il servizio attivo più breve; mai per chi è chiuso oggi o non ha orario.
update public.impostazioni_salone set minuti_preavviso = 1440, giorni_prenotabili = 2;
insert into public.chiusure (barbiere_id, periodo, motivo)
values (:'luigi', tstzrange((:'oggi')::timestamp at time zone 'Europe/Rome',
                            (:'oggi'::date + 1)::timestamp at time zone 'Europe/Rome'), 'Assenza');
select tests.come(:'marco_utente');
create temp table liberi_oggi as select public.agenda_salone(:'oggi')::jsonb -> 'liberi' as l;
select tests.come_amministratore();
select ok((select bool_and((x ->> 'inizio')::timestamptz > now()
                           and ((x ->> 'inizio')::timestamptz at time zone 'Europe/Rome')::date = :'oggi'::date)
           from liberi_oggi, jsonb_array_elements(l) x) is not false,
  'liberi: sempre da adesso a fine giornata');
select ok((select not exists (select 1 from liberi_oggi, jsonb_array_elements(l) x
                              where x ->> 'barbiere_id' in (:'luigi', :'ezio', :'paolo'))),
  'liberi: niente per chi è assente oggi, senza orario o disattivato');
-- Dario lavora tutto il giorno: un posto c'è sempre, tranne nell'ultimo quarto d'ora (Barba, 15').
select ok(case when (now() at time zone 'Europe/Rome')::time >= '23:44' then true
               else (select (x ->> 'inizio')::timestamptz
                     from liberi_oggi, jsonb_array_elements(l) x where x ->> 'barbiere_id' = :'dario')
                    < now() + interval '16 minutes' end,
  'liberi: Dario libero entro un quarto d''ora, anche con 24 ore di preavviso per i clienti');
update public.impostazioni_salone set minuti_preavviso = 30, giorni_prenotabili = 60;

-- Giorni del cambio dell'ora: a marzo di 23 ore, a ottobre di 25 ore. Appuntamenti alle
-- 00:30 e alle 23:30 locali e uno a cavallo della mezzanotte del giorno prima.
select tests.cambio_ora(3, current_date + 30) as legale, tests.cambio_ora(10, current_date + 30) as solare \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select :'bruno', :'dario', :'taglio', tstzrange(t, t + interval '30 minutes')
from (values (:'legale'::date + time '00:30'), (:'legale'::date + time '23:30'),
             (:'solare'::date + time '00:30'), (:'solare'::date + time '23:30')) v (l),
     lateral (select l at time zone 'Europe/Rome' as t) x;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'dario', :'taglio',
        tstzrange((:'solare'::date - 1 + time '23:45') at time zone 'Europe/Rome',
                  (:'solare'::date + time '00:15') at time zone 'Europe/Rome')),
       (:'anna', :'dario', :'barba',
        tstzrange((:'solare'::date + 1 + time '00:00') at time zone 'Europe/Rome',
                  (:'solare'::date + 1 + time '00:15') at time zone 'Europe/Rome'));
select tests.come(:'marco_utente');
select is((select jsonb_array_length(public.agenda_salone(:'legale', 1, array[:'dario']::uuid[])::jsonb -> 'appuntamenti')),
  2, 'ora legale: il giorno di 23 ore ha i suoi due appuntamenti');
select is((select jsonb_array_length(public.agenda_salone(:'solare', 1, array[:'dario']::uuid[])::jsonb -> 'appuntamenti')),
  3, 'ora solare: il giorno di 25 ore ha i suoi due appuntamenti più quello iniziato prima della mezzanotte');
select results_eq($$select (a ->> 'fuori_orario')::boolean from jsonb_array_elements(
    public.agenda_salone('$$ || :'solare' || $$', 1, array['$$ || :'dario' || $$']::uuid[])::jsonb -> 'appuntamenti') a
  order by a ->> 'inizio'$$,
  $$values (true), (false), (false)$$,
  'a cavallo della mezzanotte: fuori orario (finisce dopo le 24:00 del giorno in cui comincia)');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- appuntamento_salone

select tests.come(:'anna');
select throws_ok(format('select public.appuntamento_salone(%L)', :'app_anna'), '42501', 'Solo il salone',
  'dettaglio: il cliente non lo legge, nemmeno per il proprio appuntamento');
select tests.come(:'marco_utente');
create temp table dettaglio_anna as select public.appuntamento_salone(:'app_anna') as j;
create temp table dettaglio_banco as select public.appuntamento_salone(:'app_banco') as j;
create temp table dettaglio_anonimo as select public.appuntamento_salone(:'app_anonimo') as j;
select throws_ok(format('select public.appuntamento_salone(%L)', gen_random_uuid()), 'P0001',
  'Appuntamento non trovato', 'dettaglio: un id che non c''è');
select throws_ok('select public.appuntamento_salone(null)', 'P0001', 'Appuntamento non trovato',
  'dettaglio: senza id');
select tests.come_amministratore();
select is((select array_agg(k order by k) from dettaglio_anna, jsonb_object_keys(j -> 'cliente') k),
  array['cliente_dal', 'cognome', 'id', 'mancati', 'nome', 'tagli', 'telefono', 'tipo'],
  'dettaglio: del cliente solo nome, cognome, telefono e conteggi');
select results_eq($$select j #>> '{cliente,nome}', j #>> '{cliente,cognome}', j #>> '{cliente,telefono}',
    (j #>> '{cliente,tagli}')::int, (j #>> '{cliente,mancati}')::int, j ->> 'barbiere', j ->> 'servizio',
    (j ->> 'prezzo_centesimi')::int from dettaglio_anna$$,
  $$values ('Anna', 'Rossi', '+393331234567', 2, 1, 'Marco', 'Taglio', 1800)$$,
  'dettaglio: Anna, con il telefono, due tagli e un mancato');
-- Senza gli id casuali e con il trattino dell'anno: "1990" da solo capita in un id, nei microsecondi
-- o nel numero della carta, e la prova falliva a caso.
select ok((select regexp_replace(j::text, '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', '', 'g')
                    !~ 'anna@|1990-|consenso|promemoria' from dettaglio_anna),
  'dettaglio: mai email, data di nascita, consenso o preferenze');
select results_eq($$select jsonb_array_length(j -> 'storico'), j -> 'storico' -> 0 ->> 'azione',
    j -> 'serie_id', j ? 'aggiornato_il' from dettaglio_anna$$,
  $$values (1, 'creato', 'null'::jsonb, true)$$, 'dettaglio: il registro ha la creazione (0032), versione presente');
select results_eq($$select j #>> '{cliente,tipo}', j #>> '{cliente,nome}', j #>> '{cliente,telefono}' from dettaglio_banco$$,
  $$values ('senza_app', 'Franco', '+393471112223')$$,
  'dettaglio: il cliente senza app con il telefono scritto dal salone (di un altro barbiere)');
select is((select j -> 'cliente' from dettaglio_anonimo), '{"tipo": "anonimo"}'::jsonb,
  'dettaglio: un appuntamento anonimo non ha dati del cliente');

-- ---------------------------------------------------------------------------------------------
-- chiusure_salone e appuntamenti_fuori_orario

select tests.come(:'marco_utente');
select results_eq(format($$select (c ->> 'barbiere_id')::uuid, c ->> 'motivo' from json_array_elements(public.chiusure_salone(%L, %L::date + 11)) c$$, :'oggi', :'oggi'),
  format('values (%L::uuid, null::text), (%L::uuid, null::text), (null::uuid, null::text)', :'luigi', :'marco'),
  'chiusure: il barbiere vede quelle di tutti, senza motivo');
select tests.come(:'luigi_utente');
select results_eq(format($$select c ->> 'motivo' from json_array_elements(public.chiusure_salone(%L, %L::date + 11)) c$$, :'oggi', :'oggi'),
  $$values ('Assenza'), ('Visita medica'), ('Festa')$$, 'chiusure: il proprietario vede il motivo');
select is(json_array_length(public.chiusure_salone(:'oggi', :'oggi')), 1,
  'chiusure: il giorno di fine è compreso, la chiusura fra dieci giorni no');
select throws_ok(format('select public.chiusure_salone(%L, %L::date - 1)', :'oggi', :'oggi'), 'P0001',
  'Richiesta non valida', 'chiusure: fine prima dell''inizio');
select throws_ok(format('select public.chiusure_salone(%L, %L::date + 401)', :'oggi', :'oggi'), 'P0001',
  'Richiesta non valida', 'chiusure: più di 400 giorni');
select tests.come(:'marco_utente');
select throws_ok(format('select public.chiusure_salone(%L, ''infinity'')', :'oggi'), 'P0001',
  'Richiesta non valida', 'chiusure: fino all''infinito riceve un errore chiaro');
select tests.come(:'bruno');
select throws_ok(format('select public.chiusure_salone(%L, %L)', :'oggi', :'oggi'), '42501', 'Solo il salone',
  'chiusure: il cliente no');
select throws_ok('select * from public.appuntamenti_fuori_orario()', '42501', 'Solo il salone',
  'fuori orario: il cliente no');
select tests.come(:'marco_utente');
select ok(not exists (select 1 from public.appuntamenti_fuori_orario() where appuntamento_id = :'app_fuori'),
  'fuori orario: il barbiere vede solo i suoi (0043)');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Eliminazione dell'account dello staff e scarico dei dati

select tests.come(:'luigi_utente');
create temp table scarico_luigi as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select results_eq($$select j -> 'versione', j #>> '{scheda_barbiere,nome}', j -> 'ruoli_nel_salone', j -> 'registro_modifiche'
  from scarico_luigi$$,
  $$values ('3'::jsonb, 'Luigi', '["proprietario"]'::jsonb, '[]'::jsonb)$$,
  'scarico: versione 3, Luigi proprietario con la sua scheda');

-- Marco ha anche un appuntamento personale, come cliente, da Dario.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'marco_utente', :'dario', :'barba',
        tstzrange((:'dopodomani'::date + time '14:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '14:15') at time zone 'Europe/Rome'))
returning id as app_personale \gset
select tests.come(:'marco_utente');
select lives_ok('select public.elimina_account()', 'un barbiere elimina il proprio account');
select tests.come_amministratore();
select results_eq(format($$select (select count(*)::int from public.ruoli_utente where utente_id = %1$L),
    (select count(*)::int from private.account_barbieri where barbiere_id = %2$L),
    (select attivo from public.barbieri where id = %2$L),
    (select stato::text from public.appuntamenti where id = %3$L),
    (select stato::text from public.appuntamenti where id = %4$L)$$,
    :'marco_utente', :'marco', :'app_anna', :'app_personale'),
  $$values (0, 0, true, 'prenotato', 'annullato')$$,
  'ruolo e collegamento tolti; la scheda e i suoi appuntamenti restano al salone, il suo personale si annulla');

select tests.come(:'senza_scheda');
select lives_ok('select public.elimina_account()', 'un barbiere senza scheda elimina il proprio account');
-- Un appuntamento inserito da Sara, con l'ultima modifica nel passato (versione per la 0032).
select tests.come_amministratore();
alter table public.appuntamenti disable trigger appuntamento_prima_di_aggiornare;
update public.appuntamenti set creato_da = :'sara', aggiornato_il = '2026-01-01 10:00+01'
where id = :'app_banco';
alter table public.appuntamenti enable trigger appuntamento_prima_di_aggiornare;
select tests.come(:'sara');
select lives_ok('select public.elimina_account()', 'una proprietaria si elimina se ne resta un altro');
select tests.come_amministratore();
select results_eq(format('select creato_da, aggiornato_il from public.appuntamenti where id = %L', :'app_banco'),
  $$values (null::uuid, '2026-01-01 10:00+01'::timestamptz)$$,
  'gli appuntamenti che aveva inserito perdono l''autore ma non cambiano versione');
update public.appuntamenti set prezzo_centesimi = prezzo_centesimi + 1 where id = :'app_banco';
select ok((select aggiornato_il > '2026-01-01 10:00+01' from public.appuntamenti where id = :'app_banco'),
  'una modifica vera cambia ancora la versione');
select tests.come(:'luigi_utente');
select throws_ok('select public.elimina_account()', 'P0001',
  'Sei l''unico proprietario: prima dai il ruolo a un''altra persona',
  'l''ultimo proprietario (anche barbiere) no: hint ultimo_proprietario');
select tests.come_amministratore();
select is((select count(*)::int from auth.users where id = :'luigi_utente'), 1, 'e il suo account resta');

-- Cliente che ha spostato un appuntamento ancora da fare, tolto dal pannello (delete da
-- auth.users): prima falliva con 23503 su creato_da (prova di robustezza).
select tests.crea_utente('spostato@example.com', '{"nome":"Sergio"}') as spostato \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'spostato', :'dario', :'barba',
        tstzrange((:'dopodomani'::date + time '17:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '17:15') at time zone 'Europe/Rome'), 'annullato')
returning id as vecchio \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'spostato', :'dario', :'barba',
        tstzrange((:'dopodomani'::date + time '18:00') at time zone 'Europe/Rome',
                  (:'dopodomani'::date + time '18:15') at time zone 'Europe/Rome'))
returning id as nuovo \gset
alter table public.appuntamenti disable trigger appuntamento_prima_di_aggiornare;
update public.appuntamenti set creato_da = :'spostato' where id in (:'vecchio', :'nuovo');
update public.appuntamenti set motivo_annullamento = 'spostato' where id = :'vecchio';
update public.appuntamenti set sostituisce_id = :'vecchio' where id = :'nuovo';
alter table public.appuntamenti enable trigger appuntamento_prima_di_aggiornare;
select lives_ok(format('delete from auth.users where id = %L', :'spostato'),
  'un cliente con un appuntamento spostato si toglie dal pannello');
select results_eq(format($$select stato::text, motivo_annullamento::text, sostituisce_id, creato_da, cliente_id
  from public.appuntamenti where id = %L$$, :'nuovo'),
  $$values ('annullato', 'account_eliminato', null::uuid, null::uuid, null::uuid)$$,
  'l''appuntamento spostato si annulla, senza autore né cliente');
select is((select stato::text from public.appuntamenti where id = :'vecchio'), 'annullato',
  'quello di prima resta annullato');

select * from finish();
rollback;
