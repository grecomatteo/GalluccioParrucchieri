-- Eliminazione dell'account e appuntamenti bloccati prima degli update (migrazione 0046): la
-- funzione nuova blocca tutte e sole le righe del cliente (anche passate e annullate), non è
-- chiamabile da fuori, e l'eliminazione dall'app e dal pannello fa quello che faceva prima. La
-- corsa vera (update del proprietario in ordine diverso, stallo a ogni giro prima della 0046) è
-- in npm run db:stress, punto 3b di scripts/stress-notifiche.js.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(14);

select has_function('private', 'blocca_appuntamenti_cliente', array['uuid'], 'la funzione esiste');
select ok(not has_function_privilege('anon', 'private.blocca_appuntamenti_cliente(uuid)', 'execute'),
  'il visitatore non la chiama');
select ok(not has_function_privilege('authenticated', 'private.blocca_appuntamenti_cliente(uuid)', 'execute'),
  'un utente dell''app non la chiama');
select ok(not has_function_privilege('postino', 'private.blocca_appuntamenti_cliente(uuid)', 'execute'),
  'il postino non la chiama');

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('carla@example.com') as carla \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[prova-anna-1]', 'ios');

-- Anna: due futuri, uno passato già svolto, uno futuro annullato.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values
  (:'anna', :'marco', :'taglio', tstzrange(now() + interval '3 days', null), 'prenotato'),
  (:'anna', :'marco', :'taglio', tstzrange(now() + interval '4 days', null), 'prenotato'),
  (:'anna', :'marco', :'taglio', tstzrange(now() - interval '20 days', now() - interval '20 days' + interval '30 minutes'), 'svolto'),
  (:'anna', :'marco', :'taglio', tstzrange(now() + interval '5 days', null), 'annullato');
-- Bruno: uno futuro, che non va toccato.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'bruno', :'marco', :'taglio', tstzrange(now() + interval '6 days', null)) returning id as di_bruno \gset
-- Carla: uno futuro, il suo account lo cancella il pannello.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'carla', :'marco', :'taglio', tstzrange(now() + interval '7 days', null)) returning id as di_carla \gset

-- ---------------------------------------------------------------------------------------------
-- Le righe bloccate: tutte quelle di Anna, nessuna degli altri. Un lock di riga scrive in xmax chi
-- lo tiene (qui la sottotransazione del tentativo): cambia lo xmax delle righe bloccate e solo di
-- quelle. Prima non è zero ovunque: le conferme in coda hanno già bloccato le righe for key share.
create temp table prima as select id, xmax::text as x from public.appuntamenti;

select lives_ok($$ select private.blocca_appuntamenti_cliente(gen_random_uuid()) $$,
  'un cliente senza appuntamenti: nessun errore');
select lives_ok(format('select private.blocca_appuntamenti_cliente(%L)', :'anna'),
  'gli appuntamenti di Anna si bloccano');
select is((select count(*)::int from public.appuntamenti a join prima p using (id) where a.cliente_id = :'anna' and a.xmax::text <> p.x), 4,
  'bloccati tutti e quattro, anche il passato e l''annullato');
select is((select count(*)::int from public.appuntamenti a join prima p using (id) where a.cliente_id <> :'anna' and a.xmax::text <> p.x), 0,
  'nessun appuntamento degli altri');
select lives_ok(format('select private.blocca_appuntamenti_cliente(%L)', :'anna'),
  'bloccarli di nuovo nella stessa transazione: nessuna attesa su sé stessi');

-- ---------------------------------------------------------------------------------------------
-- L'eliminazione dall'app, come prima della 0046.

select tests.come(:'anna');
select lives_ok($$ select public.elimina_account() $$, 'Anna elimina l''account');
select tests.come_amministratore();
select is(
  (select array_agg(coalesce(motivo_annullamento::text, stato::text) order by lower(periodo))
   from public.appuntamenti where cliente_id is null and id not in (:'di_bruno', :'di_carla')),
  array['svolto', 'account_eliminato', 'account_eliminato', 'salone'],
  'i futuri annullati per l''account, il passato resta svolto, l''annullato resta com''era');
select is((select count(*)::int from public.appuntamenti where cliente_id = :'anna'), 0,
  'nessun appuntamento resta collegato ad Anna');
select is((select stato::text from public.appuntamenti where id = :'di_bruno'), 'prenotato',
  'l''appuntamento di Bruno non cambia');

-- ---------------------------------------------------------------------------------------------
-- L'account cancellato dal pannello (trigger sul profilo), come prima della 0046.

delete from auth.users where id = :'carla';
select is((select motivo_annullamento::text from public.appuntamenti where id = :'di_carla'), 'account_eliminato',
  'dal pannello: l''appuntamento futuro di Carla è annullato per l''account');

select * from finish();
rollback;
