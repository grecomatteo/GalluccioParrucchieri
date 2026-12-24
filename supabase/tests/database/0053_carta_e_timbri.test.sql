-- Carta fedeltà (migrazione 0053): la carta nasce con la persona, il timbro segue lo stato
-- dell'appuntamento su ogni strada, il premio nasce a carta piena e tiene lo sconto promesso, le
-- correzioni disfano premi pronti e mai quelli usati, il totale non va mai sotto zero e resta
-- uguale alla somma dei movimenti; permessi, scarico dei dati, riempimento per chi c'era già.
-- Le corse tra sessioni sono in npm run db:stress (scripts/stress-fedelta.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
update public.impostazioni_salone
set carta_timbri = 10, carta_sconto_percento = 20, carta_premio_testo = 'su un prodotto a scelta';

select plan(92);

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
grant execute on function pg_temp.errore(text) to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.crea_senza_app('Franco') as franco \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio');

create temp sequence giorno;
-- Un appuntamento passato, ogni volta in un giorno diverso.
create function pg_temp.passato(cliente uuid, scheda uuid default null, stato public.stato_appuntamento default 'prenotato')
returns uuid
language sql
as $$
  insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
  select cliente, scheda, b.id, s.id,
    tstzrange(x.t, x.t + interval '30 minutes', '[)'), stato
  from public.barbieri b, public.servizi s,
    (select date_trunc('day', now()) - make_interval(days => nextval('giorno')::int) + interval '10 hours' as t) x
  returning id
$$;
create function pg_temp.stato(app uuid, nuovo public.stato_appuntamento) returns void language sql as $$
  update public.appuntamenti set stato = nuovo where id = app
$$;
create function pg_temp.carta(persona uuid) returns uuid language sql as $$
  select id from public.carte where cliente_id = persona or cliente_senza_app_id = persona
$$;
create function pg_temp.timbri(persona uuid) returns integer language sql as $$
  select timbri::int from public.carte where id = pg_temp.carta(persona)
$$;
-- I premi per stato: "pronti/usati/tolti".
create function pg_temp.premi(persona uuid) returns text language sql as $$
  select concat_ws('/', count(*) filter (where stato = 'pronto'), count(*) filter (where stato = 'usato'),
    count(*) filter (where stato = 'tolto'))
  from public.premi where carta_id = pg_temp.carta(persona)
$$;
create function pg_temp.a_mano(persona uuid, quanti integer) returns boolean language sql as $$
  select private.muovi_carta(pg_temp.carta(persona), 'a_mano', quanti)
$$;
create function pg_temp.usa(persona uuid) returns void language sql as $$
  update public.premi set stato = 'usato', usato_il = now(), modo = 'a_mano'
  where id = (select id from public.premi where carta_id = pg_temp.carta(persona) and stato = 'pronto'
              order by pronto_il, id limit 1)
$$;
-- Riporta la persona a una carta vuota e nuova.
create function pg_temp.azzera(persona uuid) returns void language sql as $$
  delete from public.appuntamenti where persona in (cliente_id, cliente_senza_app_id);
  delete from private.movimenti_carta where carta_id = pg_temp.carta(persona);
  delete from public.premi where carta_id = pg_temp.carta(persona);
  update public.carte set timbri = 0 where id = pg_temp.carta(persona);
$$;
-- Le invarianti di tutte le carte: vuoto se va tutto bene.
create function pg_temp.storte() returns setof text language sql as $$
  select 'totale ' || c.numero from public.carte c
  where c.timbri <> (select coalesce(sum(m.quantita), 0) from private.movimenti_carta m where m.carta_id = c.id)
  union all
  select 'fuori limite ' || c.numero from public.carte c, public.impostazioni_salone i
  where c.timbri < 0 or c.timbri >= i.carta_timbri
  union all
  select 'timbri con un premio pronto ' || c.numero from public.carte c
  where c.timbri > 0 and exists (select 1 from public.premi r where r.carta_id = c.id and r.stato = 'pronto')
  union all
  select 'persi ripresi due volte ' || r.id from public.premi r
  where (select coalesce(sum(m.quantita), 0) from private.movimenti_carta m where m.premio_id = r.id and m.tipo = 'persi') > 0
  union all
  select 'ricevuti ' || c.numero from public.carte c
  where c.timbri + (select coalesce(sum(r.timbri_spesi), 0) from public.premi r where r.carta_id = c.id and r.stato <> 'tolto')
    <> (select coalesce(sum(m.quantita), 0) from private.movimenti_carta m
        where m.carta_id = c.id and m.tipo in ('taglio', 'taglio_tolto', 'a_mano', 'persi'))
  union all
  select 'senza timbro ' || a.id from public.appuntamenti a
  where a.stato = 'svolto' and (a.cliente_id is not null or a.cliente_senza_app_id is not null)
    and not exists (select 1 from private.movimenti_carta m
                    where m.appuntamento_id = a.id and m.tipo = 'taglio' and m.annullato_il is null)
$$;

-- ---------------------------------------------------------------------------------------------
-- La carta nasce con la persona

select is((select count(*)::int from public.carte where cliente_id in (:'anna', :'bruno', :'luigi')), 3,
  'ogni account ha la sua carta appena nasce, staff compreso');
select is(pg_temp.timbri(:'franco'), 0, 'anche il cliente senza app ha una carta, vuota');
select is((select count(distinct numero)::int from public.carte), (select count(*)::int from public.carte),
  'ogni carta ha un numero suo');
select is(pg_temp.errore(format('insert into public.carte (cliente_id) values (%L)', :'anna')), '23505',
  'una carta sola per persona');
select is(pg_temp.errore(format('insert into public.carte (cliente_id, cliente_senza_app_id) values (%L, %L)', :'anna', :'franco')),
  '23514', 'una carta non è di due persone');
select is(pg_temp.errore('insert into public.carte default values'), '23514', 'né di nessuno');

-- ---------------------------------------------------------------------------------------------
-- Il timbro segue lo stato (un_appuntamento_un_timbro)

select pg_temp.passato(:'anna') as a1 \gset
select is(pg_temp.timbri(:'anna'), 0, 'prenotare non dà timbri');
select pg_temp.stato(:'a1', 'svolto');
select is(pg_temp.timbri(:'anna'), 1, 'un appuntamento svolto dà un timbro');
select pg_temp.stato(:'a1', 'svolto');
update public.appuntamenti set prezzo_centesimi = 2000 where id = :'a1';
select is(pg_temp.timbri(:'anna'), 1, 'un_appuntamento_un_timbro: svolto due volte, o ritoccato, ne dà uno');
select is(pg_temp.errore(format($$insert into private.movimenti_carta (carta_id, tipo, quantita, appuntamento_id)
  values (%L, 'taglio', 1, %L)$$, pg_temp.carta(:'anna'), :'a1')), '23505',
  'il secondo timbro lo ferma anche il database');
select pg_temp.stato(:'a1', 'mancato');
select is(pg_temp.timbri(:'anna'), 0, 'da venuto a non venuto il timbro torna indietro');
select pg_temp.stato(:'a1', 'svolto');
select is(pg_temp.timbri(:'anna'), 1, 'e di nuovo venuto: un timbro');
select results_eq(format($$select tipo, quantita::int, annullato_il is not null from private.movimenti_carta
  where appuntamento_id = %L order by id$$, :'a1'),
  $$values ('taglio', 1, true), ('taglio_tolto', -1, false), ('taglio', 1, false)$$,
  'il registro racconta tutto e segna il timbro annullato');
select pg_temp.stato(:'a1', 'annullato');
select is(pg_temp.timbri(:'anna'), 0, 'uno svolto annullato dal proprietario perde il timbro');
select pg_temp.passato(:'anna', null, 'svolto') as a2 \gset
select is(pg_temp.timbri(:'anna'), 1, 'inserito già svolto (storico): timbro');
select pg_temp.passato(:'anna', null, 'mancato') as a3 \gset
select is(pg_temp.timbri(:'anna'), 1, 'chi non è venuto non prende timbri');
select pg_temp.passato(null, :'franco', 'svolto') as f1 \gset
select is(pg_temp.timbri(:'franco'), 1, 'il cliente senza app prende il timbro sulla carta della scheda');
select pg_temp.passato(null, null, 'svolto') as nessuno \gset
select is((select count(*)::int from private.movimenti_carta where appuntamento_id = :'nessuno'), 0,
  'un appuntamento senza cliente si segna svolto e non dà timbri');
select is(pg_temp.errore(format($$select pg_temp.stato(%L, 'mancato')$$, :'nessuno')), null, 'e si corregge senza errori');

-- il_timbro_si_toglie_dalla_carta_che_l_ha_avuto
update public.appuntamenti set cliente_id = :'bruno' where id = :'a2';
select is(array[pg_temp.timbri(:'anna'), pg_temp.timbri(:'bruno')], array[1, 0], 'cambiare cliente non sposta il timbro');
select pg_temp.stato(:'a2', 'mancato');
select is(array[pg_temp.timbri(:'anna'), pg_temp.timbri(:'bruno')], array[0, 0],
  'il_timbro_si_toglie_dalla_carta_che_l_ha_avuto');
select pg_temp.stato(:'a2', 'svolto');
select is(array[pg_temp.timbri(:'anna'), pg_temp.timbri(:'bruno')], array[0, 1],
  'il timbro nuovo va al cliente di adesso');

-- Cancellare un appuntamento svolto lascia il timbro, senza collegamento.
delete from public.appuntamenti where id = :'a2';
select is(pg_temp.timbri(:'bruno'), 1, 'cancellato l''appuntamento, il timbro resta');
select is_empty('select * from pg_temp.storte()', 'invarianti dopo i cambi di stato');

-- ---------------------------------------------------------------------------------------------
-- Carta piena

select pg_temp.azzera(:'anna');
select pg_temp.passato(:'anna', null, 'svolto') from generate_series(1, 9);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '9 0/0/0', 'nove timbri, nessun premio');
select pg_temp.passato(:'anna', null, 'svolto') as decimo \gset
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0',
  'a_dieci_timbri_nasce_un_premio e la carta riparte da zero');
select results_eq(format('select sconto_percento::int, testo, timbri_spesi::int from public.premi where carta_id = %L', pg_temp.carta(:'anna')),
  $$values (20, 'su un prodotto a scelta', 10)$$, 'il premio tiene sconto, testo e timbri del momento');
update public.impostazioni_salone set carta_sconto_percento = 30, carta_premio_testo = 'su uno shampoo a scelta';
select pg_temp.passato(:'anna', null, 'svolto') as undicesimo \gset
select pg_temp.passato(:'anna', null, 'svolto') as dodicesimo \gset
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0',
  'a_carta_piena_i_tagli_non_contano (T4-01)');
select is((select array_agg(quantita::int) from private.movimenti_carta where appuntamento_id in (:'undicesimo', :'dodicesimo')),
  array[0, 0], 'ma restano scritti, con 0 timbri');
select is(pg_temp.errore(format('select private.muovi_carta(%L, ''a_mano'', 1)', pg_temp.carta(:'anna'))), 'carta_piena',
  'a mano non si aggiunge a una carta piena');

select tests.come(:'anna');
select is(public.mia_carta() - 'numero' - 'premi_pronti' - 'adesso', jsonb_build_object(
    'timbri', 0, 'timbri_totali', 10, 'sconto_percento', 30, 'premio_testo', 'su uno shampoo a scelta',
    'ultimo_uso', null, 'timbri_ricevuti', 10), 'mia_carta: le regole di oggi e i timbri ricevuti, senza quelli a carta piena');
select is(public.mia_carta() #> '{premi_pronti,0}' ->> 'sconto_percento', '20',
  'il_premio_tiene_lo_sconto_promesso anche se poi cambia');
select tests.come_amministratore();

-- Correggere un taglio a carta piena non toglie un timbro mai dato, prima e dopo aver usato il premio.
select pg_temp.stato(:'undicesimo', 'mancato');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0',
  'corretto un taglio a carta piena, il premio resta');
select pg_temp.usa(:'anna');
select pg_temp.passato(:'anna', null, 'svolto') from generate_series(1, 2);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '2 0/1/0', 'usato il premio la carta riparte da zero');
select pg_temp.stato(:'dodicesimo', 'mancato');
select is(pg_temp.timbri(:'anna'), 2, 'un taglio a carta piena corretto dopo non tocca la carta nuova');
select pg_temp.stato(:'dodicesimo', 'svolto');
select is(pg_temp.timbri(:'anna'), 3, 'e se torna venuto conta la carta com''è adesso');
select pg_temp.stato(:'undicesimo', 'annullato');
select is(pg_temp.timbri(:'anna'), 3, 'annullare ciò che era già non venuto non cambia niente');
select is_empty('select * from pg_temp.storte()', 'invarianti con i tagli a carta piena');

-- Correzione del timbro che ha riempito la carta: il premio si disfa.
select pg_temp.azzera(:'anna');
select pg_temp.passato(:'anna', null, 'svolto') from generate_series(1, 9);
select pg_temp.passato(:'anna', null, 'svolto') as decimo \gset
select pg_temp.stato(:'decimo', 'mancato');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '9 0/0/1', 'il premio pronto si disfa e tornano i suoi timbri');
select is_empty('select * from pg_temp.storte()', 'invarianti dopo il premio disfatto');

-- Il premio usato non si tocca: il timbro resta consumato e la carta non va sotto zero.
select pg_temp.azzera(:'anna');
select pg_temp.passato(:'anna', null, 'svolto') from generate_series(1, 9);
select pg_temp.passato(:'anna', null, 'svolto') as ultimo \gset
select pg_temp.usa(:'anna');
select pg_temp.stato(:'ultimo', 'mancato');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 0/1/0',
  'mai_sotto_zero: premio già usato, lo stato cambia e il timbro resta consumato');
select is((select stato::text from public.appuntamenti where id = :'ultimo'), 'mancato', 'l''appuntamento è non venuto');
select pg_temp.stato(:'ultimo', 'svolto');
select is(pg_temp.timbri(:'anna'), 0, 'tornato venuto non prende un secondo timbro');
select pg_temp.passato(:'anna', null, 'svolto') as dopo \gset
select pg_temp.stato(:'ultimo', 'mancato');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 0/1/0',
  'con un timbro nuovo sulla carta la correzione lo toglie');
select tests.come(:'anna');
select is(public.mia_carta() #>> '{ultimo_uso,sconto_percento}', '30', 'mia_carta dice l''ultimo sconto usato');
select is((public.mia_carta() ->> 'timbri_ricevuti')::int, 10, 'timbri ricevuti: conta anche i premi usati');
select tests.come_amministratore();
select is_empty('select * from pg_temp.storte()', 'invarianti dopo il premio usato');

-- ---------------------------------------------------------------------------------------------
-- A mano e numero di timbri che cambia

select pg_temp.azzera(:'anna');
select pg_temp.a_mano(:'anna', 8);
select pg_temp.a_mano(:'anna', 5);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0', '5 timbri con 8 sulla carta: un premio, i 3 di troppo si perdono');
select results_eq(format('select tipo, quantita::int, premio_id is not null from private.movimenti_carta where carta_id = %L order by id', pg_temp.carta(:'anna')),
  $$values ('a_mano', 8, false), ('a_mano', 5, false), ('carta_piena', -10, true), ('persi', -3, true)$$,
  'il registro dice quanti se ne sono persi e per quale premio');
select is(pg_temp.a_mano(:'anna', -2), true, 'toglierne meno di quelli persi');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0', 'li prende dai persi: il premio resta');
select is(pg_temp.a_mano(:'anna', -3), true, 'toglierne gli altri tre');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '8 0/0/1', 'una_svista_si_annulla: si torna a 8');
select pg_temp.a_mano(:'anna', 2);
select is(pg_temp.a_mano(:'anna', -11), false, 'più di quanto c''è: no');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/1', 'e non cambia niente');
select is((select count(*)::int from private.movimenti_carta where carta_id = pg_temp.carta(:'anna') and quantita = -11 and tipo = 'a_mano'), 0,
  'nemmeno nel registro');
select is(pg_temp.a_mano(:'anna', -10), true, 'tutto quanto c''è: sì');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 0/0/2', 'e la carta è vuota');

-- I persi per un premio già usato non tornano più.
select pg_temp.a_mano(:'anna', 12);
select pg_temp.usa(:'anna');
select is(pg_temp.a_mano(:'anna', -1), false, 'i timbri persi per un premio usato non si riprendono');

-- Due premi pronti insieme: succede solo unendo due carte (0057) o rimettendo un premio (0055).
select pg_temp.azzera(:'anna');
select pg_temp.a_mano(:'anna', 12);
insert into public.premi (carta_id, sconto_percento, testo, timbri_spesi, pronto_il)
values (pg_temp.carta(:'anna'), 20, 'su un prodotto', 10, now() + interval '1 second') returning id as secondo \gset
insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id) values
  (pg_temp.carta(:'anna'), 'persi', -1, :'secondo');
insert into private.movimenti_carta (carta_id, tipo, quantita) values (pg_temp.carta(:'anna'), 'a_mano', 11);
insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id) values
  (pg_temp.carta(:'anna'), 'carta_piena', -10, :'secondo');
select is_empty('select * from pg_temp.storte()', 'due premi pronti, 3 timbri persi: preparazione coerente');
select is(pg_temp.a_mano(:'anna', -4), true, 'toglierne 4');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/1', 'i tre persi, poi si disfa il più recente');
select is((select stato::text from public.premi where id = :'secondo'), 'tolto', 'proprio il più recente');
select is_empty('select * from pg_temp.storte()', 'e i 9 che tornano si perdono per il premio rimasto');
select is(pg_temp.a_mano(:'anna', -9), true, 'che si possono ancora togliere');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/1', 'senza toccarlo');

update public.impostazioni_salone set carta_timbri = 4;
select pg_temp.azzera(:'anna');
select pg_temp.a_mano(:'anna', 12);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0', 'con 4 timbri per carta, 12 fanno un premio solo');
select pg_temp.a_mano(:'anna', -12);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 0/0/1', 'dodici_tolti_riportano_a_zero');

-- Il numero cambia mentre un premio è pronto: si restituiscono i timbri spesi allora.
select pg_temp.a_mano(:'anna', 4);
update public.impostazioni_salone set carta_timbri = 12;
select pg_temp.a_mano(:'anna', -1);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '3 0/0/2', 'premio da 4 disfatto ora che ne servono 12: tornano 4');
select pg_temp.a_mano(:'anna', 9);
update public.impostazioni_salone set carta_timbri = 4;
select pg_temp.a_mano(:'anna', -1);
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/3',
  'premio da 12 disfatto ora che ne servono 4: 11 timbri sono un premio, gli altri si perdono');

-- Abbassare il numero: chi ha già abbastanza timbri riceve un premio solo.
update public.impostazioni_salone set carta_timbri = 12;
select pg_temp.azzera(:'anna');
select pg_temp.a_mano(:'anna', 11);
update public.impostazioni_salone set carta_timbri = 5;
select is(private.regola_premi(pg_temp.carta(:'anna')), 1, 'da 12 a 5 con 11 timbri: nasce un premio solo');
select is(pg_temp.timbri(:'anna') || ' ' || pg_temp.premi(:'anna'), '0 1/0/0', 'e gli altri 6 si perdono');
select is(private.regola_premi(pg_temp.carta(:'anna')), 0, 'ripeterlo non cambia niente');
select is_empty('select * from pg_temp.storte()', 'invarianti dopo i cambi del numero');
update public.impostazioni_salone set carta_timbri = 10;

select is(pg_temp.errore($$update public.impostazioni_salone set carta_timbri = 3$$), '23514', 'almeno 4 timbri');
select is(pg_temp.errore($$update public.impostazioni_salone set carta_timbri = 13$$), '23514', 'al massimo 12');
select is(pg_temp.errore($$update public.impostazioni_salone set carta_premio_testo = '     '$$), '23514', 'testo di soli spazi: no');
select is(pg_temp.errore($$update public.impostazioni_salone set carta_premio_testo = E'su un\nprodotto'$$), '23514', 'testo su due righe: no');

-- ---------------------------------------------------------------------------------------------
-- Permessi: il_cliente_non_legge_carte_altrui

select tests.come(:'bruno');
select is(pg_temp.errore('select * from public.carte'), '42501', 'il_cliente_non_legge_carte_altrui: niente tabella delle carte');
select is(pg_temp.errore('update public.premi set stato = ''usato'''), '42501', 'né dei premi, in scrittura');
select is(pg_temp.errore(format('select private.muovi_carta(%L, ''a_mano'', 5)', :'anna')), '42501', 'né la funzione interna');
select is(public.mia_carta() ->> 'timbri', '1', 'Bruno vede solo la sua');
select is(pg_temp.errore('update public.impostazioni_salone set carta_timbri = 4'), '42501', 'il numero di timbri non si scrive dall''API');
select tests.come(:'luigi');
select is(pg_temp.errore('update public.impostazioni_salone set carta_timbri = 4'), '42501', 'nemmeno dal proprietario: passa dalla sua funzione');
select tests.come_anonimo();
select is(pg_temp.errore('select public.mia_carta()'), '42501', 'il visitatore non ha una carta');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati, riempimento, eliminazione

select pg_temp.passato(:'bruno') as b1 \gset
select tests.come(:'luigi');
update public.appuntamenti set stato = 'svolto' where id = :'b1';
select tests.come(:'bruno');
select is((public.esporta_miei_dati() #> '{carta,movimenti,-1}') - 'quando',
  '{"tipo": "taglio", "quantita": 1, "annullato_il": null}'::jsonb, 'lo scarico ha i movimenti, senza dire chi li ha fatti');
select tests.come(:'luigi');
select is(jsonb_path_query_array(public.esporta_miei_dati(), '$.registro_carte[*].tipo'), '["taglio"]'::jsonb,
  'lo staff ritrova le proprie operazioni sulle carte');
select tests.come_amministratore();

-- Come per chi c'era prima della migrazione: carte e timbri si ricostruiscono, senza messaggi.
select pg_temp.passato(null, :'franco', 'svolto') from generate_series(1, 24);
delete from public.carte;
select count(*) as in_coda from private.coda_notifiche \gset
select is(private.riempi_carte(), (select count(*)::int from public.appuntamenti
  where stato = 'svolto' and num_nonnulls(cliente_id, cliente_senza_app_id) = 1), 'riempimento: un movimento per ogni svolto con un cliente');
select is(pg_temp.timbri(:'franco') || ' ' || pg_temp.premi(:'franco'), '0 1/0/0', 'chi ha 25 tagli alle spalle parte con un premio solo');
select is(array[private.riempi_carte(), (select count(*)::int from private.coda_notifiche) - :in_coda], array[0, 0],
  'ripeterlo non cambia niente e nessun messaggio parte');

select tests.come(:'bruno');
select public.elimina_account();
select tests.come_amministratore();
delete from auth.users where id = :'luigi';
select is((select count(*)::int from public.carte where cliente_id = :'bruno'), 0, 'eliminato l''account, via anche la carta');
delete from public.clienti_senza_app where id = :'franco';
select is_empty('select * from pg_temp.storte()', 'invarianti alla fine');

select * from finish();
rollback;
