-- Chiusure con avviso (migrazione 0035): chi può chiamare le funzioni e scrivere la tabella;
-- parametri assurdi; anteprima con le email di oggi e di domani secondo il budget; chiusura di un
-- barbiere e del salone (appuntamento tagliato a metà, già iniziato, di un altro barbiere,
-- annullato, al banco), un messaggio "annullata_per_chiusura" dal motivo, mai il motivo nel lotto
-- del postino, nessuna notifica ai barbieri, promemoria tolti, prenotazione dentro rifiutata;
-- chiusura sovrapposta; riepilogo (in invio, avvisato, da chiamare dopo 24 ore, riprenotato, senza
-- app); riapertura (futura, in corso, finita); appuntamento riattivato; festività negli anni con
-- Pasqua a marzo e ad aprile, 4 ottobre, patrono anche il 29 febbraio e nello stesso giorno di una
-- festa, giorni già chiusi; chiusure_salone oltre 1000 righe; patrono e budget nelle impostazioni;
-- pulizia dei 12 mesi. Le corse con le prenotazioni e l'eliminazione dell'account sono in
-- npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(85);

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

-- I messaggi (non i promemoria) in coda per un appuntamento.
create function pg_temp.messaggi(appuntamento uuid)
returns text[]
language sql
as $$
  select coalesce(array_agg(c.tipo::text order by c.id), '{}')
  from private.coda_notifiche c
  where c.appuntamento_id = appuntamento and c.tipo::text not like 'promemoria%'
$$;

-- Un giorno locale come periodo [00:00, 00:00 del giorno dopo).
create function pg_temp.giorno(g date, quanti integer default 1)
returns tstzrange
language sql
as $$
  select tstzrange(g::timestamp at time zone 'Europe/Rome', (g + quanti)::timestamp at time zone 'Europe/Rome', '[)')
$$;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "Verdi"}') as bruno \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla", "cognome": "Neri"}') as carla \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 90, 4000) returning id as colore \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, s from unnest(array[:'marco', :'gino']::uuid[]) b, unnest(array[:'taglio', :'colore']::uuid[]) s;
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[prova-anna-1]', 'ios');

select current_date + 5 as g5, current_date + 6 as g6, current_date + 7 as g7 \gset
select ((current_date + 5) + time '10:00') at time zone 'Europe/Rome' as g5_dieci,
       ((current_date + 5) + time '23:00') at time zone 'Europe/Rome' as g5_tardi,
       ((current_date + 6) + time '10:00') at time zone 'Europe/Rome' as g6_dieci \gset

-- Gli appuntamenti del quinto giorno: Anna con Marco alle 10, Bruno con Gino alle 10, una scheda
-- senza app con Marco alle 12, un colore di Carla con Marco che parte alle 23 del giorno prima
-- e finisce dentro (tagliato a metà), un annullato di Bruno con Marco.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(:'g5_dieci', null)) returning id as a_anna \gset
select tests.come(:'bruno');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'gino', :'taglio', tstzrange(:'g5_dieci', null)) returning id as a_bruno \gset
select tests.come_amministratore();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Franco'), :'marco', :'taglio',
        tstzrange((:'g5_dieci')::timestamptz + interval '2 hours', (:'g5_dieci')::timestamptz + interval '150 minutes'))
returning id as a_banco \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'carla', :'marco', :'colore',
        tstzrange((:'g5_dieci')::timestamptz - interval '11 hours', (:'g5_dieci')::timestamptz - interval '9 hours 30 minutes'))
returning id as a_carla \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'bruno', :'marco', :'taglio',
        tstzrange((:'g5_dieci')::timestamptz + interval '3 hours', (:'g5_dieci')::timestamptz + interval '210 minutes'), 'annullato')
returning id as a_annullato \gset

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come(:'anna');
select is(pg_temp.errore(format($$select public.chiudi_e_annulla(%L, %L, %L)$$, :'marco', lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5')))) ->> 'codice',
  '42501', 'un cliente non chiude');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, %L)$$, lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5')))) ->> 'codice',
  '42501', 'né vede l''anteprima');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.chiudi_e_annulla(%L, %L, %L)$$, :'marco', lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5')))) ->> 'codice',
  '42501', 'un barbiere non chiude (nemmeno sé stesso, F1-07)');
select is(pg_temp.errore($$select public.riepilogo_chiusura(gen_random_uuid())$$) ->> 'codice', '42501', 'né legge un riepilogo');
select is(pg_temp.errore($$select public.riapri_chiusura(gen_random_uuid())$$) ->> 'codice', '42501', 'né riapre');
select is(pg_temp.errore(format($$select public.festivita_proposte(%s)$$, extract(year from now() at time zone 'Europe/Rome')::int + 1)) ->> 'codice',
  '42501', 'né vede le festività da proporre');
select tests.come_anonimo();
select is(pg_temp.errore($$select public.riapri_chiusura(gen_random_uuid())$$) ->> 'codice', '42501', 'il visitatore nemmeno');
select tests.come(:'luigi');
select is(pg_temp.errore(format($$insert into public.chiusure (barbiere_id, periodo) values (%L, %L)$$, :'marco', pg_temp.giorno(:'g5'))) ->> 'codice',
  '42501', 'il proprietario non inserisce più una chiusura a mano (lascerebbe appuntamenti senza avviso)');
select is(pg_temp.errore($$update public.chiusure set motivo = 'x'$$) ->> 'codice', '42501', 'né la modifica');
select is(pg_temp.errore($$delete from public.chiusure$$) ->> 'codice', '42501', 'né la cancella');
select is(pg_temp.errore($$select motivo from public.chiusure$$) ->> 'codice', '42501',
  'il motivo non si legge dalla tabella, nemmeno dal proprietario (solo dalle funzioni)');
select tests.come(:'marco_utente');
select is(pg_temp.errore($$select motivo from public.chiusure$$) ->> 'codice', '42501', 'né dal barbiere');
select tests.come(:'luigi');
select is(pg_temp.errore($$update public.impostazioni_salone set email_al_giorno = 1000$$) ->> 'codice', '42501',
  'il budget delle email non lo cambia il proprietario');

-- ---------------------------------------------------------------------------------------------
-- Parametri

select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, %L)$$, :'g5_dieci', :'g5_dieci')) ->> 'hint',
  'parametri_non_validi', 'inizio uguale alla fine');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, %L)$$, now() - interval '3 days', now() - interval '1 day')) ->> 'hint',
  'parametri_non_validi', 'tutta nel passato');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, %L)$$, now() - interval '8 days', now() + interval '1 day')) ->> 'hint',
  'parametri_non_validi', 'inizio di oltre 7 giorni fa');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, %L)$$, :'g5_dieci', (:'g5_dieci')::timestamptz + interval '367 days')) ->> 'hint',
  'parametri_non_validi', 'più di 366 giorni');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, %L)$$, (:'g5_dieci')::timestamptz + interval '1 second', (:'g5_dieci')::timestamptz + interval '1 hour')) ->> 'hint',
  'parametri_non_validi', 'non al minuto');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(null, %L, 'infinity')$$, :'g5_dieci')) ->> 'hint',
  'parametri_non_validi', 'fine infinita');
select is(pg_temp.errore(format($$select public.anteprima_chiusura(gen_random_uuid(), %L, %L)$$, lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5')))) ->> 'hint',
  'non_trovato', 'barbiere inesistente');
select is(pg_temp.errore(format($$select public.chiudi_e_annulla(null, %L, %L, %L)$$, lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5')), repeat('x', 201))) ->> 'hint',
  'parametri_non_validi', 'motivo oltre 200 caratteri');

-- ---------------------------------------------------------------------------------------------
-- Anteprima

select public.anteprima_chiusura(:'marco', lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5'))) as ant \gset
select results_eq(format($$select (j ->> 'totale')::int, (j ->> 'con_app')::int, (j ->> 'senza_app')::int, (j ->> 'email')::int
    from (select %L::json as j) x$$, :'ant'),
  $$values (3, 2, 1, 2)$$, 'anteprima di Marco: Anna, Carla (tagliata a metà) e la scheda; non Gino né l''annullato');
select results_eq(format($$select e ->> 'cliente', (e ->> 'con_app')::boolean from json_array_elements(%L::json -> 'appuntamenti') e$$, :'ant'),
  $$values ('Carla N.', true), ('Anna R.', true), ('Franco', false)$$, 'in ordine di tempo, con il nome breve');
select ok(not (:'ant' ~* 'rossi|neri|@|\+39'), 'nell''anteprima niente cognomi interi, email o telefoni');
select results_eq(format($$select (j ->> 'email_oggi')::int, (j ->> 'email_domani')::int from (select %L::json as j) x$$, :'ant'),
  $$values (2, 0)$$, 'con il budget libero tutte le email partono oggi');
-- Il budget quasi finito: 59 email già partite oggi su 60.
select tests.come_amministratore();
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, stato, chiuso_il, email_inviata_il)
select :'bruno', 'confermata', 'push_o_email', :'a_bruno', tstzrange(:'g5_dieci', (:'g5_dieci')::timestamptz + interval '30 minutes'),
       'inviata', now(), now()
from generate_series(1, 59);
select tests.come(:'luigi');
select results_eq(format($$select (j ->> 'email_oggi')::int, (j ->> 'email_domani')::int
    from (select public.anteprima_chiusura(null, %L, %L) as j) x$$, lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5'))),
  $$values (1, 2)$$, 'salone intero con 59 email già partite: una oggi, due domani mattina');
select tests.come_amministratore();
delete from private.coda_notifiche where email_inviata_il is not null;

-- ---------------------------------------------------------------------------------------------
-- Chiudere Marco il quinto giorno

delete from private.coda_notifiche where tipo::text like 'staff%';
select tests.come(:'luigi');
select public.chiudi_e_annulla(:'marco', lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5')), 'Visita medica') as ch1 \gset
select tests.come_amministratore();
select set_eq(format($$select id, stato::text, motivo_annullamento::text, chiusura_id from public.appuntamenti
    where id in (%L, %L, %L, %L, %L)$$, :'a_anna', :'a_bruno', :'a_banco', :'a_carla', :'a_annullato'),
  format($$values (%L::uuid, 'annullato', 'chiusura', %L::uuid), (%L::uuid, 'annullato', 'chiusura', %L::uuid),
                  (%L::uuid, 'prenotato', null, null), (%L::uuid, 'annullato', 'chiusura', %L::uuid),
                  (%L::uuid, 'annullato', 'salone', null)$$,
         :'a_carla', :'ch1', :'a_anna', :'ch1', :'a_bruno', :'a_banco', :'ch1', :'a_annullato'),
  'annullati con il motivo "chiusura" quelli di Marco, anche quello tagliato a metà; Gino e l''annullato restano');
select is(pg_temp.messaggi(:'a_anna'), array['confermata', 'annullata_per_chiusura'], 'Anna riceve "annullata per chiusura"');
select is((select canale::text from private.coda_notifiche where appuntamento_id = :'a_anna' and tipo = 'annullata_per_chiusura'),
  'push_e_email', 'per notifica ed email, come gli avvisi del salone');
select is(pg_temp.messaggi(:'a_carla'), array['confermata', 'annullata_per_chiusura'], 'anche Carla');
select is(pg_temp.messaggi(:'a_banco'), '{}'::text[], 'la scheda senza app nessun messaggio (è da chiamare)');
select is((select count(*)::int from private.coda_notifiche where appuntamento_id in (:'a_anna', :'a_carla')
             and tipo::text like 'promemoria%' and stato = 'in_attesa'), 0, 'i promemoria sono tolti');
select is((select count(*)::int from private.coda_notifiche where tipo::text like 'staff%'), 0,
  'nessuna notifica ai barbieri: è il salone che chiude');
select is((select motivo from public.chiusure where id = :'ch1'), 'Visita medica', 'la chiusura c''è, col motivo');
select is((select count(*)::int from private.storico_appuntamenti where appuntamento_id = :'a_anna' and azione = 'annullato' and autore = 'staff'), 1,
  'il registro dice che l''ha annullato lo staff');
-- Il lotto del postino: il testo non porta il motivo.
update private.coda_notifiche set invia_dopo = now() - interval '1 minute' where tipo = 'annullata_per_chiusura';
create temp table lotto as select * from private.prendi_lotto(100);
select ok((select count(*) from lotto where tipo = 'annullata_per_chiusura') = 2
          and (select bool_and(not (to_jsonb(l)::text ~* 'visita|medica')) from lotto l),
  'il postino prende i due messaggi, senza il motivo della chiusura');
-- Rimetto in attesa per il riepilogo.
update private.coda_notifiche set stato = 'in_attesa', presa = null, preso_il = null where tipo = 'annullata_per_chiusura';

-- Dentro la chiusura non prenota più nessuno, proprietario compreso (salvo il server).
select tests.come(:'bruno');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null))$$,
  :'marco', :'taglio', (:'g5_dieci')::timestamptz + interval '4 hours')) ->> 'hint', 'chiuso', 'un cliente dentro la chiusura: chiuso');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'marco', (:'g5_dieci')::timestamptz + interval '4 hours')) ->> 'hint', 'chiuso', 'lo staff nemmeno');

-- Una seconda chiusura sovrapposta (tutto il salone, quinto e sesto giorno): annulla solo quelli
-- rimasti, cioè Bruno con Gino.
select tests.come(:'luigi');
select public.chiudi_e_annulla(null, lower(pg_temp.giorno(:'g5')), upper(pg_temp.giorno(:'g5', 2)), 'Ferie') as ch2 \gset
select tests.come_amministratore();
select results_eq(format($$select id, chiusura_id from public.appuntamenti where id in (%L, %L) order by id$$, :'a_anna', :'a_bruno'),
  format($$select * from (values (%L::uuid, %L::uuid), (%L::uuid, %L::uuid)) v order by 1$$, :'a_anna', :'ch1', :'a_bruno', :'ch2'),
  'la chiusura sovrapposta prende solo quelli non ancora annullati');
select is(pg_temp.messaggi(:'a_bruno'), array['confermata', 'annullata_per_chiusura'], 'Bruno avvisato una volta');
select is((select count(*)::int from public.chiusure), 2, 'due chiusure');

-- Una chiusura senza appuntamenti dentro va bene lo stesso.
select tests.come(:'luigi');
select ok(public.chiudi_e_annulla(:'gino', lower(pg_temp.giorno(:'g7')), upper(pg_temp.giorno(:'g7'))) is not null,
  'chiudere un giorno senza appuntamenti');

-- ---------------------------------------------------------------------------------------------
-- Riepilogo

select tests.come(:'luigi');
select public.riepilogo_chiusura(:'ch1') as r1 \gset
select results_eq(format($$select e ->> 'nome', e ->> 'stato' from json_array_elements(%L::json -> 'appuntamenti') e$$, :'r1'),
  $$values ('Carla Neri', 'in_invio'), ('Anna Rossi', 'in_invio'), ('Franco', 'da_chiamare')$$,
  'riepilogo appena chiuso: messaggi in partenza, la scheda da chiamare');
select is((:'r1')::jsonb -> 'conteggi', '{"avvisati": 2, "riprenotato": 0, "da_chiamare": 1, "anonimi": 0}'::jsonb,
  'tre numeri') ;
-- Il messaggio di Anna parte, quello di Carla fallisce; Franco ha un telefono sulla scheda.
select tests.come_amministratore();
update private.coda_notifiche set stato = 'inviata', chiuso_il = now() where appuntamento_id = :'a_anna' and tipo = 'annullata_per_chiusura';
update private.coda_notifiche set stato = 'fallita', chiuso_il = now(), errore = 'prova' where appuntamento_id = :'a_carla' and tipo = 'annullata_per_chiusura';
select tests.come(:'luigi');
select results_eq(format($$select e ->> 'stato' from json_array_elements(public.riepilogo_chiusura(%L) -> 'appuntamenti') e$$, :'ch1'),
  $$values ('da_chiamare'), ('avvisato'), ('da_chiamare')$$, 'avvisata Anna; Carla, con l''avviso fallito, da chiamare');
-- Anna riprenota con Gino il sesto giorno? È chiuso tutto il salone: riprenota il settimo con Marco.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(((current_date + 8) + time '10:00') at time zone 'Europe/Rome', null)) returning id as a_anna2 \gset
select tests.come(:'luigi');
select results_eq(format($$select e ->> 'stato' from json_array_elements(public.riepilogo_chiusura(%L) -> 'appuntamenti') e$$, :'ch1'),
  $$values ('da_chiamare'), ('riprenotato'), ('da_chiamare')$$, 'Anna ha riprenotato');
-- Dopo 24 ore un avvisato che non ha riprenotato diventa da chiamare.
select tests.come_amministratore();
delete from public.appuntamenti where id = :'a_anna2';
update public.chiusure set creato_il = now() - interval '25 hours' where id = :'ch1';
select tests.come(:'luigi');
select is((public.riepilogo_chiusura(:'ch1') -> 'conteggi' ->> 'da_chiamare')::int, 3, 'dopo 24 ore senza riprenotare: tutti da chiamare');
select ok((select (e ->> 'telefono') is null from json_array_elements(public.riepilogo_chiusura(:'ch1') -> 'appuntamenti') e
           where e ->> 'nome' = 'Franco'), 'la scheda senza telefono: niente numero (lo cerca a mano)');
select is(pg_temp.errore($$select public.riepilogo_chiusura(gen_random_uuid())$$) ->> 'hint', 'non_trovato', 'chiusura inesistente');
-- Carla elimina l'account dopo la chiusura: non c'è più nessuno da chiamare.
select tests.come_amministratore();
delete from auth.users where id = :'carla';
select tests.come(:'luigi');
select results_eq(format($$select e ->> 'stato', (e ->> 'con_app')::boolean from json_array_elements(public.riepilogo_chiusura(%L) -> 'appuntamenti') e
                           where e ->> 'appuntamento_id' = %L$$, :'ch1', :'a_carla'),
  $$values ('anonimo', false)$$, 'account eliminato dopo la chiusura: anonimo, non da chiamare');
select is((public.riepilogo_chiusura(:'ch1') -> 'conteggi')::jsonb, '{"avvisati": 0, "riprenotato": 0, "da_chiamare": 2, "anonimi": 1}'::jsonb,
  'conteggio a parte per gli anonimi');

-- ---------------------------------------------------------------------------------------------
-- Riaprire

select is(public.riapri_chiusura(:'ch2'), 'cancellata', 'una chiusura futura si cancella');
select tests.come_amministratore();
select is((select chiusura_id from public.appuntamenti where id = :'a_bruno'), null::uuid,
  'gli appuntamenti restano annullati, senza la chiusura');
select is((select stato::text from public.appuntamenti where id = :'a_bruno'), 'annullato', 'e non tornano');
-- Una chiusura in corso (iniziata un'ora fa) si accorcia fino ad adesso.
insert into public.chiusure (barbiere_id, periodo) values (:'gino', tstzrange(date_trunc('minute', now()) - interval '1 hour', now() + interval '1 day'))
returning id as ch3 \gset
select tests.come(:'luigi');
select is(public.riapri_chiusura(:'ch3'), 'accorciata', 'in corso: si accorcia');
select ok((select upper(periodo) <= now() + interval '1 second' and lower(periodo) < now() from public.chiusure where id = :'ch3'),
  'fino ad adesso');
select is(pg_temp.errore(format($$select public.riapri_chiusura(%L)$$, :'ch3')) ->> 'hint', 'gia_finita', 'una chiusura finita non si riapre');
select is(pg_temp.errore($$select public.riapri_chiusura(gen_random_uuid())$$) ->> 'hint', 'non_trovato', 'né una inesistente');
-- Riaperto Marco il quinto giorno, l'orario torna prenotabile.
select public.riapri_chiusura(:'ch1');
select tests.come(:'bruno');
select lives_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (%L, %L, tstzrange(%L, null))$$,
  :'marco', :'taglio', (:'g5_dieci')::timestamptz + interval '4 hours'), 'riaperta: si prenota di nuovo');

-- Un appuntamento riattivato perde la chiusura; il vincolo la vuole solo sugli annullati per
-- chiusura.
select tests.come(:'luigi');
select public.chiudi_e_annulla(:'gino', lower(pg_temp.giorno(:'g6')), upper(pg_temp.giorno(:'g6'))) as ch4 \gset
select tests.come_amministratore();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Piero'), :'gino', :'taglio',
        tstzrange((:'g6_dieci')::timestamptz + interval '1 day', (:'g6_dieci')::timestamptz + interval '1 day 30 minutes'))
returning id as a_piero \gset
update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'chiusura', chiusura_id = :'ch4' where id = :'a_piero';
update public.appuntamenti set stato = 'prenotato' where id = :'a_piero';
select is((select chiusura_id from public.appuntamenti where id = :'a_piero'), null::uuid, 'riattivato: niente più chiusura');
select is(pg_temp.errore(format($$update public.appuntamenti set chiusura_id = %L where id = %L$$, :'ch4', :'a_annullato')) ->> 'codice',
  '23514', 'la chiusura solo su un annullato per chiusura (non su uno annullato dal salone)');

-- ---------------------------------------------------------------------------------------------
-- Festività

select is(private.pasqua(2024), date '2024-03-31', 'Pasqua 2024 (marzo)');
select is(private.pasqua(2025), date '2025-04-20', 'Pasqua 2025 (aprile)');
select is(private.pasqua(2027), date '2027-03-28', 'Pasqua 2027 (marzo)');
select is(private.pasqua(2038), date '2038-04-25', 'Pasqua 2038, il giorno più tardo possibile');
select is(private.pasqua(2285), date '2285-03-22', 'Pasqua 2285, il giorno più presto possibile');

update public.impostazioni_salone set patrono_giorno = 29, patrono_mese = 2, patrono_nome = 'San Prova';
select extract(year from now() at time zone 'Europe/Rome')::int + 1 as anno1, extract(year from now() at time zone 'Europe/Rome')::int + 2 as anno2 \gset
select to_char(private.pasqua(:anno1) + 1, 'YYYY-MM-DD') as pasquetta \gset
select tests.come(:'luigi');
select is(json_array_length(public.festivita_proposte(:anno1)),
  13 + case when :anno1 % 4 = 0 and (:anno1 % 100 <> 0 or :anno1 % 400 = 0) then 1 else 0 end,
  'l''anno prossimo: 11 feste fisse, Pasqua, Pasquetta e il patrono del 29 febbraio solo se bisestile');
select ok((select bool_or(e ->> 'giorno' = :'pasquetta' and e ->> 'nome' like '%Pasquetta%')
           from json_array_elements(public.festivita_proposte(:anno1)) e), 'c''è la Pasquetta calcolata');
select ok((select bool_or(e ->> 'giorno' = make_date(:anno1, 10, 4)::text) from json_array_elements(public.festivita_proposte(:anno1)) e),
  'e il 4 ottobre (legge 151/2025)');
select is((select count(*)::int from json_array_elements(public.festivita_proposte(:anno1)) e where e ->> 'nome' = 'San Prova')
          + (select count(*)::int from json_array_elements(public.festivita_proposte(:anno2)) e where e ->> 'nome' = 'San Prova'),
  (case when (:anno1 % 4 = 0) then 1 else 0 end) + (case when (:anno2 % 4 = 0) then 1 else 0 end),
  'il patrono del 29 febbraio solo negli anni bisestili');
-- Patrono nello stesso giorno di una festa nazionale: una riga sola, quella nazionale.
select tests.come_amministratore();
update public.impostazioni_salone set patrono_giorno = 8, patrono_mese = 12, patrono_nome = 'San Doppio';
select tests.come(:'luigi');
select is((select count(*)::int from json_array_elements(public.festivita_proposte(:anno1)) e where (e ->> 'giorno')::date = make_date(:anno1, 12, 8)),
  1, 'patrono sulla stessa data di una festa: una riga');
-- Un giorno già chiuso per tutto il salone non si propone; una chiusura di un solo barbiere sì.
select public.chiudi_e_annulla(null, make_date(:anno1, 1, 6)::timestamp at time zone 'Europe/Rome',
                               make_date(:anno1, 1, 7)::timestamp at time zone 'Europe/Rome', 'Epifania');
select public.chiudi_e_annulla(:'marco', make_date(:anno1, 5, 1)::timestamp at time zone 'Europe/Rome',
                               make_date(:anno1, 5, 2)::timestamp at time zone 'Europe/Rome');
select ok((select not bool_or((e ->> 'giorno')::date = make_date(:anno1, 1, 6)) and bool_or((e ->> 'giorno')::date = make_date(:anno1, 5, 1))
           from json_array_elements(public.festivita_proposte(:anno1)) e),
  'l''Epifania già chiusa per il salone sparisce; il primo maggio chiuso solo per Marco resta');
-- Dal 27 dicembre l'elenco dell'anno è vuoto (le feste sono finite), e va bene.
select ok(not exists (select 1 from json_array_elements(public.festivita_proposte(extract(year from now() at time zone 'Europe/Rome')::int)) e where (e ->> 'giorno')::date < (now() at time zone 'Europe/Rome')::date),
  'quest''anno: solo i giorni da oggi in poi');
select is(pg_temp.errore(format($$select public.festivita_proposte(%s)$$, extract(year from now() at time zone 'Europe/Rome')::int - 1)) ->> 'hint',
  'parametri_non_validi', 'un anno passato no');
select is(pg_temp.errore(format($$select public.festivita_proposte(%s)$$, extract(year from now() at time zone 'Europe/Rome')::int + 3)) ->> 'hint',
  'parametri_non_validi', 'né oltre due anni');

-- Patrono: il proprietario lo imposta; date e campi a metà rifiutati.
select lives_ok($$update public.impostazioni_salone set patrono_giorno = 19, patrono_mese = 9, patrono_nome = 'San Gennaro'$$,
  'il proprietario imposta il patrono');
select is(pg_temp.errore($$update public.impostazioni_salone set patrono_giorno = 31, patrono_mese = 2$$) ->> 'codice', '23514', '31 febbraio no');
select is(pg_temp.errore($$update public.impostazioni_salone set patrono_giorno = 30, patrono_mese = 13$$) ->> 'codice', '23514', 'mese 13 no');
select is(pg_temp.errore($$update public.impostazioni_salone set patrono_nome = null$$) ->> 'codice', '23514', 'né a metà');
select lives_ok($$update public.impostazioni_salone set patrono_giorno = null, patrono_mese = null, patrono_nome = null$$, 'e lo toglie');

-- ---------------------------------------------------------------------------------------------
-- chiusure_salone oltre 1000 righe (regola R6): un JSON, niente tagli

select tests.come_amministratore();
insert into public.chiusure (barbiere_id, periodo, motivo)
select :'gino', tstzrange(((current_date + 20) + make_interval(mins => 10 * g)) at time zone 'Europe/Rome',
                          ((current_date + 20) + make_interval(mins => 10 * g + 5)) at time zone 'Europe/Rome'), 'Breve'
from generate_series(1, 1100) g;
select tests.come(:'marco_utente');
select ok(json_array_length(public.chiusure_salone(current_date + 20, current_date + 40)) >= 1100,
  'chiusure_salone con più di 1000 chiusure: tutte, in un JSON');
select ok((select bool_and(e ->> 'motivo' is null) from json_array_elements(public.chiusure_salone(current_date + 20, current_date + 40)) e),
  'al barbiere senza motivo');

-- ---------------------------------------------------------------------------------------------
-- Pulizia

select tests.come_amministratore();
insert into public.chiusure (periodo) values (tstzrange(now() - interval '14 months', now() - interval '13 months')) returning id as vecchia \gset
insert into public.chiusure (periodo) values (tstzrange(now() - interval '11 months', now() - interval '10 months')) returning id as recente \gset
insert into public.periodi_orario (barbiere_id, nome, validita)
values (:'gino', 'Vecchio', daterange(current_date - 500, current_date - 400)) returning id as periodo_vecchio \gset
select ok((private.pulisci_chiusure_e_periodi() ->> 'chiusure')::int >= 1, 'la pulizia toglie le chiusure finite da oltre 12 mesi');
select ok(not exists (select 1 from public.chiusure where id = :'vecchia') and exists (select 1 from public.chiusure where id = :'recente'),
  'quella di 13 mesi fa sì, quella di 10 no');
select ok(not exists (select 1 from public.periodi_orario where id = :'periodo_vecchio'), 'e i periodi finiti da oltre 12 mesi');

select * from finish();
rollback;
