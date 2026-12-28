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
select tests.come_amministratore();

select results_eq($$select codice::text, schermata::text, versione, sistema from private.errori_app order by id$$,
  $$values ('server', '/', '1.0.0', 'ios 26'), ('server', '/profilo', '1.10.2', 'android 16'), ('server', '/lavori/[id]', '1.0.0', 'web')$$,
  'si salvano codice, schermata, versione e sistema');
select results_eq($$select attname::text collate "C" from pg_attribute where attrelid = 'private.errori_app'::regclass and attnum > 0 and not attisdropped order by 1$$,
  array['codice', 'id', 'minuto', 'schermata', 'sistema', 'versione'] collate "C", 'e nient''altro: nessuna colonna dice chi');
select is((select count(*)::int from private.errori_app where minuto <> date_trunc('minute', minuto)), 0,
  'l''ora è al minuto: con i secondi si potrebbe accostare al registro degli accessi');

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

-- Tetto del giorno: un abuso che dura ore non riempie il disco.
delete from private.errori_app;
insert into private.errori_app (minuto, codice, schermata, versione, sistema)
select date_trunc('minute', now()) - interval '1 hour', 'server', '/', '1.0.0', 'ios 26' from generate_series(1, 4999);
select is(pg_temp.manda('rete', 3), 1, 'il cinquemillesimo in 24 ore passa, quelli dopo no');
update private.errori_app set minuto = minuto - interval '1 day';
select is(pg_temp.manda('rete', 1), 1, 'il giorno dopo si riparte');

-- Conteggio per l'allarme: gli ultimi 15 minuti, senza i telefoni che erano senza rete.
delete from private.errori_app;
select results_eq($$select quanti, codice::text, quanti_codice from private.picco_errori_app(now())$$, $$values (0, null::text, 0)$$, 'allarme: registro vuoto');
insert into private.errori_app (minuto, codice, schermata, versione, sistema)
select date_trunc('minute', now()) - make_interval(mins => m), c::public.codice_errore_app, '/', '1.0.0', 'ios 26'
from (values ('server', 0, 7), ('server', 14, 1), ('schermata_rotta', 3, 5), ('rete', 1, 50), ('server', 16, 40)) x (c, m, quante), generate_series(1, x.quante);
select results_eq($$select quanti, codice::text, quanti_codice from private.picco_errori_app(now())$$, $$values (13, 'server', 8)$$,
  'allarme: 13 guasti negli ultimi 15 minuti, il più frequente è server; "rete" e i più vecchi non contano');

-- Pulizia: 30 giorni, a cavallo del confine.
delete from private.errori_app;
insert into private.errori_app (minuto, codice, schermata, versione, sistema)
select date_trunc('minute', now()) - e, 'server', '/', '1.0.0', 'ios 26'
from unnest(array[interval '0', interval '29 days 23 hours', interval '30 days 1 minute', interval '400 days']) e;
select is(private.pulisci_errori_app(), 2, 'pulizia: via quelli oltre i 30 giorni');
select is((select count(*)::int from private.errori_app), 2, 'pulizia: gli altri restano');
select is(private.pulisci_errori_app(), 0, 'pulizia: la seconda volta non c''è niente');

select is_empty($$select conname from pg_constraint where conrelid = 'private.errori_app'::regclass and contype = 'f'$$,
  'il registro non è collegato a nessun''altra tabella');

select * from finish();
rollback;
