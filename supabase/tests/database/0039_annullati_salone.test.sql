-- Annullati per l'elenco dell'agenda (migrazione 0039): solo lo staff attivo, solo gli annullati,
-- campi minimi (nome breve, mai telefono, email o cognome intero), motivo come codice, giorni
-- locali del salone (mezzanotte, cambio dell'ora), settimana, barbiere disattivato, parametri
-- assurdi, tetto di 1000 righe. I tempi con decine di migliaia di appuntamenti sono in
-- npm run db:stress (stress-agenda.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(23);

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com',
  '{"nome": "Anna", "cognome": "Rossi", "data_nascita": "1990-04-02"}') as anna \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('paolo@example.com') as paolo_utente \gset
select tests.crea_utente('senzascheda@example.com') as senza_scheda \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi_utente \gset
update public.profili set telefono = '+393331234567' where id = :'anna';

insert into public.barbieri (nome, ordine) values ('Luigi', 1) returning id as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 2) returning id as marco \gset
insert into public.barbieri (nome, ordine, attivo) values ('Paolo', 3, false) returning id as paolo \gset

select tests.assegna_ruolo(:'luigi_utente', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.assegna_ruolo(:'paolo_utente', 'barbiere');
select tests.collega_barbiere(:'paolo', :'paolo_utente');
select tests.assegna_ruolo(:'senza_scheda', 'barbiere');

insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine) values ('Taglio', 30, 1800, 1) returning id as taglio \gset

select (now() at time zone 'Europe/Rome')::date + 2 as giorno \gset

-- Annullati di ogni tipo il giorno scelto (da amministratore, come il server):
-- Anna da Marco alle 10 (disdetta), Franco Pace senza app da Luigi alle 11 (salone), un anonimo da
-- Paolo (disattivato) alle 12 (chiusura), uno spostato alle 9; e un appuntamento NON annullato.
create temp table voci (chi text, cliente uuid, senza_app uuid, barbiere uuid, ora time, motivo text, stato text);
insert into voci values
  ('anna',    :'anna', null, :'marco', '10:00', 'disdetta_cliente', 'annullato'),
  ('franco',  null, tests.crea_senza_app('Franco', 'Pace', '+393471112223'), :'luigi', '11:00', 'salone', 'annullato'),
  ('anonimo', null, null, :'paolo', '12:00', 'chiusura', 'annullato'),
  ('spostato', :'anna', null, :'luigi', '09:00', 'spostato', 'annullato'),
  ('attivo',  :'anna', null, :'marco', '15:00', null, 'prenotato');
-- Prima prenotati, poi annullati con il loro motivo, come nella vita vera (il trigger scrive
-- annullato_il; un inserimento già annullato prenderebbe sempre "salone").
insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select v.cliente, v.senza_app, v.barbiere, :'taglio',
       tstzrange((:'giorno'::date + v.ora) at time zone 'Europe/Rome',
                 (:'giorno'::date + v.ora + interval '30 minutes') at time zone 'Europe/Rome')
from voci v;
update public.appuntamenti a
set stato = 'annullato', motivo_annullamento = v.motivo::public.motivo_annullamento
from voci v
where v.stato = 'annullato' and a.barbiere_id = v.barbiere
  and lower(a.periodo) = (:'giorno'::date + v.ora) at time zone 'Europe/Rome';

-- I bordi del giorno: alle 23:30 del giorno prima e alle 0:00 del giorno dopo restano fuori,
-- alle 0:00 e alle 23:45 del giorno scelto dentro.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
select :'anna', :'luigi', :'taglio', tstzrange(t, t + interval '30 minutes'), 'annullato'
from (values (:'giorno'::date - 1 + time '23:30'), (:'giorno'::date + time '00:00'),
             (:'giorno'::date + time '23:45'), (:'giorno'::date + 1 + time '00:00')) v (l),
     lateral (select l at time zone 'Europe/Rome' as t) x;

-- ---------------------------------------------------------------------------------------------
-- Chi la legge

select tests.come(:'anna');
select throws_ok(format('select public.annullati_salone(%L)', :'giorno'), '42501', 'Solo il salone',
  'annullati: un cliente non li legge');
select tests.come(:'paolo_utente');
select throws_ok(format('select public.annullati_salone(%L)', :'giorno'), '42501', 'Solo il salone',
  'annullati: un barbiere disattivato non li legge');
select tests.come(:'senza_scheda');
select throws_ok(format('select public.annullati_salone(%L)', :'giorno'), '42501', 'Solo il salone',
  'annullati: un barbiere senza scheda non li legge');
select tests.come_anonimo();
select throws_ok(format('select public.annullati_salone(%L)', :'giorno'), '42501', null,
  'annullati: il visitatore non li chiama');

-- ---------------------------------------------------------------------------------------------
-- Cosa restituisce

select tests.come(:'marco_utente');
create temp table letti as select public.annullati_salone(:'giorno')::jsonb as j;
select tests.come_amministratore();

select is((select array_agg(k order by k) from letti, jsonb_object_keys(j) k),
  array['annullati', 'dal', 'fuso_orario', 'giorni'], 'annullati: le sezioni sono sempre queste');
select is((select array_agg(distinct k order by k) from letti,
             jsonb_array_elements(j -> 'annullati') a, jsonb_object_keys(a) k),
  array['annullato_il', 'barbiere', 'barbiere_id', 'cliente', 'fine', 'id', 'inizio', 'motivo',
        'servizio', 'servizio_id', 'tipo_cliente'],
  'annullati: di un appuntamento solo questi campi');
-- Campo per campo sui testi: sull'intero JSON id casuali e microsecondi potrebbero contenere "1990".
-- Gli altri campi sono id, date e codici chiusi (controllati sopra dall'elenco delle chiavi).
select ok((select bool_and(concat_ws(' ', a ->> 'cliente', a ->> 'servizio', a ->> 'barbiere',
                                     a ->> 'tipo_cliente', a ->> 'motivo')
                           !~ '\+39|anna@|1990|Rossi|Pace')
             from letti, jsonb_array_elements(j -> 'annullati') a),
  'annullati: niente telefoni, email, date di nascita né cognomi interi');
select is((select jsonb_array_length(j -> 'annullati') from letti), 6,
  'annullati: i quattro del giorno e i due ai bordi interni, mai il non annullato né i giorni vicini');
select ok((select bool_and(a ->> 'id' <> (select id::text from public.appuntamenti where stato = 'prenotato'))
           from letti, jsonb_array_elements(j -> 'annullati') a),
  'annullati: un appuntamento attivo non compare');
select bag_eq($$select a ->> 'cliente' as c, a ->> 'tipo_cliente' as t, a ->> 'motivo' as m, a ->> 'barbiere' as b
    from letti, jsonb_array_elements(j -> 'annullati') a
    where (a ->> 'inizio')::timestamptz::time between '09:00' and '12:00'$$,
  $$values ('Anna R.', 'app', 'spostato', 'Luigi'), ('Anna R.', 'app', 'disdetta_cliente', 'Marco'),
           ('Franco P.', 'senza_app', 'salone', 'Luigi'), (null, 'anonimo', 'chiusura', 'Paolo')$$,
  'annullati: nome breve, tipo di cliente, motivo come codice e nome del barbiere (anche disattivato)');
select is((select array_agg(to_char((a ->> 'inizio')::timestamptz, 'HH24:MI') order by ord)
           from letti, jsonb_array_elements(j -> 'annullati') with ordinality e(a, ord)),
  array['00:00', '09:00', '10:00', '11:00', '12:00', '23:45'],
  'annullati: in ordine di inizio, nel fuso del salone');
select ok((select bool_and((a ->> 'annullato_il') is not null) from letti, jsonb_array_elements(j -> 'annullati') a
           where a ->> 'motivo' <> 'salone'),
  'annullati: chi è stato annullato dice quando');

select tests.come(:'luigi_utente');
select is(jsonb_array_length(public.annullati_salone(:'giorno'::date - 1, 3)::jsonb -> 'annullati'), 8,
  'annullati: tre giorni prendono anche i due ai bordi esterni');
select is(public.annullati_salone(:'giorno'::date + 10, 7)::jsonb -> 'annullati', '[]'::jsonb,
  'annullati: una settimana senza annullati è un elenco vuoto, non null');

-- ---------------------------------------------------------------------------------------------
-- Parametri assurdi

select throws_ok(format('select public.annullati_salone(%L, 0)', :'giorno'), 'P0001', 'Richiesta non valida',
  'annullati: almeno un giorno');
select throws_ok(format('select public.annullati_salone(%L, 8)', :'giorno'), 'P0001', 'Richiesta non valida',
  'annullati: al più sette giorni');
select throws_ok(format('select public.annullati_salone(%L, null)', :'giorno'), 'P0001', 'Richiesta non valida',
  'annullati: giorni vuoto');
select throws_ok('select public.annullati_salone(null)', 'P0001', 'Richiesta non valida',
  'annullati: data vuota');
select throws_ok('select public.annullati_salone(''9999-01-01'')', 'P0001', 'Richiesta non valida',
  'annullati: un anno assurdo');

-- ---------------------------------------------------------------------------------------------
-- Cambio dell'ora: l'ultima domenica di marzo dura 23 ore, quella di ottobre 25. Annullati alle 0:30 e
-- alle 23:30 locali di quei giorni: tutti e quattro dentro il loro giorno, nessuno nel vicino. Le due
-- domeniche vengono dopo gli annullati di sopra, che altrimenti si conterebbero insieme.

select tests.come_amministratore();
select tests.cambio_ora(3, :'giorno'::date + 10) as legale, tests.cambio_ora(10, :'giorno'::date + 10) as solare \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
select :'anna', :'marco', :'taglio', tstzrange(t, t + interval '30 minutes'), 'annullato'
from (values (:'legale'::date + time '00:30'), (:'legale'::date + time '23:30'),
             (:'solare'::date + time '00:30'), (:'solare'::date + time '23:30')) v (l),
     lateral (select l at time zone 'Europe/Rome' as t) x;
select tests.come(:'marco_utente');
select is(jsonb_array_length(public.annullati_salone(:'legale')::jsonb -> 'annullati'), 2,
  'ora legale: il giorno di 23 ore ha i suoi due annullati');
select is(jsonb_array_length(public.annullati_salone(:'solare')::jsonb -> 'annullati'), 2,
  'ora solare: il giorno di 25 ore ha i suoi due annullati');
select is(jsonb_array_length(public.annullati_salone(:'legale'::date + 1)::jsonb -> 'annullati'), 0,
  'ora legale: il giorno dopo non prende il 23:30 della domenica');

-- ---------------------------------------------------------------------------------------------
-- Tetto di 1000 righe (regola R6): 1005 annullati nello stesso giorno (i vincoli di sovrapposizione
-- ignorano gli annullati).

select tests.come_amministratore();
insert into public.appuntamenti (barbiere_id, servizio_id, periodo, stato)
select :'marco', :'taglio',
       tstzrange((:'giorno'::date + 20 + time '10:00') at time zone 'Europe/Rome',
                 (:'giorno'::date + 20 + time '10:30') at time zone 'Europe/Rome'), 'annullato'
from generate_series(1, 1005);
select tests.come(:'marco_utente');
select is(jsonb_array_length(public.annullati_salone(:'giorno'::date + 20)::jsonb -> 'annullati'), 1000,
  'annullati: al più 1000 per lettura');

select * from finish();
rollback;
