-- La password scelta prima di confermare l'indirizzo (migrazione 0091, T5-13): via alla conferma,
-- torna solo con la prova di quella registrazione, una volta e entro un'ora. La strada vera, con
-- Auth e le email, è in scripts/stress-password.js.
begin;
\ir ../aiuti.psql

select plan(33);

-- Un account come lo lascia /signup: password scelta, codice partito, indirizzo da confermare.
create function pg_temp.iscrivi(nome text, meta jsonb default '{}')
returns uuid
language plpgsql
as $$
declare
  nuovo uuid := tests.crea_utente(nome || '@example.com', meta);
begin
  update auth.users set encrypted_password = 'hash-' || nome, confirmation_sent_at = now() where id = nuovo;
  return nuovo;
end;
$$;
create function pg_temp.password(utente uuid) returns text language sql security definer
as $$ select encrypted_password from auth.users where id = utente $$;
create function pg_temp.riga(utente uuid) returns text language sql security definer
as $$ select concat_ws(' ', prova is not null, password_tolta, confermata_il is not null)
      from private.registrazioni_da_completare where utente_id = utente $$;
grant execute on function pg_temp.password(uuid), pg_temp.riga(uuid) to authenticated;
\set prova '11111111-2222-4333-8444-555555555555'
\set altra '99999999-2222-4333-8444-555555555555'

-- La registrazione: la prova si ricorda come impronta e non resta nell'account.
select pg_temp.iscrivi('anna', jsonb_build_object('nome', 'Anna', 'prova_registrazione', :'prova')) as anna \gset
select is(pg_temp.riga(:'anna'), 't f', 'alla registrazione c''è la prova e nessuna password messa da parte');
select isnt((select prova from private.registrazioni_da_completare where utente_id = :'anna'), :'prova', 'la prova non è in chiaro');
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{}'::jsonb, 'e non resta nei metadati');
update auth.users set raw_user_meta_data = jsonb_build_object('prova_registrazione', :'prova', 'lingua', 'it') where id = :'anna';
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{"lingua": "it"}'::jsonb, 'nemmeno se qualcuno la riscrive');
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values (:'anna', :'anna', jsonb_build_object('sub', 'x', 'prova_registrazione', :'prova'), 'email', now(), now());
select is((select identity_data from auth.identities where user_id = :'anna'), '{"sub": "x"}'::jsonb, 'né nell''identità');
select is(pg_temp.password(:'anna'), 'hash-anna', 'prima della conferma la password c''è (Auth rifiuta l''accesso da sé)');

-- Prima della conferma nessuno può completare niente, e il tentativo non consuma la riga.
select tests.come(:'anna');
select is(public.conferma_registrazione(:'prova'), false, 'senza conferma: falso');
select tests.come_amministratore();
select is(pg_temp.riga(:'anna'), 't f', 'e la prova resta');

-- La conferma toglie la password; la prova giusta la rimette, una volta sola.
update auth.users set email_confirmed_at = now() where id = :'anna';
select is(pg_temp.password(:'anna'), null, 'alla conferma la password non c''è più');
select is(pg_temp.riga(:'anna'), 't hash-anna t', 'è da parte');
select tests.come(:'anna');
select is(public.conferma_registrazione(:'prova'), true, 'con la prova giusta: vero');
select is(pg_temp.password(:'anna'), 'hash-anna', 'e la password è tornata');
select is(public.conferma_registrazione(:'prova'), false, 'la seconda volta: falso');
select tests.come_amministratore();
select is(pg_temp.riga(:'anna'), null, 'non resta nessuna copia');
update auth.users set email_confirmed_at = now() + interval '1 second' where id = :'anna';
select is(pg_temp.password(:'anna'), 'hash-anna', 'una seconda conferma (codice usato due volte insieme) non la toglie più');

-- Prova di un altro: un tentativo solo, la copia sparisce.
select pg_temp.iscrivi('bruno', jsonb_build_object('prova_registrazione', :'altra')) as bruno \gset
update auth.users set email_confirmed_at = now() where id = :'bruno';
select tests.come(:'bruno');
select is(public.conferma_registrazione(:'prova'), false, 'prova sbagliata: falso');
select is(public.conferma_registrazione(:'altra'), false, 'poi nemmeno quella giusta: il tentativo è uno');
select is(pg_temp.password(:'bruno'), null, 'e la password dell''estraneo non torna');
select is(pg_temp.riga(:'bruno'), null, 'né resta da parte');

-- Account di prima della migrazione, o di un'app senza prova; prova assente o malformata.
select tests.come_amministratore();
select pg_temp.iscrivi('carla') as carla \gset
select pg_temp.iscrivi('dino', '{"prova_registrazione": "x; drop table"}') as dino \gset
update auth.users set email_confirmed_at = now() where id in (:'carla', :'dino');
select is(pg_temp.password(:'carla'), null, 'senza prova: la password si toglie lo stesso');
select tests.come(:'carla');
select is(public.conferma_registrazione(), false, 'e non torna senza prova');
select tests.come(:'dino');
select is(public.conferma_registrazione(:'prova'), false, 'prova malformata: registrazione riuscita, password da riscrivere');

-- Ognuno completa solo la sua: chi conosce la prova di un altro non ottiene niente.
select tests.come_amministratore();
select pg_temp.iscrivi('elena', jsonb_build_object('prova_registrazione', :'prova')) as elena \gset
update auth.users set email_confirmed_at = now() where id = :'elena';
select tests.come(:'bruno');
select is(public.conferma_registrazione(:'prova'), false, 'da un altro account: falso');
select is(pg_temp.riga(:'elena'), 't hash-elena t', 'e la riga di Elena non si tocca');

-- Una password scelta nel frattempo ("Password dimenticata") vince.
select tests.come_amministratore();
update auth.users set encrypted_password = 'nuova' where id = :'elena';
select tests.come(:'elena');
select is(public.conferma_registrazione(:'prova'), false, 'password già scelta di nuovo: falso');
select is(pg_temp.password(:'elena'), 'nuova', 'e resta quella nuova');

-- Dopo un'ora non vale più; la pulizia toglie le righe scadute e non quelle in attesa.
select tests.come_amministratore();
select pg_temp.iscrivi('fabio', jsonb_build_object('prova_registrazione', :'prova')) as fabio \gset
select pg_temp.iscrivi('gina', jsonb_build_object('prova_registrazione', :'prova')) as gina \gset
select pg_temp.iscrivi('ivo', jsonb_build_object('prova_registrazione', :'prova')) as ivo \gset
update auth.users set email_confirmed_at = now() where id in (:'fabio', :'gina');
update private.registrazioni_da_completare set confermata_il = clock_timestamp() - interval '61 minutes'
where utente_id in (:'fabio', :'gina');
select tests.come(:'fabio');
select is(public.conferma_registrazione(:'prova'), false, 'dopo un''ora: falso');
select tests.come_amministratore();
select is(pg_temp.riga(:'gina'), null, 'e le altre scadute se ne vanno con lei');
select is(pg_temp.riga(:'ivo'), 't f', 'chi deve ancora confermare resta');

-- Auth l'ha già tolta (Password dimenticata, Google, Apple): non resta niente da parte.
update auth.users set encrypted_password = null where id = :'ivo';
update auth.users set email_confirmed_at = now() where id = :'ivo';
select is(pg_temp.riga(:'ivo'), null, 'password già tolta da Auth: niente da rimettere');

-- Account creato dal server già confermato: nessun codice partito, la password resta.
select tests.crea_utente('server@example.com') as server \gset
update auth.users set encrypted_password = 'hash-server' where id = :'server';
update auth.users set email_confirmed_at = now() where id = :'server';
select is(pg_temp.password(:'server'), 'hash-server', 'account creato dal server: la password resta');

-- Visitatore, e account eliminato.
select tests.come_anonimo();
select throws_ok('select public.conferma_registrazione()', '42501', null, 'un visitatore non può chiamarla');
select tests.come_amministratore();
select pg_temp.iscrivi('zeno', jsonb_build_object('prova_registrazione', :'prova')) as zeno \gset
delete from auth.users where id = :'zeno';
select is(pg_temp.riga(:'zeno'), null, 'con l''account se ne va anche la riga');

select * from finish();
rollback;
