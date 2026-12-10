-- Ruoli dello staff e profili: creazione automatica e permessi riga per riga.
begin;
\ir ../aiuti.psql

select plan(24);

-- Preparazione: due clienti e un proprietario.
select tests.crea_utente('anna@example.com',
  '{"nome": "Anna", "cognome": "Rossi", "data_nascita": "1990-05-12", "consenso_promozioni": "true"}')
  as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

-- Creazione del profilo alla registrazione
select results_eq(
  format('select nome, cognome, data_nascita, consenso_promozioni from public.profili where id = %L', :'anna'),
  $$values ('Anna', 'Rossi', date '1990-05-12', true)$$,
  'la registrazione con email crea il profilo con i dati inseriti'
);
select isnt(
  (select consenso_promozioni_il from public.profili where id = :'anna'), null,
  'il consenso dato in registrazione ha la sua data'
);
select tests.crea_utente('giulia@example.com',
  '{"given_name": "Giulia", "family_name": "Verdi", "full_name": "Giulia Verdi"}') as giulia \gset
select results_eq(
  format('select nome, cognome from public.profili where id = %L', :'giulia'),
  $$values ('Giulia', 'Verdi')$$,
  'con Google o Apple nome e cognome arrivano dal provider'
);
select tests.crea_utente('lungo@example.com', jsonb_build_object('nome', repeat('a', 100))) as lungo \gset
select is(
  (select char_length(nome) from public.profili where id = :'lungo'), 80,
  'un nome troppo lungo viene tagliato a 80 caratteri, senza bloccare la registrazione'
);
select tests.crea_utente('strano@example.com', '{"data_nascita": "2999-99-99", "consenso_promozioni": "si"}') as strano \gset
select results_eq(
  format('select data_nascita, consenso_promozioni from public.profili where id = %L', :'strano'),
  $$values (null::date, false)$$,
  'metadati non validi non bloccano la registrazione: data vuota, nessun consenso'
);

-- Visitatore senza account
select tests.come_anonimo();
select throws_ok('select * from public.profili', '42501', null, 'il visitatore non legge i profili');
select throws_ok('select * from public.ruoli_utente', '42501', null, 'il visitatore non legge i ruoli');
select tests.come_amministratore();

-- Cliente
select tests.come(:'anna');
select results_eq('select id from public.profili', format('values (%L::uuid)', :'anna'),
  'il cliente vede solo il proprio profilo');
select is_empty('select * from public.ruoli_utente', 'il cliente non ha ruoli e non vede quelli degli altri');
select lives_ok(
  $$update public.profili set telefono = '+39 333 1234567', consenso_promozioni = false$$,
  'il cliente modifica il proprio profilo');
select tests.come_amministratore();
select results_eq(
  format('select telefono, consenso_promozioni from public.profili where id = %L', :'anna'),
  $$values ('+39 333 1234567', false)$$,
  'la modifica del cliente è salvata');
select tests.come(:'anna');
update public.profili set nome = 'Hacker' where id = :'bruno';
select tests.come_amministratore();
select is((select nome from public.profili where id = :'bruno'), 'Bruno',
  'il cliente non modifica il profilo di un altro');
select tests.come(:'anna');
select throws_ok(
  format('update public.profili set id = %L', :'bruno'), '42501', null,
  'il cliente non cambia l''id del proprio profilo');
select throws_ok(
  format('update public.profili set creato_il = now() where id = %L', :'anna'), '42501', null,
  'il cliente non cambia la data di creazione');
select throws_ok(
  format('insert into public.profili (id) values (%L)', gen_random_uuid()), '42501', null,
  'il cliente non crea profili');
select throws_ok(
  format('delete from public.profili where id = %L', :'anna'), '42501', null,
  'il cliente non cancella profili dall''API');
select throws_ok(
  format('insert into public.ruoli_utente (utente_id, ruolo) values (%L, ''proprietario'')', :'anna'),
  '42501', null, 'il cliente non si assegna il ruolo di proprietario');
select throws_ok(
  $$update public.profili set data_nascita = current_date + 1$$, '23514', null,
  'la data di nascita non può essere nel futuro');
select tests.come_amministratore();

-- Proprietario
select tests.come(:'luigi');
select is((select count(*)::int from public.profili), 6, 'il proprietario vede tutti i profili');
select is((select count(*)::int from public.ruoli_utente), 1, 'il proprietario vede i ruoli');
select lives_ok(
  format('update public.profili set cognome = ''Bianchi'' where id = %L', :'bruno'),
  'il proprietario corregge il profilo di un cliente');
select throws_ok(
  format('update public.profili set consenso_promozioni = true where id = %L', :'bruno'), '42501', null,
  'il proprietario non dà il consenso alle promozioni al posto del cliente');
select tests.come_amministratore();
select is((select cognome from public.profili where id = :'bruno'), 'Bianchi',
  'la correzione del proprietario è salvata');
select is((select consenso_promozioni from public.profili where id = :'bruno'), false,
  'il consenso del cliente resta com''era');

select * from finish();
rollback;
