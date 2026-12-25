-- Impostazioni della carta dal gestionale (migrazione 0066): chi può, limiti, versione, cosa
-- succede alle carte quando il numero di timbri scende o sale, l'anteprima. Le corse con chi
-- intanto dà timbri sono in npm run db:stress (scripts/stress-fedelta.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.coda_notifiche;
update public.impostazioni_salone set carta_timbri = 10, carta_sconto_percento = 20, giorni_conferma = 7,
  carta_premio_testo = 'su un prodotto', ora_promemoria_conferma = '19:30', fuso_orario = 'Europe/Rome';

select plan(38);

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint;
  return case when codice = 'P0001' then suggerimento else codice end;
end;
$$;
create function pg_temp.versione() returns timestamptz language sql stable security definer as $$
  select aggiornato_il from public.impostazioni_salone
$$;
create function pg_temp.salva(timbri integer, sconto integer default 20, testo text default 'su un prodotto',
  giorni integer default 7, ora time default '19:30') returns jsonb language sql as $$
  select public.salva_carta_fedelta(timbri, sconto, testo, giorni, ora, pg_temp.versione()) - 'versione'
$$;
create function pg_temp.regole() returns text language sql stable security definer as $$
  select concat_ws('|', carta_timbri, carta_sconto_percento, carta_premio_testo, giorni_conferma, ora_promemoria_conferma)
  from public.impostazioni_salone
$$;
create function pg_temp.metti(persona uuid, quanti integer) returns void language sql security definer as $$
  update public.carte set timbri = quanti where cliente_id = persona or cliente_senza_app_id = persona
$$;
-- Timbri, premi pronti con i timbri spesi, movimenti: "0 [4] carta_piena -4, persi -5".
create function pg_temp.carta(persona uuid) returns text language sql stable security definer as $$
  select c.timbri || ' ' || coalesce((select '[' || string_agg(r.timbri_spesi::text, ',') || ']' from public.premi r where r.carta_id = c.id and r.stato = 'pronto'), '[]')
    || coalesce((select ' ' || string_agg(m.tipo || ' ' || m.quantita, ', ' order by m.id) from private.movimenti_carta m where m.carta_id = c.id), '')
  from public.carte c where c.cliente_id = persona or c.cliente_senza_app_id = persona
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select tests.crea_utente('tre@example.com', '{"nome": "Tre"}') as tre \gset
select tests.crea_utente('quattro@example.com', '{"nome": "Quattro"}') as quattro \gset
select tests.crea_utente('nove@example.com', '{"nome": "Nove"}') as nove \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco \gset
select tests.crea_senza_app('Franco Pace') as franco \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');
select pg_temp.metti(:'tre', 3), pg_temp.metti(:'quattro', 4), pg_temp.metti(:'nove', 9), pg_temp.metti(:'franco', 6);

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come(:'tre');
select is(pg_temp.errore('select pg_temp.salva(8)'), '42501', 'il cliente non cambia la carta');
select is(pg_temp.errore('select public.anteprima_carta_fedelta(8)'), '42501', 'né vede l''anteprima');
select tests.come(:'marco');
select is(pg_temp.errore('select pg_temp.salva(8)'), '42501', 'barbiere rifiutato');
select is(pg_temp.errore('select public.anteprima_carta_fedelta(8)'), '42501', 'anche sull''anteprima');
select tests.come_anonimo();
select is(pg_temp.errore('select pg_temp.salva(8)'), '42501', 'il visitatore no');
select is(pg_temp.errore('select public.anteprima_carta_fedelta(8)'), '42501', 'nemmeno l''anteprima');
select tests.come(:'luigi');
select is(pg_temp.errore('update public.impostazioni_salone set carta_timbri = 5'), '42501', 'nemmeno il proprietario scrive le colonne da solo');
select is(pg_temp.errore('select private.regola_premi_tutte()'), '42501', 'né chiama la regola interna');

-- ---------------------------------------------------------------------------------------------
-- Limiti

select is(array(select pg_temp.errore(format('select pg_temp.salva(%s)', v)) from unnest(array['3', '13', 'null', '0', '-4', '2147483647']) v),
  array_fill('timbri_non_validi'::text, array[6]), 'timbri fuori dai limiti o mancanti');
select is(array(select pg_temp.errore(format('select pg_temp.salva(10, %s)', v)) from unnest(array['4', '51', 'null', '-20', '65556']) v),
  array_fill('sconto_non_valido'::text, array[5]), 'sconto');
select is(array(select pg_temp.errore(format('select pg_temp.salva(10, 20, %L)', v))
    from unnest(array['', '   ', chr(160) || chr(160) || chr(160) || chr(160), 'ab', '  ab  ', repeat('x', 81), null, 'su un' || chr(10) || 'prodotto', 'su un' || chr(8203) || 'prodotto', chr(8238) || 'prodotto']) v),
  array_fill('premio_non_valido'::text, array[10]), 'testo: vuoto, solo spazi, corto, lungo, mancante, a capo, caratteri invisibili');
select is(array(select pg_temp.errore(format('select pg_temp.salva(10, 20, ''prova'', %s)', v)) from unnest(array['0', '31', 'null', '-1']) v),
  array_fill('giorni_non_validi'::text, array[4]), 'giorni per confermare');
select is(array(select pg_temp.errore(format('select pg_temp.salva(10, 20, ''prova'', 7, %L)', v)) from unnest(array['19:30:01', '19:30:00.5', '24:00', null]) v),
  array_fill('ora_non_valida'::text, array[4]), 'ora con i secondi, le 24, mancante');
select is(pg_temp.regole(), '10|20|su un prodotto|7|19:30:00', 'dopo tutti i rifiuti non è cambiato niente');
select is(pg_temp.errore('select public.salva_carta_fedelta(8, 20, ''prova'', 7, ''19:30'', null)'), 'impostazioni_cambiate', 'senza versione');
select is(pg_temp.errore('select public.salva_carta_fedelta(8, 20, ''prova'', 7, ''19:30'', pg_temp.versione() - interval ''1 microsecond'')'),
  'impostazioni_cambiate', 'versione vecchia');
select is(array(select pg_temp.errore(format('select public.anteprima_carta_fedelta(%s)', v)) from unnest(array['3', '13', 'null']) v),
  array_fill('timbri_non_validi'::text, array[3]), 'anteprima con gli stessi limiti');

-- ---------------------------------------------------------------------------------------------
-- Senza toccare il numero

select is(pg_temp.salva(10, 5, '  ' || chr(160) || 'su uno shampoo ', 30, '00:00'), '{"premi_nati": 0, "timbri_persi": 0}'::jsonb, 'sconto, testo, giorni e ora: nessuna carta si muove');
select is(pg_temp.regole(), '10|5|su uno shampoo|30|00:00:00', 'salvati, con il testo pulito');
select is(pg_temp.salva(10, 50, repeat('è', 80), 1, '23:59'), '{"premi_nati": 0, "timbri_persi": 0}'::jsonb, 'i limiti esatti dall''altra parte, 80 lettere accentate');
select is(pg_temp.carta(:'nove'), '9 []', 'chi ne ha nove resta a nove');

-- ---------------------------------------------------------------------------------------------
-- Il numero scende a 4

select is(public.anteprima_carta_fedelta(4), '{"con_app": 2, "senza_app": 1, "timbri_persi": 7}'::jsonb, 'anteprima: due con l''app, uno senza, sette timbri persi');
select is(public.anteprima_carta_fedelta(12), '{"con_app": 0, "senza_app": 0, "timbri_persi": 0}'::jsonb, 'alzare non tocca nessuno');
select is(pg_temp.carta(:'nove'), '9 []', 'l''anteprima non cambia niente');
select is(pg_temp.salva(4, 25, 'su un prodotto'), '{"premi_nati": 3, "timbri_persi": 7}'::jsonb, 'fa quello che l''anteprima diceva');
select is(pg_temp.carta(:'tre'), '3 []', 'tre su quattro: niente');
select is(pg_temp.carta(:'quattro'), '0 [4] carta_piena -4', 'quattro: un premio, niente di perso');
select is(pg_temp.carta(:'nove'), '0 [4] carta_piena -4, persi -5', 'nove: un premio solo e cinque persi');
select is(pg_temp.carta(:'franco'), '0 [4] carta_piena -4, persi -2', 'anche chi non ha l''app');
select tests.come_amministratore();
select is((select array_agg(distinct sconto_percento || ' ' || testo) from public.premi), array['25 su un prodotto'], 'con lo sconto e il testo appena salvati');
select is((select count(*) || ' ' || bool_and(tipo::text = 'premio_pronto' and canale = 'push') || ' ' || count(email_inviata_il) from private.coda_notifiche),
  '2 true 0', 'un annuncio a chi ha l''app, mai per email');
select tests.come(:'luigi');
select is(pg_temp.salva(4, 25, 'su un prodotto'), '{"premi_nati": 0, "timbri_persi": 0}'::jsonb, 'salvare di nuovo non fa nascere altro');

-- Rialzare a 12 con i premi pronti: restano, con i timbri che sono costati.
select is(pg_temp.salva(12), '{"premi_nati": 0, "timbri_persi": 0}'::jsonb, 'da 4 a 12');
select is(pg_temp.carta(:'nove'), '0 [4] carta_piena -4, persi -5', 'il premio pronto resta');
select is(pg_temp.errore(format('select public.salone_muovi_timbri(%L, 1, gen_random_uuid())', :'nove')), 'carta_piena', 'e la carta è ancora piena');
select public.salone_muovi_timbri(:'nove', -1, gen_random_uuid()) \g /dev/null
select is(pg_temp.carta(:'nove'), '0 [4] carta_piena -4, persi -5, persi 1, a_mano -1',
  'una correzione dopo il cambio riprende dai persi');

-- La passata unica fa le stesse cose della regola di una carta sola.
select tests.come_amministratore();
delete from public.premi;
delete from private.movimenti_carta;
select pg_temp.metti(:'quattro', 11), pg_temp.metti(:'nove', 11), pg_temp.metti(:'tre', 4), pg_temp.metti(:'franco', 4);
update public.impostazioni_salone set carta_timbri = 4;
select private.regola_premi(id) from public.carte where cliente_id = :'quattro' or cliente_id = :'tre';
select private.regola_premi_tutte();
select is(array[pg_temp.carta(:'nove'), pg_temp.carta(:'franco')], array[pg_temp.carta(:'quattro'), pg_temp.carta(:'tre')],
  'stesse righe da private.regola_premi e da private.regola_premi_tutte');
select is((select count(*)::int from public.carte c, public.impostazioni_salone i where c.timbri >= i.carta_timbri), 0, 'nessuna carta oltre il numero');

select * from finish();
rollback;
