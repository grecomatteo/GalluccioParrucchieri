-- Account dei clienti inattivi (migrazione 0029, T2-13): attività, avvisi, email del postino,
-- eliminazione dopo la data dell'avviso. Casi strani: staff, barbiere collegato, appuntamento
-- futuro preso tanto tempo fa, indirizzo mai confermato, cliente che torna prima o dopo l'email,
-- presa scaduta, guasto lungo del server email (non elimina mai), indirizzo rifiutato tre volte,
-- eliminazioni sospese, tetto per notte, esiti non validi, permessi, scarico dei dati. Le corse
-- tra sessioni (accesso o eliminazione durante la pulizia, due postini insieme) sono in
-- npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(80);

-- Un account "vecchio": ogni segno di attività spostato indietro di tanti mesi, email confermata.
create function pg_temp.invecchia(utente uuid, mesi int) returns void language plpgsql as $$
declare
  quando timestamptz := now() - make_interval(months => mesi);
begin
  update auth.users
  set created_at = quando, updated_at = quando, last_sign_in_at = quando,
      email_confirmed_at = quando
  where id = utente;
  -- Il trigger del profilo rimetterebbe aggiornato_il a adesso.
  set local session_replication_role = replica;
  update public.profili set aggiornato_il = quando, creato_il = quando where id = utente;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.avviso(utente uuid) returns text language sql as $$
  select coalesce((select stato from private.avvisi_inattivita where utente_id = utente), 'nessuno');
$$;
create function pg_temp.giro() returns jsonb language sql as $$
  select private.gestisci_account_inattivi();
$$;

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('carla@example.com') as carla \gset
select tests.crea_utente('dario@example.com') as dario \gset
select tests.crea_utente('elena@example.com') as elena \gset
select tests.crea_utente('franco@example.com') as franco \gset
select tests.crea_utente('gino@example.com') as gino \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('mario@example.com') as mario \gset
select tests.crea_utente('ivo@example.com') as ivo \gset
select tests.crea_utente('nadia@example.com') as nadia \gset
select tests.crea_utente('olga@example.com') as olga \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
select tests.collega_barbiere(:'marco', :'mario');
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi values (:'marco', :'taglio');
update public.profili set nome = 'Anna' where id = :'anna';

-- ---------------------------------------------------------------------------------------------
-- Permessi
select ok(
  (select relrowsecurity from pg_class where oid = 'private.avvisi_inattivita'::regclass),
  'avvisi_inattivita ha la RLS accesa');
select ok(
  not has_table_privilege('authenticated', 'private.avvisi_inattivita', 'select')
  and not has_table_privilege('anon', 'private.avvisi_inattivita', 'select')
  and not has_table_privilege('postino', 'private.avvisi_inattivita', 'select'),
  'nessuno legge la tabella degli avvisi dall''API o dal postino');
select ok(
  not has_function_privilege('authenticated', 'private.gestisci_account_inattivi(boolean)', 'execute')
  and not has_function_privilege('anon', 'private.gestisci_account_inattivi(boolean)', 'execute')
  and not has_function_privilege('postino', 'private.gestisci_account_inattivi(boolean)', 'execute'),
  'la pulizia degli inattivi la lancia solo postgres');
select ok(
  not has_function_privilege('authenticated', 'private.ultima_attivita(uuid)', 'execute')
  and not has_function_privilege('postino', 'private.ultima_attivita(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.account_staff(uuid)', 'execute')
  and not has_function_privilege('postino', 'private.tempi_inattivita()', 'execute'),
  'ultima_attivita, account_staff e tempi_inattivita non si chiamano da fuori');
select ok(
  has_function_privilege('postino', 'private.prendi_avvisi_inattivita(integer)', 'execute')
  and has_function_privilege('postino', 'private.segna_avviso_inattivita(uuid, uuid, text, text)', 'execute'),
  'il postino prende e chiude gli avvisi');
select ok(
  not has_function_privilege('authenticated', 'private.prendi_avvisi_inattivita(integer)', 'execute')
  and not has_function_privilege('anon', 'private.segna_avviso_inattivita(uuid, uuid, text, text)', 'execute'),
  'i clienti e i visitatori no');

-- ---------------------------------------------------------------------------------------------
-- Ultima attività
select pg_temp.invecchia(:'anna', 30);
select is(private.ultima_attivita(:'anna'), now() - interval '30 months',
  'un account fermo da 30 mesi ha l''ultima attività di 30 mesi fa');
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at)
values (gen_random_uuid(), :'anna', now() - interval '30 months', now() - interval '30 months',
        (now() - interval '3 months') at time zone 'UTC');
select is(private.ultima_attivita(:'anna'), now() - interval '3 months',
  'una sessione rinnovata 3 mesi fa (refreshed_at senza fuso, in UTC) conta come attività');
delete from auth.sessions where user_id = :'anna';
insert into public.dispositivi_notifiche (utente_id, token, piattaforma, ultimo_uso)
values (:'anna', 'ExponentPushToken[anna-telefono-1]', 'android', now() - interval '5 months');
select is(private.ultima_attivita(:'anna'), now() - interval '5 months',
  'l''app aperta su un telefono registrato conta come attività');
delete from public.dispositivi_notifiche where utente_id = :'anna';
update auth.users set updated_at = now() - interval '4 months' where id = :'anna';
select is(private.ultima_attivita(:'anna'), now() - interval '4 months',
  'un cambio dell''account in Auth (anche il rinnovo del token) conta come attività');
update auth.users set updated_at = now() - interval '30 months' where id = :'anna';
set local session_replication_role = replica;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
values (:'anna', :'marco', :'taglio',
        tstzrange(now() - interval '6 months', now() - interval '6 months' + interval '30 minutes', '[)'),
        1800, 'svolto')
returning id as recente \gset
set local session_replication_role = origin;
select is(private.ultima_attivita(:'anna'), now() - interval '6 months',
  'un appuntamento di 6 mesi fa conta come attività');
delete from public.appuntamenti where id = :'recente';
update public.profili set cognome = 'Rossi' where id = :'anna';
select is(private.ultima_attivita(:'anna'), now() - interval '30 months',
  'un cambio al profilo (lo può fare anche il salone) non conta');
select is(private.ultima_attivita(gen_random_uuid()), null, 'un account che non c''è non ha attività');

-- ---------------------------------------------------------------------------------------------
-- Avvisi: a 23 mesi e 1 giorno sì, a 22 mesi no, mai allo staff.
select pg_temp.invecchia(:'bruno', 22);
select pg_temp.invecchia(:'carla', 25);
select pg_temp.invecchia(:'luigi', 40);
select pg_temp.invecchia(:'mario', 40);
select pg_temp.invecchia(:'dario', 40);
select pg_temp.invecchia(:'ivo', 40);
select pg_temp.invecchia(:'nadia', 40);
select pg_temp.invecchia(:'olga', 40);
update auth.users set email_confirmed_at = null where id = :'dario';
select pg_temp.invecchia(:'elena', 40);
-- Elena ha preso, tanto tempo fa, un appuntamento al banco per la settimana prossima.
set local session_replication_role = replica;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
values (:'elena', :'marco', :'taglio',
        tstzrange(date_trunc('hour', now()) + interval '7 days', date_trunc('hour', now()) + interval '7 days 30 minutes', '[)'),
        1800, 'prenotato');
set local session_replication_role = origin;
-- Franco: fermo da 24 mesi meno 29 giorni (appena dentro i 30 giorni di preavviso); Gino da 24
-- mesi meno 31 giorni (appena fuori).
select pg_temp.invecchia(:'franco', 24);
update auth.users set created_at = now() - interval '24 months' + interval '29 days' where id = :'franco';
update auth.users set updated_at = created_at, last_sign_in_at = created_at where id = :'franco';
select pg_temp.invecchia(:'gino', 24);
update auth.users set created_at = now() - interval '24 months' + interval '31 days' where id = :'gino';
update auth.users set updated_at = created_at, last_sign_in_at = created_at where id = :'gino';

select pg_temp.giro() ->> 'avvisi_nuovi' as nuovi \gset
select is(pg_temp.avviso(:'anna'), 'in_attesa', 'ferma da 30 mesi: avviso da spedire');
select is(pg_temp.avviso(:'carla'), 'in_attesa', 'fermo da 25 mesi: avviso da spedire');
select ok((select (:'nuovi')::int = 7 and count(*) = 7 from private.avvisi_inattivita),
  'sette avvisi nuovi, contati nel risultato del giro');
select is(pg_temp.avviso(:'franco'), 'in_attesa', 'fermo da 24 mesi meno 29 giorni: avviso (30 giorni prima dei 24 mesi)');
select is(pg_temp.avviso(:'gino'), 'nessuno', 'fermo da 24 mesi meno 31 giorni: non ancora');
select is(pg_temp.avviso(:'bruno'), 'nessuno', 'fermo da 22 mesi: ancora niente');
select is(pg_temp.avviso(:'luigi'), 'nessuno', 'il proprietario non riceve mai l''avviso');
select is(pg_temp.avviso(:'mario'), 'nessuno', 'il barbiere collegato nemmeno');
select is(pg_temp.avviso(:'elena'), 'nessuno', 'chi ha un appuntamento in programma è attivo, anche se l''ha preso tanto tempo fa');
select is(pg_temp.avviso(:'dario'), 'senza_email', 'indirizzo mai confermato: nessuna email, avviso già chiuso');
select is((select errore from private.avvisi_inattivita where utente_id = :'dario'),
  'email assente o mai confermata', 'con il motivo');
select is((select cancellazione_dal from private.avvisi_inattivita where utente_id = :'carla'),
  now() + interval '30 days', 'la data di eliminazione è fra 30 giorni');
select is((pg_temp.giro() ->> 'avvisi_nuovi')::int, 0, 'un secondo giro non crea doppioni');

-- ---------------------------------------------------------------------------------------------
-- Il postino prende gli avvisi.
select is((select count(*)::int from private.prendi_avvisi_inattivita(null)), 0, 'quanti nullo: niente');
select is((select count(*)::int from private.prendi_avvisi_inattivita(-3)), 0, 'quanti negativo: niente');
update private.avvisi_inattivita set invia_dopo = now() + interval '1 hour'
where utente_id in (:'franco', :'ivo', :'nadia', :'olga');
create temp table presi as select * from private.prendi_avvisi_inattivita(1000);
select is((select count(*)::int from presi where utente_id in (:'anna', :'carla')), 2,
  'prende gli avvisi pronti (mai quelli rimandati o già chiusi)');
select is((select count(*)::int from presi where utente_id in (:'franco', :'dario', :'ivo', :'nadia', :'olga')), 0,
  'quelli da spedire più tardi o già chiusi restano');
select is((select email from presi where utente_id = :'anna'), 'anna@example.com', 'con l''email');
select is((select nome from presi where utente_id = :'anna'), 'Anna', 'il nome');
select is((select nome from presi where utente_id = :'carla'), '', 'nome vuoto se manca, mai nullo');
select ok((select fuso_orario = 'Europe/Rome' and tentativi = 1 from presi where utente_id = :'anna'),
  'il fuso del salone e il primo tentativo');
select is(pg_temp.avviso(:'anna'), 'in_invio', 'l''avviso preso è in invio');
select is((select count(*)::int from private.prendi_avvisi_inattivita(10)), 0, 'una presa in corso non si riprende');

-- La data di eliminazione: almeno 30 giorni dopo l'invio vero.
update private.avvisi_inattivita set cancellazione_dal = now() + interval '2 days', stato = 'in_attesa',
  preso_il = null, presa = null where utente_id = :'carla';
create temp table presa_carla as select * from private.prendi_avvisi_inattivita(10) where utente_id = :'carla';
select is((select cancellazione_dal from presa_carla), now() + interval '30 days',
  'un avviso partito in ritardo sposta l''eliminazione a 30 giorni dall''invio');
select presa as presa_carla from presa_carla \gset

-- Chi torna prima che l'email parta non la riceve.
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where utente_id = :'olga';
update auth.users set last_sign_in_at = now() where id = :'olga';
select is((select count(*)::int from private.prendi_avvisi_inattivita(10)), 0,
  'chi è rientrato prima dell''invio non riceve l''email');
select is(pg_temp.avviso(:'olga'), 'nessuno', 'e il suo avviso si toglie subito, senza aspettare la notte');

-- ---------------------------------------------------------------------------------------------
-- Il postino chiude gli avvisi.
select throws_ok(
  format($$select private.segna_avviso_inattivita(%L, %L, 'boh')$$, :'anna', (select presa from presi where utente_id = :'anna')),
  'P0001', 'Esito non valido', 'un esito sconosciuto è rifiutato');
select throws_ok(
  format($$select private.segna_avviso_inattivita(%L, %L, 'definitivo')$$, :'anna', (select presa from presi where utente_id = :'anna')),
  'P0001', 'Esito non valido', '"definitivo" non è un esito: chiude solo un indirizzo rifiutato o assente');
select is(private.segna_avviso_inattivita(:'anna', gen_random_uuid(), 'inviato'), null,
  'una presa sbagliata non chiude niente');
select is(private.segna_avviso_inattivita(:'olga', gen_random_uuid(), 'inviato'), null,
  'un avviso già tolto non si chiude');
select is(private.segna_avviso_inattivita(:'anna', (select presa from presi where utente_id = :'anna'),
  'temporaneo', 'timeout verso anna@example.com'), 'in_attesa', 'errore temporaneo: si riprova');
select ok((select invia_dopo = now() + interval '1 minute' and errore not like '%anna@example.com%'
  from private.avvisi_inattivita where utente_id = :'anna'),
  'dopo un minuto, con l''errore senza l''indirizzo');
update private.avvisi_inattivita set invia_dopo = now() where utente_id = :'anna';
select presa as presa_anna from private.prendi_avvisi_inattivita(10) where utente_id = :'anna' \gset
select is(private.segna_avviso_inattivita(:'anna', :'presa_anna', 'inviato'), 'inviato', 'inviato');
select ok((select chiuso_il = now() and errore is null and tentativi = 2
  from private.avvisi_inattivita where utente_id = :'anna'), 'chiuso, senza errore, al secondo tentativo');
select is(private.segna_avviso_inattivita(:'anna', :'presa_anna', 'inviato'), null,
  'chiudere due volte la stessa presa non fa niente');

-- Guasto lungo dalla nostra parte (server email giù, credenziali scadute): l'avviso non si chiude mai.
update private.avvisi_inattivita set tentativi = 8 where utente_id = :'carla';
select is(private.segna_avviso_inattivita(:'carla', :'presa_carla', 'temporaneo', '535 Authentication failed'),
  'in_attesa', 'all''ottavo errore nostro l''avviso resta aperto');
-- 24 ore esatte, anche nel giorno di 23 o 25 ore.
select ok((select invia_dopo = now() + interval '24 hours' and chiuso_il is null
  from private.avvisi_inattivita where utente_id = :'carla'), 'e si riprova una volta al giorno');
-- Presa scaduta (postino caduto a metà): torna prendibile, a ogni tentativo.
update private.avvisi_inattivita set stato = 'in_invio', preso_il = now() - interval '11 minutes',
  presa = gen_random_uuid() where utente_id = :'carla';
select is((select tentativi from private.prendi_avvisi_inattivita(10) where utente_id = :'carla'), 9,
  'una presa scaduta torna prendibile anche dopo tanti tentativi, e conta il tentativo');
select is(pg_temp.avviso(:'carla'), 'in_invio', 'e non si chiude mai da sola');

-- Indirizzo rifiutato dal server (5xx su RCPT TO): tre volte, in giorni diversi, prima di chiudere.
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where utente_id = :'ivo';
select presa as p from private.prendi_avvisi_inattivita(10) where utente_id = :'ivo' \gset
select is(private.segna_avviso_inattivita(:'ivo', :'p', 'rifiutato', '550 mailbox unavailable'), 'in_attesa',
  'primo rifiuto dell''indirizzo: si riprova');
select ok((select invia_dopo = now() + interval '1 day' and rifiuti = 1 and chiuso_il is null
  from private.avvisi_inattivita where utente_id = :'ivo'), 'il giorno dopo');
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where utente_id = :'ivo';
select presa as p from private.prendi_avvisi_inattivita(10) where utente_id = :'ivo' \gset
select is(private.segna_avviso_inattivita(:'ivo', :'p', 'rifiutato', '550 mailbox unavailable'), 'in_attesa',
  'secondo rifiuto: si riprova ancora');
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where utente_id = :'ivo';
select presa as p from private.prendi_avvisi_inattivita(10) where utente_id = :'ivo' \gset
select is(private.segna_avviso_inattivita(:'ivo', :'p', 'rifiutato', '550 mailbox unavailable'), 'rifiutato',
  'al terzo rifiuto l''avviso si chiude');
select ok((select chiuso_il = now() and rifiuti = 3 from private.avvisi_inattivita where utente_id = :'ivo'),
  'con la data di chiusura');

-- Indirizzo non più confermato al momento dell'invio.
update auth.users set email_confirmed_at = null where id = :'nadia';
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where utente_id = :'nadia';
create temp table presa_nadia as select * from private.prendi_avvisi_inattivita(10) where utente_id = :'nadia';
select ok((select email is null from presa_nadia), 'al postino non arriva un indirizzo non confermato');
select is(private.segna_avviso_inattivita(:'nadia', (select presa from presa_nadia), 'senza_email'), 'senza_email',
  'e l''avviso si chiude senza email');

-- ---------------------------------------------------------------------------------------------
-- Eliminazioni.
-- Anna: avviso spedito, data passata, ha un appuntamento vecchio.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = :'anna';
set local session_replication_role = replica;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
values (:'anna', :'marco', :'taglio',
        tstzrange(now() - interval '30 months', now() - interval '30 months' + interval '30 minutes', '[)'),
        1800, 'svolto')
returning id as vecchio \gset
set local session_replication_role = origin;
-- Carla: email mai partita per un guasto nostro, data passata.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = :'carla';
-- Ivo: indirizzo rifiutato tre volte; Nadia: indirizzo non più confermato. Data passata.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id in (:'ivo', :'nadia');
-- Franco: indirizzo rifiutato, ma è tornato nell'app dopo l'avviso.
update private.avvisi_inattivita set stato = 'rifiutato', rifiuti = 3, chiuso_il = now(), invia_dopo = now(),
  cancellazione_dal = now() - interval '1 minute' where utente_id = :'franco';
update auth.users set last_sign_in_at = now() where id = :'franco';
-- Dario: indirizzo mai confermato, data non ancora arrivata.
-- Bruno: diventato inattivo dopo, avviso in attesa da 40 giorni con la data passata (postino spento).
insert into private.avvisi_inattivita (utente_id, attivita_il, cancellazione_dal, creato_il)
values (:'bruno', now() - interval '22 months', now() - interval '1 day', now() - interval '40 days');

-- Eliminazioni sospese (ACCOUNT_INATTIVI_ELIMINA=no): gli avvisi vanno avanti, nessuno si elimina.
select private.gestisci_account_inattivi(false) as sospeso \gset
select ok((:'sospeso'::jsonb ->> 'eliminati')::int = 0 and (:'sospeso'::jsonb ->> 'eliminazioni_sospese')::boolean,
  'con le eliminazioni sospese il giro non elimina e lo dice');
select ok(exists (select 1 from auth.users where id = :'anna'), 'Anna resta, per ora');

select pg_temp.giro() as esito \gset
select is((:'esito'::jsonb ->> 'eliminati')::int, 3, 'il giro restituisce quanti ha eliminato');
select is((:'esito'::jsonb ->> 'avvisi_in_ritardo')::int, 1,
  'e quanti avvisi non partono da più di un giorno (Bruno), per l''allarme');
select ok(not exists (select 1 from auth.users where id = :'anna'), 'Anna, avvisata e mai tornata: eliminata');
select ok(exists (select 1 from private.account_eliminati where id = :'anna'),
  'annotata fra gli account eliminati, come dall''app');
select ok((select cliente_id is null and cliente_senza_app_id is null from public.appuntamenti where id = :'vecchio'),
  'il suo appuntamento resta al salone come storico anonimo');
select ok(not exists (select 1 from private.avvisi_inattivita where utente_id = :'anna'),
  'l''avviso se ne va con l''account');
select ok(exists (select 1 from auth.users where id = :'carla'),
  'Carla, email mai partita per un guasto nostro: non si elimina, nemmeno con la data passata');
select ok(not exists (select 1 from auth.users where id = :'ivo'),
  'Ivo, indirizzo rifiutato tre volte: eliminato alla data');
select ok(not exists (select 1 from auth.users where id = :'nadia'),
  'Nadia, indirizzo non confermato: eliminata alla data, senza email');
select ok(exists (select 1 from auth.users where id = :'franco') and pg_temp.avviso(:'franco') = 'nessuno',
  'Franco è tornato dopo l''avviso: resta, e l''avviso si toglie');
select ok(exists (select 1 from auth.users where id = :'dario') and pg_temp.avviso(:'dario') = 'senza_email',
  'Dario: data non ancora arrivata, resta');
select ok(exists (select 1 from auth.users where id = :'bruno') and pg_temp.avviso(:'bruno') = 'in_attesa',
  'Bruno: avviso mai spedito (postino spento), data passata: nessuna eliminazione');

-- Un cliente avvisato che diventa barbiere: l'avviso si toglie, l'account resta.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = :'dario';
select tests.assegna_ruolo(:'dario', 'barbiere');
select pg_temp.giro();
select ok(exists (select 1 from auth.users where id = :'dario') and pg_temp.avviso(:'dario') = 'nessuno',
  'chi diventa staff non si elimina mai');

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati (GDPR art. 15): l'avviso c'è finché esiste, senza il testo dell'errore.
select tests.come(:'carla');
create temp table scarico_carla as select public.esporta_miei_dati() as j;
select tests.come(:'gino');
create temp table scarico_gino as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select ok((select j -> 'avviso_inattivita' ->> 'stato' = 'in_invio'
    and j -> 'avviso_inattivita' ? 'eliminazione_dal'
    and not (j -> 'avviso_inattivita' ? 'errore')
  from scarico_carla), 'lo scarico di Carla contiene il suo avviso, senza errore');
select is((select j -> 'avviso_inattivita' from scarico_gino), 'null'::jsonb, 'chi non ha avvisi ha la voce vuota');

-- ---------------------------------------------------------------------------------------------
-- Tetto per notte: un orologio sbagliato o un'importazione con date vecchie non svuota il salone.
select tests.crea_utente('massa' || i || '@example.com') from generate_series(1, 205) i;
update auth.users set created_at = now() - interval '30 months', updated_at = now() - interval '30 months',
  last_sign_in_at = now() - interval '30 months', email_confirmed_at = now() - interval '30 months'
where email like 'massa%@example.com';
select is((pg_temp.giro() ->> 'avvisi_nuovi')::int, 200, 'al massimo 200 avvisi nuovi per notte');
select is((pg_temp.giro() ->> 'avvisi_nuovi')::int, 5, 'gli altri la notte dopo');
update private.avvisi_inattivita set stato = 'inviato', chiuso_il = now(), cancellazione_dal = now() - interval '1 minute'
where utente_id in (select id from auth.users where email like 'massa%@example.com');
select is((pg_temp.giro() ->> 'eliminati')::int, 200, 'al massimo 200 eliminazioni per notte');
select is((pg_temp.giro() ->> 'eliminati')::int, 5, 'le altre la notte dopo');

select * from finish();
rollback;
