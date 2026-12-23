-- Revisione finale della tappa 3 (migrazione 0050): l'eliminazione dell'account blocca anche le
-- righe create dallo staff (appuntamenti, schede, serie) e la cascata le svuota come prima;
-- "era venuto" dentro una chiusura passa solo per un appuntamento già iniziato; una scheda non ha
-- due appuntamenti sovrapposti (con i casi di confine); i canali dei messaggi delle serie; RLS
-- sulle festività e indici sulle chiavi esterne delle serie. La corsa vera (eliminazione dello
-- staff contro chiudi_e_annulla) è in npm run db:stress (scripts/stress-revisione.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(38);

create function pg_temp.errore(comando text)
returns jsonb
language plpgsql
as $$
declare
  codice text;
  vincolo text;
  suggerimento text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, vincolo = constraint_name, suggerimento = pg_exception_hint;
  return jsonb_build_object('codice', codice, 'vincolo', vincolo, 'hint', suggerimento);
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('sara@example.com', '{"nome": "Sara", "cognome": "Neri"}') as sara \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.barbieri (nome, ordine) values ('Ezio', 3) returning id as ezio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, :'taglio' from unnest(array[:'marco', :'gino']::uuid[]) b;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'sara', 'barbiere');
select tests.collega_barbiere(:'gino', :'sara');
select tests.crea_senza_app('Franco', 'Pace', '+393331112233') as franco \gset
select tests.crea_senza_app('Gina', 'Lodi', '+393334445566') as gina \gset

select date_trunc('minute', now()) + interval '3 days' as tra3 \gset

-- ---------------------------------------------------------------------------------------------
-- 1. Le righe create dallo staff si bloccano prima della cascata

-- Sara (la barbiera Gino) ha creato una scheda, una serie e due appuntamenti (uno di Anna, uno di
-- Franco). Un appuntamento di Anna l'ha scritto il proprietario: non va toccato.
insert into public.clienti_senza_app (nome, telefono) values ('Ugo', '+393337778899') returning id as ugo \gset
update public.clienti_senza_app set creato_da = :'sara' where id = :'ugo';
insert into public.serie_appuntamenti (cliente_senza_app_id, servizio_id, barbiere_id, giorno_settimana, ora, ogni_settimane, dal, fino_al, creata_da)
values (:'franco', :'taglio', :'marco', 1, '10:00', 1, current_date + 7, current_date + 60, :'sara')
returning id as serie \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio', tstzrange(:'tra3'::timestamptz, null)) returning id as di_sara_1 \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'franco', :'gino', :'taglio', tstzrange(:'tra3'::timestamptz, null)) returning id as di_sara_2 \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'gino', :'taglio', tstzrange(:'tra3'::timestamptz + interval '1 day', null)) returning id as di_luigi \gset
update public.appuntamenti set creato_da = :'sara' where id in (:'di_sara_1', :'di_sara_2');
update public.appuntamenti set creato_da = :'luigi' where id = :'di_luigi';

select is((select count(*)::int from public.appuntamenti where creato_da = :'sara'), 2,
  'preparazione: due appuntamenti scritti da Sara');

-- Un lock di riga cambia xmax (vedi il test della 0046): solo le righe di Sara cambiano.
create temp table prima as
  select 'a' as t, id, xmax::text as x from public.appuntamenti
  union all select 'k', id, xmax::text from public.clienti_senza_app
  union all select 's', id, xmax::text from public.serie_appuntamenti;

select lives_ok(format('select private.blocca_appuntamenti_cliente(%L)', :'sara'),
  'le righe create da Sara si bloccano');
select is((select count(*)::int from public.appuntamenti a join prima p on p.t = 'a' and p.id = a.id
           where a.xmax::text <> p.x), 2, 'bloccati i due appuntamenti scritti da Sara, non quello del proprietario');
select is((select count(*)::int from public.clienti_senza_app k join prima p on p.t = 'k' and p.id = k.id
           where k.xmax::text <> p.x), 1, 'bloccata la scheda creata da Sara, non le altre');
select is((select count(*)::int from public.serie_appuntamenti s join prima p on p.t = 's' and p.id = s.id
           where s.xmax::text <> p.x), 1, 'bloccata la serie creata da Sara');

-- L'eliminazione dell'account di Sara: tutto resta, senza di lei.
select lives_ok(format('select private.cancella_account(%L)', :'sara'), 'Sara elimina l''account');
select is((select count(*)::int from public.appuntamenti where creato_da is null and id in (:'di_sara_1', :'di_sara_2')), 2,
  'gli appuntamenti che aveva scritto restano, senza creato_da');
select is((select stato::text from public.appuntamenti where id = :'di_sara_1'), 'prenotato',
  'l''appuntamento di Anna scritto da Sara resta prenotato');
select is((select creato_da from public.appuntamenti where id = :'di_luigi'), :'luigi'::uuid,
  'quello del proprietario non cambia');
select ok((select creato_da is null from public.clienti_senza_app where id = :'ugo'), 'la scheda resta, senza creato_da');
select ok((select creata_da is null from public.serie_appuntamenti where id = :'serie'), 'la serie resta, senza creata_da');

-- ---------------------------------------------------------------------------------------------
-- 2. "Era venuto" dentro una chiusura

-- Due "non venuto" di Gina con Marco: uno segnato in anticipo (tra 45 minuti), uno già iniziato.
select date_trunc('minute', now()) as adesso \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'gina', :'marco', :'taglio', tstzrange(:'adesso'::timestamptz + interval '45 minutes', null)) returning id as in_anticipo \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'gina', :'marco', :'taglio', tstzrange(:'adesso'::timestamptz - interval '40 minutes', null)) returning id as iniziato \gset
update public.appuntamenti set stato = 'mancato' where id in (:'in_anticipo', :'iniziato');
-- Poi Marco va via: chiusura da due ore fa a tre ore da ora (un "non venuto" non si annulla).
insert into public.chiusure (barbiere_id, periodo)
values (:'marco', tstzrange(:'adesso'::timestamptz - interval '2 hours', :'adesso'::timestamptz + interval '3 hours'));

select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salone_segna_mancato(%L, false)', :'in_anticipo')) ->> 'hint', 'chiuso',
  '"era venuto" su un appuntamento futuro dentro la chiusura: rifiutato, Marco è assente');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'in_anticipo'), 'mancato',
  'e resta "non venuto"');
select tests.come(:'luigi');
select lives_ok(format('select public.salone_segna_mancato(%L, false)', :'iniziato'),
  '"era venuto" su un appuntamento già iniziato dentro la chiusura: corregge il passato, passa');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'iniziato'), 'prenotato', 'torna prenotato');
-- Al confine: l'inizio è proprio adesso.
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'franco', :'marco', :'taglio', tstzrange(now(), null)) returning id as adesso_preciso \gset
update public.appuntamenti set stato = 'mancato' where id = :'adesso_preciso';
select tests.come(:'luigi');
select lives_ok(format('select public.salone_segna_mancato(%L, false)', :'adesso_preciso'),
  'iniziato in questo istante: conta come già iniziato');
-- Senza chiusura, "era venuto" in anticipo funziona come prima.
select lives_ok(format('select public.salone_segna_mancato(%L, true)', :'adesso_preciso'),
  'di nuovo "non venuto"');
select tests.come_amministratore();
delete from public.chiusure;
select tests.come(:'luigi');
select lives_ok(format('select public.salone_segna_mancato(%L, false)', :'in_anticipo'),
  'senza chiusura, "era venuto" in anticipo passa');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- 3. Una scheda non ha due appuntamenti sovrapposti

select has_index('public', 'appuntamenti', 'niente_sovrapposizioni_scheda', 'il vincolo c''è');
select tests.crea_senza_app('Pino', null, '+393330000001') as pino \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'pino', :'marco', :'taglio', tstzrange(:'tra3'::timestamptz + interval '2 days', null)) returning id as di_pino \gset

select is(pg_temp.errore(format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L::timestamptz + interval '2 days 15 minutes', null))$$,
  :'pino', :'gino', :'taglio', :'tra3')),
  '{"codice": "23P01", "vincolo": "niente_sovrapposizioni_scheda", "hint": ""}'::jsonb,
  'la stessa scheda con un altro barbiere a un''ora sovrapposta: 23P01 con il nome del vincolo');
select lives_ok(format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L::timestamptz + interval '2 days 30 minutes', null))$$,
  :'pino', :'gino', :'taglio', :'tra3'),
  'subito dopo (fine esclusa): passa');
select lives_ok(format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L::timestamptz + interval '2 days', null))$$,
  :'gina', :'gino', :'taglio', :'tra3'),
  'un''altra scheda alla stessa ora con un altro barbiere: passa');
update public.appuntamenti set stato = 'annullato' where id = :'di_pino';
select lives_ok(format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L::timestamptz + interval '2 days', null))$$,
  :'pino', :'ezio', :'taglio', :'tra3'),
  'un annullato non conta: alla sua ora ne entra uno nuovo (con Ezio)');
select is(pg_temp.errore(format($$update public.appuntamenti set stato = 'prenotato' where id = %L$$, :'di_pino')) ->> 'vincolo',
  'niente_sovrapposizioni_scheda', 'e l''annullato non si riattiva sopra');
-- Senza scheda e senza account (cliente_senza_app_id vuoto): nessun vincolo della scheda.
select lives_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
  values (%L, %L, tstzrange(%L::timestamptz + interval '5 days', null)),
         (%L, %L, tstzrange(%L::timestamptz + interval '5 days', null))$$,
  :'marco', :'taglio', :'tra3', :'gino', :'taglio', :'tra3'),
  'due appuntamenti senza cliente né scheda alla stessa ora: passano');

-- ---------------------------------------------------------------------------------------------
-- 4. I canali dei messaggi delle serie

select tests.crea_utente('bea@example.com', '{"nome": "Bea"}') as bea \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'bea', :'gino', :'taglio', tstzrange(:'tra3'::timestamptz + interval '6 days', null)) returning id as di_bea \gset
delete from private.coda_notifiche;
select private.avvisa_serie('serie_creata', :'di_bea');
select private.avvisa_serie('serie_cambiata', :'di_bea');
select private.avvisa_serie('serie_fermata', :'di_bea');
select is((select canale::text from private.coda_notifiche where tipo = 'serie_creata'), 'push_o_email',
  'serie creata: come una conferma, email solo a chi non ha telefoni');
select is((select canale::text from private.coda_notifiche where tipo = 'serie_cambiata'), 'push_e_email',
  'serie cambiata: avviso del salone, notifica ed email (T2-11)');
select is((select canale::text from private.coda_notifiche where tipo = 'serie_fermata'), 'push_e_email',
  'serie fermata: avviso del salone, notifica ed email (T2-11)');

-- ---------------------------------------------------------------------------------------------
-- 5. Minori

select ok((select relrowsecurity from pg_class where oid = 'private.festivita_nazionali'::regclass),
  'le festività hanno la RLS accesa');
select ok(not has_table_privilege('authenticated', 'private.festivita_nazionali', 'select'),
  'un utente dell''app non legge le festività dalla tabella');
select isnt((select count(*)::int from private.festivita_nazionali), 0,
  'le festività restano (le leggono le funzioni del proprietario)');
select has_index('public', 'serie_appuntamenti', 'serie_appuntamenti_creata_da_idx', 'indice su creata_da');
select has_index('public', 'serie_appuntamenti', 'serie_appuntamenti_servizio_idx', 'indice su servizio_id');
select has_index('public', 'serie_appuntamenti', 'serie_appuntamenti_barbiere_idx', 'indice su barbiere_id');

-- L'id di un barbiere nuovo lo sceglie l'app: un secondo invio non crea un doppione.
select tests.come(:'luigi');
select lives_ok($$insert into public.barbieri (id, nome) values ('00000000-0000-4000-8000-000000000050', 'Nuovo')$$,
  'il proprietario inserisce un barbiere con l''id scelto dall''app');
select is(pg_temp.errore($$insert into public.barbieri (id, nome) values ('00000000-0000-4000-8000-000000000050', 'Nuovo')$$) ->> 'codice',
  '23505', 'lo stesso invio una seconda volta: 23505, nessun doppione');
select tests.come(:'anna');
select is(pg_temp.errore($$insert into public.barbieri (id, nome) values ('00000000-0000-4000-8000-000000000051', 'Falso')$$) ->> 'codice',
  '42501', 'un cliente non inserisce barbieri nemmeno con l''id');
select tests.come(:'luigi');
select is(pg_temp.errore($$update public.barbieri set id = gen_random_uuid() where nome = 'Nuovo'$$) ->> 'codice',
  '42501', 'l''id si sceglie solo alla creazione, non si cambia');
select tests.come_amministratore();

select * from finish();
rollback;
