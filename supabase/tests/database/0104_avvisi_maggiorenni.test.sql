-- Avvisi scelti dagli appuntamenti: 18 anni scritti o dichiarati (migrazione 0104, T5-15).
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.coda_notifiche;
delete from private.avvisi_inattivita;
delete from public.avvisi;
delete from public.ruoli_utente;
delete from auth.users;

select no_plan();

create temp table persone (chi text primary key, id uuid);
create function pg_temp.di(cercato text) returns uuid language sql stable as $$ select id from persone where chi = cercato $$;
create function pg_temp.nato(chi text, il date) returns void language sql as $$
  update public.profili set data_nascita = il where id = pg_temp.di(chi)
$$;
create function pg_temp.sceglie(chi text, quale text, valore boolean, testo smallint default null) returns void language plpgsql as $$
begin
  perform tests.come(pg_temp.di(chi));
  perform public.cambia_consenso(quale, valore, testo);
  perform tests.come_amministratore();
end;
$$;
create function pg_temp.cliente(chi text, testo smallint) returns uuid language plpgsql as $$
declare
  nuovo uuid := tests.crea_utente(chi || '@example.com', jsonb_build_object('nome', initcap(chi)));
begin
  update auth.users set email_confirmed_at = now() where auth.users.id = nuovo;
  insert into persone values (chi, nuovo);
  perform pg_temp.sceglie(chi, 'promozioni', true, 2::smallint);
  if testo > 0 then perform pg_temp.sceglie(chi, 'abitudini', true, testo); end if;
  return nuovo;
end;
$$;
create function pg_temp.oggi() returns date language sql stable as $$
  select (now() at time zone fuso_orario)::date from public.impostazioni_salone
$$;
create function pg_temp.ammessi(guarda boolean) returns text language sql stable as $$
  select coalesce(string_agg(p.chi, ',' order by p.chi), '-')
  from private.clienti_ammessi(guarda, now()) c join persone p on p.id = c.cliente_id
$$;
create function pg_temp.acceso(chi text) returns boolean language sql stable as $$
  select consenso_abitudini from public.profili where id = pg_temp.di(chi)
$$;
create function pg_temp.dichiara(chi text) returns boolean language sql stable as $$
  select exists (select 1 from private.maggiorenni_dichiarati where cliente_id = pg_temp.di(chi))
$$;

-- ---------------------------------------------------------------------------------------------
-- La dichiarazione sta nel testo

select results_eq($$select consenso, versione from private.testi_consensi where dichiara_maggiorenne$$,
  $$values ('abitudini', 3::smallint)$$, 'la dichiarazione sta solo nel testo 3 del secondo consenso');
select ok(not has_table_privilege(r, 'private.maggiorenni_dichiarati', 'select'), r || ' non chiede chi ha dichiarato l''età')
from unnest(array['anon', 'authenticated', 'service_role', 'postino']) r;

select pg_temp.cliente('nuovo', 3::smallint) \g /dev/null
select pg_temp.cliente('vecchio', 2::smallint) \g /dev/null
select pg_temp.cliente('muto', null) \g /dev/null
select pg_temp.cliente('solo', 0::smallint) \g /dev/null
select pg_temp.sceglie('muto', 'abitudini', true);
select is(pg_temp.ammessi(true), 'nuovo', 'senza data: solo chi ha acceso leggendo la dichiarazione');
select is(pg_temp.ammessi(false), 'muto,nuovo,solo,vecchio', 'agli avvisi per tutti la dichiarazione non serve');

-- ---------------------------------------------------------------------------------------------
-- La data vale più della dichiarazione

select pg_temp.nato('nuovo', (pg_temp.oggi() - interval '18 years')::date + 1);
select is(pg_temp.ammessi(true), '-', 'dichiara 18 anni ma li compie domani: no');
select ok(not pg_temp.acceso('nuovo') and not pg_temp.dichiara('nuovo'), 'la data la smentisce: interruttore spento e dichiarazione caduta');
select throws_ok($$select pg_temp.sceglie('nuovo', 'abitudini', true, 3::smallint)$$, 'P0001', null, 'con quella data non si riaccende');
select tests.come_amministratore();
select lives_ok($$select pg_temp.sceglie('nuovo', 'abitudini', false)$$, 'spegnere riesce sempre');
select is((select consenso_abitudini_il from public.profili where id = pg_temp.di('nuovo')),
  (select quando from private.registro_consensi where profilo_id = pg_temp.di('nuovo') and consenso = 'abitudini' order by id desc limit 1),
  'lo spegnimento ha la sua data, uguale nella storia');
select pg_temp.nato('nuovo', null);
select is(pg_temp.ammessi(true), '-', 'tolta la data da minorenne la dichiarazione di prima non torna');
select pg_temp.nato('nuovo', (pg_temp.oggi() - interval '18 years')::date);
select is(pg_temp.ammessi(true), '-', 'e nemmeno con una data nuova: si richiede');
select pg_temp.sceglie('nuovo', 'abitudini', true, 3::smallint);
select is(pg_temp.ammessi(true), 'nuovo', 'li compie oggi: sì');
select pg_temp.nato('vecchio', '1980-05-01');
select is(pg_temp.ammessi(true), 'nuovo,vecchio', 'con la data da maggiorenne basta il testo vecchio');
select pg_temp.nato('vecchio', null);
select is(pg_temp.ammessi(true), 'nuovo', 'tolta la data, senza dichiarazione non resta niente');
select ok(not pg_temp.acceso('vecchio'), 'e l''interruttore si spegne');

-- ---------------------------------------------------------------------------------------------
-- Vale l'ultima scelta

select pg_temp.nato('nuovo', null);
select ok(pg_temp.acceso('nuovo'), 'tolta una data da maggiorenne, chi ha dichiarato resta acceso');
select pg_temp.sceglie('nuovo', 'abitudini', false);
select ok(not pg_temp.dichiara('nuovo'), 'chi spegne ritira anche la dichiarazione');
select pg_temp.sceglie('nuovo', 'abitudini', true, 2::smallint);
select is(pg_temp.ammessi(true), '-', 'riacceso con il testo vecchio: la dichiarazione di prima non vale più');
select pg_temp.sceglie('nuovo', 'abitudini', false);
select pg_temp.sceglie('nuovo', 'abitudini', true, 3::smallint);
select is(pg_temp.ammessi(true), 'nuovo', 'riacceso con il testo nuovo: vale di nuovo');
select pg_temp.sceglie('nuovo', 'promozioni', false);
select ok(not pg_temp.dichiara('nuovo'), 'spento il primo consenso si spegne tutto');
select pg_temp.sceglie('nuovo', 'promozioni', true, 2::smallint);
select is(pg_temp.ammessi(true), '-', 'riacceso solo il primo: il secondo si richiede');
select pg_temp.sceglie('nuovo', 'abitudini', true, 3::smallint);

-- All'invio la regola si rilegge: le prove stanno con la coda, in 0092.
select * from finish();
rollback;
