-- Casi rari e dati assurdi: ora legale, confini delle fasce e delle chiusure, valori infiniti,
-- cancellazioni a cascata, metadati strani alla registrazione, disdette impossibili.
-- Le corse tra sessioni diverse sono provate da npm run db:stress.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(42);

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.barbieri (nome) values ('Paolo') returning id as paolo \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 60, 4000) returning id as colore \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.barbieri_servizi
select b, s from unnest(array[:'marco', :'paolo']::uuid[]) b, unnest(array[:'taglio', :'colore', :'barba']::uuid[]) s;
-- Due fasce al giorno, tutti i giorni: 9–13 e 15–19.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'marco', :'paolo']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);

-- Un giorno di riferimento fra tre giorni, nel fuso del salone.
select (current_date + 3) as giorno \gset
create function pg_temp.alle(ore text, giorni int default 0) returns timestamptz language sql as
  $$ select ((current_date + 3 + giorni)::timestamp + ore::time) at time zone 'Europe/Rome' $$;
grant execute on function pg_temp.alle(text, int) to authenticated;

create function pg_temp.prenota(barbiere uuid, servizio uuid, inizio timestamptz) returns void language sql as $$
  insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (barbiere, servizio, tstzrange(inizio, null, '[)'));
$$;
grant execute on function pg_temp.prenota(uuid, uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Confini delle fasce: la pausa a metà giornata.
select tests.come(:'anna');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', pg_temp.alle('12:45')),
  'P0001', 'Il barbiere non lavora in questo orario', 'un servizio che scavalca la pausa è rifiutato');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', pg_temp.alle('12:30')),
  'un servizio che finisce esattamente all''inizio della pausa è accettato');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba', pg_temp.alle('14:45')),
  'P0001', 'Il barbiere non lavora in questo orario', 'durante la pausa non si prenota');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'colore', pg_temp.alle('15:00')),
  'si prenota dalla riapertura esatta');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'barba', pg_temp.alle('08:45')),
  'P0001', 'Il barbiere non lavora in questo orario', 'prima dell''apertura non si prenota');
select tests.come_amministratore();

-- Confini delle chiusure: [inizio, fine) come gli appuntamenti.
insert into public.chiusure (barbiere_id, periodo) values (:'paolo', tstzrange(pg_temp.alle('10:00'), pg_temp.alle('11:00')));
select tests.come(:'anna');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'barba', pg_temp.alle('11:00')),
  'si prenota dall''istante in cui finisce una chiusura');
select tests.come_amministratore();
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.come(:'bruno');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'taglio', pg_temp.alle('09:30')),
  'un appuntamento che finisce quando inizia una chiusura è accettato');
select tests.come_amministratore();

-- Chiusura di tutto il salone: vale per tutti i barbieri.
insert into public.chiusure (barbiere_id, periodo) values (null, tstzrange(pg_temp.alle('09:00', 2), pg_temp.alle('19:00', 2)));
select tests.come(:'bruno');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba', pg_temp.alle('16:00', 2)),
  'P0001', 'Il salone o il barbiere è chiuso in questo orario', 'una chiusura del salone blocca anche gli altri barbieri');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Ora legale (Europe/Rome). Le due domeniche sono le prossime, mai date scritte a mano; da una alla
-- stessa dell'anno dopo passano anche 371 giorni, quindi il limite di 365 prenotabili qui si toglie.
alter table public.impostazioni_salone drop constraint impostazioni_salone_giorni_prenotabili_check;
update public.impostazioni_salone set giorni_prenotabili = 400;
select tests.cambio_ora(3, :'giorno'::date + 5) as legale, tests.cambio_ora(10, :'giorno'::date + 5) as solare \gset
select tests.crea_utente('carla@example.com') as carla \gset
select tests.come(:'carla');
-- Marzo: le 2:00 diventano le 3:00. Alle 10:00 locali l'offset è già +02.
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', (:'legale' || ' 10:00:00+02')::timestamptz),
  'il giorno del passaggio all''ora legale le 10:00 locali sono prenotabili');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba', (:'legale' || ' 07:00:00+01')::timestamptz),
  'P0001', 'Il barbiere non lavora in questo orario',
  'un orario calcolato con l''offset dell''ora solare (le 8:00 locali) è fuori orario');
select is((select (lower(periodo) at time zone 'Europe/Rome')::time from public.appuntamenti where cliente_id = :'carla'),
  time '10:00', 'l''appuntamento resta alle 10:00 locali');
select tests.come_amministratore();
select tests.crea_utente('dario@example.com') as dario \gset
select tests.come(:'dario');
-- Ottobre: le 3:00 tornano le 2:00. Alle 10:00 locali l'offset è +01.
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', (:'solare' || ' 10:00:00+01')::timestamptz),
  'il giorno del ritorno all''ora solare le 10:00 locali sono prenotabili');
select throws_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'barba', (:'solare' || ' 09:00:00+02')::timestamptz),
  'P0001', 'Il barbiere non lavora in questo orario',
  'un orario calcolato con l''offset dell''ora legale (le 8:00 locali) è fuori orario');
select tests.come_amministratore();
update public.impostazioni_salone set giorni_prenotabili = 60;
alter table public.impostazioni_salone
  add constraint impostazioni_salone_giorni_prenotabili_check check (giorni_prenotabili between 1 and 365);

-- ---------------------------------------------------------------------------------------------
-- Valori assurdi nel periodo.
select tests.crea_utente('elena@example.com') as elena \gset
select tests.come(:'elena');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, 'empty')$$, :'marco', :'barba'),
  'P0001', 'Manca l''orario', 'un periodo vuoto è rifiutato');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange('-infinity', null))$$, :'marco', :'barba'),
  'P0001', 'L''orario è già passato', 'un inizio a meno infinito è nel passato');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange('infinity', null))$$, :'marco', :'barba'),
  'P0001', 'Non si può ancora prenotare così avanti', 'un inizio a infinito è troppo avanti');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, null)$$, :'marco', :'barba'),
  'P0001', 'Manca l''orario', 'un periodo mancante è rifiutato');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$, gen_random_uuid(), :'barba', pg_temp.alle('10:00')),
  'P0001', 'Questo barbiere non fa questo servizio', 'un barbiere inesistente è rifiutato');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, note) values (%L, %L, tstzrange(%L, null, '[)'), 'x')$$, :'marco', :'barba', pg_temp.alle('10:00')),
  '42703', null, 'gli appuntamenti non hanno più note (migrazione 0015)');
select throws_ok(format($$insert into public.appuntamenti (id, barbiere_id, servizio_id, periodo) values (gen_random_uuid(), %L, %L, tstzrange(%L, null, '[)'))$$, :'marco', :'barba', pg_temp.alle('10:00')),
  '42501', null, 'il cliente non sceglie l''id dell''appuntamento');
select tests.come_amministratore();

select tests.come(:'luigi');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, 'infinity'))$$, :'paolo', :'barba', pg_temp.alle('16:00', 5)),
  '23514', null, 'nemmeno il proprietario crea un appuntamento infinito');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, %L))$$, :'paolo', :'barba', pg_temp.alle('09:00', 5), pg_temp.alle('09:00', 6)),
  '23514', null, 'un appuntamento di un giorno intero è rifiutato (si usa una chiusura)');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, %L, '(]'))$$, :'paolo', :'barba', pg_temp.alle('09:00', 5), pg_temp.alle('10:00', 5)),
  '23514', null, 'un periodo con estremi diversi da [inizio, fine) è rifiutato');
select lives_ok(format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo) values (tests.crea_senza_app('Al banco'), %L, %L, tstzrange(%L, %L))$$, :'paolo', :'barba', pg_temp.alle('20:00', 5), pg_temp.alle('20:45', 5)),
  'il proprietario inserisce fuori orario e con durata diversa dal servizio');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Disdette impossibili.
select tests.come(:'anna');
select throws_ok(format('select public.annulla_appuntamento(%L)', gen_random_uuid()),
  'P0001', 'Appuntamento non trovato', 'disdire un appuntamento inesistente');
select throws_ok('select public.annulla_appuntamento(null)',
  'P0001', 'Appuntamento non trovato', 'disdire senza indicare l''appuntamento');
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'paolo', :'barba', tstzrange(now() - interval '5 minutes', now() + interval '10 minutes'))
returning id as in_corso \gset
select tests.come(:'anna');
select throws_ok(format('select public.annulla_appuntamento(%L)', :'in_corso'),
  'P0001', 'Questo appuntamento non si può più disdire', 'un appuntamento già iniziato non si disdice');
select tests.come_amministratore();
update public.impostazioni_salone set ore_limite_modifica = null;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'colore', tstzrange(now() + interval '20 minutes', now() + interval '80 minutes'))
returning id as tra_poco \gset
select tests.come(:'anna');
select lives_ok(format('select public.annulla_appuntamento(%L)', :'tra_poco'),
  'senza limite di ore si disdice anche a pochi minuti dall''inizio');
select throws_ok(format('select public.annulla_appuntamento(%L)', :'tra_poco'),
  'P0001', 'Questo appuntamento non si può più disdire', 'un appuntamento già disdetto non si disdice due volte');
select tests.come_amministratore();
update public.impostazioni_salone set ore_limite_modifica = 3;

-- ---------------------------------------------------------------------------------------------
-- Cancellazioni a cascata dal gestionale.
select tests.come(:'luigi');
select throws_ok(format('delete from public.servizi where id = %L', :'taglio'),
  '23503', null, 'un servizio con appuntamenti non si cancella (si disattiva)');
select throws_ok(format('delete from public.barbieri where id = %L', :'marco'),
  '23503', null, 'un barbiere con appuntamenti non si cancella (si disattiva)');
insert into public.barbieri (nome) values ('Nuovo') returning id as nuovo \gset
insert into public.barbieri_servizi values (:'nuovo', :'barba');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (:'nuovo', 1, '09:00', '10:00');
select lives_ok(format('delete from public.barbieri where id = %L', :'nuovo'),
  'un barbiere senza appuntamenti si cancella');
select tests.come_amministratore();
select is((select count(*)::int from public.orari_settimanali where barbiere_id = :'nuovo')
        + (select count(*)::int from public.barbieri_servizi where barbiere_id = :'nuovo'), 0,
  'con il barbiere spariscono i suoi orari e i suoi servizi');

-- ---------------------------------------------------------------------------------------------
-- Impostazioni assurde.
select throws_ok($$update public.impostazioni_salone set passo_minuti = 0$$, '23514', null, 'passo zero rifiutato');
select throws_ok($$update public.impostazioni_salone set giorni_prenotabili = -1$$, '23514', null, 'giorni prenotabili negativi rifiutati');
select throws_ok($$update public.impostazioni_salone set fuso_orario = 'Marte/Olympus'$$, '23514', null, 'fuso orario inesistente rifiutato');
select throws_ok(format($$insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (%L, 1, '12:00', '16:00')$$, :'marco'),
  '23P01', null, 'una fascia che si sovrappone a un''altra dello stesso barbiere è rifiutata');

-- ---------------------------------------------------------------------------------------------
-- Registrazioni con metadati strani: non devono mai bloccare la creazione dell'account.
select lives_ok($$select tests.crea_utente('strano1@example.com', jsonb_build_object('nome', repeat('é', 5000), 'cognome', '   ', 'data_nascita', '1899-12-31'))$$,
  'nome lunghissimo, cognome di spazi e data prima del 1900');
select results_eq($$select char_length(nome), cognome, data_nascita from public.profili p join auth.users u on u.id = p.id where u.email = 'strano1@example.com'$$,
  $$values (80, '', null::date)$$, 'nome tagliato a 80 caratteri, cognome vuoto, data scartata');
select lives_ok($$select tests.crea_utente('strano2@example.com', '{"nome": {"x": 1}, "data_nascita": 19900101, "consenso_promozioni": "TRUE"}')$$,
  'tipi sbagliati nei metadati');
select results_eq($$select consenso_promozioni, data_nascita from public.profili p join auth.users u on u.id = p.id where u.email = 'strano2@example.com'$$,
  $$values (false, null::date)$$, 'consenso dato solo con il valore true esatto, data numerica scartata');
select lives_ok($$select tests.crea_utente('strano3@example.com', null)$$, 'metadati del tutto assenti');

select * from finish();
rollback;
