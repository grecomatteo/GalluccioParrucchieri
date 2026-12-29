-- Il codice di accesso dove non è obbligatorio (migrazione 0107): chi ha collegato un telefono non
-- entra nel gestionale con la sola password, chi non lo ha fatto sì, finché la sessione è aperta.
begin;
\ir ../aiuti.psql
select no_plan();
select tests.svuota_salone();

create function tests.apri_sessione(utente uuid, livello text) returns uuid language sql as $$
  insert into auth.sessions (id, user_id, created_at, updated_at, aal)
  values (gen_random_uuid(), utente, now(), now(), livello::auth.aal_level) returning id;
$$;
create function tests.con(utente uuid, sessione uuid, livello text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', utente, 'role', 'authenticated',
    'aal', livello, 'session_id', sessione)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.fattore(utente uuid) returns uuid language sql as $$
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
  values (gen_random_uuid(), utente, gen_random_uuid()::text, 'totp', 'unverified', 'SEGRETO', now(), now()) returning id;
$$;
create function tests.stato(utente uuid, sessione uuid, livello text) returns text language plpgsql as $$
declare r text;
begin
  perform tests.con(utente, sessione, livello);
  select proprietario || ' ' || (barbiere_id is not null) || ' ' || manca_secondo_fattore into r from public.mio_ruolo();
  perform tests.come_amministratore();
  return r;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into public.barbieri (id, nome) values ('00000000-0000-0000-0000-0000000b0001', 'Bruno');
select tests.crea_utente('olga@test.it') as olga \gset
select tests.crea_utente('bruno@test.it') as bruno \gset
select tests.crea_utente('carla@test.it') as carla \gset
select tests.assegna_ruolo(:'olga', 'proprietario');
select tests.assegna_ruolo(:'bruno', 'barbiere');
select tests.collega_barbiere('00000000-0000-0000-0000-0000000b0001', :'bruno');
select tests.apri_sessione(:'olga', 'aal1') as olga1, tests.apri_sessione(:'olga', 'aal2') as olga2,
       tests.apri_sessione(:'bruno', 'aal1') as bruno1, tests.apri_sessione(:'carla', 'aal1') as carla1 \gset
select is((select obbligatorio from private.secondo_fattore), false, 'l''obbligo è spento per tutta la prova');

-- Nessun telefono collegato: la password basta, ma la sessione deve essere aperta.
select is(tests.stato(:'olga', :'olga1', 'aal1'), 'true false false', 'senza telefoni la password basta');
select is(tests.stato(:'bruno', :'bruno1', 'aal1'), 'false true false', 'anche al barbiere');
select is(tests.stato(:'olga', null, 'aal1'), 'true false false', 'una chiamata senza sessione viene dal server');
select is(tests.stato(:'olga', gen_random_uuid(), 'aal1'), 'false false true', 'sessione chiusa: il gettone non vale più');
select is(tests.stato(:'olga', :'bruno1', 'aal1'), 'false false true', 'nemmeno con la sessione di un altro');
update auth.sessions set not_after = now() - interval '1 second' where id = :'bruno1';
select is(tests.stato(:'bruno', :'bruno1', 'aal1'), 'false false true', 'o con una scaduta');
update auth.sessions set not_after = null where id = :'bruno1';

-- Le notifiche di tutti, prima che Olga colleghi un telefono.
select tests.con(:'olga', :'olga1', 'aal1');
select public.registra_dispositivo('ExponentPushToken[olgaolga1]', 'ios');
select public.registra_dispositivo('ExponentPushToken[ladroladro]', 'android');
select tests.con(:'bruno', :'bruno1', 'aal1');
select public.registra_dispositivo('ExponentPushToken[brunobruno]', 'android');
select tests.con(:'carla', :'carla1', 'aal1');
select public.registra_dispositivo('ExponentPushToken[carlacarla]', 'ios');
select tests.come_amministratore();

-- Un telefono lasciato a metà non conta: chi non lo conferma resterebbe fuori.
select tests.fattore(:'olga') as f1 \gset
select is(tests.stato(:'olga', :'olga1', 'aal1'), 'true false false', 'telefono mai confermato: basta la password');
select is((select count(*)::int from public.dispositivi_notifiche), 4, 'e le notifiche restano');
update auth.mfa_factors set last_challenged_at = now() where id = :'f1';
select is((select count(*)::int from public.dispositivi_notifiche), 4, 'anche mentre lo si prova');

-- Confermato: da qui serve il codice, solo a lei.
update auth.mfa_factors set status = 'verified' where id = :'f1';
select results_eq('select token from public.dispositivi_notifiche order by token',
  array['ExponentPushToken[brunobruno]', 'ExponentPushToken[carlacarla]'], 'via le sue notifiche, non quelle degli altri');
select is(tests.stato(:'olga', :'olga1', 'aal1'), 'false false true', 'con la sola password niente poteri, e l''app sa perché');
select is(tests.stato(:'olga', :'olga1', 'aal2'), 'false false true', 'la sessione vera dice aal1');
select is(tests.stato(:'olga', null, 'aal1'), 'false false true', 'e nemmeno senza sessione');
select is(tests.stato(:'olga', :'olga2', 'aal2'), 'true false false', 'con il codice sì');
select is(tests.stato(:'bruno', :'bruno1', 'aal1'), 'false true false', 'chi non lo ha collegato entra come prima');
select is(tests.stato(:'carla', :'carla1', 'aal1'), 'false false false', 'ai clienti non si chiede niente');
select tests.con(:'olga', :'olga1', 'aal1');
select throws_ok('select * from public.agenda_salone(current_date)', '42501', null, 'niente agenda');
select throws_ok($$select public.registra_dispositivo('ExponentPushToken[ladroladro]', 'android')$$, '42501', 'Serve il secondo fattore', 'niente notifiche');
select throws_ok('select public.esporta_miei_dati()', '42501', 'Serve il secondo fattore', 'niente scarico');
select throws_ok('select public.elimina_account()', '42501', 'Serve il secondo fattore', 'niente eliminazione');
select tests.con(:'olga', :'olga2', 'aal2');
select lives_ok($$select public.registra_dispositivo('ExponentPushToken[olgaolga1]', 'ios')$$, 'con il codice le notifiche tornano');
select tests.come_amministratore();

-- Il secondo telefono dei codici non tocca le notifiche: c'era già il codice.
select tests.fattore(:'olga') as f2 \gset
update auth.mfa_factors set status = 'verified' where id = :'f2';
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'olga'), 1, 'secondo telefono: le notifiche restano');
delete from auth.mfa_factors where id = :'f1';
select is(tests.stato(:'olga', :'olga1', 'aal1'), 'false false true', 'tolto il primo resta il secondo');

-- Azzerato con l'obbligo spento: il gettone già in mano non vale più, senza aspettare un'ora.
select private.azzera_secondo_fattore_dal_server('olga@test.it');
select is(tests.stato(:'olga', :'olga2', 'aal2'), 'false false true', 'azzerata: il gettone di prima è fermo');
select is(tests.stato(:'olga', :'olga1', 'aal1'), 'false false true', 'anche quello della sola password');
select tests.apri_sessione(:'olga', 'aal1') as olga3 \gset
select is(tests.stato(:'olga', :'olga3', 'aal1'), 'true false false', 'rientra con la password nuova');

select ok(not has_function_privilege('authenticated', 'private.sessione_piena()', 'execute')
  and not has_function_privilege('authenticated', 'private.togli_telefoni_primo_codice()', 'execute'), 'le funzioni interne non si chiamano dall''app');

-- ---------------------------------------------------------------------------------------------
-- Registrazioni mai confermate: via dopo 30 giorni.
create function tests.registrato(email text, creato interval, codice interval, confermato boolean default false) returns uuid language plpgsql as $$
declare nuovo uuid := tests.crea_utente(email);
begin
  update auth.users u set created_at = now() - creato, confirmation_sent_at = now() - codice, last_sign_in_at = null,
    email_confirmed_at = case when confermato then now() - creato end where u.id = nuovo;
  return nuovo;
end $$;
select tests.registrato('vecchia@test.it', '31 days', '31 days') as vecchia,
       tests.registrato('ieri@test.it', '29 days 23 hours', '29 days 23 hours') as ieri,
       tests.registrato('riprova@test.it', '90 days', '1 day') as riprova,
       tests.registrato('senzacodice@test.it', '40 days', null) as senzacodice,
       tests.registrato('confermata@test.it', '300 days', '300 days', true) as confermata,
       tests.registrato('staff@test.it', '300 days', '300 days') as staff,
       tests.registrato('entrata@test.it', '300 days', '300 days') as entrata \gset
select tests.assegna_ruolo(:'staff', 'barbiere');
update auth.users set last_sign_in_at = now() - interval '200 days' where id = :'entrata';
select is(private.togli_account_mai_confermati(), 2, 'via le due registrazioni lasciate lì da oltre 30 giorni');
select results_eq(format('select id from auth.users where id in (%L, %L, %L, %L, %L, %L, %L) order by id', :'vecchia', :'ieri', :'riprova', :'senzacodice', :'confermata', :'staff', :'entrata'),
  format('select id::uuid from unnest(array[%L, %L, %L, %L, %L]) id order by 1', :'ieri', :'riprova', :'confermata', :'staff', :'entrata'),
  'restano: sotto i 30 giorni, chi ha chiesto un codice da poco, chi ha confermato, lo staff, chi è entrato');
select is((select count(*)::int from public.profili where id in (:'vecchia', :'senzacodice')), 0, 'e i loro dati');
select is(private.togli_account_mai_confermati(), 0, 'la notte dopo niente da fare');
select ok(not has_function_privilege('authenticated', 'private.togli_account_mai_confermati()', 'execute'), 'solo dal server');

select * from finish();
rollback;
