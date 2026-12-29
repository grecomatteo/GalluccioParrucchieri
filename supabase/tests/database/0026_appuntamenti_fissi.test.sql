-- Appuntamenti fissi (migrazione 0036): chi può chiamare le funzioni e scrivere serie e
-- collegamento; parametri assurdi (cadenze fuori scala, 12 mesi più un giorno, prima data passata,
-- con i secondi, due clienti, servizio non fatto, cliente inesistente); anteprima con ogni esito
-- (libero, chiuso, assente, occupato dal barbiere o dal cliente con il nome breve, fuori orario, ora
-- che non esiste nella notte del cambio dell'ora) e ora locale costante attraverso l'ora legale;
-- creazione con le sole date libere, un messaggio solo e i promemoria per ogni data, nessuna data
-- libera (niente scritto), scheda senza app (nessun messaggio), fuori orario confermato; agenda e
-- dettaglio; "questo e i successivi" con un messaggio solo e la serie vecchia chiusa al giorno
-- prima; lotto del postino con la cadenza e lo scarto del messaggio superato; "solo questo";
-- fermare (futuri annullati, passati intatti, due volte, inesistente); scarico dei dati;
-- eliminazione dell'account; pulizia dei 24 mesi. Le corse con le prenotazioni dei clienti sono
-- in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(66);

create function pg_temp.errore(comando text)
returns jsonb
language plpgsql
as $$
declare
  codice text;
  messaggio text;
  suggerimento text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, messaggio = message_text, suggerimento = pg_exception_hint;
  return jsonb_build_object('codice', codice, 'messaggio', messaggio, 'hint', suggerimento);
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated, anon;

-- I messaggi (non i promemoria) in coda per un cliente, in ordine.
create function pg_temp.messaggi(cliente uuid)
returns text[]
language sql
as $$
  select coalesce(array_agg(c.tipo::text order by c.id), '{}')
  from private.coda_notifiche c
  where c.destinatario_id = cliente and c.tipo::text not like 'promemoria%'
$$;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "Verdi"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 90, 4000) returning id as colore \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
values (:'marco', :'taglio'), (:'marco', :'colore'), (:'gino', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[prova-anna-1]', 'ios');
update public.impostazioni_salone set giorni_prenotabili = 365;

-- d0: un giovedì tra 7 e 13 giorni da oggi.
select current_date + ((4 - extract(isodow from current_date)::int + 7) % 7) + 7 as d0 \gset
create function pg_temp.alle(giorno date, ora time)
returns timestamptz
language sql
as $$ select (giorno + ora) at time zone 'Europe/Rome' $$;
grant execute on function pg_temp.alle(date, time) to authenticated, anon;
select pg_temp.alle(:'d0', '12:30') as inizio \gset

-- Gli ostacoli: salone chiuso alla terza settimana, Marco assente alla quarta, Bruno da Marco
-- alla quinta, Anna da Gino alla sesta, Marco con l'orario ridotto (fino alle 12) alla settima.
insert into public.chiusure (periodo) values (tstzrange(pg_temp.alle((:'d0')::date + 14, '00:00'), pg_temp.alle((:'d0')::date + 15, '00:00')));
insert into public.chiusure (barbiere_id, periodo) values (:'marco', tstzrange(pg_temp.alle((:'d0')::date + 21, '00:00'), pg_temp.alle((:'d0')::date + 22, '00:00')));
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'marco', 'Mezza giornata', daterange((:'d0')::date + 42, (:'d0')::date + 43)) returning id as mezza \gset
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
values (:'marco', :'mezza', 4, '08:00', '12:00');
select tests.come(:'bruno');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(pg_temp.alle((:'d0')::date + 28, '12:30'), null));
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'gino', :'taglio', tstzrange(pg_temp.alle((:'d0')::date + 35, '12:30'), null));
select tests.come_amministratore();
delete from private.coda_notifiche;

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come(:'anna');
select is(pg_temp.errore(format($$select public.anteprima_serie(%L, null, %L, %L, %L, 1, %L)$$,
  :'anna', :'taglio', :'marco', :'inizio', (:'d0')::date + 49)) ->> 'codice', '42501', 'un cliente non vede l''anteprima');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L)$$,
  :'anna', :'taglio', :'marco', :'inizio', (:'d0')::date + 49)) ->> 'codice', '42501', 'né crea un appuntamento fisso');
select is(pg_temp.errore($$select count(*) from public.serie_appuntamenti$$) ->> 'codice', '42501', 'né legge le serie');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, serie_id)
  values (%L, %L, tstzrange(%L, null), gen_random_uuid())$$, :'marco', :'taglio', pg_temp.alle((:'d0')::date + 1, '10:00'))) ->> 'codice',
  '42501', 'né scrive il collegamento a una serie');
select tests.come_anonimo();
select is(pg_temp.errore($$select public.ferma_serie(gen_random_uuid())$$) ->> 'codice', '42501', 'il visitatore nemmeno');
select tests.come(:'bruno');
select is(pg_temp.errore($$update public.appuntamenti set motivo_annullamento = 'serie'$$) ->> 'codice', '42501',
  'il cliente non scrive il motivo serie');

-- ---------------------------------------------------------------------------------------------
-- Parametri

select tests.come(:'marco_utente');
create function pg_temp.anteprima_hint(ogni integer, fino date, inizio timestamptz, cliente uuid, scheda uuid,
                                       servizio uuid, barbiere uuid)
returns text
language sql
as $$ select pg_temp.errore(format('select public.anteprima_serie(%L, %L, %L, %L, %L, %s, %L)',
        cliente, scheda, servizio, barbiere, inizio, ogni, fino)) ->> 'hint' $$;
grant execute on function pg_temp.anteprima_hint(integer, date, timestamptz, uuid, uuid, uuid, uuid) to authenticated;
select is(pg_temp.anteprima_hint(0, (:'d0')::date + 49, :'inizio', :'anna', null, :'taglio', :'marco'), 'parametri_non_validi', 'ogni 0 settimane');
select is(pg_temp.anteprima_hint(5, (:'d0')::date + 49, :'inizio', :'anna', null, :'taglio', :'marco'), 'parametri_non_validi', 'ogni 5 settimane');
select is(pg_temp.anteprima_hint(1, ((:'d0')::date + interval '12 months')::date + 1, :'inizio', :'anna', null, :'taglio', :'marco'),
  'parametri_non_validi', '12 mesi più un giorno');
select is(json_array_length(public.anteprima_serie(:'anna', null, :'taglio', :'marco', :'inizio', 1,
  ((:'d0')::date + interval '12 months')::date) -> 'date'), 53, 'esattamente 12 mesi: 53 giovedì');
select is(pg_temp.anteprima_hint(1, (:'d0')::date - 1, :'inizio', :'anna', null, :'taglio', :'marco'), 'parametri_non_validi', 'fine prima dell''inizio');
select is(pg_temp.anteprima_hint(1, (:'d0')::date + 49, :'inizio', :'anna', tests.crea_senza_app('Doppio'), :'taglio', :'marco'),
  'parametri_non_validi', 'due clienti insieme');
select is(pg_temp.anteprima_hint(1, (:'d0')::date + 49, date_trunc('minute', now()) - interval '1 day', :'anna', null, :'taglio', :'marco'), 'nel_passato', 'prima data passata');
select is(pg_temp.anteprima_hint(1, (:'d0')::date + 49, (:'inizio')::timestamptz + interval '7 seconds', :'anna', null, :'taglio', :'marco'),
  'parametri_non_validi', 'con i secondi');
select is(pg_temp.anteprima_hint(1, (:'d0')::date + 49, :'inizio', :'anna', null, :'colore', :'gino'), 'servizio_non_disponibile', 'servizio che Gino non fa');
select is(pg_temp.anteprima_hint(1, (:'d0')::date + 49, :'inizio', gen_random_uuid(), null, :'taglio', :'marco'), 'non_trovato', 'cliente inesistente');

-- ---------------------------------------------------------------------------------------------
-- Anteprima

select public.anteprima_serie(:'anna', null, :'taglio', :'marco', :'inizio', 1, (:'d0')::date + 49) as a1 \gset
select results_eq(format($$select e ->> 'esito' from json_array_elements(%L::json -> 'date') e$$, :'a1'),
  $$values ('libero'), ('libero'), ('chiuso'), ('assente'), ('occupato'), ('occupato'), ('fuori_orario'), ('libero')$$,
  'ogni esito, nell''ordine delle settimane');
select results_eq(format($$select e ->> 'con' from json_array_elements(%L::json -> 'date') e where e ->> 'esito' = 'occupato'$$, :'a1'),
  $$values ('Bruno V.'), ('Anna R.')$$, 'occupato dal barbiere (Bruno) e dalla cliente stessa (Anna da Gino), con il nome breve');
select is((:'a1')::jsonb -> 'conteggi', '{"libero": 3, "fuori_orario": 1, "saltate": 4}'::jsonb, 'i conteggi');
select is((:'a1')::jsonb ->> 'ora', '12:30', 'l''ora locale');
select is(json_array_length(public.anteprima_serie(:'anna', null, :'taglio', :'marco', :'inizio', 2, (:'d0')::date + 49) -> 'date'),
  4, 'ogni 2 settimane: 4 date in 7 settimane');
-- L'ora locale resta 12:30, quella UTC cambia se le 27 settimane attraversano un cambio dell'ora:
-- quasi sempre, ma non da fine marzo a fine aprile, perché l'ora legale dura sette mesi.
select is((select array_agg(distinct to_char((e ->> 'inizio')::timestamptz at time zone 'Europe/Rome', 'HH24:MI'))
           from json_array_elements(public.anteprima_serie(:'anna', null, :'taglio', :'gino', :'inizio', 1,
                                    (:'d0')::date + 26 * 7) -> 'date') e),
  array['12:30'], 'ora locale costante per 27 settimane');
select is((select count(distinct to_char((e ->> 'inizio')::timestamptz at time zone 'UTC', 'HH24:MI'))::int
           from json_array_elements(public.anteprima_serie(:'anna', null, :'taglio', :'gino', :'inizio', 1,
                                    (:'d0')::date + 26 * 7) -> 'date') e),
  (select count(distinct to_char(((:'d0')::date + 7 * s + time '12:30') at time zone 'Europe/Rome' at time zone 'UTC', 'HH24:MI'))::int
   from generate_series(0, 26) s), 'e in UTC le ore dell''ora solare e di quella legale');
-- La domenica del passaggio all'ora legale le 2:30 non esistono.
select (select d from generate_series(current_date + 8, current_date + 400, interval '1 day') d
        where extract(month from d) = 3 and extract(isodow from d) = 7 and extract(day from d) > 24
        order by d limit 1)::date as cambio \gset
select results_eq(format($$select e ->> 'esito' from json_array_elements(public.anteprima_serie(%L, null, %L, %L, %L, 1, %L) -> 'date') e$$,
  :'anna', :'taglio', :'gino', pg_temp.alle((:'cambio')::date - 7, '02:30'), :'cambio'),
  $$values ('fuori_orario'), ('ora_non_valida')$$, 'alle 2:30 nella notte del cambio dell''ora: ora che non esiste');

-- ---------------------------------------------------------------------------------------------
-- Creazione

select public.crea_serie(:'anna', null, :'taglio', :'marco', :'inizio', 1, (:'d0')::date + 49) as c1 \gset
select (:'c1')::json ->> 'serie_id' as s1 \gset
select is(((:'c1')::json ->> 'creati')::int, 3, 'si creano solo le tre date libere');
select is(json_array_length((:'c1')::json -> 'saltate'), 5, 'e si dicono le cinque saltate');
select tests.come_amministratore();
select results_eq(format($$select stato::text, prezzo_centesimi, fuori_orario_ok from public.appuntamenti where serie_id = %L order by lower(periodo)$$, :'s1'),
  $$values ('prenotato', 1800, false), ('prenotato', 1800, false), ('prenotato', 1800, false)$$, 'prenotati, con il prezzo del listino');
select is(pg_temp.messaggi(:'anna'), array['serie_creata'], 'un solo messaggio per la serie, nessuna conferma per data');
select is((select count(*)::int from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
           where a.serie_id = :'s1' and c.tipo::text like 'promemoria%'), 6, 'i promemoria per ogni appuntamento');
select is((select creata_da from public.serie_appuntamenti where id = :'s1'), (:'marco_utente')::uuid, 'chi l''ha creata');

select tests.come(:'luigi');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L)$$,
  :'bruno', :'taglio', :'marco', pg_temp.alle((:'d0')::date + 14, '15:00'), (:'d0')::date + 14)) ->> 'hint',
  'nessuna_data', 'nessuna data libera: errore');
select tests.come_amministratore();
select is((select count(*)::int from public.serie_appuntamenti where cliente_id = :'bruno'), 0, 'e niente scritto');

select tests.come(:'luigi');
select tests.crea_senza_app('Franco') as franco \gset
select is((public.crea_serie(null, :'franco', :'taglio', :'gino', pg_temp.alle(:'d0', '15:00'), 2, (:'d0')::date + 28) ->> 'creati')::int,
  2, 'una scheda senza app');
select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
           where a.cliente_senza_app_id = :'franco'), 0, 'senza messaggi');

select tests.come(:'luigi');
select public.crea_serie(:'bruno', null, :'taglio', :'marco', pg_temp.alle((:'d0')::date + 42, '13:00'), 1, (:'d0')::date + 42, true) as c2 \gset
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where serie_id = ((:'c2')::json ->> 'serie_id')::uuid),
  true, 'fuori orario con la conferma: si crea e resta segnato');

-- ---------------------------------------------------------------------------------------------
-- Agenda e dettaglio

select id as primo from public.appuntamenti where serie_id = :'s1' order by lower(periodo) limit 1 \gset
select tests.come(:'marco_utente');
select is((public.appuntamento_salone(:'primo') -> 'serie') ->> 'ogni_settimane', '1', 'il dettaglio dice la cadenza');
select is(((public.appuntamento_salone(:'primo') -> 'serie') ->> 'prossimi')::int, 3, 'e quanti ne restano');
select is((select e ->> 'serie_id' from json_array_elements(public.agenda_salone(:'d0') -> 'appuntamenti') e
           where e ->> 'id' = :'primo'), :'s1', 'l''agenda segna l''appuntamento fisso');

-- ---------------------------------------------------------------------------------------------
-- Questo e i successivi

-- Da d0+7: alle 10 con Gino, fino a d0+21. Annullati d0+7 e d0+49; nuovi d0+7 e d0+21 (salone
-- chiuso a d0+14).
select public.cambia_serie(:'s1', (:'d0')::date + 7, :'taglio', :'gino', pg_temp.alle((:'d0')::date + 7, '10:00'), 1,
  (:'d0')::date + 21) as c3 \gset
select (:'c3')::json ->> 'serie_id' as s2 \gset
select is((:'c3')::jsonb - 'serie_id' - 'saltate' - 'primo' - 'primo_inizio', '{"creati": 2, "annullati": 2}'::jsonb, 'due annullati e due nuovi');
select tests.come_amministratore();
select is((select fino_al from public.serie_appuntamenti where id = :'s1'), (:'d0')::date + 6, 'la serie vecchia finisce il giorno prima');
select is((select sostituisce_id from public.serie_appuntamenti where id = :'s2'), (:'s1')::uuid, 'la nuova la sostituisce');
select is(pg_temp.messaggi(:'anna'), array['serie_creata', 'serie_cambiata'], 'un solo messaggio in più, nessuno per gli annullati');
select results_eq(format($$select stato::text, motivo_annullamento::text from public.appuntamenti where serie_id = %L order by lower(periodo)$$, :'s1'),
  $$values ('prenotato', null), ('annullato', 'serie'), ('annullato', 'serie')$$, 'il primo resta, gli altri annullati con motivo serie');

-- Il lotto del postino: il messaggio di creazione è superato, quello del cambio porta la cadenza.
select * from private.prendi_lotto(100) \g /dev/null
select is((select stato::text from private.coda_notifiche where destinatario_id = :'anna' and tipo = 'serie_creata'),
  'in_invio', 'parte anche il messaggio della serie vecchia: le resta una data (la prima)');
select is((select stato::text from private.coda_notifiche where destinatario_id = :'anna' and tipo = 'serie_cambiata'),
  'in_invio', 'parte quello del cambio');

-- Una serie già cambiata non si cambia né si ferma: si lavora su quella nuova.
select tests.come(:'luigi');
select is(pg_temp.errore(format($$select public.ferma_serie(%L)$$, :'s1')) ->> 'hint', 'serie_sostituita',
  'la serie vecchia, già sostituita, non si ferma');
select tests.come(:'marco_utente');
select is((public.appuntamento_salone(:'primo') -> 'serie') ->> 'sostituita_da', :'s2', 'il dettaglio dice qual è la nuova');

-- ---------------------------------------------------------------------------------------------
-- Solo questo

select tests.come(:'luigi');
select public.salone_annulla_appuntamento(:'primo', (select aggiornato_il from public.appuntamenti where id = :'primo'));
select tests.come_amministratore();
select is(pg_temp.messaggi(:'anna'), array['serie_creata', 'serie_cambiata', 'annullata_dal_salone'], 'solo questo: il messaggio di sempre');
select is((select serie_id from public.appuntamenti where id = :'primo'), (:'s1')::uuid, 'e resta nella serie');

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati

select tests.come(:'anna');
select is(jsonb_array_length(public.esporta_miei_dati() -> 'appuntamenti_fissi'), 2, 'lo scarico ha le due serie');

-- ---------------------------------------------------------------------------------------------
-- Fermare

select tests.come(:'luigi');
select is(public.ferma_serie(:'s2'), 2, 'fermata: due futuri annullati');
select tests.come_amministratore();
select ok((select fermata_il is not null from public.serie_appuntamenti where id = :'s2'), 'la serie è fermata');
select is(pg_temp.messaggi(:'anna'), array['serie_creata', 'serie_cambiata', 'annullata_dal_salone', 'serie_fermata'],
  'un solo messaggio per la serie fermata');
select tests.come(:'luigi');
select is(pg_temp.errore(format($$select public.ferma_serie(%L)$$, :'s2')) ->> 'hint', 'serie_finita', 'fermata due volte');
select is(pg_temp.errore(format($$select public.cambia_serie(%L, %L, %L, %L, %L, 1, %L)$$, :'s2', (:'d0')::date + 7, :'taglio', :'gino',
  pg_temp.alle((:'d0')::date + 7, '10:00'), (:'d0')::date + 21)) ->> 'hint', 'serie_finita', 'né si cambia');
select is(pg_temp.errore($$select public.ferma_serie(gen_random_uuid())$$) ->> 'hint', 'non_trovato', 'serie inesistente');
-- Una serie con un appuntamento passato: resta com'era.
select tests.come_amministratore();
insert into public.serie_appuntamenti (cliente_id, servizio_id, barbiere_id, giorno_settimana, ora, ogni_settimane, dal, fino_al)
values (:'bruno', :'taglio', :'gino', 1, '09:00', 1, current_date - 14, current_date + 30) returning id as s3 \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato, serie_id)
values (:'bruno', :'gino', :'taglio', tstzrange(pg_temp.alle(current_date - 14, '09:00'), pg_temp.alle(current_date - 14, '09:30')), 'svolto', :'s3');
select tests.come(:'luigi');
select is(public.ferma_serie(:'s3'), 0, 'niente da annullare');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where serie_id = :'s3'), 'svolto', 'il passato resta');

-- ---------------------------------------------------------------------------------------------
-- Il cliente sposta una data dall'app; cambio da prima della prima data

select tests.crea_utente('carla@example.com', '{"nome": "Carla", "cognome": "Neri"}') as carla \gset
select tests.come(:'luigi');
select public.crea_serie(:'carla', null, :'taglio', :'gino', pg_temp.alle((:'d0')::date + 1, '16:00'), 1, (:'d0')::date + 15) ->> 'serie_id' as s4 \gset
select tests.come(:'carla');
select lives_ok(format($$select public.sposta_appuntamento(%L, %L)$$,
  (select id from public.appuntamenti where serie_id = :'s4' order by lower(periodo) offset 1 limit 1),
  pg_temp.alle((:'d0')::date + 8, '17:00')),
  'la cliente sposta una data dall''app (le altre date della serie non contano come "già prenotato")');
select tests.come(:'luigi');
select is((public.cambia_serie(:'s4', (:'d0')::date, :'taglio', :'gino', pg_temp.alle((:'d0')::date + 1, '11:00'), 1,
  (:'d0')::date + 15) ->> 'annullati')::int, 2, 'cambio da prima della prima data: annullate le due date rimaste nella serie');
select tests.come_amministratore();
select ok((select fermata_il is not null and fino_al < dal from public.serie_appuntamenti where id = :'s4'),
  'la serie vecchia non ha più giorni: fermata');
select is((select count(*)::int from public.appuntamenti
           where cliente_id = :'carla' and stato = 'prenotato' and serie_id is null), 1, 'la data spostata resta, fuori dalla serie');

-- ---------------------------------------------------------------------------------------------
-- Eliminazione dell'account e pulizia

delete from auth.users where id = :'anna';
select is((select count(*)::int from public.serie_appuntamenti where id in (:'s1', :'s2') and cliente_id is null), 2,
  'eliminata Anna, le sue serie restano senza cliente');

insert into public.serie_appuntamenti (cliente_id, servizio_id, barbiere_id, giorno_settimana, ora, ogni_settimane, dal, fino_al)
values (:'bruno', :'taglio', :'gino', 1, '09:00', 1, current_date - 800, (now() - interval '24 months')::date - 1),
       (:'bruno', :'taglio', :'gino', 1, '09:00', 1, current_date - 760, (now() - interval '24 months')::date + 1);
select is(private.pulisci_serie(), 3, 'pulizia: via la serie finita da più di 24 mesi e le due senza cliente');
select is((select count(*)::int from public.serie_appuntamenti where cliente_id = :'bruno'), 3, 'le altre restano');
select is((select count(*)::int from public.appuntamenti where serie_id in (:'s1', :'s2')), 0, 'gli appuntamenti perdono il collegamento');

select * from finish();
rollback;
