-- Eliminazione dell'account da parte del cliente.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(10);

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset

-- Inseriti dal salone (amministratore): uno passato, uno futuro di Anna, uno di Bruno.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato, telefono_cliente)
values (:'anna', :'marco', :'taglio', tstzrange(now() - interval '7 days', now() - interval '7 days' + interval '30 minutes'), 'svolto', '+39 333 1234567'),
       (:'anna', :'marco', :'taglio', tstzrange(now() + interval '2 days', now() + interval '2 days' + interval '30 minutes'), 'prenotato', null),
       (:'bruno', :'marco', :'taglio', tstzrange(now() + interval '3 days', now() + interval '3 days' + interval '30 minutes'), 'prenotato', null);

insert into auth.audit_log_entries (instance_id, id, payload, created_at)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(),
        jsonb_build_object('actor_id', :'anna', 'actor_username', 'anna@example.com'), now());

select tests.come_anonimo();
select throws_ok('select public.elimina_account()', '42501', null, 'il visitatore non elimina niente');
select tests.come_amministratore();

select tests.come(:'luigi');
select throws_ok('select public.elimina_account()', 'P0001', 'Sei l''unico proprietario: prima dai il ruolo a un''altra persona',
  'l''unico proprietario non si elimina dall''app (0030; gli altri casi in 0020_staff_agenda)');
select tests.come_amministratore();

select tests.come(:'anna');
select lives_ok('select public.elimina_account()', 'il cliente elimina il proprio account');
select tests.come_amministratore();

select is((select count(*)::int from auth.users where id = :'anna'), 0, 'l''account non esiste più');
select is((select count(*)::int from public.profili where id = :'anna'), 0, 'il profilo non esiste più');
select is((select count(*)::int from auth.audit_log_entries where payload ->> 'actor_id' = :'anna'), 0,
  'il registro degli accessi non conserva più l''email');
select results_eq(
  'select stato::text, cliente_id, telefono_cliente from public.appuntamenti where cliente_id is null order by lower(periodo)',
  $$values ('svolto', null::uuid, null::text), ('annullato', null::uuid, null::text)$$,
  'gli appuntamenti restano anonimi: il futuro annullato, il passato senza dati personali');
select is((select count(*)::int from public.appuntamenti where cliente_id = :'bruno' and stato = 'prenotato'), 1,
  'gli appuntamenti degli altri clienti non cambiano');
select is((select count(*)::int from auth.users where id = :'bruno'), 1, 'gli altri account non cambiano');
select is((select count(*)::int from public.ruoli_utente), 1, 'i ruoli dello staff non cambiano');

select * from finish();
rollback;
