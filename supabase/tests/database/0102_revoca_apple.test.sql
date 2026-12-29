-- Revoca dell'accesso Apple (migrazione 0102): chi consegna, cosa vede il postino, cosa resta dopo
-- un'eliminazione, da qualunque strada. Le corse tra sessioni sono in scripts/stress-apple.js.
begin;
\ir ../aiuti.psql
select no_plan();

-- Identità di Apple come le scrive Auth: provider_id è il codice della persona presso Apple.
create function tests.con_apple(utente uuid, soggetto text) returns void language sql as $$
  insert into auth.identities (user_id, provider, provider_id, identity_data, created_at, updated_at)
  values (utente, 'apple', soggetto, jsonb_build_object('sub', soggetto), now(), now());
$$;
-- Una chiave cifrata finta, con la forma giusta.
create function tests.cifrata(n text) returns text language sql immutable as $$ select 'v1.aXY.c2ln.' || n $$;
grant postino to postgres with set true; -- solo dentro questa transazione, per provare con i suoi permessi
grant execute on all functions in schema tests to anon, authenticated;

delete from private.consegne_apple;
delete from private.revoche_apple;
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bea@example.com') as bea \gset
select tests.crea_utente('carla@example.com') as carla \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
select tests.con_apple(:'anna', 'apple-anna') \g /dev/null
select tests.con_apple(:'bea', 'apple-bea') \g /dev/null

-- ---------------------------------------------------------------------------------------------
-- Consegna
select tests.come_anonimo();
select throws_ok($$select public.consegna_accesso_apple('iphone', 'c.1')$$, '42501', null, 'il visitatore non consegna');
select tests.come(:'carla');
select is(public.consegna_accesso_apple('iphone', 'c.1'), false, 'chi non entra con Apple: niente, senza errore');
select tests.come(:'anna');
select is(public.consegna_accesso_apple(c.origine, c.valore), false, 'rifiutata: ' || c.caso)
from (values
  (null, 'c.1', 'senza origine'), ('android', 'c.1', 'origine sconosciuta'), ('IPHONE', 'c.1', 'maiuscole'),
  ('iphone', null, 'senza valore'), ('iphone', '', 'vuoto'), ('iphone', repeat('a', 2001), 'troppo lungo'),
  ('iphone', 'c 1', 'con spazi'), ('iphone', E'c\n1', 'con un a capo'), ('iphone', 'cé', 'con un accento')
) c (origine, valore, caso);
select is(public.consegna_accesso_apple('iphone', 'c.vecchio'), true, 'il cliente consegna il codice di iPhone');
select is(public.consegna_accesso_apple('iphone', 'c.anna'), true, 'e uno più nuovo');
select is(public.consegna_accesso_apple('browser', repeat('r', 2000)), true, 'e la chiave del browser');

-- Nessuno legge niente dall'API, nemmeno il proprietario.
select tests.come(:'luigi');
select throws_ok(format('select * from private.%I', t), '42501', null, 'il proprietario non legge ' || t)
from unnest(array['consegne_apple', 'chiavi_apple', 'revoche_apple']) t;
select throws_ok('select * from private.prendi_consegne_apple(1)', '42501', null, 'né prende le consegne');
select throws_ok('select * from private.prendi_revoche_apple(1)', '42501', null, 'né le revoche');
select tests.come_amministratore();
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role', 'postino']) r,
    unnest(array['consegne_apple', 'chiavi_apple', 'revoche_apple']) t
  where has_table_privilege(r, 'private.' || t, 'select, insert, update, delete')), 0,
  'nessun ruolo tocca le tabelle, nemmeno il postino');
select is((select relpersistence::text from pg_class where oid = 'private.consegne_apple'::regclass), 'u',
  'i valori in chiaro non entrano nel registro delle transazioni');

-- ---------------------------------------------------------------------------------------------
-- Il postino prende
create temp table prese (origine text, valore text, soggetti text[], giro integer);
grant insert on prese to postino;
set role postino;
insert into prese select origine, left(valore, 6), soggetti, 1 from private.prendi_consegne_apple(50);
insert into prese select origine, left(valore, 6), soggetti, 2 from private.prendi_consegne_apple(50);
reset role;
select results_eq(
  'select origine, valore, soggetti from prese where giro = 1 order by origine',
  $$values ('browser', 'rrrrrr', array['apple-anna']), ('iphone', 'c.anna', array['apple-anna'])$$,
  'il postino prende l''ultima consegna di ogni strada, con il codice Apple del cliente');
select is_empty('select * from prese where giro = 2', 'e nessuno le riprende intanto');
select ok(not has_function_privilege('postino', 'private.pulisci_revoche_apple()', 'execute'), 'la pulizia notturna non è sua');
update private.consegne_apple set presa_il = now() - interval '61 seconds' where origine = 'iphone';
select is((select count(*)::int from private.prendi_consegne_apple(50)), 1, 'postino caduto a metà: dopo un minuto si riprende');
select presa as presa from private.consegne_apple where origine = 'iphone' \gset

-- Apple non risponde: si rimanda, e dopo cinque minuti il codice sparisce.
select is(private.chiudi_consegna_apple(:'anna', 'iphone', gen_random_uuid(), null, true), null, 'una presa di un altro non rimanda niente');
select is(private.chiudi_consegna_apple(:'anna', 'iphone', :'presa', null, true), 'rimandata', 'Apple giù: si rimanda');
select is_empty('select * from private.prendi_consegne_apple(50)', 'non subito');
update private.consegne_apple set prossima_il = now() where origine = 'iphone';
select is((select valore from private.prendi_consegne_apple(50)), 'c.anna', 'poi si riprova con lo stesso codice');
update private.consegne_apple set prossima_il = now(), presa = null, presa_il = null, consegnata_il = now() - interval '5 minutes 1 second';
select is_empty('select * from private.prendi_consegne_apple(50)', 'un codice di cinque minuti fa non si prende');
select is((select count(*)::int from private.consegne_apple), 0, 'e il valore in chiaro non resta');

-- Troppe consegne: cinque in dieci minuti, anche se il postino le chiude.
select tests.come(:'bea');
select is((select array_agg(public.consegna_accesso_apple('iphone', 'c.' || i) order by i) from generate_series(1, 7) i),
  array[true, true, true, true, true, false, false], 'alla sesta in dieci minuti si smette');
select tests.come_amministratore();
select presa as presa from private.prendi_consegne_apple(1) \gset
select is(private.chiudi_consegna_apple(:'bea', 'iphone', :'presa', null), 'scartata', 'codice non valido: si scarta');
select is((select valore from private.consegne_apple), null, 'il valore sparisce subito');
select tests.come(:'bea');
select is(public.consegna_accesso_apple('iphone', 'c.8'), false, 'il conto resta anche a consegna chiusa');
select tests.come_amministratore();
update private.consegne_apple set conta_dal = now() - interval '10 minutes 1 second';
select tests.come(:'bea');
select is(public.consegna_accesso_apple('iphone', 'c.9'), true, 'dopo dieci minuti si ricomincia');
select tests.come_amministratore();
select is((select quante::int from private.consegne_apple), 1, 'da uno');

-- ---------------------------------------------------------------------------------------------
-- Salvare
select presa as presa from private.prendi_consegne_apple(1) \gset
select throws_ok(format('select private.chiudi_consegna_apple(%L, ''iphone'', %L, %L)', :'bea', :'presa', c.chiave), '23514', null, c.caso)
from (values ('r.in-chiaro', 'una chiave in chiaro non entra'), ('', 'né vuota'), ('v1.a.b', 'né a metà'),
  ('v1.a.b.' || repeat('c', 4000), 'né enorme')) c (chiave, caso);
select is(private.chiudi_consegna_apple(:'bea', 'iphone', :'presa', tests.cifrata('bea1')), 'salvata', 'la chiave si salva');
select is(private.chiudi_consegna_apple(:'bea', 'iphone', gen_random_uuid(), tests.cifrata('bea2')), 'salvata',
  'anche con una presa scaduta: è già stata controllata per lei');
select is(private.chiudi_consegna_apple(:'anna', 'iphone', gen_random_uuid(), tests.cifrata('anna')), 'salvata', 'e quella di Anna');
select is(private.chiudi_consegna_apple(:'anna', 'browser', gen_random_uuid(), tests.cifrata('annaweb')), 'salvata', 'dalle due strade');
select results_eq('select chiave_cifrata from private.chiavi_apple order by 1',
  $$select tests.cifrata(x) from unnest(array['anna', 'annaweb', 'bea2']) x$$, 'una per strada, vale l''ultima');

-- Lo scarico dei dati dice che la chiave c'è, mai quale.
select tests.come(:'anna');
select is((select string_agg(x ->> 'da', ',') from jsonb_array_elements(public.esporta_miei_dati() -> 'accesso_apple') x),
  'browser,iphone', 'lo scarico dei dati dice che le chiavi ci sono');
select ok(public.esporta_miei_dati()::text !~ 'v1\.aXY', 'ma non quali');
select tests.come(:'carla');
select is(public.esporta_miei_dati() -> 'accesso_apple', '[]'::jsonb, 'chi non entra con Apple non ne ha');

-- ---------------------------------------------------------------------------------------------
-- Eliminare
select is(public.elimina_account(), 'eliminato', 'chi non entra con Apple: niente da dire');
select tests.come(:'anna');
select is(public.elimina_account(), 'eliminato', 'con la chiave la revoca parte da sola');
select tests.come_amministratore();
select results_eq('select origine, chiave_cifrata from private.revoche_apple order by 1',
  $$values ('browser', tests.cifrata('annaweb')), ('iphone', tests.cifrata('anna'))$$, 'le sue due chiavi vanno in coda');
select results_eq($$select attname::text collate "C" from pg_attribute where attrelid = 'private.revoche_apple'::regclass and attnum > 0 and not attisdropped order by 1$$,
  array['chiave_cifrata', 'creata_il', 'id', 'origine', 'presa', 'presa_il', 'prossima_il', 'tentativi'] collate "C",
  'senza niente che dica di chi erano');
select is((select count(*)::int from private.chiavi_apple where utente_id = :'anna'), 0, 'la chiave non resta tra quelle dei clienti');

-- Ogni altra strada: Studio o l'API di Auth cancellano la riga e basta.
delete from auth.users where id = :'bea';
select is((select count(*)::int from private.revoche_apple), 3, 'anche un account cancellato da Studio si revoca');

-- Apple senza chiave: lo si dice.
select tests.crea_utente('dora@example.com') as dora \gset
select tests.con_apple(:'dora', 'apple-dora') \g /dev/null
select tests.come(:'dora');
select is(public.consegna_accesso_apple('iphone', 'c.dora'), true, 'consegna appena arrivata');
select tests.come_amministratore();
select presa as presa from private.prendi_consegne_apple(1) \gset
select tests.come(:'dora');
select is(public.elimina_account(), 'apple_a_mano', 'senza chiave l''app spiega come fare');
select tests.come_amministratore();
select is((select count(*)::int from private.consegne_apple where utente_id = :'dora'), 0, 'e la consegna sparisce con l''account');
-- Lo scambio era in corso: la chiave arriva dopo l'eliminazione.
select is(private.chiudi_consegna_apple(:'dora', 'iphone', :'presa', tests.cifrata('dora')), 'da_revocare',
  'la chiave arrivata dopo va subito tra le revoche');
select is((select count(*)::int from private.revoche_apple where chiave_cifrata = tests.cifrata('dora')), 1, 'una volta');

-- La stessa email e la stessa persona Apple possono tornare.
select tests.crea_utente('dora@example.com') as dora2 \gset
select lives_ok(format('select tests.con_apple(%L, %L)', :'dora2', 'apple-dora'), 'la stessa persona torna con la stessa email');
select is((select count(*)::int from private.chiavi_apple where utente_id = :'dora2'), 0, 'senza ereditare niente');

-- Un'eliminazione rifiutata non revoca.
select tests.con_apple(:'luigi', 'apple-luigi') \g /dev/null
select private.chiudi_consegna_apple(:'luigi', 'iphone', gen_random_uuid(), tests.cifrata('luigi')) \g /dev/null
select tests.come(:'luigi');
select throws_ok('select public.elimina_account()', 'P0001', null, 'l''unico proprietario non si elimina');
select tests.come_amministratore();
select is((select count(*)::int from private.chiavi_apple where utente_id = :'luigi'), 1, 'e la sua chiave resta');

-- Gli account inattivi (0029) passano dalla stessa strada.
select private.cancella_account(:'luigi') \g /dev/null
select is((select count(*)::int from private.revoche_apple where chiave_cifrata = tests.cifrata('luigi')), 1,
  'anche l''eliminazione automatica degli inattivi revoca');

-- ---------------------------------------------------------------------------------------------
-- Revocare
delete from private.revoche_apple where chiave_cifrata <> tests.cifrata('dora');
set role postino;
select id as revoca, presa as presa from private.prendi_revoche_apple(50) \gset
reset role;
select is_empty('select * from private.prendi_revoche_apple(50)', 'una revoca presa non si riprende');
select is(private.segna_revoca_apple(:'revoca', gen_random_uuid(), true), false, 'una presa sbagliata non chiude niente');
select is(private.segna_revoca_apple(:'revoca', :'presa', false), true, 'Apple giù: si riprova');
select is_empty('select * from private.prendi_revoche_apple(50)', 'non subito');

-- Attese crescenti, mai oltre sei ore, neanche dopo mille tentativi.
create function tests.attesa_dopo(n integer) returns interval language plpgsql as $$
declare p uuid := gen_random_uuid(); r bigint;
begin
  update private.revoche_apple set tentativi = n, presa = p, presa_il = now() returning id into r;
  perform private.segna_revoca_apple(r, p, false);
  return (select prossima_il - now() from private.revoche_apple where id = r);
end $$;
select results_eq('select tests.attesa_dopo(n) from unnest(array[1, 2, 5, 9, 10, 1000]) with ordinality t (n, i) order by i',
  $$values ('1 minute'::interval), ('2 minutes'), ('16 minutes'), ('256 minutes'), ('6 hours'), ('6 hours')$$,
  'attese crescenti, al massimo sei ore');
update private.revoche_apple set prossima_il = now(), presa = gen_random_uuid(), presa_il = now() - interval '10 minutes 1 second';
select id as revoca, presa as presa from private.prendi_revoche_apple(1) \gset
select ok(:'presa' is not null, 'postino caduto a metà: dopo dieci minuti si riprende');
select is(private.segna_revoca_apple(:'revoca', :'presa', true), true, 'fatta');
select is((select count(*)::int from private.revoche_apple), 0, 'e non resta niente');

insert into private.revoche_apple (origine, chiave_cifrata, creata_il)
values ('iphone', tests.cifrata('a'), now() - interval '30 days 1 second'), ('iphone', tests.cifrata('b'), now() - interval '29 days');
select is(private.pulisci_revoche_apple(), 1, 'dopo trenta giorni si abbandona');
select is((select count(*)::int from private.prendi_consegne_apple(null)), 0, 'quantità mancante: niente');
select is((select count(*)::int from private.prendi_revoche_apple(-1)), 0, 'o negativa');

-- ---------------------------------------------------------------------------------------------
-- controlli.sh, ogni cinque minuti, anche con il postino fermo
delete from private.revoche_apple;
delete from auth.identities where provider = 'apple';
select tests.crea_utente('gino@example.com') as gino \gset
select tests.crea_utente('ivo@example.com') as ivo \gset
select tests.con_apple(:'gino', 'apple-gino') \g /dev/null
select tests.con_apple(:'ivo', 'apple-ivo') \g /dev/null
delete from private.consegne_apple;
insert into private.consegne_apple (utente_id, origine, valore, consegnata_il)
values (:'gino', 'browser', 'r.vecchia', now() - interval '5 minutes 1 second'), (:'ivo', 'browser', 'r.fresca', now());
create function tests.stato_apple() returns text language sql as $$
  select revoche_ferme || ' ' || senza_chiave from private.stato_accesso_apple() $$;
select is(tests.stato_apple(), '0 0', 'niente di fermo');
select results_eq('select valore from private.consegne_apple', array['r.fresca'], 'un valore in chiaro scaduto sparisce senza il postino');
update auth.identities set last_sign_in_at = now() - interval '9 minutes' where user_id = :'gino';
select is(tests.stato_apple(), '0 0', 'chi è appena entrato: lo scambio può essere in corso');
update auth.identities set last_sign_in_at = now() - interval '11 minutes' where user_id = :'gino';
select is(tests.stato_apple(), '0 1', 'dopo dieci minuti senza chiave si conta');
insert into private.chiavi_apple (utente_id, origine, chiave_cifrata) values (:'gino', 'browser', tests.cifrata('gino'));
select is(tests.stato_apple(), '0 0', 'con la chiave no, da qualunque strada sia nata');
delete from private.chiavi_apple;
delete from private.revoche_apple;
update auth.identities set last_sign_in_at = now() - interval '7 days 1 second' where user_id = :'gino';
select is(tests.stato_apple(), '0 0', 'dopo sette giorni non si conta più');
insert into private.revoche_apple (origine, chiave_cifrata, creata_il)
values ('iphone', tests.cifrata('x'), now() - interval '1 day 1 second'), ('iphone', tests.cifrata('y'), now() - interval '23 hours');
select is(tests.stato_apple(), '1 0', 'una revoca ferma da più di un giorno si conta anche con zero tentativi');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'postino']) r
  where has_function_privilege(r, 'private.stato_accesso_apple()', 'execute')), 0, 'la chiama solo il server');

select * from finish();
rollback;
