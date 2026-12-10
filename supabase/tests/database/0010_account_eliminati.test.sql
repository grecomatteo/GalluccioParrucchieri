-- Elenco degli account eliminati e nuova eliminazione dopo un ripristino (migrazione 0016, VPS-05).
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.account_eliminati;

select plan(22);

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla"}') as carla \gset
select tests.crea_utente('dario@example.com', '{"nome": "Dario"}') as dario \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_account \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_account', 'barbiere');

insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
select tests.collega_barbiere(:'marco', :'marco_account');
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset

-- Nessuno lo legge o lo scrive dall'API.
select tests.come(:'anna');
select throws_ok('select count(*) from private.account_eliminati', '42501', null,
  'il cliente non legge l''elenco degli account eliminati');
select throws_ok('select private.riapplica_eliminazioni()', '42501', null,
  'il cliente non rifà le eliminazioni');
select throws_ok(format('select private.cancella_account(%L)', :'bruno'), '42501', null,
  'il cliente non cancella l''account di un altro');
select tests.come_amministratore();
select tests.come(:'luigi');
select throws_ok('select count(*) from private.account_eliminati', '42501', null,
  'neanche il proprietario lo legge dall''app');
select tests.come_amministratore();
select tests.come_anonimo();
select throws_ok('select private.riapplica_eliminazioni()', '42501', null, 'il visitatore non rifà niente');
select tests.come_amministratore();

-- Ogni strada di eliminazione finisce nell'elenco.
select tests.come(:'anna');
select public.elimina_account();
select tests.come_amministratore();
select is((select count(*)::int from private.account_eliminati where id = :'anna'), 1,
  'eliminazione dall''app: l''account è nell''elenco');
select ok((select eliminato_il between now() - interval '1 minute' and now() + interval '1 minute'
           from private.account_eliminati where id = :'anna'), 'con la data dell''eliminazione');

delete from auth.users where id = :'marco_account';
select is((select count(*)::int from private.account_eliminati where id = :'marco_account'), 1,
  'eliminazione dal pannello (account dello staff): anche questa è nell''elenco');
select is((select count(*)::int from private.account_barbieri where utente_id = :'marco_account'), 0,
  'il collegamento del barbiere se ne va con l''account');

-- Un'eliminazione annullata (rollback) non lascia tracce nell'elenco.
savepoint prima;
delete from auth.users where id = :'carla';
rollback to savepoint prima;
select is((select count(*)::int from private.account_eliminati where id = :'carla'), 0,
  'un''eliminazione annullata non entra nell''elenco');

-- Lo staff non si elimina dall'app, e allora non entra nell'elenco.
select tests.come(:'luigi');
select throws_ok('select public.elimina_account()', 'P0001', null, 'il proprietario non si elimina dall''app');
select tests.come_amministratore();
select is((select count(*)::int from private.account_eliminati where id = :'luigi'), 0,
  'un''eliminazione rifiutata non entra nell''elenco');

select is((select count(*)::int from private.account_eliminati), 2, 'nell''elenco solo i due account eliminati');
select is((select count(*)::int from private.account_eliminati where id not in (select id from auth.users)), 2,
  'nessuno degli account nell''elenco esiste ancora');

-- Simula un ripristino: Bruno e Dario sono stati eliminati dopo il backup, che li riporta.
-- Bruno ha un appuntamento futuro (con telefono), uno passato e voci nel registro degli accessi;
-- Dario ha solo il profilo. Un id dell'elenco mai esistito non dà fastidio.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato, telefono_cliente)
values (:'bruno', :'marco', :'taglio', tstzrange(now() + interval '2 days', now() + interval '2 days' + interval '30 minutes'), 'prenotato', '+39 333 1234567'),
       (:'bruno', :'marco', :'taglio', tstzrange(now() - interval '9 days', now() - interval '9 days' + interval '30 minutes'), 'svolto', null);
insert into auth.audit_log_entries (instance_id, id, payload, created_at)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(),
        jsonb_build_object('actor_id', :'bruno', 'actor_username', 'bruno@example.com'), now());
insert into private.account_eliminati (id, eliminato_il)
values (:'bruno', now() - interval '1 hour'), (:'dario', now() - interval '2 hours'),
       (gen_random_uuid(), now() - interval '3 days');

select is((select private.riapplica_eliminazioni()), 2, 'il ripristino rifà l''eliminazione dei due account tornati');
select is((select count(*)::int from auth.users where id in (:'bruno', :'dario')), 0, 'Bruno e Dario non esistono più');
select is((select count(*)::int from public.profili where id in (:'bruno', :'dario')), 0, 'né i loro profili');
select results_eq(
  $$select stato::text, cliente_id, telefono_cliente from public.appuntamenti where barbiere_id = '$$ || :'marco' || $$' order by lower(periodo)$$,
  $$values ('svolto', null::uuid, null::text), ('annullato', null::uuid, null::text)$$,
  'gli appuntamenti di Bruno restano anonimi, il futuro annullato');
select is((select count(*)::int from auth.audit_log_entries where payload ->> 'actor_id' = :'bruno'), 0,
  'il registro degli accessi non conserva più Bruno');
select ok((select eliminato_il < now() - interval '30 minutes' from private.account_eliminati where id = :'bruno'),
  'nell''elenco resta la data della prima eliminazione');

-- Una seconda volta non fa niente; gli altri account non cambiano.
select is((select private.riapplica_eliminazioni()), 0, 'rifarlo una seconda volta non cambia niente');
select is((select count(*)::int from auth.users where id in (:'carla', :'luigi')), 2, 'gli altri account restano');

select * from finish();
rollback;
