-- Correzioni della revisione critica del database della tappa 2 (migrazione 0025).
-- Gli stalli (D-01, D-02) si provano con più sessioni in npm run db:stress, scenario "ordine dei
-- lock dei telefoni"; qui il comportamento delle funzioni cambiate, i tempi massimi del postino,
-- l'indice tolto e la cancellazione degli appuntamenti da parte del proprietario (D-06), anche
-- nei casi strani (ticket sconosciuto, telefono già tolto, appuntamento in corso, cliente che
-- prova a cancellare).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(29);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi values (:'marco', :'taglio');

-- Appuntamenti inseriti dal salone (nessun controllo di orario): futuro, futuro annullato,
-- in corso, passato svolto.
create function pg_temp.dal_salone(cliente uuid, inizio timestamptz,
                                   stato public.stato_appuntamento default 'prenotato') returns uuid language sql as $$
  insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
  select cliente, b.id, s.id, tstzrange(inizio, null, '[)'), stato
  from public.barbieri b, public.servizi s where b.nome = 'Marco' and s.nome = 'Taglio'
  returning id;
$$;
select pg_temp.dal_salone(:'anna', date_trunc('hour', now()) + interval '5 days') as futuro \gset
select pg_temp.dal_salone(:'anna', date_trunc('hour', now()) + interval '6 days') as da_annullare \gset
update public.appuntamenti set stato = 'annullato' where id = :'da_annullare';
-- Il suo avviso è già partito: senza, non si potrebbe cancellare (0028).
update private.coda_notifiche set stato = 'inviata', chiuso_il = now()
where appuntamento_id = :'da_annullare' and stato = 'in_attesa';
select pg_temp.dal_salone(:'bruno', now() - interval '10 minutes') as in_corso \gset
select pg_temp.dal_salone(:'bruno', date_trunc('hour', now()) - interval '3 days', 'svolto') as passato \gset

-- ---------------------------------------------------------------------------------------------
-- D-06 · Il proprietario non cancella un appuntamento ancora da fare.
select tests.come(:'luigi');
select is_empty(
  format('delete from public.appuntamenti where id = %L returning id', :'futuro'),
  'il proprietario non cancella un appuntamento prenotato e futuro (lo annulla)');
select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'futuro'), 3,
  'i messaggi dell''appuntamento restano (conferma e due promemoria)');

select tests.come(:'luigi');
select results_eq(
  format('with x as (delete from public.appuntamenti where id in (%L, %L, %L) returning id::text) select * from x order by 1',
         :'da_annullare', :'in_corso', :'passato'),
  format('select x from unnest(array[%L, %L, %L]) x order by 1', :'da_annullare', :'in_corso', :'passato'),
  'annullato, in corso e passato si cancellano come prima');

update public.appuntamenti set stato = 'annullato' where id = :'futuro';
select is_empty(
  format('delete from public.appuntamenti where id = %L returning id', :'futuro'),
  'annullato ma con l''avviso ancora da spedire: non si cancella (0028, se no l''avviso sparisce)');
select tests.come_amministratore();
update private.coda_notifiche set stato = 'inviata', chiuso_il = now()
where appuntamento_id = :'futuro' and stato = 'in_attesa';
select tests.come(:'luigi');
select results_eq(
  format('delete from public.appuntamenti where id = %L returning id', :'futuro'),
  format('values (%L::uuid)', :'futuro'),
  'spedito l''avviso, il futuro annullato si cancella');
select tests.come_amministratore();

-- Il cliente e il barbiere non cancellano niente, nemmeno i propri appuntamenti passati.
select pg_temp.dal_salone(:'anna', date_trunc('hour', now()) - interval '4 days', 'svolto') as passato_anna \gset
select tests.come(:'anna');
select is_empty(format('delete from public.appuntamenti where id = %L returning id', :'passato_anna'),
  'il cliente non cancella i propri appuntamenti, nemmeno quelli passati');
select tests.come_amministratore();

select policies_are('public', 'appuntamenti', array[
  'appuntamenti: il cliente i propri, il proprietario tutti',
  'appuntamenti: il cliente prenota per sé, il proprietario per c',
  'appuntamenti: il proprietario modifica',
  'appuntamenti: il proprietario cancella'],
  'appuntamenti: le stesse quattro policy (la lettura del barbiere tolta nella 0030)');

-- ---------------------------------------------------------------------------------------------
-- D-02 · chiudi_ricevuta: prima il telefono, poi la ricevuta. Le funzioni del postino si chiamano
-- da amministratore (come in 0014_coda_notifiche); qui si controlla che il postino le esegua ancora.
select ok(has_function_privilege('postino', 'private.chiudi_ricevuta(text, boolean)', 'execute')
          and not has_function_privilege('postino', 'private.pulisci_notifiche()', 'execute')
          and not has_function_privilege('authenticated', 'private.chiudi_ricevuta(text, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'private.pulisci_notifiche()', 'execute'),
  'chiudi_ricevuta la esegue il postino; pulisci_notifiche solo la VPS (0028); nessuna delle due l''API');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[revisione-anna-1]', 'ios') returning id as tel1 \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[revisione-anna-2]', 'android') returning id as tel2 \gset
select pg_temp.dal_salone(:'anna', date_trunc('hour', now()) + interval '8 days') as app \gset
select min(id) as notifica from private.coda_notifiche where appuntamento_id = :'app' \gset
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
values ('ticket-1', :notifica, :'tel1'), ('ticket-2', :notifica, :'tel1'),
       ('ticket-3', :notifica, :'tel2'), ('ticket-4', :notifica, :'tel2');

select lives_ok($$select private.chiudi_ricevuta('ticket-1')$$, 'il postino chiude una ricevuta');
select is((select array_agg(ticket order by ticket) from private.ricevute_push),
  array['ticket-2', 'ticket-3', 'ticket-4'], 'senza togli_dispositivo: tolta solo quella ricevuta');
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'anna'), 2,
  'senza togli_dispositivo: i telefoni restano');

select lives_ok($$select private.chiudi_ricevuta('ticket-3', true)$$,
  'il postino chiude una ricevuta e toglie il telefono (DeviceNotRegistered)');
select is((select array_agg(ticket order by ticket) from private.ricevute_push),
  array['ticket-2'], 'tolto il telefono: via la ricevuta chiusa e le altre dello stesso telefono');
select is((select array_agg(id) from public.dispositivi_notifiche where utente_id = :'anna'),
  array[:'tel1'::uuid], 'tolto solo quel telefono');

select lives_ok($$select private.chiudi_ricevuta('ticket-sconosciuto', true)$$,
  'ticket sconosciuto: nessun errore');
select lives_ok($$select private.chiudi_ricevuta(null, true)$$, 'ticket vuoto: nessun errore');
select lives_ok($$select private.chiudi_ricevuta('ticket-2', null)$$,
  'togli_dispositivo vuoto vale falso');
select is((select count(*)::int from private.ricevute_push), 0, 'chiusa anche l''ultima');
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'anna'), 1,
  'togli_dispositivo vuoto non toglie il telefono');

-- pulisci_notifiche: stesso risultato di prima con l'ordine nuovo.
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id, creata_il)
values ('vecchia', :notifica, :'tel1', now() - interval '25 hours'),
       ('nuova', :notifica, :'tel1', now() - interval '1 hour');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma, ultimo_uso)
values (:'bruno', 'ExponentPushToken[revisione-bruno-vecchio]', 'ios', now() - interval '181 days')
returning id as tel_vecchio \gset
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
values ('del-telefono-vecchio', :notifica, :'tel_vecchio');
select is(private.pulisci_notifiche() - 'messaggi', '{"ricevute": 1, "dispositivi": 1}'::jsonb,
  'pulizia: un telefono a 180 giorni e una ricevuta a 24 ore (quella del telefono va a cascata)');
select is((select array_agg(ticket) from private.ricevute_push), array['nuova'],
  'resta solo la ricevuta recente del telefono in uso');

-- ---------------------------------------------------------------------------------------------
-- D-03 · Tempi massimi del postino.
select is((select array_agg(c order by c) from pg_db_role_setting s, unnest(s.setconfig) c
           where s.setrole = 'postino'::regrole and s.setdatabase = 0),
  array['idle_in_transaction_session_timeout=60s', 'lock_timeout=10s', 'statement_timeout=30s'],
  'il postino ha tempi massimi per istruzione, attesa dei lock e transazione ferma');

-- ---------------------------------------------------------------------------------------------
-- D-04 · Niente statement_timeout finto nelle funzioni degli orari; resta jit = off.
select is((select proconfig from pg_proc where oid = 'public.orari_liberi(uuid, uuid, date, integer, uuid)'::regprocedure),
  array['search_path=""', 'jit=off'], 'orari_liberi: search_path vuoto e jit spento, niente statement_timeout');
select is((select proconfig from pg_proc where oid = 'public.primi_posti_liberi(uuid, uuid, uuid)'::regprocedure),
  array['search_path=""', 'jit=off'], 'primi_posti_liberi: search_path vuoto e jit spento, niente statement_timeout');
select is((select rolconfig from pg_roles where rolname = 'authenticated'),
  array['statement_timeout=8s'], 'il limite vero è quello del ruolo dell''API (8 s)');

-- ---------------------------------------------------------------------------------------------
-- D-05 · Indice doppio tolto; la chiave esterna su creato_da ha ancora il suo indice (prefisso).
select hasnt_index('public', 'appuntamenti', 'appuntamenti_creato_da_idx', 'indice doppio su creato_da tolto');
select has_index('public', 'appuntamenti', 'appuntamenti_creato_da_il_idx', array['creato_da', 'creato_il'],
  'resta l''indice (creato_da, creato_il), che serve anche la chiave esterna');

-- ---------------------------------------------------------------------------------------------
-- D-01 · L'eliminazione dell'account va a buon fine con telefoni, ricevute e promemoria in invio
-- (la corsa con il postino è nella prova di robustezza).
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id) values ('prima-di-eliminare', :notifica, :'tel1');
update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid()
where appuntamento_id = :'app' and tipo = 'promemoria_ora_prima';
select tests.come(:'anna');
select lives_ok('select public.elimina_account()', 'eliminazione con telefono, ricevuta e promemoria in invio');
select tests.come_amministratore();
select ok(
  not exists (select 1 from public.dispositivi_notifiche where utente_id = :'anna')
  and not exists (select 1 from private.ricevute_push where ticket = 'prima-di-eliminare')
  and not exists (select 1 from private.coda_notifiche where destinatario_id = :'anna'),
  'dopo l''eliminazione: niente telefoni, ricevute né messaggi di Anna');

select * from finish();
rollback;
