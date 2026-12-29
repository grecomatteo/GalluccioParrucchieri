-- Storia dei consensi, secondo consenso e disiscrizione dalle email (migrazione 0080, T5-01, T5-02,
-- T5-05): chi può accendere e spegnere, da dove arriva ogni scelta, con quale testo davanti, e che
-- cosa vede chi non dovrebbe vedere niente.
begin;
\ir ../aiuti.psql

select plan(82);

-- Oltre alle versioni uscite (0093), qualcuna in più per distinguere ogni riga della storia.
insert into private.testi_consensi (consenso, versione)
select c, v from unnest(array['promozioni', 'abitudini']) c, generate_series(3, 5) v
on conflict do nothing;

-- La storia di un account, dal primo cambio all'ultimo: consenso, valore, origine, testo.
create function pg_temp.storia(utente uuid)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(concat_ws(' ', consenso, case when valore then 'sì' else 'no' end, origine,
                                       coalesce('v' || testo, '-')), ', ' order by id), '')
  from private.registro_consensi where profilo_id = utente
$$;
create function pg_temp.consensi(utente uuid)
returns text
language sql
security definer
as $$
  select concat_ws(' ', consenso_promozioni, consenso_abitudini) from public.profili where id = utente
$$;
grant execute on function pg_temp.storia(uuid), pg_temp.consensi(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- origine_registrazione_app_link_salone: la registrazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "consenso_promozioni": true, "testo_consenso": 2}') as anna \gset
select is(pg_temp.storia(:'anna'), 'promozioni sì registrazione v2', 'registrazione con la spunta: una riga, con la versione del testo');
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{}'::jsonb,
  'la versione del testo non resta nei metadati dell''account');
select is((select r.quando from private.registro_consensi r where r.profilo_id = :'anna'),
  (select consenso_promozioni_il from public.profili where id = :'anna'), 'la storia e il profilo hanno la stessa data');
update auth.users set raw_user_meta_data = '{"testo_consenso": 9, "lingua": "it"}' where id = :'anna';
select is((select raw_user_meta_data from auth.users where id = :'anna'), '{"lingua": "it"}'::jsonb,
  'e non torna se qualcuno la riscrive');
select is(pg_temp.storia(:'anna'), 'promozioni sì registrazione v2', 'riscrivere i metadati non tocca la storia');

select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "consenso_promozioni": false, "testo_consenso": "2"}') as bruno \gset
select is(pg_temp.storia(:'bruno'), 'promozioni no registrazione v2', 'registrazione senza spunta: la storia dice di no');

-- Google e Apple: una riga sola, senza versione (nessuna domanda ancora).
select tests.crea_utente('gina@example.com', '{"given_name": "Gina", "full_name": "Gina Neri"}') as gina \gset
select is(pg_temp.storia(:'gina'), 'promozioni no registrazione -', 'con Google o Apple: una riga sola');

-- Versioni malformate: la registrazione non si ferma mai.
select tests.crea_utente('strana' || n || '@example.com', jsonb_build_object('consenso_promozioni', true, 'testo_consenso', v)) as id
from (values (1, '"due"'::jsonb), (2, '-1'), (3, '0'), (4, '99999999999999'), (5, '1.5'), (6, 'null'), (7, '{"a": 1}'), (8, '" 2"'), (9, '32768')) x (n, v);
select is((select string_agg(distinct pg_temp.storia(p.id), ' / ') from public.profili p join auth.users u on u.id = p.id
           where u.email like 'strana%'), 'promozioni sì registrazione -', 'versione malformata: consenso salvato, versione non dichiarata');
select is((select count(*)::int from auth.users where email like 'strana%'), 9, 'e nessuna registrazione è fallita');

-- La versione di una registrazione non passa a quella dopo, nella stessa transazione.
select is(current_setting('galluccio.testo_consenso', true), '', 'la versione dichiarata non resta in giro');

-- L'identità "email": Auth ci copia i metadati della richiesta. Quelle di Google restano intere.
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values (:'anna', :'anna', '{"sub": "x", "email": "anna@example.com", "nome": "Anna", "cognome": "Rossi", "data_nascita": "1990-01-01", "consenso_promozioni": true, "testo_consenso": 2}', 'email', now(), now());
select is((select identity_data from auth.identities where user_id = :'anna'), '{"sub": "x", "email": "anna@example.com"}'::jsonb,
  'i dati della registrazione non restano nemmeno nell''identità');
update auth.identities set identity_data = identity_data || '{"email_verified": true, "data_nascita": "1990-01-01"}' where user_id = :'anna';
select is((select identity_data from auth.identities where user_id = :'anna'), '{"sub": "x", "email": "anna@example.com", "email_verified": true}'::jsonb,
  'e non tornano quando Auth la riscrive');
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values ('g-gina', :'gina', '{"sub": "g-gina", "given_name": "Gina", "nome": "dal fornitore"}', 'google', now(), now());
select is((select identity_data ->> 'nome' from auth.identities where user_id = :'gina'), 'dal fornitore', 'l''identità di Google non si tocca');
select is(pg_temp.storia(:'gina'), 'promozioni no registrazione -', 'e un account nuovo di Google ha ancora una riga sola');

-- Uno sconosciuto registra l'indirizzo di Ivo con la spunta; Ivo entra con Google.
select tests.crea_utente('ivo@example.com', '{"nome": "X", "consenso_promozioni": true, "testo_consenso": 1}') as ivo \gset
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values ('g-ivo', :'ivo', '{"sub": "g-ivo"}', 'google', now(), now());
select is(pg_temp.storia(:'ivo'), 'promozioni sì registrazione v1, promozioni no registrazione -',
  'consenso di un indirizzo mai confermato: spento quando il titolare entra con Google');
-- Chi ha confermato l'indirizzo e poi collega Google tiene la sua scelta. La conferma spegne il
-- consenso della registrazione (0090); lui lo riaccende.
select tests.crea_utente('rita@example.com') as rita \gset
update auth.users set email_confirmed_at = now() where id = :'rita';
select tests.come(:'rita');
select public.cambia_consenso('promozioni', true) \g /dev/null
select tests.come_amministratore();
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values ('g-rita', :'rita', '{"sub": "g-rita"}', 'google', now(), now());
select is(pg_temp.consensi(:'rita'), 't f', 'indirizzo confermato: collegare Google non cambia il consenso');

-- Il server: niente date ritoccate, niente consensi senza traccia.
update public.profili set consenso_promozioni_il = '2020-01-01', consenso_abitudini_il = '2020-01-01' where id = :'anna';
select is((select consenso_promozioni_il from public.profili where id = :'anna'),
  (select quando from private.registro_consensi where profilo_id = :'anna'), 'la data del consenso non si ritocca, nemmeno dal server');
select is((select consenso_abitudini_il from public.profili where id = :'anna'), null, 'né quella del secondo');
select tests.crea_utente('server@example.com') as server \gset
delete from public.profili where id = :'server';
insert into public.profili (id, consenso_promozioni, consenso_abitudini) values (:'server', true, true);
select is(pg_temp.storia(:'server'), 'promozioni sì registrazione -, abitudini sì registrazione -', 'un profilo inserito dal server lascia traccia di tutti e due');
select is((select count(*)::int from private.registro_consensi where profilo_id = :'server' and quando is null), 0, 'con la data');

-- ---------------------------------------------------------------------------------------------
-- L'app: cambia_consenso

select tests.come(:'bruno');
select is(public.cambia_consenso('promozioni', true, 3::smallint) - 'promozioni_il' - 'abitudini_il',
  '{"promozioni": true, "abitudini": false}'::jsonb, 'risponde i due consensi come sono salvati');
select tests.come_amministratore();
select is(pg_temp.storia(:'bruno'), 'promozioni no registrazione v2, promozioni sì app v3', 'versione_del_testo_registrata');

-- ogni_cambio_una_riga
select tests.come(:'bruno');
select lives_ok($$select public.cambia_consenso('abitudini', true, 3::smallint)$$, 'con il primo acceso si accende il secondo');
select lives_ok($$select public.cambia_consenso('abitudini', false, 4::smallint)$$, 'e si spegne da solo');
select tests.come_amministratore();
select is(pg_temp.storia(:'bruno'),
  'promozioni no registrazione v2, promozioni sì app v3, abitudini sì app v3, abitudini no app v4', 'ogni_cambio_una_riga');
select ok((select consenso_abitudini_il = (select max(quando) from private.registro_consensi where profilo_id = :'bruno')
           from public.profili where id = :'bruno'), 'la data del secondo consenso è quella dell''ultima riga');

-- stesso_valore_nessuna_riga
select tests.come(:'bruno');
select lives_ok($$select public.cambia_consenso('promozioni', true, 5::smallint)$$, 'ripetere la stessa scelta non è un errore');
update public.profili set nome = 'Bruno B.', consenso_promozioni = true where id = :'bruno';
select tests.come_amministratore();
select is((select count(*)::int from private.registro_consensi where profilo_id = :'bruno'), 4, 'stesso_valore_nessuna_riga');

-- spento_il_primo_si_spegne_il_secondo
select tests.come(:'bruno');
select lives_ok($$select public.cambia_consenso('abitudini', true, 4::smallint)$$, 'riacceso');
select is(public.cambia_consenso('promozioni', false, 4::smallint) - 'promozioni_il' - 'abitudini_il',
  '{"promozioni": false, "abitudini": false}'::jsonb, 'spento_il_primo_si_spegne_il_secondo');
select tests.come_amministratore();
select ok(pg_temp.storia(:'bruno') like '%, abitudini sì app v4, promozioni no app v4, abitudini no app v4',
  'e la storia ha una riga per ciascuno');

-- il_secondo_chiede_il_primo
select tests.come(:'bruno');
select throws_ok($$select public.cambia_consenso('abitudini', true, 4::smallint)$$, 'P0001',
  'Prima serve il consenso a offerte e sorprese', 'il_secondo_chiede_il_primo');
select tests.come_amministratore();
select throws_ok(format('update public.profili set consenso_abitudini = true where id = %L', :'bruno'), '42501', null,
  'neanche chi amministra accende il secondo consenso');
select throws_ok(format('alter table public.profili disable trigger profilo_prima_di_aggiornare; update public.profili set consenso_abitudini = true where id = %L', :'bruno'),
  '23514', null, 'il vincolo della tabella tiene anche senza il trigger');
select is(pg_temp.consensi(:'bruno'), 'f f', 'niente è cambiato');

-- Aggiornamento diretto: le app di oggi continuano a funzionare, senza versione.
select tests.come(:'bruno');
update public.profili set consenso_promozioni = true where id = :'bruno';
select tests.come_amministratore();
select ok(pg_temp.storia(:'bruno') like '%, promozioni sì app -', 'aggiornamento diretto: versione non dichiarata');
select tests.come(:'bruno');
select throws_ok(format('update public.profili set consenso_abitudini = true where id = %L', :'bruno'), '42501', null,
  'il secondo consenso non si scrive direttamente');
select throws_ok(format('update public.profili set consenso_abitudini_il = now() where id = %L', :'bruno'), '42501', null,
  'né la sua data');
select throws_ok(format('update public.profili set consenso_promozioni_il = now() where id = %L', :'bruno'), '42501', null,
  'né quella del primo');

-- Richieste sbagliate.
select throws_ok($$select public.cambia_consenso('tutto', true, 1::smallint)$$, 'P0001', null, 'consenso che non esiste');
select throws_ok($$select public.cambia_consenso(null, true, 1::smallint)$$, 'P0001', null, 'consenso mancante');
select throws_ok($$select public.cambia_consenso('Promozioni', true, 1::smallint)$$, 'P0001', null, 'maiuscole: non si indovina');
select throws_ok($$select public.cambia_consenso('promozioni', null, 1::smallint)$$, 'P0001', null, 'valore mancante');
select throws_ok($$select public.cambia_consenso('promozioni', true, 0::smallint)$$, 'P0001', null, 'versione zero');
select throws_ok($$select public.cambia_consenso('promozioni', true, (-3)::smallint)$$, 'P0001', null, 'versione negativa');
select lives_ok($$select public.cambia_consenso('promozioni', false)$$, 'versione assente: la revoca passa lo stesso');
select tests.come_amministratore();
select ok(pg_temp.storia(:'bruno') like '%, promozioni no app -', 'e resta scritta come non dichiarata');

select tests.come_anonimo();
select throws_ok($$select public.cambia_consenso('promozioni', true, 1::smallint)$$, '42501', null, 'il visitatore non ha consensi');
select tests.come_amministratore();
select tests.come(gen_random_uuid());
select throws_ok($$select public.cambia_consenso('promozioni', true, 1::smallint)$$, '42501', 'Account non trovato',
  'un account appena eliminato non scrive niente');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- il_salone_toglie_ma_non_accende

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.crea_utente('carla@example.com', '{"nome": "Carla", "consenso_promozioni": true, "testo_consenso": 1}') as carla \gset
select tests.come(:'carla');
select lives_ok($$select public.cambia_consenso('abitudini', true, 1::smallint)$$, 'Carla ha tutti e due i consensi');
select tests.come(:'luigi');
update public.profili set consenso_promozioni = false where id = :'carla';
select tests.come_amministratore();
select is(pg_temp.consensi(:'carla'), 'f f', 'il salone toglie il primo, e con lui il secondo');
select ok(pg_temp.storia(:'carla') like '%, promozioni no salone -, abitudini no salone -', 'origine salone');
select tests.come(:'luigi');
select throws_ok(format('update public.profili set consenso_promozioni = true where id = %L', :'carla'), '42501', null,
  'il salone non riaccende');
select throws_ok(format('update public.profili set consenso_abitudini = true where id = %L', :'carla'), '42501', null,
  'né accende il secondo');
select tests.come_amministratore();
select is(pg_temp.consensi(:'carla'), 'f f', 'e niente è cambiato');

-- ---------------------------------------------------------------------------------------------
-- Disiscrizione dal collegamento delle email

select tests.crea_utente('dora@example.com', '{"nome": "Dora", "consenso_promozioni": true, "testo_consenso": 1}') as dora \gset
select tests.come(:'dora');
select lives_ok($$select public.cambia_consenso('abitudini', true, 1::smallint)$$, 'Dora ha tutti e due i consensi');
select tests.come_amministratore();
insert into private.disiscrizioni (cliente_id) values (:'dora') returning gettone as g_dora \gset
insert into private.disiscrizioni (cliente_id) values (:'anna') returning gettone as g_anna \gset

-- gettone_falso_stessa_risposta
select tests.come_anonimo();
select is(public.disiscrivi(gen_random_uuid()), '{"fatto": true}'::jsonb, 'gettone_falso_stessa_risposta');
select is(public.disiscrivi(null), '{"fatto": true}'::jsonb, 'anche senza gettone');
select is(public.disiscrivi(:'dora'), '{"fatto": true}'::jsonb, 'l''id dell''account non è un gettone');
select is(pg_temp.consensi(:'dora'), 't t', 'e nessuno di questi toglie niente');
select is(public.disiscrivi(:'g_dora'), '{"fatto": true}'::jsonb, 'il gettone giusto risponde uguale');
select is(pg_temp.consensi(:'dora'), 'f f', 'e spegne tutti e due i consensi');
select ok(pg_temp.storia(:'dora') like '%, promozioni no link_email -, abitudini no link_email -', 'origine link_email');
select is(public.disiscrivi(:'g_dora'), '{"fatto": true}'::jsonb, 'usato due volte: stessa risposta');
select tests.come_amministratore();
select is((select count(*)::int from private.registro_consensi where profilo_id = :'dora'), 4, 'e nessuna riga in più');

-- Dopo la disiscrizione la persona può tornare, e il collegamento di prima vale ancora.
select tests.come(:'dora');
select lives_ok($$select public.cambia_consenso('promozioni', true, 2::smallint)$$, 'Dora ci ripensa');
select tests.come_amministratore();
select ok(pg_temp.storia(:'dora') like '%, promozioni sì app v2', 'l''origine del collegamento non resta attaccata alle scelte dopo');

-- disiscrizione_con_l_accesso_aperto
select tests.come(:'dora');
select is(public.disiscrivi(:'g_dora'), '{"fatto": true}'::jsonb, 'con il proprio accesso aperto sul sito');
select tests.come_amministratore();
select is(pg_temp.consensi(:'dora'), 'f f', 'disiscrizione_con_l_accesso_aperto');
select ok(pg_temp.storia(:'dora') like '%, promozioni no link_email -', 'l''origine resta il collegamento, non l''app');

-- disiscrizione_con_l_accesso_di_un_altro
select tests.come(:'carla');
select lives_ok($$select public.cambia_consenso('promozioni', true, 1::smallint)$$, 'Carla riaccende');
select is(public.disiscrivi(:'g_anna'), '{"fatto": true}'::jsonb, 'con l''accesso di un altro');
select tests.come_amministratore();
select is(pg_temp.consensi(:'anna') || ' / ' || pg_temp.consensi(:'carla'), 'f f / t f',
  'disiscrizione_con_l_accesso_di_un_altro: smette chi ha ricevuto l''email, non chi è collegato');

-- ---------------------------------------------------------------------------------------------
-- un_cliente_non_legge_il_registro, e la storia nello scarico dei dati

select tests.come(:'dora');
select throws_ok('select * from private.registro_consensi', '42501', null, 'un_cliente_non_legge_il_registro');
select throws_ok('select * from private.disiscrizioni', '42501', null, 'né i gettoni');
select results_eq(
  $$select c ->> 'consenso', (c ->> 'valore')::boolean, c ->> 'origine', c ->> 'testo'
    from jsonb_array_elements(public.esporta_miei_dati() -> 'consensi') with ordinality x (c, n) order by n limit 3$$,
  $$values ('promozioni', true, 'registrazione', '1'), ('abitudini', true, 'app', '1'), ('promozioni', false, 'link_email', null)$$,
  'lo scarico ha la storia, in ordine');
select ok((public.esporta_miei_dati() -> 'profilo') @> '{"consenso_abitudini": false}'
  and public.esporta_miei_dati() #>> '{profilo,consenso_abitudini_il}' is not null, 'e il consenso nuovo con la sua data');
select ok(position(:'g_dora' in public.esporta_miei_dati()::text) = 0, 'mai il gettone');
select tests.come(:'luigi');
select throws_ok('select * from private.registro_consensi', '42501', null, 'nemmeno il proprietario legge il registro');
select tests.come_amministratore();

-- Account eliminato: spariscono storia e gettone, e il collegamento risponde come sempre.
select tests.come(:'dora');
select lives_ok('select public.elimina_account()', 'Dora elimina l''account');
select tests.come_anonimo();
select is(public.disiscrivi(:'g_dora'), '{"fatto": true}'::jsonb, 'il collegamento di un account eliminato risponde uguale');
select tests.come_amministratore();
select is((select count(*)::int from private.registro_consensi where profilo_id = :'dora')
  + (select count(*)::int from private.disiscrizioni where cliente_id = :'dora'), 0, 'storia e gettone eliminati con l''account');

select * from finish();
rollback;
