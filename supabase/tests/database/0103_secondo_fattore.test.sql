-- Secondo fattore dello staff (migrazione 0103): con la sola password un account del salone vale
-- quanto un cliente, su ogni tabella e ogni funzione; con il secondo fattore tutto come prima.
begin;
\ir ../aiuti.psql
select no_plan();
select tests.svuota_salone();

-- Una sessione come la scrive Auth, e le chiamate fatte con il suo gettone.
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
create function tests.attiva_fattore(utente uuid) returns uuid language sql as $$
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
  values (gen_random_uuid(), utente, 'Telefono', 'totp', 'verified', 'SEGRETO', now(), now()) returning id;
$$;
grant execute on all functions in schema tests to anon, authenticated;

insert into public.barbieri (id, nome) values ('00000000-0000-0000-0000-0000000b0001', 'Bruno');
select tests.crea_utente('olga@test.it') as olga \gset
select tests.crea_utente('bruno@test.it') as bruno \gset
select tests.crea_utente('carla@test.it') as carla \gset
select tests.crea_utente('dario@test.it') as dario \gset
select tests.assegna_ruolo(:'olga', 'proprietario');
select tests.assegna_ruolo(:'bruno', 'barbiere');
select tests.collega_barbiere('00000000-0000-0000-0000-0000000b0001', :'bruno');
select tests.apri_sessione(:'olga', 'aal1') as olga1, tests.apri_sessione(:'olga', 'aal2') as olga2,
       tests.apri_sessione(:'bruno', 'aal1') as bruno1, tests.apri_sessione(:'bruno', 'aal2') as bruno2,
       tests.apri_sessione(:'carla', 'aal1') as carla1 \gset

-- ---------------------------------------------------------------------------------------------
-- Spento, com'è appena nato: la password basta
select is((select obbligatorio from private.secondo_fattore), false, 'nasce spento');
select tests.con(:'olga', :'olga1', 'aal1');
select results_eq('select * from public.mio_ruolo()', $$values (true, null::uuid, false)$$, 'spento: la password basta');
select public.registra_dispositivo('ExponentPushToken[olgaolga1]', 'ios');
select tests.con(:'bruno', :'bruno1', 'aal1');
select public.registra_dispositivo('ExponentPushToken[brunobruno]', 'android');
select isnt(public.collega_calendario('Mio', false, true), null, 'spento: il calendario si collega');
select tests.con(:'carla', :'carla1', 'aal1');
select public.registra_dispositivo('ExponentPushToken[carlacarla]', 'ios');

-- ---------------------------------------------------------------------------------------------
-- Si accende dal server
select throws_ok('select private.imposta_secondo_fattore(true)', '42501', null, 'dall''app non si tocca');
select throws_ok('update private.secondo_fattore set obbligatorio = false', '42501', null, 'nemmeno la tabella');
select tests.come_amministratore();
select throws_ok('select private.imposta_secondo_fattore(true)', 'P0001', null, 'nessun proprietario pronto: non si accende');
select throws_ok('select private.imposta_secondo_fattore(null)', 'P0001', null, 'né acceso né spento');
select is((select count(*)::int from public.dispositivi_notifiche), 3, 'un''accensione rifiutata non toglie niente');
insert into auth.mfa_factors (id, user_id, factor_type, status, secret, created_at, updated_at)
  values (gen_random_uuid(), :'olga', 'totp', 'unverified', 'SEGRETO', now(), now());
select throws_ok('select private.imposta_secondo_fattore(true)', 'P0001', null, 'un fattore mai confermato non conta');
select tests.attiva_fattore(:'olga') as fattore_olga \gset
select throws_ok('select private.imposta_secondo_fattore(true)', 'P0001', null, 'manca a Bruno: non si accende per sbaglio');
select throws_ok('select private.imposta_secondo_fattore(true, null)', 'P0001', null, 'nemmeno con una conferma vuota');
select is((select obbligatorio from private.secondo_fattore), false, 'ed è rimasto spento');
select is(private.imposta_secondo_fattore(true, true),
  '{"obbligatorio": true, "staff": 2, "senza_secondo_fattore": 1, "telefoni_tolti": 2, "calendari_tolti": 1}'::jsonb,
  'acceso dicendolo: via telefoni e calendari dello staff, e dice a chi manca');
select results_eq('select utente_id from public.dispositivi_notifiche', array[:'carla'::uuid], 'il telefono del cliente resta');

-- ---------------------------------------------------------------------------------------------
-- La sessione, in tutti i modi in cui può non bastare. È aperta da prima dell'accensione.
select tests.con(:'olga', :'olga1', 'aal1');
select results_eq('select * from public.mio_ruolo()', $$values (false, null::uuid, true)$$, 'sola password: nessun potere, e l''app sa perché');
select tests.con(:'olga', :'olga2', 'aal2');
select results_eq('select * from public.mio_ruolo()', $$values (true, null::uuid, false)$$, 'secondo fattore: proprietaria');
select tests.con(:'bruno', :'bruno2', 'aal2');
select results_eq('select * from public.mio_ruolo()',
  $$values (false, '00000000-0000-0000-0000-0000000b0001'::uuid, false)$$, 'secondo fattore: barbiere');
select tests.con(:'carla', :'carla1', 'aal1');
select results_eq('select * from public.mio_ruolo()', $$values (false, null::uuid, false)$$, 'al cliente non si chiede niente');
select tests.come_anonimo();
select throws_ok('select * from public.mio_ruolo()', '42501', null, 'chi non è entrato non chiede');

select tests.come_amministratore();
create function tests.poteri(utente uuid, sessione uuid, livello text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform tests.con(utente, sessione, livello);
  r := private.e_staff();
  perform tests.come_amministratore();
  return r;
end $$;
select is(tests.poteri(:'olga', :'olga1', 'aal2'), false, 'gettone aal2 con la sessione tornata ad aal1 (fattore tolto)');
select is(tests.poteri(:'olga', :'olga2', 'aal1'), false, 'gettone vecchio, di prima del codice');
select is(tests.poteri(:'olga', gen_random_uuid(), 'aal2'), false, 'sessione chiusa, gettone ancora buono');
select is(tests.poteri(:'olga', null, 'aal2'), false, 'gettone senza sessione');
select is(tests.poteri(:'olga', :'bruno2', 'aal2'), false, 'la sessione di un altro');
select is(tests.poteri(:'olga', :'olga2', null), false, 'gettone senza livello');
select is(tests.poteri(:'olga', :'olga2', 'aal3'), false, 'livello sconosciuto');
update auth.sessions set not_after = now() - interval '1 second' where id = :'olga2';
select is(tests.poteri(:'olga', :'olga2', 'aal2'), false, 'sessione scaduta');
update auth.sessions set not_after = now() + interval '1 hour' where id = :'olga2';
select is(tests.poteri(:'olga', :'olga2', 'aal2'), true, 'sessione con una scadenza futura');
delete from private.secondo_fattore;
select is(tests.poteri(:'olga', :'olga1', 'aal1'), false, 'riga dell''interruttore sparita: vale acceso');
select is(tests.poteri(:'olga', :'olga2', 'aal2'), true, 'e con il codice si entra');
select is(private.stato_secondo_fattore() ->> 'obbligatorio', 'true', 'anche lo stato lo dice');
insert into private.secondo_fattore (obbligatorio) values (true);

-- ---------------------------------------------------------------------------------------------
-- Con la sola password lo staff vede e fa esattamente ciò che può un cliente: ogni tabella
-- leggibile e ogni funzione pubblica, anche quelle che nasceranno. Lo stesso confronto con il
-- secondo fattore deve trovare differenze, o la prova non prova niente.
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'dario', '00000000-0000-0000-0000-0000000b0001', :'taglio',
  tstzrange(date_trunc('hour', now()) + interval '2 days', null, '[)')) returning id as appuntamento \gset
insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/bruno.webp');
insert into realtime.messages (topic, extension, event, payload, private) values ('agenda', 'broadcast', 'cambio', '{}', true);
select set_config('realtime.topic', 'agenda', true);

create function tests.righe() returns table (tabella text, quante bigint) language plpgsql as $$
begin
  for tabella in
    select c.oid::regclass::text from pg_class c
    where (c.relnamespace = 'public'::regnamespace or c.oid in ('storage.objects'::regclass, 'realtime.messages'::regclass))
      and c.relkind in ('r', 'p', 'v') and has_any_column_privilege('authenticated', c.oid, 'select')
  loop
    begin
      execute format('select count(*) from %s', tabella) into quante;
    exception when insufficient_privilege then quante := -1; -- solo alcune colonne
    end;
    return next;
  end loop;
end $$;
-- Ogni funzione pubblica chiamata senza argomenti utili: conta solo come risponde, poi si annulla.
create function tests.risposte() returns table (funzione text, risposta text) language plpgsql as $$
declare f record; n bigint;
begin
  for f in
    select p.proname, p.oid,
      (select string_agg('null::' || format_type(t, null), ', ' order by i)
       from unnest(p.proargtypes::oid[]) with ordinality a (t, i)) as argomenti
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and p.prorettype <> 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute')
  loop
    funzione := f.proname;
    begin
      execute format('select count(*) from public.%I(%s) x', f.proname, coalesce(f.argomenti, '')) into n;
      raise exception using errcode = 'YY000', message = n || ' righe';
    exception when others then risposta := sqlstate || ' ' || sqlerrm;
    end;
    return next;
  end loop;
end $$;
grant execute on all functions in schema tests to authenticated;
create temp table viste (chi text, tabella text, quante bigint);
create temp table dette (chi text, funzione text, risposta text);
grant all on viste, dette to authenticated;

select tests.con(:'carla', :'carla1', 'aal1');
insert into viste select 'cliente', * from tests.righe();
insert into dette select 'cliente', * from tests.risposte();
select tests.con(:'olga', :'olga1', 'aal1');
insert into viste select 'olga1', * from tests.righe();
insert into dette select 'olga1', * from tests.risposte();
select tests.con(:'olga', :'olga2', 'aal2');
insert into viste select 'olga2', * from tests.righe();
insert into dette select 'olga2', * from tests.risposte();
select tests.con(:'bruno', :'bruno1', 'aal1');
insert into viste select 'bruno1', * from tests.righe();
insert into dette select 'bruno1', * from tests.risposte();
select tests.come_amministratore();
delete from viste where tabella = 'dispositivi_notifiche'; -- la cliente ne ha uno suo

select results_eq(
  $$select v.chi, v.tabella, v.quante from viste v join viste c on c.chi = 'cliente' and c.tabella = v.tabella
    where v.chi in ('olga1', 'bruno1') and v.quante <> c.quante order by 1$$,
  $$values ('bruno1', 'ruoli_utente', 1::bigint), ('olga1', 'ruoli_utente', 1::bigint)$$,
  'sola password: si vede quanto un cliente, più il proprio ruolo');
select set_eq(
  $$select v.tabella from viste v join viste c on c.chi = 'cliente' and c.tabella = v.tabella
    where v.chi = 'olga2' and v.quante > c.quante
      and v.tabella in ('appuntamenti', 'profili', 'storage.objects', 'realtime.messages')$$,
  array['appuntamenti', 'profili', 'storage.objects', 'realtime.messages'],
  'con il codice si vede di più: agenda, clienti, foto, tempo reale');
select results_eq(
  $$select d.chi, d.funzione, left(d.risposta, 5) from dette d join dette c on c.chi = 'cliente' and c.funzione = d.funzione
    where d.chi in ('olga1', 'bruno1') and d.risposta <> c.risposta
      and d.funzione not in (select funzione from dette where risposta ~ 'Serve il secondo fattore' and funzione ~ 'calendari')
    order by 1, 2$$,
  $$values ('bruno1', 'elimina_account', '42501'), ('bruno1', 'esporta_miei_dati', '42501'),
           ('olga1', 'elimina_account', '42501'), ('olga1', 'esporta_miei_dati', '42501')$$,
  'sola password: ogni funzione risponde come a un cliente, tranne eliminazione e scarico che rifiutano');
select is((select count(*)::int from dette where chi in ('olga1', 'bruno1') and funzione ~ 'calendari' and funzione <> 'calendario'
    and risposta <> '42501 Serve il secondo fattore'), 0, 'e i calendari collegati');
select cmp_ok((select count(*)::int from dette d join dette c on c.chi = 'cliente' and c.funzione = d.funzione
    where d.chi = 'olga2' and d.risposta <> c.risposta), '>=', 30, 'con il codice il gestionale risponde: il confronto vede davvero qualcosa');

-- Con argomenti veri, dove quelli vuoti si fermano prima del ruolo; e le scritture sulle tabelle.
select tests.con(:'olga', :'olga1', 'aal1');
select throws_ok(format('select public.aggiungi_staff(%L, true)', 'carla@test.it'), '42501', null, 'sola password: non dà accessi');
select throws_ok(format('select public.togli_staff(%L)', :'bruno'), '42501', null, 'non li toglie');
select throws_ok(format('select public.azzera_secondo_fattore(%L)', :'bruno'), '42501', null, 'non azzera');
select throws_ok('select * from public.staff()', '42501', null, 'non legge chi può entrare');
select throws_ok($$select public.agenda_salone(current_date)$$, '42501', null, 'niente agenda');
select throws_ok(format('select public.appuntamento_salone(%L)', :'appuntamento'), '42501', null, 'niente appuntamento');
select throws_ok($$select * from public.cerca_clienti('dario')$$, '42501', null, 'niente clienti');
select throws_ok($$insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('X', 30, 1)$$, '42501', null, 'niente servizi nuovi');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/x.webp')$$, '42501', null, 'niente foto');
with u as (update public.profili set nome = 'X' where id = :'dario' returning 1) select is((select count(*)::int from u), 0, 'non tocca i clienti');
with u as (update public.impostazioni_salone set telefono = '+390811234567' returning 1) select is((select count(*)::int from u), 0, 'né le impostazioni');
with u as (delete from public.servizi returning 1) select is((select count(*)::int from u), 0, 'né i servizi');
select throws_ok($$select public.collega_calendario('Mio', true, true)$$, '42501', 'Serve il secondo fattore', 'niente calendari');
with u as (update public.profili set nome = 'Olga' where id = :'olga' returning 1) select is((select count(*)::int from u), 1, 'il proprio profilo sì');

-- Un obbligo nuovo non deve nascere bucato: chi guarda i ruoli senza passare dalle funzioni di ruolo
-- va letto e messo qui. "server": non chiamabile dall'app; "guardia": controlla la sessione o passa
-- da chi la controlla prima di usare il ruolo; "altri": guarda il ruolo di altre persone.
select tests.come_amministratore();
select set_eq(
  $$select p.pronamespace::regnamespace || '.' || p.proname from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prosrc ~ 'ruoli_utente|account_barbieri|account_staff|accesso_staff'$$,
  array[
    -- guardia
    'private.ha_ruolo', 'private.barbiere_corrente', 'private.solo_con_ruolo', 'private.manca_secondo_fattore',
    'public.aggiungi_staff', 'public.togli_staff', 'public.staff', 'public.azzera_secondo_fattore',
    'public.anteprima_avviso', 'public.collega_calendario', 'public.registra_dispositivo', 'public.elimina_account',
    'private.esporta_miei_dati_base',
    -- altri: usate dopo un controllo, o dai trigger
    'private.account_staff', 'private.accesso_staff', 'private.resta_un_proprietario', 'private.azzera_accesso',
    'private.clienti_ammessi', 'private.accoda_avviso_staff', 'private.togli_calendari_senza_permesso',
    'private.fattore_solo_staff',
    -- server
    'private.accoda_promemoria_conferma_alle', 'private.calendario_alle', 'private.chat_avvisi_salone',
    'private.collega_chat_avvisi', 'private.gestisci_account_inattivi', 'private.prendi_avvisi_inattivita',
    'private.prendi_lotto', 'private.imposta_secondo_fattore', 'private.stato_secondo_fattore',
    'private.blocca_accesso_dal_server', 'private.togli_account_mai_confermati'],
  'ogni funzione che guarda i ruoli è stata letta e classificata');
select is((select count(*)::int from pg_policies where coalesce(qual, '') || coalesce(with_check, '') ~ 'ruoli_utente|account_barbieri|account_staff'),
  0, 'nessuna policy guarda i ruoli da sola');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role', 'postino']) r,
    unnest(array['private.sessione_piena()', 'private.richiedi_sessione_piena()', 'private.imposta_secondo_fattore(boolean, boolean)',
      'private.stato_secondo_fattore()', 'private.azzera_accesso(uuid, uuid)', 'private.azzera_secondo_fattore_dal_server(text)',
      'private.blocca_accesso_dal_server(text, boolean)', 'private.account_da_email(text)', 'private.tentativo_secondo_fattore(jsonb)',
      'private.stato_codici_sbagliati()', 'private.fattore_solo_staff()',
      'private.esporta_miei_dati_base()']) f
  where has_function_privilege(r, f, 'execute')), 0, 'le funzioni del server e quella senza guardia non sono di nessun ruolo dell''API');
select ok(not has_function_privilege('anon', 'public.azzera_secondo_fattore(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.manca_secondo_fattore()', 'execute'), 'i visitatori niente');

-- ---------------------------------------------------------------------------------------------
-- I telefoni
select tests.con(:'bruno', :'bruno1', 'aal1');
select throws_ok($$select public.registra_dispositivo('ExponentPushToken[brunobruno]', 'android')$$, '42501', 'Serve il secondo fattore', 'sola password: il telefono non riceve l''agenda');
select tests.con(:'bruno', :'bruno2', 'aal2');
select lives_ok($$select public.registra_dispositivo('ExponentPushToken[brunobruno]', 'android')$$, 'con il codice sì');
select lives_ok($$select public.collega_calendario('Mio', false, true)$$, 'e il calendario');
select tests.con(:'carla', :'carla1', 'aal1');
select lives_ok($$select public.registra_dispositivo('ExponentPushToken[carlacarla]', 'ios')$$, 'il cliente come sempre');
select lives_ok('select public.esporta_miei_dati()', 'e scarica i suoi dati');
-- Da cliente a staff: il telefono registrato con la sola password non deve restare.
select tests.come_amministratore();
update auth.users set email_confirmed_at = now() where id = :'carla';
insert into public.barbieri (id, nome) values ('00000000-0000-0000-0000-0000000b0002', 'Carla');
select tests.con(:'olga', :'olga2', 'aal2');
select lives_ok($$select public.aggiungi_staff('carla@test.it', false, '00000000-0000-0000-0000-0000000b0002')$$, 'la proprietaria aggiunge Carla');
select tests.come_amministratore();
select results_eq('select utente_id from public.dispositivi_notifiche', array[:'bruno'::uuid], 'il telefono di Carla è sparito, quello di Bruno no');
select tests.con(:'carla', :'carla1', 'aal1');
select throws_ok($$select public.registra_dispositivo('ExponentPushToken[carlacarla]', 'ios')$$, '42501', 'Serve il secondo fattore', 'e torna solo con il codice');
select throws_ok('select public.elimina_account()', '42501', 'Serve il secondo fattore', 'adesso è dello staff anche per l''eliminazione');

-- ---------------------------------------------------------------------------------------------
-- Chi ce l'ha e da quando
select tests.come_amministratore();
select tests.attiva_fattore(:'bruno') as fattore_bruno \gset
-- Un'attivazione lasciata a metà non conta.
insert into auth.mfa_factors (id, user_id, factor_type, status, secret, created_at, updated_at)
  values (gen_random_uuid(), :'carla', 'totp', 'unverified', 'SEGRETO', now(), now());
update auth.mfa_factors set created_at = '2026-12-01 10:00+01' where id = :'fattore_bruno';
select tests.con(:'olga', :'olga2', 'aal2');
select results_eq('select email, secondo_fattore_dal is not null from public.staff() order by email',
  $$values ('bruno@test.it', true), ('carla@test.it', false), ('olga@test.it', true)$$, 'chi può entrare: chi ha il secondo fattore');
select is((select secondo_fattore_dal from public.staff() where email = 'bruno@test.it'), '2026-12-01 10:00+01'::timestamptz, 'e da quando');
select is(public.esporta_miei_dati() -> 'secondo_fattore' @> '[{"tipo": "totp", "attivo": true, "nome": "Telefono"}]', true, 'nello scarico c''è');
select ok(public.esporta_miei_dati()::text !~ 'SEGRETO', 'senza il segreto');

-- ---------------------------------------------------------------------------------------------
-- Lo attiva solo chi lavora nel salone, e chi esce lo perde
select tests.come_amministratore();
select throws_ok(format('select tests.attiva_fattore(%L)', :'dario'), '42501', null, 'un cliente non lo attiva');
select throws_ok($$insert into auth.mfa_factors (id, user_id, factor_type, status, secret, created_at, updated_at)
  values (gen_random_uuid(), tests.crea_utente('elsa@test.it'), 'totp', 'unverified', 'S', now(), now())$$, '42501', null, 'nemmeno a metà');
update auth.users set email_confirmed_at = now() where id = :'bruno';
select tests.con(:'olga', :'olga2', 'aal2');
select lives_ok(format('select public.togli_staff(%L)', :'carla'), 'Carla esce dal salone');
select tests.come_amministratore();
select is((select count(*)::int from auth.mfa_factors where user_id = :'carla'), 0, 'e il suo fattore non resta');
select is((select count(*)::int from auth.mfa_factors where user_id = :'bruno'), 1, 'quello degli altri sì');
select tests.con(:'olga', :'olga2', 'aal2');
select lives_ok($$select public.aggiungi_staff('bruno@test.it', true, '00000000-0000-0000-0000-0000000b0001')$$, 'Bruno cambia ruolo');
select lives_ok($$select public.aggiungi_staff('bruno@test.it', false, '00000000-0000-0000-0000-0000000b0001')$$, 'e torna barbiere');
select lives_ok($$select public.aggiungi_staff('carla@test.it', false, '00000000-0000-0000-0000-0000000b0002')$$, 'Carla torna');
select tests.come_amministratore();
select is((select count(*)::int from auth.mfa_factors where user_id = :'bruno'), 1, 'cambiare ruolo non lo toglie');

-- ---------------------------------------------------------------------------------------------
-- I codici sbagliati, come li racconta Auth
create function tests.codice(utente uuid, giusto boolean, volte integer default 1) returns text language plpgsql as $$
declare r jsonb;
begin
  for i in 1..volte loop
    r := private.tentativo_secondo_fattore(jsonb_build_object('user_id', utente, 'factor_id', gen_random_uuid(), 'factor_type', 'totp', 'valid', giusto));
  end loop;
  return r ->> 'decision';
end $$;
create function tests.invecchia(utente uuid, di interval) returns void language sql as $$
  update private.codici_sbagliati set il = il - di where utente_id = utente
$$;
select ok(has_schema_privilege('supabase_auth_admin', 'private', 'usage')
  and has_function_privilege('supabase_auth_admin', 'private.tentativo_secondo_fattore(jsonb)', 'execute')
  and not has_table_privilege('supabase_auth_admin', 'private.codici_sbagliati', 'select, insert, delete'), 'Auth chiama la funzione e non tocca la tabella');
select is(tests.codice(:'bruno', false, 10), 'continue', 'dieci sbagliati: Auth risponde da sé');
select is(tests.codice(:'bruno', true), 'reject', 'poi si rifiuta anche quello giusto');
select is(tests.codice(:'bruno', false, 5), 'reject', 'e quelli sbagliati');
select is((select count(*)::int from private.codici_sbagliati), 10, 'i rifiutati non allungano il blocco');
select is(tests.codice(:'olga', true), 'continue', 'gli altri entrano');
select is(private.stato_codici_sbagliati(), 1, 'l''allarme conta una persona');
select tests.invecchia(:'bruno', interval '14 minutes');
select is(tests.codice(:'bruno', true), 'reject', 'dopo 14 minuti ancora no');
select tests.invecchia(:'bruno', interval '2 minutes');
select is(tests.codice(:'bruno', true), 'continue', 'dopo 16 minuti sì');
select tests.codice(:'bruno', false, 10);
select tests.invecchia(:'bruno', interval '16 minutes');
select tests.codice(:'bruno', false, 10);
select tests.invecchia(:'bruno', interval '16 minutes');
select is(tests.codice(:'bruno', true), 'reject', 'trenta in un giorno: fermo fino a domani');
select tests.invecchia(:'bruno', interval '24 hours');
select is(tests.codice(:'bruno', true), 'continue', 'il giorno dopo si ricomincia');
select is(private.stato_codici_sbagliati(), 0, 'l''allarme si chiude');
select is((select count(*)::int from private.codici_sbagliati), 0, 'e le righe vecchie spariscono');
select tests.codice(:'bruno', null);
select is((select count(*)::int from private.codici_sbagliati), 1, 'un esito mancante vale sbagliato');
select throws_ok($$select private.tentativo_secondo_fattore('{"valid": false}')$$, '23502', null, 'senza persona: errore, e Auth rifiuta');
insert into private.codici_sbagliati (utente_id) select :'bruno' from generate_series(1, 10);

-- ---------------------------------------------------------------------------------------------
-- Telefono perso
select tests.come_amministratore();
update auth.users set encrypted_password = 'vecchia', recovery_token = 'rec', email_change = 'ladro@test.it', email_change_token_new = 'x' where id = :'bruno';
insert into private.registrazioni_da_completare (utente_id, password_tolta, confermata_il) values (:'bruno', 'vecchia', now());
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to) values (gen_random_uuid(), :'bruno', 'recovery_token', 'h', 'bruno@test.it');
insert into private.destinatari_avvisi (utente_id, chat_id) values (:'bruno', 4242);
insert into auth.flow_state (id, user_id, provider_type, authentication_method) values (gen_random_uuid(), :'bruno', 'google', 'oauth');
insert into auth.webauthn_credentials (user_id, credential_id, public_key) values (:'bruno', '\x01', '\x02');
select tests.con(:'bruno', :'bruno2', 'aal2');
select throws_ok(format('select public.azzera_secondo_fattore(%L)', :'carla'), '42501', null, 'un barbiere non azzera nessuno');
select tests.con(:'olga', :'olga2', 'aal2');
select throws_ok(format('select public.azzera_secondo_fattore(%L)', :'olga'), 'P0001', null, 'non da sé');
select throws_ok(format('select public.azzera_secondo_fattore(%L)', :'dario'), 'P0001', 'Questo account non lavora nel salone', 'non un cliente');
select throws_ok('select public.azzera_secondo_fattore(null)', 'P0001', null, 'non nessuno');
select throws_ok(format('select public.azzera_secondo_fattore(%L)', gen_random_uuid()), 'P0001', null, 'non chi non c''è');
select lives_ok(format('select public.azzera_secondo_fattore(%L)', :'bruno'), 'azzera Bruno');
select tests.come_amministratore();
select is((select count(*)::int from auth.sessions where user_id = :'bruno') + (select count(*)::int from auth.mfa_factors where user_id = :'bruno')
  + (select count(*)::int from auth.one_time_tokens where user_id = :'bruno') + (select count(*)::int from public.dispositivi_notifiche where utente_id = :'bruno')
  + (select count(*)::int from private.calendari_collegati where persona_id = :'bruno')
  + (select count(*)::int from private.destinatari_avvisi where utente_id = :'bruno')
  + (select count(*)::int from auth.flow_state where user_id = :'bruno') + (select count(*)::int from auth.webauthn_credentials where user_id = :'bruno')
  + (select count(*)::int from private.registrazioni_da_completare where utente_id = :'bruno')
  + (select count(*)::int from private.codici_sbagliati where utente_id = :'bruno'), 0,
  'non resta niente: sessioni, fattori, codici, telefoni, calendari, chat, accessi a metà, password messa da parte');
select results_eq(format('select encrypted_password::text, recovery_token::text, email_change::text, email_change_token_new::text from auth.users where id = %L', :'bruno'),
  $$values (null::text, '', '', '')$$, 'password da rifare, nessun codice in viaggio');
select is(tests.poteri(:'bruno', :'bruno2', 'aal2'), false, 'il gettone già emesso non vale più niente');
select ok(exists (select 1 from public.ruoli_utente where utente_id = :'bruno'), 'il ruolo resta');
select results_eq($$select fatto_da, utente_id, prima ->> 'proprietario' from private.storico_staff where azione = 'secondo_fattore_azzerato'$$,
  format($$values (%L::uuid, %L::uuid, 'false')$$, :'olga', :'bruno'), 'resta scritto chi e a chi');
select results_eq('select count(*)::int from auth.sessions', array[3], 'le sessioni degli altri restano');

-- Un altro proprietario, solo dal server.
select tests.assegna_ruolo(:'dario', 'proprietario');
select tests.con(:'olga', :'olga2', 'aal2');
select throws_ok(format('select public.azzera_secondo_fattore(%L)', :'dario'), 'P0001', null, 'un altro proprietario no');
select tests.come_amministratore();
select lives_ok($$select private.azzera_secondo_fattore_dal_server('  OLGA@test.it ')$$, 'dal server sì, maiuscole e spazi non contano');
select is(tests.poteri(:'olga', :'olga2', 'aal2'), false, 'e anche lei è fuori');
select throws_ok($$select private.azzera_secondo_fattore_dal_server('nessuno@test.it')$$, 'P0001', null, 'email sconosciuta');
select throws_ok('select private.azzera_secondo_fattore_dal_server(null)', 'P0001', null, 'email mancante');
select is((select count(*)::int from private.storico_staff where azione = 'secondo_fattore_azzerato' and fatto_da is null), 1, 'scritto anche questo');
-- Un cliente: si può, ma nel registro dello staff non ci finisce.
select tests.crea_utente('fabio@test.it') as fabio \gset
select tests.apri_sessione(:'fabio', 'aal1') as fabio1 \gset
select lives_ok($$select private.azzera_secondo_fattore_dal_server('fabio@test.it')$$, 'dal server anche un cliente');
select is((select count(*)::int from auth.sessions where user_id = :'fabio'), 0, 'ed è fuori');
select is((select count(*)::int from private.storico_staff where utente_id = :'fabio'), 0, 'nel registro dello staff no');

-- Telefono rubato con l'email aperta: bloccato finché non si sblocca.
select tests.attiva_fattore(:'olga') \g /dev/null
select tests.apri_sessione(:'olga', 'aal2') as olga3 \gset
select throws_ok($$select private.blocca_accesso_dal_server('olga@test.it', null)$$, 'P0001', null, 'né bloccare né sbloccare');
select throws_ok($$select private.blocca_accesso_dal_server('nessuno@test.it', true)$$, 'P0001', null, 'email sconosciuta');
select lives_ok($$select private.blocca_accesso_dal_server(' Olga@test.it', true)$$, 'bloccata');
select is((select count(*)::int from auth.sessions where user_id = :'olga') + (select count(*)::int from auth.mfa_factors where user_id = :'olga'), 0, 'fuori da tutto');
select ok((select banned_until > now() + interval '50 years' from auth.users where id = :'olga'), 'e Auth non la fa rientrare');
select ok(exists (select 1 from public.ruoli_utente where utente_id = :'olga' and ruolo = 'proprietario'), 'il ruolo resta: può essere l''unica');
select lives_ok($$select private.blocca_accesso_dal_server('olga@test.it', false)$$, 'sbloccata');
select is((select banned_until from auth.users where id = :'olga'), null, 'può rientrare');
select is((select string_agg(azione, ',' order by id) from private.storico_staff where utente_id = :'olga' and azione like '%bloccato'), 'bloccato,sbloccato', 'resta scritto');

-- Si spegne.
select is(private.imposta_secondo_fattore(false) ->> 'obbligatorio', 'false', 'si spegne sempre, anche senza nessuno pronto');
select is(tests.poteri(:'olga', null, 'aal1'), true, 'e torna a bastare la password');

select * from finish();
rollback;
