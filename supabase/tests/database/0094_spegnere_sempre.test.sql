-- Spegnere un consenso con una versione assurda (migrazione 0094): passa, accendere no.
begin;
\ir ../aiuti.psql

select plan(12);

select tests.crea_utente('ada@example.com', '{"nome": "Ada", "testo_consenso": 1}') as ada \gset
select tests.come(:'ada');

select throws_ok(format($$select public.cambia_consenso('promozioni', true, %s::smallint)$$, v), 'P0001', 'Richiesta non valida',
  'accendere con ' || v || ' si rifiuta')
from unnest(array['0', '(-1)', '(-32768)']) v;

select lives_ok($$select public.cambia_consenso('promozioni', true, 2::smallint)$$, 'acceso');
select lives_ok($$select public.cambia_consenso('abitudini', true, 2::smallint)$$, 'acceso anche il secondo');
select lives_ok($$select public.cambia_consenso('abitudini', false, 0::smallint)$$, 'spegnere con zero passa');
select lives_ok($$select public.cambia_consenso('promozioni', false, (-1)::smallint)$$, 'spegnere con una negativa passa');
select lives_ok($$select public.cambia_consenso('promozioni', false, (-32768)::smallint)$$, 'anche se è già spento');

-- Un consenso che non esiste resta un errore anche spegnendo.
select throws_ok($$select public.cambia_consenso('altro', false, 1::smallint)$$, 'P0001', null, 'consenso sconosciuto');
select throws_ok($$select public.cambia_consenso('promozioni', null, 1::smallint)$$, 'P0001', null, 'né acceso né spento');

select tests.come_amministratore();
select is((select consenso_promozioni or consenso_abitudini from public.profili where id = :'ada'), false, 'tutti e due spenti');
select is((select string_agg(consenso || ' ' || coalesce('v' || testo, '-'), ', ' order by id)
           from private.registro_consensi where profilo_id = :'ada' and not valore and origine = 'app'),
  'abitudini -, promozioni -', 'nella storia la versione resta non dichiarata');

select * from finish();
rollback;
