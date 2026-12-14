-- Conteggi degli avvisi nell'elenco delle chiusure (migrazione 0047): solo il proprietario li
-- riceve (anche quando è collegato a una scheda di barbiere), il barbiere no e nemmeno il motivo,
-- il cliente e il visitatore non leggono niente; i conteggi sono uguali a quelli del riepilogo in
-- ogni stato (in invio, senza app, account eliminato, riprenotato, dopo 24 ore); chiusure senza
-- appuntamenti a zero; chiusura riaperta che sparisce; più di 1000 chiusure in tempi brevi.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(19);

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  codice text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate;
  return codice;
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated, anon;

-- La riga di una chiusura nell'elenco letto dall'utente corrente.
create function pg_temp.riga(chiusura uuid)
returns jsonb
language sql
as $$
  select e::jsonb from json_array_elements(public.chiusure_salone(current_date, current_date + 60)) e
  where (e ->> 'id')::uuid = chiusura
$$;
grant execute on function pg_temp.riga(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Preparazione: Luigi proprietario e barbiere (collegato a "Luigi"), Marco barbiere, tre clienti.

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "Verdi"}') as bruno \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla", "cognome": "Neri"}') as carla \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset

insert into public.barbieri (nome, ordine) values ('Luigi', 1) returning id as b_luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 2) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, :'taglio' from unnest(array[:'b_luigi', :'marco']::uuid[]) b;
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'b_luigi', :'marco']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.collega_barbiere(:'b_luigi', :'luigi');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');

select ((current_date + 5) + time '10:00') at time zone 'Europe/Rome' as g5_dieci,
       ((current_date + 5)::timestamp at time zone 'Europe/Rome') as g5,
       ((current_date + 6)::timestamp at time zone 'Europe/Rome') as g6,
       ((current_date + 9)::timestamp at time zone 'Europe/Rome') as g9,
       ((current_date + 10)::timestamp at time zone 'Europe/Rome') as g10 \gset

-- Il quinto giorno con Marco: Anna alle 10, Bruno alle 11, Carla alle 12, una scheda alle 13.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(:'g5_dieci', null)) returning id as a_anna \gset
select tests.come(:'bruno');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'g5_dieci')::timestamptz + interval '1 hour', null)) returning id as a_bruno \gset
select tests.come(:'carla');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'g5_dieci')::timestamptz + interval '2 hours', null)) returning id as a_carla \gset
select tests.come_amministratore();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Franco'), :'marco', :'taglio',
        tstzrange((:'g5_dieci')::timestamptz + interval '3 hours', (:'g5_dieci')::timestamptz + interval '210 minutes'));

select tests.come(:'luigi');
select public.chiudi_e_annulla(:'marco', :'g5', :'g6', 'Visita medica') as ch \gset
-- Una festività del salone senza appuntamenti.
select public.chiudi_e_annulla(null, :'g9', :'g10') as festa \gset

-- ---------------------------------------------------------------------------------------------
-- Chi riceve cosa

select is(pg_temp.riga(:'ch') -> 'conteggi', (public.riepilogo_chiusura(:'ch') -> 'conteggi')::jsonb,
  'il proprietario riceve i conteggi, uguali a quelli del riepilogo');
select is(pg_temp.riga(:'ch') -> 'conteggi', '{"avvisati": 3, "riprenotato": 0, "da_chiamare": 1, "anonimi": 0}'::jsonb,
  'tre in invio, la scheda senza app da chiamare');
select is(pg_temp.riga(:'festa') -> 'conteggi', '{"avvisati": 0, "riprenotato": 0, "da_chiamare": 0, "anonimi": 0}'::jsonb,
  'una chiusura senza appuntamenti: tutto a zero');
select is(pg_temp.riga(:'ch') ->> 'motivo', 'Visita medica', 'e il motivo');

select tests.come(:'marco_utente');
select ok(pg_temp.riga(:'ch') ? 'conteggi' and jsonb_typeof(pg_temp.riga(:'ch') -> 'conteggi') = 'null',
  'il barbiere non riceve i conteggi, nemmeno della sua assenza');
select ok(jsonb_typeof(pg_temp.riga(:'ch') -> 'motivo') = 'null', 'né il motivo');
select ok(jsonb_typeof(pg_temp.riga(:'festa') -> 'conteggi') = 'null', 'né quelli del salone');
select is(pg_temp.errore($$select public.riepilogo_chiusura(gen_random_uuid())$$), '42501',
  'e non arriva ai conteggi dal riepilogo');

select tests.come(:'anna');
select is(pg_temp.errore($$select public.chiusure_salone(current_date, current_date + 60)$$), '42501', 'un cliente non legge l''elenco');
set local role anon;
select is(pg_temp.errore($$select public.chiusure_salone(current_date, current_date + 60)$$), '42501', 'né un visitatore');
reset role;

-- Il proprietario a cui tolgono il ruolo (resta collegato alla scheda, ma ruolo tolto: niente).
select tests.come_amministratore();
delete from public.ruoli_utente where utente_id = :'luigi';
select tests.come(:'luigi');
select is(pg_temp.errore($$select public.chiusure_salone(current_date, current_date + 60)$$), '42501',
  'senza ruolo, nemmeno il proprietario di prima');
select tests.come_amministratore();
select tests.assegna_ruolo(:'luigi', 'proprietario');

-- ---------------------------------------------------------------------------------------------
-- Gli stati cambiano come nel riepilogo

-- Anna ha riprenotato con Luigi, l'account di Bruno è eliminato.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'b_luigi', :'taglio', tstzrange(:'g5_dieci', null));
select tests.come_amministratore();
update public.appuntamenti set cliente_id = null where id = :'a_bruno';
select tests.come(:'luigi');
select is(pg_temp.riga(:'ch') -> 'conteggi', '{"avvisati": 1, "riprenotato": 1, "da_chiamare": 1, "anonimi": 1}'::jsonb,
  'riprenotato e account eliminato contati come nel riepilogo');

-- Dopo 24 ore chi non ha riprenotato va chiamato.
select tests.come_amministratore();
update public.chiusure set creato_il = now() - interval '25 hours' where id = :'ch';
update private.coda_notifiche set stato = 'inviata', chiuso_il = now() where appuntamento_id = :'a_carla' and tipo = 'annullata_per_chiusura';
select tests.come(:'luigi');
select is(pg_temp.riga(:'ch') -> 'conteggi', (public.riepilogo_chiusura(:'ch') -> 'conteggi')::jsonb,
  'dopo 24 ore ancora uguali al riepilogo');
select is((pg_temp.riga(:'ch') -> 'conteggi' ->> 'da_chiamare')::int, 2, 'Carla, avvisata ma senza riprenotare, ora è da chiamare');

-- Riaperta prima di cominciare: sparisce dall'elenco, e gli annullati restano annullati.
select is(public.riapri_chiusura(:'ch'), 'cancellata', 'riaperta');
select ok(pg_temp.riga(:'ch') is null, 'non è più nell''elenco');
select is((select stato::text from public.appuntamenti where id = :'a_carla'), 'annullato', 'l''appuntamento resta annullato');

-- ---------------------------------------------------------------------------------------------
-- Tante chiusure (regola R6 e regola 16): un JSON solo, in tempi brevi, anche per il proprietario

select tests.come_amministratore();
insert into public.chiusure (barbiere_id, periodo, motivo)
select :'marco', tstzrange(((current_date + 20) + make_interval(mins => 10 * g)) at time zone 'Europe/Rome',
                           ((current_date + 20) + make_interval(mins => 10 * g + 5)) at time zone 'Europe/Rome'), ''
from generate_series(1, 1100) g;
select tests.come(:'luigi');
select ok(json_array_length(public.chiusure_salone(current_date + 20, current_date + 40)) >= 1100,
  'più di 1000 chiusure, tutte, con i conteggi');
select ok((select clock_timestamp() - t < interval '500 milliseconds'
           from (select clock_timestamp() as t, public.chiusure_salone(current_date + 20, current_date + 40)) x),
  'in meno di mezzo secondo');

select * from finish();
rollback;
