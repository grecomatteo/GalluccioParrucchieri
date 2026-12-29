-- Migrazione 0105: niente account né data di nascita sotto i 14 anni (T1-11), la foto di Google non
-- resta nell'account né nell'identità, versione 3 del testo della registrazione.
begin;
\ir ../aiuti.psql

select plan(31);

create function pg_temp.oggi() returns date language sql stable as $$
  select (now() at time zone fuso_orario)::date from public.impostazioni_salone
$$;
create function pg_temp.registra(chi text, nascita text) returns uuid language sql as $$
  select tests.crea_utente(chi || '@example.com', jsonb_build_object('nome', chi, 'data_nascita', nascita))
$$;
create function pg_temp.nascita(chi text) returns date language sql stable as $$
  select p.data_nascita from public.profili p join auth.users u on u.id = p.id where u.email = chi || '@example.com'
$$;

-- Registrazione.
select throws_ok($$select pg_temp.registra('bimbo', (pg_temp.oggi() - interval '10 years')::date::text)$$,
  'P0001', 'Per avere un account servono almeno 14 anni', 'una data da bambino ferma la registrazione');
select is((select count(*) from auth.users where email = 'bimbo@example.com'), 0::bigint, 'e non resta nessun account');
select throws_ok($$select pg_temp.registra('domani', ((pg_temp.oggi() - interval '14 years')::date + 1)::text)$$,
  'P0001', null, 'chi compie 14 anni domani no');
select lives_ok($$select pg_temp.registra('oggi', (pg_temp.oggi() - interval '14 years')::date::text)$$,
  'chi li compie oggi sì');
select is(pg_temp.nascita('oggi'), (pg_temp.oggi() - interval '14 years')::date, 'con la sua data');
-- Ieri e non oggi: tra mezzanotte e le due "oggi" a Roma per il database (UTC) è ancora domani, e
-- una data futura si ignora.
select throws_ok($$select pg_temp.registra('neonato', (pg_temp.oggi() - 1)::text)$$, 'P0001', null, 'nato ieri no');
select lives_ok($$select pg_temp.registra('vuota', '')$$, 'senza data la registrazione passa: resta facoltativa');
select lives_ok($$select pg_temp.registra('futura', '2999-01-01')$$, 'una data futura non è un''età: si ignora come prima');
select is(pg_temp.nascita('futura'), null, 'e nel profilo non arriva');
select lives_ok($$select pg_temp.registra('strana', '31/02/2020')$$, 'una data malformata si ignora come prima');

-- Profilo.
select tests.crea_utente('anna@example.com', '{"nome": "Anna", "data_nascita": "1990-05-04"}') as anna \gset
select tests.come(:'anna');
select throws_ok($$update public.profili set data_nascita = (current_date - interval '9 years')::date$$,
  'P0001', 'Per avere un account servono almeno 14 anni', 'il cliente non può salvare una data sotto i 14 anni');
select throws_ok($$update public.profili set data_nascita = current_date + 2$$, '23514', null,
  'una data futura prende ancora l''errore del vincolo');
select lives_ok($$update public.profili set data_nascita = null$$, 'togliere la data si può');
select lives_ok($$update public.profili set data_nascita = '1991-05-04'$$, 'rimetterla anche');
select tests.come_amministratore();
select is(pg_temp.nascita('anna'), date '1991-05-04', 'la data salvata è l''ultima buona');

-- Un account di prima della regola, con una data che oggi non passerebbe.
alter table public.profili disable trigger controlla_eta_minima;
update public.profili set data_nascita = (pg_temp.oggi() - interval '12 years')::date where id = :'anna';
alter table public.profili enable trigger controlla_eta_minima;
select tests.come(:'anna');
select lives_ok($$update public.profili set nome = 'Annina'$$, 'può ancora cambiare il resto del profilo');
select lives_ok($$update public.profili set nome = 'Anna', data_nascita = data_nascita$$,
  'anche se l''app rimanda la stessa data');
select tests.come_amministratore();

-- Il giorno è quello del salone, non quello di Londra.
update public.impostazioni_salone set fuso_orario = 'Pacific/Kiritimati';
select lives_ok(
  $$select pg_temp.registra('kiritimati', ((now() at time zone 'Pacific/Kiritimati')::date - interval '14 years')::date::text)$$,
  'a Kiritimati è già il compleanno');
update public.impostazioni_salone set fuso_orario = 'Pacific/Pago_Pago';
select throws_ok(
  $$select pg_temp.registra('pago', ((now() at time zone 'Pacific/Kiritimati')::date - interval '14 years')::date::text)$$,
  'P0001', null, 'a Pago Pago non ancora');
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';

-- La foto di Google.
select tests.crea_utente('bruno@example.com',
  '{"given_name": "Bruno", "family_name": "Verdi", "full_name": "Bruno Verdi", "picture": "https://example.com/b.png", "avatar_url": "https://example.com/b.png"}') as bruno \gset
select is((select raw_user_meta_data from auth.users where id = :'bruno'),
  '{"given_name": "Bruno", "family_name": "Verdi", "full_name": "Bruno Verdi"}'::jsonb,
  'alla registrazione la foto non resta, il nome sì');
select is((select nome || ' ' || cognome from public.profili where id = :'bruno'), 'Bruno Verdi', 'il profilo ha il nome di Google');
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"picture": "https://example.com/c.png", "lingua": "it"}' where id = :'bruno';
select is((select raw_user_meta_data - 'lingua' from auth.users where id = :'bruno'),
  '{"given_name": "Bruno", "family_name": "Verdi", "full_name": "Bruno Verdi"}'::jsonb, 'neanche quando Auth la riscrive');
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values ('g-1', :'bruno', '{"sub": "g-1", "email": "bruno@example.com", "picture": "https://example.com/b.png", "avatar_url": "x"}', 'google', now(), now());
select is((select identity_data from auth.identities where user_id = :'bruno'),
  '{"sub": "g-1", "email": "bruno@example.com"}'::jsonb, 'nell''identità restano codice ed email');
update auth.identities set identity_data = identity_data || '{"avatar_url": "y"}' where user_id = :'bruno';
select ok(not (select identity_data ? 'avatar_url' from auth.identities where user_id = :'bruno'), 'neanche al prossimo accesso');
select lives_ok($$select tests.crea_utente('vettore@example.com', '["picture"]')$$, 'metadati che sono un elenco: nessun errore');
select lives_ok($$select tests.crea_utente('annidata@example.com', '{"altro": {"picture": "resta"}, "picture": null}')$$, 'foto nulla: nessun errore');
select is((select raw_user_meta_data from auth.users where email = 'annidata@example.com'), '{"altro": {"picture": "resta"}}'::jsonb,
  'si toglie solo la chiave in cima');

-- Il testo nuovo.
select tests.crea_utente('carla@example.com', '{"nome": "Carla", "consenso_promozioni": true, "testo_consenso": 3}') as carla \gset
select is((select testo from private.registro_consensi where profilo_id = :'carla' order by id desc limit 1), 3::smallint,
  'la storia ricorda la versione 3');
select is(private.testo_pubblicato('abitudini', 4::smallint), null, 'la 0105 non aggiunge versioni al secondo consenso');

-- Nessuno chiama le funzioni dei trigger.
select ok(not has_function_privilege('authenticated', 'private.controlla_eta_minima()', 'execute'), 'controlla_eta_minima non si chiama dall''app');
select ok(not has_function_privilege('anon', 'private.togli_foto_dai_metadati()', 'execute'), 'togli_foto_dai_metadati neanche');

select * from finish();
rollback;
