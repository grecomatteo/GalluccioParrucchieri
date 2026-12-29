-- Migrazione 0014: esporta_miei_dati(). Ogni account riceve tutti i propri dati personali e solo
-- quelli; errori per chi non ha un account; formato stabile.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(36);

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi", "data_nascita": "1990-05-04"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('nuova@example.com') as nuova \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');

insert into public.barbieri (nome, specialita) values ('Marco', 'Sfumature') returning id as marco \gset
insert into public.barbieri (nome, attivo) values ('Ex barbiere', false) returning id as ex \gset
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, attivo) values ('Vecchio servizio', 30, 1000, false) returning id as vecchio \gset

-- Anna: un appuntamento passato con barbiere e servizio poi disattivati, uno futuro con nome e
-- telefono scritti dal salone (anche con caratteri strani), uno annullato. Creati dal salone
-- (creato_da = Luigi).
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, creato_da)
values
  (:'anna', :'ex', :'vecchio', tstzrange('2026-07-01 10:00+02', '2026-07-01 10:30+02'), 1000, 'svolto', :'luigi'),
  (:'anna', :'marco', :'taglio', tstzrange('2027-01-15 10:00+01', '2027-01-15 10:30+01'), 1800, 'prenotato', :'luigi');
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, creato_da)
values (:'anna', :'marco', :'taglio', tstzrange('2027-02-01 11:00+01', '2027-02-01 11:30+01'), 1800, :'luigi')
returning id as annullato \gset
update public.appuntamenti set stato = 'annullato' where id = :'annullato';
-- Bruno e un cliente senza app: mai nei dati di Anna.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi)
values (:'bruno', :'marco', :'taglio', tstzrange('2027-01-16 10:00+01', '2027-01-16 10:30+01'), 1800);
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, prezzo_centesimi)
values (tests.crea_senza_app('Cliente al banco', 'Forbice', '+393330000000'), :'marco', :'taglio', tstzrange('2027-01-17 10:00+01', '2027-01-17 10:30+01'), 1800);

-- Modi di accesso, sessioni e registro degli accessi di Anna (e uno di Bruno).
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
values (:'anna', :'anna', jsonb_build_object('sub', :'anna', 'email', 'anna@example.com'), 'email', now(), now(), now()),
       ('google-123', :'anna', '{"sub": "google-123", "email": "anna.rossi@gmail.com", "name": "Anna Rossi"}', 'google', now(), now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at, user_agent, ip)
values (gen_random_uuid(), :'anna', now(), now(), 'Galluccio/1.0 iPhone', '203.0.113.7'),
       (gen_random_uuid(), :'bruno', now(), now(), 'Bruno Android', '198.51.100.9');
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), jsonb_build_object('actor_id', :'anna', 'action', 'login'), now(), '203.0.113.7'),
       ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), jsonb_build_object('actor_id', :'bruno', 'action', 'login'), now(), '198.51.100.9');

-- ---------------------------------------------------------------------------------------------
-- Chi non ha un account

select tests.come_anonimo();
select throws_ok('select public.esporta_miei_dati()', '42501', null, 'il visitatore non può chiamare la funzione');
select tests.come_amministratore();

select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select set_config('role', 'authenticated', true);
select throws_ok('select public.esporta_miei_dati()', '42501', 'Accesso richiesto',
  'un token senza utente riceve un errore');
select tests.come_amministratore();

select tests.come(gen_random_uuid());
select throws_ok('select public.esporta_miei_dati()', '42501', 'Account non trovato',
  'un token di un account che non esiste (o appena eliminato) riceve un errore');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Account appena creato: JSON valido, elenchi vuoti, formato stabile

select tests.come(:'nuova');
create temp table scarico_nuova as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select is((select array_agg(k order by k) from scarico_nuova, jsonb_object_keys(j) k),
  array['accesso_apple', 'account', 'appuntamenti', 'appuntamenti_fissi', 'avvisi_ricevuti', 'avvisi_telegram', 'avviso_inattivita', 'calendari_collegati', 'carta', 'consensi', 'dispositivi', 'fuso_orario', 'generato_il', 'messaggi',
        'modi_di_accesso', 'modifiche_ai_miei_appuntamenti', 'permessi_segnati', 'profilo', 'registro_accessi', 'registro_accessi_staff', 'registro_carte', 'registro_modifiche', 'ruoli_nel_salone', 'scheda_barbiere', 'secondo_fattore', 'sessioni_aperte',
        'ultimi_auguri_il', 'versione'],
  'le sezioni del file sono sempre queste (formato versione 3, migrazioni 0022, 0023, 0029, 0030, 0032, 0036, 0037, 0049, 0053, 0080, 0082, 0083, 0088, 0102, 0103 e 0106)');
select is((select j -> 'versione' from scarico_nuova), '3'::jsonb, 'il formato ha la versione 3 (0030)');
select is((select j #>> '{account,email}' from scarico_nuova), 'nuova@example.com', 'l''email è nel file');
select is((select jsonb_array_length(j -> 'appuntamenti') + jsonb_array_length(j -> 'modi_di_accesso')
  + jsonb_array_length(j -> 'sessioni_aperte') + jsonb_array_length(j -> 'registro_accessi')
  + jsonb_array_length(j -> 'ruoli_nel_salone') + jsonb_array_length(j -> 'registro_modifiche')
  + jsonb_array_length(j -> 'registro_accessi_staff') + jsonb_array_length(j -> 'registro_carte') from scarico_nuova), 0,
  'un account appena creato ha gli elenchi vuoti (mai null)');
select ok((select j -> 'profilo' ->> 'nome' = '' and j -> 'scheda_barbiere' = 'null'::jsonb from scarico_nuova),
  'profilo presente anche se vuoto, nessuna scheda da barbiere');
select is((select j ->> 'fuso_orario' from scarico_nuova), 'Europe/Rome', 'il file dichiara il fuso delle date');

-- ---------------------------------------------------------------------------------------------
-- Cliente: tutti i suoi dati, nessun dato di altri

select tests.come(:'anna');
create temp table scarico_anna as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select is((select current_setting('TimeZone')), 'UTC', 'il fuso orario della sessione non cambia dopo la chiamata');

select is((select jsonb_array_length(j -> 'appuntamenti') from scarico_anna), 3,
  'il cliente riceve i suoi 3 appuntamenti, annullati compresi');
select results_eq(
  $$select a ->> 'servizio', a ->> 'barbiere', a ->> 'stato' from scarico_anna, jsonb_array_elements(j -> 'appuntamenti') a$$,
  $$values ('Vecchio servizio', 'Ex barbiere', 'svolto'), ('Taglio', 'Marco', 'prenotato'), ('Taglio', 'Marco', 'annullato')$$,
  'appuntamenti in ordine di data, con barbiere e servizio anche se disattivati');
select results_eq(
  $$select j #>> '{appuntamenti,1,nome_scritto_dal_salone}', j #>> '{appuntamenti,1,telefono_scritto_dal_salone}' from scarico_anna$$,
  $$values (null::text, null::text)$$,
  'nome e telefono scritti dal salone: chiavi rimaste nel file, vuote dalla 0031 (la scheda senza app non è del cliente)');
select ok((select not (j -> 'appuntamenti' -> 0 ? 'note') from scarico_anna),
  'nessuna nota negli appuntamenti (il salone non le tiene)');
select is((select j #>> '{appuntamenti,1,inizio}' from scarico_anna), '2027-01-15T10:00:00+01:00',
  'le date sono nel fuso del salone, con lo scostamento (ora solare)');
select is((select j #>> '{appuntamenti,0,inizio}' from scarico_anna), '2026-07-01T10:00:00+02:00',
  'le date sono nel fuso del salone, con lo scostamento (ora legale)');
select results_eq(
  $$select j #>> '{appuntamenti,2,annullato_il}' is not null, (j #>> '{appuntamenti,1,prezzo_centesimi}')::int from scarico_anna$$,
  $$values (true, 1800)$$,
  'data di annullamento e prezzo ci sono');
select ok((select j::text !~ 'creato_da' from scarico_anna), 'creato_da (chi ha inserito l''appuntamento) non c''è');
select ok((select j::text !~ (:'luigi')::text from scarico_anna), 'nessun identificativo del proprietario che ha creato gli appuntamenti');
select ok((select j::text !~ 'Bruno|Cliente al banco|198\.51\.100\.9' from scarico_anna),
  'nessun dato di Bruno né del cliente senza app');
select results_eq(
  $$select j #>> '{profilo,nome}', j #>> '{profilo,cognome}', j #>> '{profilo,data_nascita}', j #>> '{account,email}' from scarico_anna$$,
  $$values ('Anna', 'Rossi', '1990-05-04', 'anna@example.com')$$,
  'profilo ed email del cliente');
select is((select j #>> '{account,dati_di_registrazione,cognome}' from scarico_anna), null,
  'i dati mandati alla registrazione stanno solo nel profilo, non più nell''account (0024, T1-18)');
select results_eq(
  $$select m ->> 'modo', m ->> 'email' from scarico_anna, jsonb_array_elements(j -> 'modi_di_accesso') m order by 1$$,
  $$values ('email', 'anna@example.com'), ('google', 'anna.rossi@gmail.com')$$,
  'i modi di accesso collegati, con l''email di ognuno');
select is((select j #>> '{modi_di_accesso,1,dati_del_fornitore,name}' from scarico_anna), 'Anna Rossi',
  'i dati ricevuti da Google ci sono');
select results_eq(
  $$select s ->> 'dispositivo', s ->> 'indirizzo_ip' from scarico_anna, jsonb_array_elements(j -> 'sessioni_aperte') s$$,
  $$values ('Galluccio/1.0 iPhone', '203.0.113.7')$$,
  'solo le sessioni del cliente, con dispositivo e indirizzo IP');
select results_eq(
  $$select r ->> 'azione', r ->> 'indirizzo_ip' from scarico_anna, jsonb_array_elements(j -> 'registro_accessi') r$$,
  $$values ('login', '203.0.113.7')$$,
  'solo il registro degli accessi del cliente');
select ok((select j::text !~ 'encrypted_password|token|refresh' from scarico_anna),
  'nessuna password cifrata né token nel file');

-- Il consenso con la sua data.
select tests.come(:'anna');
update public.profili set consenso_promozioni = true where id = :'anna';
select ok((select (public.esporta_miei_dati() #>> '{profilo,consenso_promozioni}')::boolean
  and public.esporta_miei_dati() #>> '{profilo,consenso_promozioni_il}' is not null),
  'il consenso ad auguri e sconti e la sua data ci sono');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Barbiere e proprietario: i propri dati, mai quelli dei clienti

select tests.come(:'marco_utente');
create temp table scarico_marco as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select results_eq(
  $$select j #>> '{scheda_barbiere,nome}', j #>> '{scheda_barbiere,specialita}', j -> 'ruoli_nel_salone' from scarico_marco$$,
  $$values ('Marco', 'Sfumature', '["barbiere"]'::jsonb)$$,
  'il barbiere riceve la sua scheda e il suo ruolo');
select is((select jsonb_array_length(j -> 'appuntamenti') from scarico_marco), 0,
  'il barbiere non riceve gli appuntamenti dei suoi clienti');
select ok((select j::text !~ 'Anna|Bruno|Cliente al banco|forbice' from scarico_marco),
  'nessun dato dei clienti nel file del barbiere');

select tests.come(:'luigi');
create temp table scarico_luigi as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select is((select j -> 'ruoli_nel_salone' from scarico_luigi), '["proprietario"]'::jsonb,
  'il proprietario riceve il suo ruolo');
select is((select jsonb_array_length(j -> 'appuntamenti') from scarico_luigi), 0,
  'il proprietario non riceve gli appuntamenti che ha creato per altri');
select ok((select j::text !~ 'Anna|Bruno|Cliente al banco|forbice' from scarico_luigi),
  'nessun dato dei clienti nel file del proprietario');

-- Una persona che è cliente e barbiere insieme riceve entrambe le parti.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi)
values (:'marco_utente', :'ex', :'taglio', tstzrange('2027-03-01 10:00+01', '2027-03-01 10:30+01'), 1800);
select tests.come(:'marco_utente');
select is((select jsonb_array_length(public.esporta_miei_dati() -> 'appuntamenti')), 1,
  'il barbiere che si è fatto tagliare i capelli riceve il suo appuntamento da cliente');
select tests.come_amministratore();

-- Un appuntamento rimasto senza account (cliente eliminato) non finisce a nessuno.
update public.appuntamenti set cliente_id = null where cliente_id = :'bruno';
select tests.come(:'bruno');
select is((select jsonb_array_length(public.esporta_miei_dati() -> 'appuntamenti')), 0,
  'gli appuntamenti staccati dall''account non compaiono più');
select tests.come_amministratore();

select * from finish();
rollback;
