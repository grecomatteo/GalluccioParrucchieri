-- Versione minima dell'app (migrazione 0100): formato, confronto per numeri, chi la legge e chi la
-- cambia, e nessun modo di chiudere fuori tutti con un minimo più alto di quello che è negli store.
begin;
\ir ../aiuti.psql
select no_plan();

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null

select is((select array[ios_versione_minima, ios_versione_pubblicata, ios_store, android_versione_minima, android_versione_pubblicata, android_store]
           from public.impostazioni_salone), array_fill(null::text, array[6]), 'di partenza non c''è nessuna versione minima');

-- Ogni combinazione si prova su tutti e due i telefoni con lo stesso comando.
create function pg_temp.imposta(p text, minima text, pubblicata text) returns void language plpgsql as $$
begin
  execute format('update public.impostazioni_salone set %1$I = $1, %2$I = $2, %3$I = $3',
    p || '_versione_minima', p || '_versione_pubblicata', p || '_store')
  using minima, pubblicata, case p when 'ios' then 'https://apps.apple.com/it/app/galluccio-parrucchieri/id1234567890'
                                   else 'https://play.google.com/store/apps/details?id=it.galluccioparrucchieri.app' end;
end;
$$;

select lives_ok(format('select pg_temp.imposta(%L, %L, %L)', p, c.minima, c.pubblicata), p || ': ' || c.caso)
from unnest(array['ios', 'android']) p, (values
  ('1.0.0', '1.0.0', 'uguale alla pubblicata'),
  ('1.9.0', '1.10.0', '1.9.0 viene prima di 1.10.0: numeri, non testo'),
  ('1.9.10', '1.10.0', '1.9.10 viene prima di 1.10.0'),
  ('9.9.9', '10.0.0', '9.9.9 viene prima di 10.0.0'),
  ('0.0.0', '0.0.1', 'zero'),
  ('9999.9999.9999', '9999.9999.9999', 'i numeri più grandi'),
  (null, '1.0.0', 'pubblicata senza minimo: si toglie il blocco')) c (minima, pubblicata, caso);

select throws_ok(format('select pg_temp.imposta(%L, %L, %L)', p, c.minima, c.pubblicata), '23514', null, p || ': ' || c.caso)
from unnest(array['ios', 'android']) p, (values
  ('1.10.0', '1.9.0', '1.10.0 non è negli store se c''è solo 1.9.0'),
  ('1.0.1', '1.0.0', 'più alta della pubblicata'),
  ('2.0.0', '1.99.99', 'più alta di un numero maggiore'),
  ('1.0.0', null, 'nessuna versione dichiarata pubblicata'),
  ('1.0', '2.0.0', 'due numeri'), ('1.0.0.0', '2.0.0', 'quattro numeri'), ('v1.0.0', '2.0.0', 'con la v'),
  ('1.0.0-beta', '2.0.0', 'con un suffisso'), ('01.0.0', '2.0.0', 'zeri davanti'), ('1.-1.0', '2.0.0', 'negativo'),
  ('1.0.10000', '2.0.0', 'cinque cifre'), ('1.0.0' || chr(10), '2.0.0', 'a capo in fondo'), (' 1.0.0', '2.0.0', 'spazio davanti'),
  ('', '2.0.0', 'vuota'), ('1.٣.0', '2.0.0', 'cifre arabe'), (repeat('9', 5000) || '.0.0', '2.0.0', 'numero enorme'),
  (null, '1.0', 'pubblicata non valida')) c (minima, pubblicata, caso);

-- Abbassare la versione pubblicata sotto il minimo è lo stesso errore, visto dall'altra parte.
select pg_temp.imposta(p, '1.2.0', '1.3.0') from unnest(array['ios', 'android']) p \g /dev/null
select throws_ok(format('update public.impostazioni_salone set %I = ''1.1.0''', p || '_versione_pubblicata'), '23514', null, p || ': la pubblicata non scende sotto il minimo')
from unnest(array['ios', 'android']) p;
select throws_ok(format('update public.impostazioni_salone set %I = null', p || '_store'), '23514', null, p || ': senza indirizzo il pulsante non porterebbe da nessuna parte')
from unnest(array['ios', 'android']) p;

-- L'indirizzo si apre sul telefono di tutti: solo la scheda nello store giusto.
select throws_ok(format('update public.impostazioni_salone set %I = %L', c.colonna, c.indirizzo), '23514', null, c.caso)
from (values
  ('ios_store', 'https://play.google.com/store/apps/details?id=it.galluccioparrucchieri.app', 'iPhone: indirizzo di Google'),
  ('android_store', 'https://apps.apple.com/it/app/id1234567890', 'Android: indirizzo di Apple'),
  ('ios_store', 'http://apps.apple.com/it/app/id1234567890', 'iPhone: senza https'),
  ('ios_store', 'https://apps.apple.com.esempio.it/app/id1234567890', 'iPhone: dominio che somiglia'),
  ('ios_store', 'https://apps.apple.com@esempio.it/app/id1234567890', 'iPhone: dominio nascosto dopo la chiocciola'),
  ('ios_store', 'https://apps.apple.com/it/app/id1234567890?x=1', 'iPhone: parametri in coda'),
  ('ios_store', 'https://apps.apple.com/it/app/../../x/id1234567890', 'iPhone: percorso che risale'),
  ('ios_store', 'https://apps.apple.com/it/app/' || repeat('a', 300) || '/id1234567890', 'iPhone: indirizzo lunghissimo'),
  ('android_store', 'https://play.google.com/store/apps/details?id=it.app&url=https://esempio.it', 'Android: parametri in più'),
  ('android_store', 'https://play.google.com/store/apps/details?id=senzapunto', 'Android: identificativo non valido'),
  ('android_store', 'javascript:alert(1)', 'Android: non è un indirizzo'),
  ('android_store', '', 'Android: vuoto')) c (colonna, indirizzo, caso);
select lives_ok($$update public.impostazioni_salone set ios_store = 'https://apps.apple.com/app/id1234567890'$$, 'iPhone: indirizzo corto, senza paese né nome');

-- Tutti la leggono, anche prima di entrare; dall'app non la cambia nemmeno il proprietario.
select tests.come_anonimo();
select results_eq($$select ios_versione_minima, android_versione_minima from public.impostazioni_salone$$,
  $$values ('1.2.0', '1.2.0')$$, 'il visitatore la legge con gli altri dati del salone');
select throws_ok($$update public.impostazioni_salone set ios_versione_minima = null$$, '42501', null, 'il visitatore non la cambia');
select tests.come(:'anna');
select is((select android_versione_minima from public.impostazioni_salone), '1.2.0', 'il cliente la legge');
select throws_ok($$update public.impostazioni_salone set android_versione_minima = '1.0.0'$$, '42501', null, 'il cliente non la cambia');
select tests.come(:'luigi');
select throws_ok(format('update public.impostazioni_salone set %I = null', c), '42501', null, 'il proprietario non cambia ' || c)
from unnest(array['ios_versione_minima', 'ios_versione_pubblicata', 'ios_store', 'android_versione_minima', 'android_versione_pubblicata', 'android_store']) c;
select lives_ok($$update public.impostazioni_salone set citta = 'Roma'$$, 'gli altri dati del salone li cambia come prima');
select tests.come_amministratore();

select * from finish();
rollback;
