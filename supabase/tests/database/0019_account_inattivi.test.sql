-- Account dei clienti inattivi (migrazione 0029, T2-13): attività, avvisi, email del postino,
-- eliminazione dopo la data dell'avviso. Casi strani: staff, barbiere collegato, appuntamento
-- futuro preso tanto tempo fa, indirizzo mai confermato, cliente che torna dopo l'email, presa
-- scaduta, tentativi esauriti, esiti non validi, permessi. Le corse tra sessioni (accesso o
-- eliminazione durante la pulizia, due postini insieme) sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(54);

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
  not has_function_privilege('authenticated', 'private.gestisci_account_inattivi()', 'execute')
  and not has_function_privilege('anon', 'private.gestisci_account_inattivi()', 'execute')
  and not has_function_privilege('postino', 'private.gestisci_account_inattivi()', 'execute'),
  'la pulizia degli inattivi la lancia solo postgres');
select ok(
  not has_function_privilege('authenticated', 'private.ultima_attivita(uuid)', 'execute')
  and not has_function_privilege('postino', 'private.ultima_attivita(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.account_staff(uuid)', 'execute'),
  'ultima_attivita e account_staff non si chiamano da fuori');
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
select is(private.ultima_attivita(gen_random_uuid()), null, 'un account che non c''è non ha attività');

-- ---------------------------------------------------------------------------------------------
-- Avvisi: a 23 mesi e 1 giorno sì, a 22 mesi no, mai allo staff.
select pg_temp.invecchia(:'bruno', 22);
select pg_temp.invecchia(:'carla', 25);
select pg_temp.invecchia(:'luigi', 40);
select pg_temp.invecchia(:'mario', 40);
select pg_temp.invecchia(:'dario', 40);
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
select is(pg_temp.avviso(:'franco'), 'in_attesa', 'fermo da 24 mesi meno 29 giorni: avviso (30 giorni prima dei 24 mesi)');
select is(pg_temp.avviso(:'gino'), 'nessuno', 'fermo da 24 mesi meno 31 giorni: non ancora');
select is(pg_temp.avviso(:'bruno'), 'nessuno', 'fermo da 22 mesi: ancora niente');
select is(pg_temp.avviso(:'luigi'), 'nessuno', 'il proprietario non riceve mai l''avviso');
select is(pg_temp.avviso(:'mario'), 'nessuno', 'il barbiere collegato nemmeno');
select is(pg_temp.avviso(:'elena'), 'nessuno', 'chi ha un appuntamento in programma è attivo, anche se l''ha preso tanto tempo fa');
select is(pg_temp.avviso(:'dario'), 'fallito', 'indirizzo mai confermato: nessuna email, avviso già chiuso come non spedito');
select is((select errore from private.avvisi_inattivita where utente_id = :'dario'),
  'email assente o mai confermata', 'con il motivo');
select is((select cancellazione_dal from private.avvisi_inattivita where utente_id = :'carla'),
  now() + interval '30 days', 'la data di eliminazione è fra 30 giorni');
select is((pg_temp.giro() ->> 'avvisi_nuovi')::int, 0, 'un secondo giro non crea doppioni');

-- ---------------------------------------------------------------------------------------------
-- Il postino prende gli avvisi.
select is((select count(*)::int from private.prendi_avvisi_inattivita(null)), 0, 'quanti nullo: niente');
select is((select count(*)::int from private.prendi_avvisi_inattivita(-3)), 0, 'quanti negativo: niente');
update private.avvisi_inattivita set invia_dopo = now() + interval '1 hour' where utente_id = :'franco';
create temp table presi as select * from private.prendi_avvisi_inattivita(1000);
select is((select count(*)::int from presi where utente_id in (:'anna', :'carla')), 2,
  'prende gli avvisi pronti (mai quelli rimandati o già chiusi)');
select is((select count(*)::int from presi where utente_id in (:'franco', :'dario')), 0,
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
select is((select cancellazione_dal from private.prendi_avvisi_inattivita(10) where utente_id = :'carla'),
  now() + interval '30 days', 'un avviso partito in ritardo sposta l''eliminazione a 30 giorni dall''invio');

-- ---------------------------------------------------------------------------------------------
-- Il postino chiude gli avvisi.
select throws_ok(
  format($$select private.segna_avviso_inattivita(%L, %L, 'boh')$$, :'anna', (select presa from presi where utente_id = :'anna')),
  'P0001', 'Esito non valido', 'un esito sconosciuto è rifiutato');
select is(private.segna_avviso_inattivita(:'anna', gen_random_uuid(), 'inviato'), null,
  'una presa sbagliata non chiude niente');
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

-- Presa scaduta (postino caduto a metà): si riprende dopo 10 minuti; oltre 5 tentativi si chiude.
update private.avvisi_inattivita set preso_il = now() - interval '11 minutes' where utente_id = :'carla';
select is((select tentativi from private.prendi_avvisi_inattivita(10) where utente_id = :'carla'), 3::smallint,
  'una presa scaduta torna prendibile e conta il tentativo');
update private.avvisi_inattivita set preso_il = now() - interval '11 minutes', tentativi = 5 where utente_id = :'carla';
select is((select count(*)::int from private.prendi_avvisi_inattivita(10) where utente_id = :'carla'), 0,
  'al quinto tentativo scaduto non si riprende');
select is(pg_temp.avviso(:'carla'), 'fallito', 'si chiude come non spedito');

-- Errore definitivo (indirizzo rifiutato).
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where utente_id = :'franco';
select presa as presa_franco from private.prendi_avvisi_inattivita(10) where utente_id = :'franco' \gset
select is(private.segna_avviso_inattivita(:'franco', :'presa_franco', 'definitivo', '550 mailbox unavailable'),
  'fallito', 'indirizzo rifiutato: chiuso senza altri tentativi');

-- ---------------------------------------------------------------------------------------------
-- Eliminazioni.
-- Anna: avviso spedito, data passata, ha un appuntamento vecchio.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = :'anna';
set local session_replication_role = replica;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, nome_cliente)
values (:'anna', :'marco', :'taglio',
        tstzrange(now() - interval '30 months', now() - interval '30 months' + interval '30 minutes', '[)'),
        1800, 'svolto', 'Anna R.')
returning id as vecchio \gset
set local session_replication_role = origin;
-- Carla: avviso non spedito (tentativi esauriti), data passata.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = :'carla';
-- Franco: indirizzo rifiutato, ma è tornato nell'app dopo l'avviso.
update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = :'franco';
update auth.users set last_sign_in_at = now() where id = :'franco';
-- Dario: indirizzo mai confermato, data non ancora arrivata.
-- Bruno: diventato inattivo dopo, avviso in attesa con la data passata (postino spento).
insert into private.avvisi_inattivita (utente_id, attivita_il, cancellazione_dal, creato_il)
values (:'bruno', now() - interval '22 months', now() - interval '1 day', now() - interval '40 days');

select pg_temp.giro() as esito \gset
select is((:'esito'::jsonb ->> 'eliminati')::int >= 2, true, 'il giro restituisce quanti ha eliminato');
select ok(not exists (select 1 from auth.users where id = :'anna'), 'Anna, avvisata e mai tornata: eliminata');
select ok(exists (select 1 from private.account_eliminati where id = :'anna'),
  'annotata fra gli account eliminati, come dall''app');
select ok((select cliente_id is null and nome_cliente is null from public.appuntamenti where id = :'vecchio'),
  'il suo appuntamento resta al salone come storico anonimo');
select ok(not exists (select 1 from private.avvisi_inattivita where utente_id = :'anna'),
  'l''avviso se ne va con l''account');
select ok(not exists (select 1 from auth.users where id = :'carla'),
  'Carla, email mai arrivata dopo cinque tentativi: eliminata lo stesso alla data');
select ok(exists (select 1 from auth.users where id = :'franco') and pg_temp.avviso(:'franco') = 'nessuno',
  'Franco è tornato dopo l''avviso: resta, e l''avviso si toglie');
select ok(exists (select 1 from auth.users where id = :'dario') and pg_temp.avviso(:'dario') = 'fallito',
  'Dario: data non ancora arrivata, resta');
select ok(exists (select 1 from auth.users where id = :'bruno') and pg_temp.avviso(:'bruno') = 'in_attesa',
  'Bruno: avviso mai spedito (postino spento), data passata: nessuna eliminazione');

-- Un cliente avvisato che diventa barbiere: l'avviso si toglie, l'account resta.
update private.avvisi_inattivita set stato = 'inviato', chiuso_il = now(),
  cancellazione_dal = now() - interval '1 minute' where utente_id = :'dario';
select tests.assegna_ruolo(:'dario', 'barbiere');
select pg_temp.giro();
select ok(exists (select 1 from auth.users where id = :'dario') and pg_temp.avviso(:'dario') = 'nessuno',
  'chi diventa staff non si elimina mai');

select * from finish();
rollback;
