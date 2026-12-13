-- Correzioni della revisione critica (migrazione 0010): sovrapposizioni dello stesso cliente,
-- inizio al minuto esatto, token senza utente, revoca del consenso.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(11);

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "consenso_promozioni": true}') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.barbieri (nome) values ('Paolo') returning id as paolo \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.barbieri_servizi values (:'marco', :'taglio'), (:'paolo', :'barba'), (:'paolo', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'paolo']::uuid[]) b, generate_series(1, 7) g;

select ((current_date + 2)::timestamp + time '10:00') at time zone 'Europe/Rome' as alle_10,
       ((current_date + 2)::timestamp + time '10:15') at time zone 'Europe/Rome' as alle_1015,
       ((current_date + 2)::timestamp + time '12:00') at time zone 'Europe/Rome' as alle_12
\gset

-- R-02 · Lo stesso cliente non sta su due poltrone.
select tests.come(:'anna');
select lives_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'marco', :'taglio', :'alle_10'),
  'il cliente prenota con un barbiere');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'paolo', :'barba', :'alle_1015'),
  '23P01', null, 'lo stesso cliente non prenota un altro barbiere in un orario che si sovrappone');
select lives_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null, '[)'))$$,
    :'paolo', :'barba', :'alle_12'),
  'lo stesso cliente prenota un altro barbiere in un orario libero');
select tests.come_amministratore();

select tests.come(:'luigi');
select lives_ok(
  format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo) values (tests.crea_senza_app('Senza app'), %L, %L, tstzrange(%L, null, '[)'))$$,
    :'paolo', :'taglio', :'alle_10'),
  'gli appuntamenti senza account non si bloccano tra loro per cliente');
select tests.come_amministratore();

-- R-03 · L'inizio cade sul minuto esatto.
select tests.come(:'bruno');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L::timestamptz + interval '2 hours 0.4 seconds', null, '[)'))$$,
    :'marco', :'taglio', :'alle_10'),
  'P0001', 'Orario non previsto', 'un inizio con frazioni di secondo è rifiutato');
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L::timestamptz + interval '2 hours 30 seconds', null, '[)'))$$,
    :'marco', :'taglio', :'alle_10'),
  'P0001', 'Orario non previsto', 'un inizio con i secondi è rifiutato');
select tests.come_amministratore();

-- R-04 · Un token "authenticated" senza utente non passa per il salone.
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select set_config('role', 'authenticated', true);
select throws_ok(
  format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L::timestamptz + interval '5 hours', null, '[)'))$$,
    :'marco', :'taglio', :'alle_10'),
  '42501', null, 'un token senza utente non inserisce appuntamenti');
select tests.come_amministratore();

-- R-05 · Il consenso lo dà solo il cliente; la revoca la registra anche il salone.
select tests.come(:'luigi');
update public.profili set consenso_promozioni = false where id = :'anna';
select tests.come_amministratore();
select results_eq(format('select consenso_promozioni, consenso_promozioni_il is not null from public.profili where id = %L', :'anna'),
  $$values (false, true)$$, 'il proprietario registra la revoca del consenso, con la data');

select tests.come(:'luigi');
select throws_ok(format('update public.profili set consenso_promozioni = true where id = %L', :'anna'),
  '42501', 'Il consenso alle promozioni lo dà solo il cliente', 'il proprietario non dà il consenso al posto del cliente');
select tests.come_amministratore();

select throws_ok(format('update public.profili set consenso_promozioni = true where id = %L', :'bruno'),
  '42501', 'Il consenso alle promozioni lo dà solo il cliente', 'neanche il server dà il consenso al posto del cliente');

select tests.come(:'anna');
select lives_ok(format('update public.profili set consenso_promozioni = true where id = %L', :'anna'),
  'il cliente ridà il proprio consenso');
select tests.come_amministratore();

select * from finish();
rollback;
