-- Versioni dei testi nella storia dei consensi (migrazione 0093, 0.5.0-P1): entrano solo quelle
-- pubblicate, spegnere non si rifiuta mai, la registrazione non si ferma mai.
begin;
\ir ../aiuti.psql

select plan(22);

create function pg_temp.storia(utente uuid)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(concat_ws(' ', consenso, case when valore then 'sì' else 'no' end, origine,
                                       coalesce('v' || testo, '-')), ', ' order by id), '')
  from private.registro_consensi where profilo_id = utente
$$;

-- L'elenco si legge solo dal database.
select ok((select relrowsecurity from pg_class where oid = 'private.testi_consensi'::regclass), 'RLS accesa');
select is((select count(*)::int from information_schema.role_table_grants
           where table_schema = 'private' and table_name = 'testi_consensi'
             and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')), 0, 'nessun ruolo dell''API lo tocca');
select ok(not has_function_privilege('authenticated', 'private.testo_pubblicato(text, smallint)', 'execute'),
  'né chiama la funzione che controlla');

-- Accendere con una versione mai uscita.
select tests.crea_utente('ada@example.com', '{"nome": "Ada", "testo_consenso": 1}') as ada \gset
select tests.come(:'ada');
select throws_ok($$select public.cambia_consenso('promozioni', true, 999::smallint)$$, 'P0001', 'Richiesta non valida',
  'versione inventata: non si accende');
select throws_ok($$select public.cambia_consenso('promozioni', true, 4::smallint)$$, 'P0001', null, 'la prima non ancora uscita');
select throws_ok($$select public.cambia_consenso('promozioni', true, 32767::smallint)$$, 'P0001', null, 'la più grande possibile');
select tests.come_amministratore();
select is(pg_temp.storia(:'ada'), 'promozioni no registrazione v1', 'e nella storia non resta niente');
select is((select consenso_promozioni from public.profili where id = :'ada'), false, 'né nel profilo');
select is(coalesce(current_setting('galluccio.testo_consenso', true), ''), '', 'né la versione dichiarata');

select tests.come(:'ada');
select lives_ok($$select public.cambia_consenso('promozioni', true, 2::smallint)$$, 'una versione uscita si accende');
select throws_ok($$select public.cambia_consenso('promozioni', true, 999::smallint)$$, 'P0001', null,
  'inventata anche se è già acceso');
select lives_ok($$select public.cambia_consenso('abitudini', true, 2::smallint)$$, 'ogni consenso con i suoi testi');

-- Spegnere passa sempre: un'app più nuova del database non deve trattenere nessuno.
select lives_ok($$select public.cambia_consenso('promozioni', false, 999::smallint)$$, 'spegnere non si rifiuta mai');
select lives_ok($$select public.cambia_consenso('promozioni', true)$$, 'senza versione resta possibile');
select tests.come_amministratore();
select is(pg_temp.storia(:'ada'),
  'promozioni no registrazione v1, promozioni sì app v2, abitudini sì app v2, promozioni no app -, abitudini no app -, promozioni sì app -',
  'la versione inventata resta "non dichiarata"');

-- Le versioni sono di un consenso solo.
insert into private.testi_consensi (consenso, versione) values ('promozioni', 7);
select tests.come(:'ada');
select throws_ok($$select public.cambia_consenso('abitudini', true, 7::smallint)$$, 'P0001', null, 'la versione di un altro consenso non vale');
select lives_ok($$select public.cambia_consenso('promozioni', false, 7::smallint)$$, 'una versione appena pubblicata vale subito');
select tests.come_amministratore();

-- Registrazione.
select tests.crea_utente('ugo@example.com', '{"nome": "Ugo", "consenso_promozioni": true, "testo_consenso": 999}') as ugo \gset
select is(pg_temp.storia(:'ugo'), 'promozioni sì registrazione -', 'registrarsi non si ferma: versione non dichiarata');

-- Il vincolo tiene anche per chi scrive senza passare dal trigger.
select throws_ok(format($$insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
  values (%L, 'promozioni', true, now(), 'app', 999)$$, :'ugo'), '23503', null, 'la tabella rifiuta una versione inventata');
select throws_ok($$delete from private.testi_consensi where consenso = 'promozioni' and versione = 2$$, '23503', null,
  'una versione già usata non sparisce dall''elenco');
select throws_ok($$insert into private.testi_consensi (consenso, versione) values ('promozioni', 0)$$, '23514', null, 'niente versione zero');

-- Eliminando l'account la storia va via, l'elenco resta.
select count(*) as pubblicati from private.testi_consensi \gset
delete from auth.users where id = :'ada';
select is((select count(*)::int from private.registro_consensi where profilo_id = :'ada')
  || ' ' || (select count(*)::int from private.testi_consensi), '0 ' || :'pubblicati', 'account eliminato: resta solo l''elenco');

select * from finish();
rollback;
