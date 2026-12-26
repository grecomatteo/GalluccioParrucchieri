-- Il consenso scelto prima di confermare l'indirizzo non vale (migrazione 0090, T5-01): si spegne alla
-- prima conferma, e solo allora.
begin;
\ir ../aiuti.psql

select plan(12);

create function pg_temp.storia(utente uuid)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(concat_ws(' ', consenso, case when valore then 'sì' else 'no' end, origine,
                                       coalesce('v' || testo, '-')), ', ' order by id), '')
  from private.registro_consensi where profilo_id = utente
$$;
create function pg_temp.consensi(utente uuid)
returns text
language sql
security definer
as $$
  select concat_ws(' ', consenso_promozioni, consenso_abitudini) from public.profili where id = utente
$$;
grant execute on function pg_temp.storia(uuid), pg_temp.consensi(uuid) to anon, authenticated;

select tests.crea_utente('ivo@example.com', '{"nome": "X", "consenso_promozioni": true, "testo_consenso": 2}') as ivo \gset
select is(pg_temp.consensi(:'ivo'), 't f', 'prima della conferma il consenso è quello della registrazione');

-- Auth riscrive spesso la riga: finché l'indirizzo non è confermato non cambia niente.
update auth.users set email_confirmed_at = null, updated_at = now() where id = :'ivo';
select is(pg_temp.consensi(:'ivo'), 't f', 'un aggiornamento che non conferma non tocca il consenso');

update auth.users set email_confirmed_at = now() where id = :'ivo';
select is(pg_temp.storia(:'ivo'), 'promozioni sì registrazione v2, promozioni no registrazione -',
  'alla conferma il consenso si spegne, e la storia lo dice');
select is(current_setting('galluccio.origine_consenso', true), '', 'l''origine dichiarata non resta in giro');

-- La persona è dentro e ha la spunta davanti: l'app la rimanda.
select tests.come(:'ivo');
select is((public.cambia_consenso('promozioni', true, 2::smallint) ->> 'promozioni')::boolean, true, 'l''app lo riaccende');
select public.cambia_consenso('abitudini', true, 3::smallint) \g /dev/null
select tests.come_amministratore();
select is(pg_temp.storia(:'ivo'),
  'promozioni sì registrazione v2, promozioni no registrazione -, promozioni sì app v2, abitudini sì app v3',
  'e la prova è la sua scelta, dopo la conferma');

-- Da qui in poi la scelta è sua: riconfermare o cambiare indirizzo non la tocca.
update auth.users set email_confirmed_at = now() + interval '1 day' where id = :'ivo';
update auth.users set email = 'ivo.nuovo@example.com', email_confirmed_at = now() + interval '2 days' where id = :'ivo';
select is(pg_temp.consensi(:'ivo'), 't t', 'cambiare indirizzo non toglie i consensi');

-- Chi non aveva la spunta: nessuna riga in più.
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "consenso_promozioni": false}') as bruno \gset
update auth.users set email_confirmed_at = now() where id = :'bruno';
select is(pg_temp.storia(:'bruno'), 'promozioni no registrazione -', 'senza spunta la conferma non scrive niente');

-- Account senza profilo (staff in creazione, profilo cancellato): la conferma non si ferma.
select tests.crea_utente('vuoto@example.com', '{"consenso_promozioni": true}') as vuoto \gset
delete from public.profili where id = :'vuoto';
select lives_ok(format('update auth.users set email_confirmed_at = now() where id = %L', :'vuoto'),
  'un account senza profilo si conferma lo stesso');

-- Conferme insieme nella stessa istruzione: ognuna spegne il suo.
select tests.crea_utente('gruppo' || n || '@example.com', '{"consenso_promozioni": true}') as id from generate_series(1, 3) n;
update auth.users set email_confirmed_at = now() where email like 'gruppo%' and email <> 'gruppo3@example.com';
select is((select string_agg(consenso_promozioni::text, ' ' order by u.email) from public.profili p join auth.users u on u.id = p.id
           where u.email like 'gruppo%'), 'false false true', 'spento solo a chi ha confermato');

select ok(not has_function_privilege('authenticated', 'private.togli_consenso_alla_conferma()', 'execute')
      and not has_function_privilege('anon', 'private.togli_consenso_alla_conferma()', 'execute'),
  'la funzione non si chiama dall''app');
select has_trigger('auth', 'users', 'togli_consenso_alla_conferma', 'il trigger è su auth.users');

select * from finish();
rollback;
