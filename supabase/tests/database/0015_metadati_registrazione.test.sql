-- Dati della registrazione tolti dai metadati dell'account dopo la copia nel profilo (migrazione
-- 0024, T1-18): registrazione con email, con Google, metadati strani o mancanti, scritture
-- successive dei metadati (Auth, il cliente, l'admin), altre chiavi intatte.
-- La prova con Auth vero (HTTP) è in npm run db:stress (scripts/stress-registrazione.js).
begin;
\ir ../aiuti.psql

select plan(16);

-- Registrazione con email: i dati arrivano nel profilo e spariscono dall'account.
select tests.crea_utente('anna@example.com',
  '{"nome": "Anna", "cognome": "Rossi", "data_nascita": "1990-05-04", "consenso_promozioni": true, "email_verified": false}') as anna \gset
select results_eq(
  format('select nome, cognome, data_nascita, consenso_promozioni, consenso_promozioni_il is not null from public.profili where id = %L', :'anna'),
  $$values ('Anna', 'Rossi', date '1990-05-04', true, true)$$,
  'il profilo ha i dati della registrazione e la data del consenso');
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{"email_verified": false}'::jsonb,
  'nell''account restano solo le chiavi che non sono della registrazione');

-- Auth che riscrive i metadati che aveva in memoria (o il cliente con updateUser, o l'admin).
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"nome": "Vecchio", "data_nascita": "1980-01-01", "email_verified": true}'
where id = :'anna';
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{"email_verified": true}'::jsonb,
  'una scrittura successiva non le riporta, e le altre chiavi cambiano normalmente');
select is((select nome from public.profili where id = :'anna'), 'Anna', 'e il profilo non cambia');
update auth.users set raw_user_meta_data = '{"consenso_promozioni": "true"}' where id = :'anna';
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{}'::jsonb, 'anche con il solo consenso');
select is((select consenso_promozioni from public.profili where id = :'anna'), true,
  'il consenso nel profilo resta quello dato dal cliente');

-- Le altre colonne si aggiornano senza toccare i metadati.
update auth.users set raw_user_meta_data = '{"lingua": "it"}' where id = :'anna';
update auth.users set last_sign_in_at = now() where id = :'anna';
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{"lingua": "it"}'::jsonb,
  'un accesso non tocca i metadati');

-- Google: i dati del fornitore restano (Auth li riscrive a ogni accesso), il profilo li usa.
select tests.crea_utente('bruno@example.com',
  '{"given_name": "Bruno", "family_name": "Verdi", "full_name": "Bruno Verdi", "picture": "https://example.com/b.png"}') as bruno \gset
select is((select nome || ' ' || cognome from public.profili where id = :'bruno'), 'Bruno Verdi', 'Google: profilo dal fornitore');
select is((select raw_user_meta_data ->> 'full_name' from auth.users where id = :'bruno'), 'Bruno Verdi',
  'i dati del fornitore restano nell''account');

-- Metadati strani: mancanti, vuoti, non oggetti, valori nulli o enormi.
select lives_ok($$insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
                  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
                          'nullo@example.com', null, now(), now())$$, 'metadati assenti: registrazione normale');
select lives_ok($$select tests.crea_utente('vettore@example.com', '["nome", "cognome"]')$$,
  'metadati che sono un elenco: nessun errore');
select is((select raw_user_meta_data from auth.users where email = 'vettore@example.com'), '["nome", "cognome"]'::jsonb,
  'e non si toccano (non sono dati della registrazione)');
select lives_ok($$select tests.crea_utente('scalare@example.com', '"nome"')$$, 'metadati che sono un testo: nessun errore');
select tests.crea_utente('nulli@example.com', '{"nome": null, "cognome": null, "data_nascita": "31/02/2000", "altro": {"nome": "annidato"}}') as nulli \gset
select is((select raw_user_meta_data from auth.users where id = :'nulli'), '{"altro": {"nome": "annidato"}}'::jsonb,
  'chiavi nulle o data impossibile: tolte; una chiave annidata con lo stesso nome resta');
select tests.crea_utente('lungo@example.com', jsonb_build_object('nome', repeat('x', 100000))) as lungo \gset
select is((select char_length(nome) from public.profili where id = :'lungo'), 80, 'nome enorme: nel profilo accorciato');
select is((select raw_user_meta_data from auth.users where id = :'lungo'), '{}'::jsonb, 'e tolto dall''account');

select * from finish();
rollback;
