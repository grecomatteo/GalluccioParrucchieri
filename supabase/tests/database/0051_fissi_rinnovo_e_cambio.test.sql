-- Appuntamenti fissi dopo la revisione finale della tappa 3 (migrazione 0051).
--
-- Rinnovo collegato: crea_serie(…, rinnova) scrive rinnova_id, una volta sola, solo per lo stesso
-- cliente, dopo la fine della serie vecchia, mai di una serie fermata o cambiata; il dettaglio dice
-- rinnovata_da, i prossimi di tutto il fisso, barbiere e servizio della serie e la data precedente.
-- "Ferma" da una data della serie vecchia annulla anche il rinnovo (un messaggio solo);
-- "Questo e i successivi" dalla serie vecchia annulla anche il rinnovo, e l'anteprima conta le sue
-- date come libere. Il cambio verso un giorno più indietro: mai fino alla data precedente
-- (prima_della_precedente), e le date prima di "questo" restano. Nome nuovo (0048): i parametri si
-- controllano prima della scheda (niente "È lui?" per una richiesta che verrebbe rifiutata),
-- barbiere che non è proprietario, cognome e telefono null, telefono di una scheda, 12 mesi esatti
-- con il cambio dell'ora, anteprima con sostituisce senza cliente. Le corse tra sessioni sono in
-- npm run db:stress (stress-serie.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(50);

create function pg_temp.errore(comando text)
returns jsonb
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
  dettaglio text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint, dettaglio = pg_exception_detail;
  return jsonb_build_object('codice', codice, 'hint', suggerimento, 'dettaglio', dettaglio);
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated, anon;

create function pg_temp.messaggi(cliente uuid)
returns text[]
language sql
as $$
  select coalesce(array_agg(c.tipo::text order by c.id), '{}')
  from private.coda_notifiche c
  where c.destinatario_id = cliente and c.tipo::text not like 'promemoria%'
$$;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla", "cognome": "Neri"}') as carla \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 90, 4000) returning id as colore \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio'), (:'marco', :'colore'), (:'gino', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
update public.profili set telefono = '+393331234567' where id = :'anna';
select tests.crea_senza_app('Bruno', 'Verdi', '+393471112233') as bruno \gset

-- d0: un giovedì tra 7 e 13 giorni da oggi.
select current_date + ((4 - extract(isodow from current_date)::int + 7) % 7) + 7 as d0 \gset
create function pg_temp.alle(giorno date, ora time)
returns timestamptz
language sql
as $$ select (giorno + ora) at time zone 'Europe/Rome' $$;
grant execute on function pg_temp.alle(date, time) to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Rinnovo

-- Anna, ogni giovedì alle 12:30 con Marco: d0, d0+7, d0+14. Il rinnovo da d0+21 a d0+42.
select tests.come(:'luigi');
select public.crea_serie(:'anna', null, :'taglio', :'marco', pg_temp.alle(:'d0', '12:30'), 1, (:'d0')::date + 14) ->> 'serie_id' as s1 \gset
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L, rinnova => %L)$$,
  :'carla', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 21, '12:30'), (:'d0')::date + 42, :'s1')) ->> 'hint',
  'parametri_non_validi', 'il rinnovo è dello stesso cliente');
select is(pg_temp.errore(format($$select public.crea_serie(null, %L, %L, %L, %L, 1, %L, rinnova => %L)$$,
  :'bruno', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 21, '12:30'), (:'d0')::date + 42, :'s1')) ->> 'hint',
  'parametri_non_validi', 'non una scheda al posto dell''account');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L, rinnova => %L)$$,
  :'anna', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 14, '18:00'), (:'d0')::date + 42, :'s1')) ->> 'hint',
  'parametri_non_validi', 'il rinnovo comincia dopo la fine della serie (non il giorno stesso)');
select is(pg_temp.errore(format($$select public.crea_serie(null, null, %L, %L, %L, 1, %L, nuovo_cliente => '{"nome": "Ugo"}', rinnova => %L)$$,
  :'taglio', :'marco', pg_temp.alle((:'d0')::date + 21, '12:30'), (:'d0')::date + 42, :'s1')) ->> 'hint',
  'parametri_non_validi', 'un nome nuovo non rinnova');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L, rinnova => %L)$$,
  :'anna', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 21, '12:30'), (:'d0')::date + 42, gen_random_uuid())) ->> 'hint',
  'non_trovato', 'una serie che non c''è');
select public.crea_serie(:'anna', null, :'taglio', :'gino', pg_temp.alle((:'d0')::date + 21, '12:30'), 1, (:'d0')::date + 42,
  rinnova => :'s1') as r1 \gset
select (:'r1')::json ->> 'serie_id' as s2 \gset
select is(((:'r1')::json ->> 'creati')::int, 4, 'il rinnovo, anche con un altro barbiere: quattro date');
select is(((:'r1')::json ->> 'primo_inizio')::timestamptz, pg_temp.alle((:'d0')::date + 21, '12:30'),
  'con l''inizio del primo appuntamento creato');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L, rinnova => %L)$$,
  :'anna', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 22, '15:00'), (:'d0')::date + 50, :'s1')) ->> 'hint',
  'serie_rinnovata', 'un secondo rinnovo della stessa serie no');
select tests.come_amministratore();
select is((select rinnova_id from public.serie_appuntamenti where id = :'s2'), (:'s1')::uuid, 'il rinnovo è collegato');

select (select id from public.appuntamenti where serie_id = :'s1' order by lower(periodo) limit 1) as a1 \gset
select (select id from public.appuntamenti where serie_id = :'s1' order by lower(periodo) offset 1 limit 1) as a2 \gset
select (select id from public.appuntamenti where serie_id = :'s2' order by lower(periodo) limit 1) as b1 \gset
select tests.come(:'marco_utente');
select public.appuntamento_salone(:'a2') -> 'serie' as d2 \gset
select is((:'d2')::jsonb ->> 'rinnovata_da', :'s2', 'il dettaglio della serie vecchia dice il rinnovo');
select is(((:'d2')::jsonb ->> 'prossimi')::int, 7, 'e i prossimi di tutto il fisso (3 + 4)');
select is((:'d2')::jsonb ->> 'barbiere_id', :'marco', 'il barbiere della serie');
select is((:'d2')::jsonb ->> 'servizio_id', :'taglio', 'il servizio della serie');
select is(((:'d2')::jsonb ->> 'precedente')::timestamptz, pg_temp.alle(:'d0', '12:30'), 'la data prima di questa');
select is((public.appuntamento_salone(:'a1') -> 'serie') ->> 'precedente', null, 'la prima non ne ha');
select is(((public.appuntamento_salone(:'b1')
  -> 'serie') ->> 'precedente')::timestamptz, pg_temp.alle((:'d0')::date + 14, '12:30'),
  'la prima del rinnovo ha come precedente l''ultima della serie vecchia');

-- Ferma da una data della serie vecchia: tutto il fisso, un messaggio solo.
select tests.come_amministratore();
delete from private.coda_notifiche;
select tests.come(:'luigi');
select is(public.ferma_serie(:'s1'), 7, 'Ferma dalla serie vecchia annulla anche il rinnovo');
select tests.come_amministratore();
select is((select count(*)::int from public.appuntamenti where serie_id in (:'s1', :'s2') and stato = 'prenotato'), 0,
  'nessuna data resta in agenda');
select is((select count(*)::int from public.serie_appuntamenti where id in (:'s1', :'s2') and fermata_il is not null), 2,
  'tutte e due fermate');
select is(pg_temp.messaggi(:'anna'), array['serie_fermata'], 'un messaggio solo');
select tests.come(:'luigi');
select is(pg_temp.errore(format($$select public.ferma_serie(%L)$$, :'s2')) ->> 'hint', 'serie_finita', 'il rinnovo è già fermo');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L, rinnova => %L)$$,
  :'anna', :'taglio', :'gino', pg_temp.alle((:'d0')::date + 49, '12:30'), (:'d0')::date + 70, :'s2')) ->> 'hint',
  'serie_finita', 'una serie fermata non si rinnova');

-- ---------------------------------------------------------------------------------------------
-- Questo e i successivi dalla serie vecchia

-- Bruno (scheda), il venerdì alle 10 con Gino: d0+1, d0+8, d0+15; rinnovo d0+22, d0+29, d0+36.
select public.crea_serie(null, :'bruno', :'taglio', :'gino', pg_temp.alle((:'d0')::date + 1, '10:00'), 1, (:'d0')::date + 15) ->> 'serie_id' as s3 \gset
select public.crea_serie(null, :'bruno', :'taglio', :'gino', pg_temp.alle((:'d0')::date + 22, '10:00'), 1, (:'d0')::date + 36,
  rinnova => :'s3') ->> 'serie_id' as s4 \gset
-- Alla stessa ora con Marco: le date del rinnovo, di Bruno stesso, non occupano.
select public.anteprima_serie(null, :'bruno', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 8, '10:00'), 1,
  (:'d0')::date + 36, sostituisce => :'s3') as a3 \gset
select is((:'a3')::jsonb -> 'conteggi', '{"libero": 5, "fuori_orario": 0, "saltate": 0}'::jsonb,
  'l''anteprima del cambio conta libere anche le date del rinnovo');
select public.anteprima_serie(null, :'bruno', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 8, '10:00'), 1,
  (:'d0')::date + 36) as a4 \gset
select is(((:'a4')::jsonb -> 'conteggi' ->> 'saltate')::int, 5, 'senza sostituisce sono occupate (Bruno ha già quelle ore)');
select public.cambia_serie(:'s3', (:'d0')::date + 8, :'taglio', :'marco', pg_temp.alle((:'d0')::date + 8, '10:00'), 1,
  (:'d0')::date + 36) as c1 \gset
select is(((:'c1')::json ->> 'annullati')::int, 5, 'annullate le due date rimaste e le tre del rinnovo');
select is(((:'c1')::json ->> 'creati')::int, 5, 'e nate le cinque nuove');
select tests.come_amministratore();
select is((select fino_al from public.serie_appuntamenti where id = :'s3'), (:'d0')::date + 7, 'la serie vecchia finisce il giorno prima');
select ok((select fermata_il is not null from public.serie_appuntamenti where id = :'s4'), 'il rinnovo, non ancora cominciato, è fermo');
select is((select stato::text from public.appuntamenti where serie_id = :'s3' order by lower(periodo) limit 1), 'prenotato',
  'la data prima del cambio resta');
select is((select count(*)::int from public.appuntamenti where cliente_senza_app_id = :'bruno' and stato = 'prenotato'), 6,
  'in agenda: la prima e le cinque nuove, nessuna doppia');

-- ---------------------------------------------------------------------------------------------
-- Cambio verso un giorno più indietro

-- Carla, il giovedì alle 15 con Marco: d0 … d0+28. "Questo" è d0+14.
select tests.come(:'luigi');
select public.crea_serie(:'carla', null, :'taglio', :'marco', pg_temp.alle(:'d0', '15:00'), 1, (:'d0')::date + 28) ->> 'serie_id' as s5 \gset
select is(pg_temp.errore(format($$select public.cambia_serie(%L, %L, %L, %L, %L, 1, %L)$$, :'s5', (:'d0')::date + 14,
  :'taglio', :'marco', pg_temp.alle((:'d0')::date + 7, '16:00'), (:'d0')::date + 35)) ->> 'hint', 'prima_della_precedente',
  'non il giorno della data precedente');
select is(pg_temp.errore(format($$select public.cambia_serie(%L, %L, %L, %L, %L, 1, %L)$$, :'s5', (:'d0')::date + 14,
  :'taglio', :'marco', pg_temp.alle((:'d0')::date + 4, '16:00'), (:'d0')::date + 35)) ->> 'hint', 'prima_della_precedente',
  'né prima');
select is((public.cambia_serie(:'s5', (:'d0')::date + 14, :'taglio', :'marco', pg_temp.alle((:'d0')::date + 9, '16:00'), 1,
  (:'d0')::date + 30) ->> 'annullati')::int, 3, 'dal sabato dopo la data precedente: annullate solo questa e le successive');
select tests.come_amministratore();
select results_eq(format($$select (lower(periodo) at time zone 'Europe/Rome')::date - %L::date from public.appuntamenti
  where serie_id = %L and stato = 'prenotato' order by lower(periodo)$$, :'d0', :'s5'),
  $$values (0), (7)$$, 'le due date prima di "questo" restano');
select is((select fino_al from public.serie_appuntamenti where id = :'s5'), (:'d0')::date + 8,
  'la serie vecchia finisce il giorno prima della prima data nuova');
-- Una data precedente annullata non conta: si può tornare fino al giorno dopo quella prima.
select (select id from public.serie_appuntamenti where sostituisce_id = :'s5') as s6 \gset
update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone'
where serie_id = :'s6' and lower(periodo) = pg_temp.alle((:'d0')::date + 16, '16:00');
select tests.come(:'luigi');
select is((public.cambia_serie(:'s6', (:'d0')::date + 23, :'taglio', :'marco', pg_temp.alle((:'d0')::date + 12, '17:00'), 1,
  (:'d0')::date + 26) ->> 'creati')::int, 3, 'precedente annullata: si torna fino al giorno dopo la data rimasta');

-- ---------------------------------------------------------------------------------------------
-- Nome nuovo (0048)

-- Parametri prima della scheda: il telefono di Anna con un servizio che Gino non fa o una fine
-- oltre i 12 mesi dice il vero errore, non "È lui?".
select is((pg_temp.errore(format($$select public.crea_serie(null, null, %L, %L, %L, 1, %L, nuovo_cliente => %L)$$,
  :'colore', :'gino', pg_temp.alle(:'d0', '09:00'), (:'d0')::date + 14, '{"nome": "Pino", "telefono": "+393331234567"}'))) ->> 'hint',
  'servizio_non_disponibile', 'servizio che il barbiere non fa: prima del telefono già noto');
select is((pg_temp.errore(format($$select public.crea_serie(null, null, %L, %L, %L, 1, %L, nuovo_cliente => %L)$$,
  :'taglio', :'gino', pg_temp.alle(:'d0', '09:00'), ((:'d0')::date + interval '12 months 1 day')::date,
  '{"nome": "Pino", "telefono": "+393331234567"}'))) ->> 'hint', 'parametri_non_validi', 'fine oltre i 12 mesi: prima del telefono');
select is((pg_temp.errore(format($$select public.crea_serie(null, null, %L, %L, %L, 1, %L, nuovo_cliente => %L)$$,
  :'taglio', :'gino', date_trunc('minute', now()) - interval '1 day', (:'d0')::date + 14,
  '{"nome": "Pino", "telefono": "+393331234567"}'))) ->> 'hint', 'nel_passato', 'prima data passata: prima del telefono');
-- Il telefono di una scheda.
select pg_temp.errore(format($$select public.crea_serie(null, null, %L, %L, %L, 1, %L, nuovo_cliente => %L)$$,
  :'taglio', :'gino', pg_temp.alle(:'d0', '09:00'), (:'d0')::date + 14, '{"nome": "Pino", "telefono": "+39 347 111 2233"}')) as e1 \gset
select is((:'e1')::jsonb ->> 'hint', 'telefono_esistente', 'il telefono della scheda di Bruno');
select is(((:'e1')::jsonb ->> 'dettaglio')::jsonb, jsonb_build_array(jsonb_build_object('tipo', 'senza_app', 'id', :'bruno', 'nome', 'Bruno V.')),
  'con la scheda nell''elenco');
-- Cognome e telefono null nel JSON.
select is((public.crea_serie(null, null, :'taglio', :'gino', pg_temp.alle(:'d0', '09:00'), 1, (:'d0')::date + 14,
  nuovo_cliente => '{"nome": "Ugo", "cognome": null, "telefono": null, "crea_comunque": null}') ->> 'creati')::int, 3,
  'cognome, telefono e crea_comunque null vanno bene');
select tests.come_amministratore();
select results_eq($$select cognome, telefono from public.clienti_senza_app where nome = 'Ugo'$$, $$values (null::text, null::text)$$,
  'la scheda senza cognome e telefono');
-- Il barbiere che non è proprietario, 12 mesi esatti attraverso i due cambi dell'ora.
select tests.come(:'marco_utente');
select public.crea_serie(null, null, :'taglio', :'gino', pg_temp.alle(:'d0', '08:00'), 1, ((:'d0')::date + interval '12 months')::date,
  nuovo_cliente => '{"nome": "Ezio"}') as e2 \gset
select ok(((:'e2')::json ->> 'creati')::int >= 48, 'un barbiere crea un fisso di 12 mesi esatti per un nome nuovo');
select tests.come_amministratore();
select is((select count(distinct (lower(a.periodo) at time zone 'Europe/Rome')::time)::int from public.appuntamenti a
  where a.serie_id = ((:'e2')::json ->> 'serie_id')::uuid), 1, 'sempre alle 8 del salone');
select is((select count(distinct to_char(lower(a.periodo) at time zone 'UTC', 'HH24'))::int from public.appuntamenti a
  where a.serie_id = ((:'e2')::json ->> 'serie_id')::uuid), 2, 'in UTC due ore diverse: attraversa l''ora legale');
-- Anteprima con sostituisce senza cliente: si legge, e le date della serie non contano.
select tests.come(:'luigi');
select lives_ok(format($$select public.anteprima_serie(null, null, %L, %L, %L, 1, %L, sostituisce => %L)$$,
  :'taglio', :'marco', pg_temp.alle((:'d0')::date + 50, '12:30'), (:'d0')::date + 60, :'s1'), 'anteprima di un nome nuovo con sostituisce');

-- La stessa scheda ha già un appuntamento con un altro barbiere: quella data è occupata e si salta,
-- non arriva al vincolo niente_sovrapposizioni_scheda (0050), che annullerebbe tutto.
select public.crea_serie(null, :'bruno', :'taglio', :'gino', pg_temp.alle((:'d0')::date + 56, '16:00'), 1, (:'d0')::date + 56) as e3 \gset
select is(((:'e3')::json ->> 'creati')::int, 1, 'Bruno con Gino tra otto settimane');
select is((select string_agg(d ->> 'esito', ',' order by d ->> 'giorno') from jsonb_array_elements(
    (public.anteprima_serie(null, :'bruno', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 49, '16:00'), 1, (:'d0')::date + 63))::jsonb -> 'date') d),
  'libero,occupato,libero', 'con Marco alla stessa ora la data di mezzo è occupata');
select is((public.crea_serie(null, :'bruno', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 49, '16:00'), 1, (:'d0')::date + 63) ->> 'creati')::int,
  2, 'e il fisso nasce con le altre due');

select * from finish();
rollback;
