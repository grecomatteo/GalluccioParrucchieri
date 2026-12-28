-- Registro degli errori dell'app (migrazione 0101): solo valori da elenchi chiusi, nessun modo di
-- scriverci un testo libero o di risalire a chi, tetti, pulizia e conteggio per l'allarme.
begin;
\ir ../aiuti.psql
select no_plan();

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
delete from private.errori_app;

-- Chi scrive: tutti, anche prima di entrare. Chi legge: nessuno dall'API.
select tests.come_anonimo();
select is(public.registra_errore('server', '/', '1.0.0', 'ios 26'), true, 'il visitatore registra un errore');
select throws_ok($$select * from private.errori_app$$, '42501', null, 'il visitatore non legge il registro');
select tests.come(:'anna');
select is(public.registra_errore('server', '/profilo', '1.10.2', 'android 16'), true, 'il cliente registra un errore');
select is(public.registra_errore('server', '/lavori/[id]', '1.0.0', 'web'), true, 'dal sito');
select tests.come(:'luigi');
select throws_ok($$select * from private.errori_app$$, '42501', null, 'nemmeno il proprietario legge il registro');
select throws_ok($$select private.picco_errori_app(now())$$, '42501', null, 'né il conteggio per l''allarme');
select throws_ok($$select private.pulisci_errori_app()$$, '42501', null, 'né la pulizia');
select throws_ok($$select * from private.tetti_errori_app()$$, '42501', null, 'né i tetti');
select tests.come_amministratore();

select results_eq($$select codice::text, schermata::text, versione, sistema from private.errori_app order by id$$,
  $$values ('server', '/', '1.0.0', 'ios 26'), ('server', '/profilo', '1.10.2', 'android 16'), ('server', '/lavori/[id]', '1.0.0', 'web')$$,
  'si salvano codice, schermata, versione e sistema');
select results_eq($$select attname::text collate "C" from pg_attribute where attrelid = 'private.errori_app'::regclass and attnum > 0 and not attisdropped order by 1$$,
  array['codice', 'id', 'minuto', 'schermata', 'sistema', 'versione'] collate "C", 'e nient''altro: nessuna colonna dice chi');
select is((select count(*)::int from private.errori_app where minuto <> date_trunc('minute', minuto)), 0,
  'l''ora è al minuto, mai più precisa');

-- Testi liberi e valori assurdi: rifiutati, non accorciati né salvati altrove.
delete from private.errori_app;
select throws_ok(format('select public.registra_errore(%L, %L, %L, %L)', c.codice, c.schermata, c.versione, c.sistema), c.errore, null, c.caso)
from (values
  ('Errore di Anna Rossi', '/', '1.0.0', 'ios 26', '22P02', 'codice: testo libero'),
  ('anna@example.com', '/', '1.0.0', 'ios 26', '22P02', 'codice: un''email'),
  ('SERVER', '/', '1.0.0', 'ios 26', '22P02', 'codice: maiuscole'),
  ('', '/', '1.0.0', 'ios 26', '22P02', 'codice vuoto'),
  (null, '/', '1.0.0', 'ios 26', 'P0001', 'codice mancante'),
  ('server', '/lavori/7f1c0a52-0000-4000-8000-000000000000', '1.0.0', 'ios 26', '22P02', 'schermata: con l''identificativo dentro'),
  ('server', '/accesso/codice?email=anna@example.com', '1.0.0', 'ios 26', '22P02', 'schermata: con un parametro'),
  ('server', null, '1.0.0', 'ios 26', 'P0001', 'schermata mancante'),
  ('server', '/', 'Anna', 'ios 26', 'P0001', 'versione: testo libero'),
  ('server', '/', '1.0', 'ios 26', 'P0001', 'versione: due numeri'),
  ('server', '/', '1.0.0' || chr(10) || 'Anna', 'ios 26', 'P0001', 'versione: a capo e altro'),
  ('server', '/', '3401234567.0.0', 'ios 26', 'P0001', 'versione: un numero di telefono'),
  ('server', '/', null, 'ios 26', 'P0001', 'versione mancante'),
  ('server', '/', '1.0.0', 'iPhone di Anna', 'P0001', 'sistema: nome del telefono'),
  ('server', '/', '1.0.0', 'ios 26.1', 'P0001', 'sistema: più preciso del necessario'),
  ('server', '/', '1.0.0', 'ios 1234', 'P0001', 'sistema: numero troppo lungo'),
  ('server', '/', '1.0.0', 'ios', 'P0001', 'sistema: senza numero'),
  ('server', '/', '1.0.0', 'web 120', 'P0001', 'sistema: il browser'),
  ('server', '/', '1.0.0', 'ios 26' || chr(10), 'P0001', 'sistema: a capo in fondo'),
  ('server', '/', '1.0.0', repeat('x', 1000000), 'P0001', 'sistema: un milione di caratteri'),
  ('server', '/', '1.0.0', null, 'P0001', 'sistema mancante')) c (codice, schermata, versione, sistema, errore, caso);
select is((select count(*)::int from private.errori_app), 0, 'nessuno di questi ha lasciato una riga');

-- Tetto per codice (20) e in tutto (60) nello stesso minuto. now() è fermo dentro la transazione.
create function pg_temp.manda(codice text, volte integer) returns integer language plpgsql as $$
declare passati integer := 0;
begin
  for i in 1..volte loop
    passati := passati + public.registra_errore(codice::public.codice_errore_app, '/', '1.0.0', 'ios 26')::integer;
  end loop;
  return passati;
end;
$$;
select is(pg_temp.manda('server', 25), 20, 'lo stesso codice: 20 al minuto');
select is(pg_temp.manda('rete', 1), 1, 'un altro codice passa ancora');
select is(pg_temp.manda('tempo_scaduto', 25), 20, 'altri 20');
select is(pg_temp.manda('schermata_rotta', 25), 19, 'poi si ferma a 60 in tutto');
select is((select count(*)::int from private.errori_app), 60, 'nel registro ce ne sono 60');
update private.errori_app set minuto = minuto - interval '1 minute';
select is(pg_temp.manda('server', 1), 1, 'il minuto dopo si riparte');

-- Tetti del giorno: un guasto o un abuso che dura ore non riempie il disco, e un codice solo non
-- toglie posto agli altri.
create function pg_temp.passati(codice text, quante integer, fa interval default '1 hour') returns void language sql as $$
  insert into private.errori_app (minuto, codice, schermata, versione, sistema)
  select date_trunc('minute', now()) - fa, codice::public.codice_errore_app, '/', '1.0.0', 'ios 26' from generate_series(1, quante);
$$;
create function pg_temp.allarme() returns text language sql as $$
  select concat_ws(' ', quanti, coalesce(codice::text, '-'), quanti_codice, difetti, coalesce(difetto::text, '-'), coalesce(pieno, 'no'))
  from private.picco_errori_app(now());
$$;
delete from private.errori_app;
select pg_temp.passati('rete', 999);
select is(pg_temp.manda('rete', 3), 1, 'il millesimo dello stesso codice in 24 ore passa, quelli dopo no');
select is(pg_temp.manda('server', 1), 1, 'ma un altro codice entra ancora');
select is(pg_temp.allarme(), '1 server 1 0 - no', 'allarme: "rete" che ha finito il posto non è un guasto');
select pg_temp.passati('server', 999);
select is(pg_temp.manda('server', 1), 0, 'mille di server in un giorno: basta');
select is(pg_temp.allarme(), '1 server 1 0 - server', 'allarme: server non si scrive più, e l''allarme lo sa');
select pg_temp.passati(c, 1000) from unnest(array['tempo_scaduto', 'accesso']) c;
select pg_temp.passati('sessione', 999);
select is(pg_temp.manda('avvio', 3), 1, 'il cinquemillesimo in tutto passa, quelli dopo no');
update private.errori_app set minuto = minuto - interval '2 hours';
select is(pg_temp.allarme(), '0 - 0 1 avvio tutto', 'allarme: pieno e senza righe recenti, zero non vuol dire "a posto"');
update private.errori_app set minuto = minuto - interval '1 day';
select is(pg_temp.manda('rete', 1), 1, 'il giorno dopo si riparte');
select is(pg_temp.allarme(), '0 - 0 0 - no', 'e l''allarme torna libero');

-- Allarme: gli ultimi 15 minuti senza i telefoni che erano senza rete, e i difetti nostri in 24 ore.
delete from private.errori_app;
select is(pg_temp.allarme(), '0 - 0 0 - no', 'allarme: registro vuoto');
select pg_temp.passati(c, quante, make_interval(mins => m))
from (values ('server', 0, 7), ('server', 14, 1), ('schermata_rotta', 3, 5), ('rete', 1, 50), ('server', 15, 40),
  ('avvio', 600, 6), ('codice', 1439, 2), ('codice', 1440, 100)) x (c, m, quante);
select is(pg_temp.allarme(), '13 server 8 13 avvio no',
  'allarme: 13 guasti in 15 minuti, soprattutto server; 13 difetti in 24 ore, soprattutto avvio; i confini esclusi');

-- Pulizia: 30 giorni, a cavallo del confine; oltre le 24 ore resta solo il giorno del salone.
delete from private.errori_app;
insert into private.errori_app (minuto, codice, schermata, versione, sistema)
select date_trunc('minute', now()) - e, 'server', '/', '1.0.0', 'ios 26'
from unnest(array[interval '0', interval '23 hours 59 minutes', interval '1 day 1 minute', interval '28 days', interval '30 days 1 minute', interval '400 days']) e;
select is(private.pulisci_errori_app(), 2, 'pulizia: via quelli oltre i 30 giorni');
select results_eq($$select minuto from private.errori_app order by minuto desc$$,
  $$select date_trunc('minute', now()) - e from unnest(array[interval '0', interval '23 hours 59 minutes']) e
    union all select date_trunc('day', now() - e, 'Europe/Rome') from unnest(array[interval '1 day 1 minute', interval '28 days']) e
    order by 1 desc$$, 'pulizia: nelle prime 24 ore il minuto, poi solo il giorno');
select is(private.pulisci_errori_app(), 0, 'pulizia: la seconda volta non c''è niente');
select is_empty($$select conname from pg_constraint where conrelid = 'private.errori_app'::regclass and contype = 'f'$$,
  'il registro non è collegato a nessun''altra tabella');

select * from finish();
rollback;
