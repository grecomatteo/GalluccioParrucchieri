-- Appuntamenti: niente sovrapposizioni, controlli della prenotazione, disdetta e permessi.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(33);

-- Preparazione: Marco lavora tutti i giorni 8–20 e fa taglio, barba e colore; Paolo solo barba.
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla"}') as carla \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('marco@example.com') as marco_utente \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');

insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.barbieri (nome) values ('Paolo') returning id as paolo \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 60, 4000) returning id as colore \gset
insert into public.barbieri_servizi values (:'marco', :'taglio'), (:'marco', :'barba'), (:'marco', :'colore'), (:'paolo', :'barba');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'paolo']::uuid[]) b, generate_series(1, 7) g;

-- Orari di riferimento, nel fuso del salone.
select ((current_date + 2)::timestamp + time '10:00') at time zone 'Europe/Rome' as dopodomani_10,
       ((current_date + 2)::timestamp + time '10:15') at time zone 'Europe/Rome' as dopodomani_1015,
       ((current_date + 2)::timestamp + time '10:07') at time zone 'Europe/Rome' as dopodomani_1007,
       ((current_date + 2)::timestamp + time '19:45') at time zone 'Europe/Rome' as dopodomani_1945,
       ((current_date + 2)::timestamp + time '21:00') at time zone 'Europe/Rome' as dopodomani_21,
       ((current_date + 5)::timestamp + time '10:00') at time zone 'Europe/Rome' as giorno_chiuso_10,
       ((current_date + 90)::timestamp + time '10:00') at time zone 'Europe/Rome' as troppo_avanti
\gset
insert into public.chiusure (barbiere_id, periodo, motivo)
values (:'marco', tstzrange(:'giorno_chiuso_10'::timestamptz - interval '2 hours', :'giorno_chiuso_10'::timestamptz + interval '8 hours'), 'Ferie');

-- Prenotazione del cliente
select tests.come(:'anna');
select lives_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, cliente_id)
           values (%L, %L, tstzrange(%L, null, '[)'), 0, 'svolto', %L)$$, :'marco', :'taglio', :'dopodomani_10', :'bruno'),
  'il cliente prenota indicando solo l''inizio');
select tests.come_amministratore();
select results_eq(
  format('select cliente_id, upper(periodo) - lower(periodo), prezzo_centesimi, stato::text, creato_da from public.appuntamenti where servizio_id = %L', :'taglio'),
  format($$values (%L::uuid, interval '30 minutes', 1800, 'prenotato', %L::uuid)$$, :'anna', :'anna'),
  'durata, prezzo, stato e cliente li decide il database, non l''app');

select tests.come(:'bruno');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'barba', :'dopodomani_1015'),
  '23P01', null, 'un orario che si sovrappone a un altro appuntamento dello stesso barbiere è rifiutato');
select lives_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'paolo', :'barba', :'dopodomani_1015'),
  'lo stesso orario con un altro barbiere è libero');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(now() - interval '1 day', null, '[)'))$$,
    :'marco', :'colore'),
  'P0001', 'L''orario è già passato', 'non si prenota nel passato');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'colore', :'dopodomani_21'),
  'P0001', 'Il barbiere non lavora in questo orario', 'non si prenota fuori dall''orario del barbiere');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'colore', :'dopodomani_1945'),
  'P0001', 'Il barbiere non lavora in questo orario', 'un servizio che finirebbe dopo la chiusura è rifiutato');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'colore', :'dopodomani_1007'),
  'P0001', 'Orario non previsto', 'l''inizio deve cadere sul passo del salone (ogni 15 minuti)');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'colore', :'giorno_chiuso_10'),
  'P0001', 'Il salone o il barbiere è chiuso in questo orario', 'non si prenota durante una chiusura');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'paolo', :'colore', :'dopodomani_10'),
  'P0001', 'Questo barbiere non fa questo servizio', 'non si prenota un servizio che il barbiere non fa');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'colore', :'troppo_avanti'),
  'P0001', 'Non si può ancora prenotare così avanti', 'non si prenota oltre i giorni prenotabili');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L::timestamptz + interval '2 hours', null, '[)'))$$,
    :'paolo', :'barba', :'dopodomani_10'),
  'P0001', 'Hai già un appuntamento per questo servizio', 'un solo appuntamento futuro per servizio');
select tests.come_amministratore();

-- Cosa vede e cosa cambia il cliente
select tests.come(:'bruno');
select results_eq('select barbiere_id from public.appuntamenti', format('values (%L::uuid)', :'paolo'),
  'il cliente vede solo i propri appuntamenti');
update public.appuntamenti set stato = 'annullato', prezzo_centesimi = 0;
delete from public.appuntamenti;
select tests.come_amministratore();
select is((select count(*)::int from public.appuntamenti where stato = 'prenotato'), 2,
  'il cliente non modifica né cancella appuntamenti direttamente');

-- Disdetta
select id as appuntamento_anna from public.appuntamenti where cliente_id = :'anna' \gset
select tests.come(:'bruno');
select throws_ok(format('select public.annulla_appuntamento(%L)', :'appuntamento_anna'),
  'P0001', 'Appuntamento non trovato', 'il cliente non disdice l''appuntamento di un altro');
select tests.come_amministratore();
select tests.come_anonimo();
select throws_ok(format('select public.annulla_appuntamento(%L)', :'appuntamento_anna'),
  '42501', null, 'il visitatore non disdice niente');
select tests.come_amministratore();
select tests.come(:'anna');
select lives_ok(format('select public.annulla_appuntamento(%L)', :'appuntamento_anna'),
  'il cliente disdice il proprio appuntamento prima del limite');
select tests.come_amministratore();
select results_eq(format('select stato::text, annullato_il is not null from public.appuntamenti where id = %L', :'appuntamento_anna'),
  $$values ('annullato', true)$$, 'la disdetta è registrata con la sua data');
-- Carla, perché Bruno alle 10:15 è già da Paolo e lo stesso cliente non sta su due poltrone.
select tests.come(:'carla');
select lives_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'taglio', :'dopodomani_10'),
  'un orario disdetto torna libero');
select tests.come_amministratore();

insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'colore', tstzrange(now() + interval '1 hour', now() + interval '2 hours'))
returning id as appuntamento_vicino \gset
select tests.come(:'anna');
select throws_ok(format('select public.annulla_appuntamento(%L)', :'appuntamento_vicino'),
  'P0001', 'Manca troppo poco: chiama o scrivi al salone', 'oltre il limite di ore il cliente non disdice da solo');
select tests.come_amministratore();

-- Barbiere
select tests.come(:'marco_utente');
-- Dalla 0030 il barbiere vede l'agenda solo dalle funzioni dello staff: dalla tabella non legge
-- più appuntamenti né profili dei clienti (T3-05).
select is_empty('select 1 from public.appuntamenti',
  'il barbiere non legge dalla tabella gli appuntamenti dei clienti (0030)');
select is_empty(format('select 1 from public.appuntamenti where barbiere_id <> %L', :'marco'),
  'nemmeno quelli degli altri barbieri');
select is_empty(format('select nome from public.profili where id <> %L', :'marco_utente'),
  'il barbiere non legge i profili dei clienti (0030, T3-05)');
update public.appuntamenti set stato = 'svolto';
select tests.come_amministratore();
select is((select count(*)::int from public.appuntamenti where stato = 'svolto'), 0,
  'il barbiere non modifica gli appuntamenti (per ora solo il proprietario)');

-- Senza ruolo o disattivato, il barbiere perde l'accesso.
delete from public.ruoli_utente where utente_id = :'marco_utente';
select tests.come(:'marco_utente');
select is((select count(*)::int from public.appuntamenti), 0, 'senza il ruolo di barbiere non vede gli appuntamenti');
select is((select count(*)::int from public.profili where id <> :'marco_utente'), 0, 'senza il ruolo di barbiere non vede i clienti');
select tests.come_amministratore();
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
update public.barbieri set attivo = false where id = :'marco';
select tests.come(:'marco_utente');
select is((select count(*)::int from public.appuntamenti), 0, 'un barbiere disattivato non vede gli appuntamenti');
select tests.come_amministratore();
update public.barbieri set attivo = true where id = :'marco';

-- Il passo parte dall'inizio della fascia: con passo 40 e apertura alle 8:00 si prenota alle 8:40.
update public.impostazioni_salone set passo_minuti = 40;
select tests.come(:'anna');
select lives_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L::timestamptz - interval '80 minutes', null, '[)'))$$,
    :'marco', :'barba', :'dopodomani_10'),
  'gli orari seguono il passo a partire dall''apertura della fascia');
select tests.come_amministratore();
update public.impostazioni_salone set passo_minuti = 15;

-- Proprietario
select tests.come(:'luigi');
select is((select count(*)::int from public.appuntamenti), 5, 'il proprietario vede tutti gli appuntamenti');
select lives_ok(
  format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
           values (tests.crea_senza_app('Signor', 'Rossi', '+393330000000'), %L, %L, tstzrange(%L, null, '[)'))$$, :'paolo', :'colore', :'dopodomani_21'),
  'il proprietario inserisce un appuntamento per chi non ha l''app, anche fuori orario');
select throws_ok(
  format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
           values (tests.crea_senza_app('Doppio'), %L, %L, tstzrange(%L, null, '[)'))$$, :'marco', :'barba', :'dopodomani_1015'),
  '23P01', null, 'anche il proprietario non può sovrapporre due appuntamenti dello stesso barbiere');
select lives_ok(
  format($$update public.appuntamenti set periodo = tstzrange(%L::timestamptz + interval '1 hour', %L::timestamptz + interval '90 minutes') where cliente_id = %L and servizio_id = %L$$,
    :'dopodomani_10', :'dopodomani_10', :'carla', :'taglio'),
  'il proprietario sposta un appuntamento');
select lives_ok(
  format($$update public.appuntamenti set stato = 'mancato' where id = %L$$, :'appuntamento_vicino'),
  'il proprietario segna un cliente come non presentato');
select tests.come_amministratore();

select * from finish();
rollback;
