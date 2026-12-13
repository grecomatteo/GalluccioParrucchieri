-- Agenda in tempo reale e notifiche ai barbieri (migrazione 0034). Tempo reale: un segnale per
-- istruzione senza dati personali (anche per tante righe), niente segnale se non cambia niente
-- che l'agenda mostra, giorni e barbieri vecchi e nuovi, policy di sola lettura per lo staff
-- (cliente, anonimo e canali diversi esclusi; nessuno scrive dall'API), pubblicazione senza
-- tabelle. Avvisi: solo per le azioni del cliente (prenota, sposta, disdice), all'account
-- collegato al barbiere (anche il proprietario), mai allo staff che agisce né a chi si prenota da
-- sé, niente senza account collegato, preferenze; il lotto del postino che li scarta per
-- preferenza spenta o accesso tolto e porta il nome breve del cliente solo per loro; scarico.
-- L'invio fallito (senza partizione) è in npm run db:stress, che può usare supabase_admin.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(47);

create function pg_temp.errore(comando text)
returns jsonb
language plpgsql
as $$
declare
  codice text;
  messaggio text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, messaggio = message_text;
  return jsonb_build_object('codice', codice, 'messaggio', messaggio);
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated, anon;

-- I segnali dell'agenda nati dall'ultima chiamata di pg_temp.azzera().
create temp table visti (id uuid primary key);
create function pg_temp.azzera()
returns void
language sql
as $$
  insert into visti select m.id from realtime.messages m on conflict do nothing;
$$;
create function pg_temp.segnali()
returns jsonb[]
language sql
as $$
  select coalesce(array_agg(m.payload - 'id' order by m.inserted_at), '{}')
  from realtime.messages m
  where m.topic = 'agenda' and m.event = 'cambio' and m.private
    and not exists (select 1 from visti v where v.id = m.id)
$$;
-- Le notifiche ai barbieri in coda: tipo e destinatario.
create function pg_temp.avvisi()
returns text[]
language sql
as $$
  select coalesce(array_agg(c.tipo::text || ' ' || c.destinatario_id::text order by c.id), '{}')
  from private.coda_notifiche c
  where c.tipo::text like 'staff%'
$$;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "Verdi"}') as bruno \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.barbieri (nome, ordine) values ('Luigi', 3) returning id as luigi_b \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, :'taglio' from unnest(array[:'marco', :'gino', :'luigi_b']::uuid[]) b;
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino', :'luigi_b']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.collega_barbiere(:'luigi_b', :'luigi');

select ((current_date + 3) + time '10:00') at time zone 'Europe/Rome' as dieci,
       ((current_date + 3) + time '11:00') at time zone 'Europe/Rome' as undici,
       ((current_date + 4) + time '12:00') at time zone 'Europe/Rome' as dodici_dopo,
       to_char(current_date + 3, 'YYYY-MM-DD') as giorno3,
       to_char(current_date + 4, 'YYYY-MM-DD') as giorno4 \gset

-- ---------------------------------------------------------------------------------------------
-- Tempo reale: policy e pubblicazione

select is((select count(*)::int from pg_policy where polrelid = 'realtime.messages'::regclass and polname = 'agenda_staff_legge'
           and polcmd = 'r' and polroles = array['authenticated'::regrole::oid]), 1,
  'una policy di sola lettura per authenticated sul canale agenda');
select is((select count(*)::int from pg_policy where polrelid = 'realtime.messages'::regclass and polcmd <> 'r'), 0,
  'nessuna policy di scrittura: nessuno manda segnali dall''API');
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime'), 0,
  'la pubblicazione di Realtime resta senza tabelle: mai righe di appuntamenti ai client');

-- ---------------------------------------------------------------------------------------------
-- Tempo reale: segnali

select pg_temp.azzera();
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(:'dieci', null)) returning id as app \gset
select tests.come_amministratore();
select is(pg_temp.segnali(), array[jsonb_build_object('giorni', jsonb_build_array(:'giorno3'), 'barbieri', jsonb_build_array(:'marco'))],
  'una prenotazione: un segnale con il giorno locale e il barbiere, nient''altro');
select ok((select bool_and(m.private and m.extension = 'broadcast') from realtime.messages m where m.topic = 'agenda'),
  'sul canale privato, come broadcast');

select pg_temp.azzera();
update public.appuntamenti set prezzo_centesimi = 2000 where id = :'app';
select is(pg_temp.segnali(), '{}'::jsonb[], 'un cambio che l''agenda non mostra (prezzo): nessun segnale');

select pg_temp.azzera();
update public.appuntamenti set periodo = tstzrange(:'dodici_dopo', (:'dodici_dopo')::timestamptz + interval '30 minutes'),
  barbiere_id = :'gino' where id = :'app';
select is((select (s -> 'giorni') @> jsonb_build_array(:'giorno3', :'giorno4') and (s -> 'barbieri') @> jsonb_build_array(:'marco', :'gino')
           from unnest(pg_temp.segnali()) s), true, 'spostato su un altro giorno e barbiere: giorni e barbieri vecchi e nuovi');

select pg_temp.azzera();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select tests.crea_senza_app('Franco'), :'luigi_b', :'taglio',
       tstzrange(((current_date + 10) + time '08:00' + make_interval(mins => 30 * g)) at time zone 'Europe/Rome',
                 ((current_date + 10) + time '08:30' + make_interval(mins => 30 * g)) at time zone 'Europe/Rome')
from generate_series(0, 19) g;
select is(cardinality(pg_temp.segnali()), 1, '20 appuntamenti in un''istruzione: un segnale solo');
select pg_temp.azzera();
update public.appuntamenti set stato = 'annullato' where barbiere_id = :'luigi_b';
select is(cardinality(pg_temp.segnali()), 1, 'annullati in blocco: un segnale solo');
select pg_temp.azzera();
delete from public.appuntamenti where barbiere_id = :'luigi_b';
select is(cardinality(pg_temp.segnali()), 1, 'cancellati in blocco: un segnale solo');
-- Un appuntamento a cavallo della mezzanotte segnala tutti e due i giorni; anche la cancellazione.
select pg_temp.azzera();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Notte'), :'luigi_b', :'taglio',
        tstzrange(((current_date + 12) + time '23:45') at time zone 'Europe/Rome',
                  ((current_date + 13) + time '00:15') at time zone 'Europe/Rome'))
returning id as notte \gset
select is(pg_temp.segnali(), array[jsonb_build_object('giorni', jsonb_build_array(to_char(current_date + 12, 'YYYY-MM-DD'), to_char(current_date + 13, 'YYYY-MM-DD')),
  'barbieri', jsonb_build_array(:'luigi_b'))], 'a cavallo della mezzanotte: i due giorni');
select pg_temp.azzera();
delete from public.appuntamenti where id = :'notte';
select is(pg_temp.segnali(), array[jsonb_build_object('giorni', jsonb_build_array(to_char(current_date + 12, 'YYYY-MM-DD'), to_char(current_date + 13, 'YYYY-MM-DD')),
  'barbieri', jsonb_build_array(:'luigi_b'))], 'la cancellazione dice gli stessi giorni e barbiere');

-- Domenica del cambio dell'ora (fine marzo), sessione in UTC: il giorno è quello locale del
-- salone, non quello della sessione (00:30 a Roma è il sabato alle 23:30 UTC).
select (make_date(extract(year from current_date)::int + 1, 3, 31)
        - extract(dow from make_date(extract(year from current_date)::int + 1, 3, 31))::int) as domenica_ora \gset
set local timezone = 'UTC';
select pg_temp.azzera();
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Ora legale'), :'luigi_b', :'taglio',
        tstzrange(((:'domenica_ora')::date + time '00:30') at time zone 'Europe/Rome',
                  ((:'domenica_ora')::date + time '04:00') at time zone 'Europe/Rome'));
select is((select s -> 'giorni' from unnest(pg_temp.segnali()) s), jsonb_build_array(to_char((:'domenica_ora')::date, 'YYYY-MM-DD')),
  'domenica del cambio dell''ora con la sessione in UTC: un giorno solo, quello locale');
set local timezone = 'Europe/Rome';

select ok((select bool_and(not (m.payload::text ~* 'franco|anna|rossi|@|telefono|cliente'))
           from realtime.messages m where m.topic = 'agenda'), 'nessun dato personale nei segnali');

-- Chi legge: la policy guarda il canale (realtime.topic) e il ruolo.
select set_config('realtime.topic', 'agenda', true);
select tests.come(:'marco_utente');
select ok((select count(*) from realtime.messages) > 0, 'il barbiere legge i segnali del canale agenda');
select tests.come(:'luigi');
select ok((select count(*) from realtime.messages) > 0, 'il proprietario anche');
select tests.come(:'anna');
select is((select count(*)::int from realtime.messages), 0, 'un cliente no: non si iscrive al canale');
select is(pg_temp.errore($$insert into realtime.messages (topic, extension, payload, event, private)
    values ('agenda', 'broadcast', '{}', 'cambio', true)$$) ->> 'codice', '42501', 'né scrive un segnale falso');
select tests.come(:'marco_utente');
select is(pg_temp.errore($$insert into realtime.messages (topic, extension, payload, event, private)
    values ('agenda', 'broadcast', '{}', 'cambio', true)$$) ->> 'codice', '42501', 'nemmeno lo staff scrive');
select tests.come_anonimo();
select is((select count(*)::int from realtime.messages), 0, 'il visitatore non legge');
select set_config('realtime.topic', 'altro', true);
select tests.come(:'marco_utente');
select is((select count(*)::int from realtime.messages), 0, 'lo staff su un altro canale non legge');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Notifiche ai barbieri

delete from public.appuntamenti;
delete from private.coda_notifiche;
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(:'undici', null)) returning id as a1 \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), array['staff_nuova ' || :'marco_utente'], 'Anna prenota con Marco: Marco riceve "nuova"');
select is((select canale::text || ' ' || appuntamento_id::text from private.coda_notifiche where tipo = 'staff_nuova'),
  'push ' || :'a1', 'solo notifica, mai email');

delete from private.coda_notifiche;
select tests.come(:'anna');
select public.sposta_appuntamento(:'a1', (:'undici')::timestamptz + interval '1 hour') as a2 \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), array['staff_spostata ' || :'marco_utente'], 'sposta con lo stesso barbiere: "spostata"');
select is((select appuntamento_id from private.coda_notifiche where tipo = 'staff_spostata'), :'a2'::uuid,
  'sull''appuntamento nuovo');

delete from private.coda_notifiche;
select tests.come(:'anna');
select public.sposta_appuntamento(:'a2', :'undici', :'luigi_b') as a3 \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), array['staff_disdetta ' || :'marco_utente', 'staff_nuova ' || :'luigi'],
  'da Marco a Luigi: "disdetta" a Marco, "nuova" a Luigi (proprietario collegato alla sua scheda)');
select is((select appuntamento_id from private.coda_notifiche where tipo = 'staff_disdetta'), :'a2'::uuid,
  'la disdetta di Marco racconta l''appuntamento vecchio');

delete from private.coda_notifiche;
select tests.come(:'anna');
select public.annulla_appuntamento(:'a3');
select tests.come_amministratore();
select is(pg_temp.avvisi(), array['staff_disdetta ' || :'luigi'], 'Anna disdice: Luigi riceve "disdetta"');

delete from private.coda_notifiche;
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'gino', :'taglio', tstzrange(:'undici', null));
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], 'Gino non ha un account collegato: nessun avviso');

select tests.come(:'marco_utente');
select public.salone_nuovo_appuntamento(:'anna', null, null, :'taglio', :'marco', (:'dieci')::timestamptz + interval '1 day') as dallo_staff \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], 'lo staff segna un appuntamento: nessun avviso');
select tests.come(:'luigi');
select public.salone_annulla_appuntamento(:'dallo_staff',
  (select x.aggiornato_il from public.appuntamenti x where x.id = :'dallo_staff'));
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], 'lo staff annulla: nessun avviso');

insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio', tstzrange((:'dieci')::timestamptz + interval '2 days', (:'dieci')::timestamptz + interval '2 days 30 minutes'));
select is(pg_temp.avvisi(), '{}'::text[], 'dal server (Studio, script): nessun avviso');

select tests.come(:'marco_utente');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'dieci')::timestamptz + interval '3 days', null));
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], 'Marco si prenota da sé con sé: nessun avviso a sé stesso');

-- Un taglio attivo per cliente: si tolgono i suoi prima di riprenotare.
delete from public.appuntamenti where cliente_id = :'anna';
select tests.come(:'marco_utente');
update public.profili set avvisi_staff_prenotazioni = false where id = :'marco_utente';
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'dieci')::timestamptz + interval '4 days', null)) returning id as a4 \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], '"Nuove prenotazioni" spento: nessun avviso');
select tests.come(:'marco_utente');
update public.profili set avvisi_staff_prenotazioni = true, avvisi_staff_modifiche = false where id = :'marco_utente';
select tests.come(:'anna');
select public.annulla_appuntamento(:'a4');
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], '"Spostamenti e disdette" spento: nessun avviso');
update public.profili set avvisi_staff_modifiche = true where id = :'marco_utente';

-- Spostamento tra due barbieri con le notifiche del secondo spente: parte solo la disdetta al primo.
delete from public.appuntamenti where cliente_id = :'anna';
delete from private.coda_notifiche;
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'dieci')::timestamptz + interval '6 days', null)) returning id as b1 \gset
select tests.come(:'luigi');
update public.profili set avvisi_staff_prenotazioni = false where id = :'luigi';
select tests.come(:'anna');
select public.sposta_appuntamento(:'b1', (:'dieci')::timestamptz + interval '6 days', :'luigi_b') as b2 \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), array['staff_nuova ' || :'marco_utente', 'staff_disdetta ' || :'marco_utente'],
  'verso un barbiere con "Nuove prenotazioni" spento: solo la disdetta al primo');
update public.profili set avvisi_staff_prenotazioni = true where id = :'luigi';
-- "Spostamenti e disdette" spento vale anche per lo spostamento con lo stesso barbiere.
delete from private.coda_notifiche;
update public.profili set avvisi_staff_modifiche = false where id = :'luigi';
select tests.come(:'anna');
select public.sposta_appuntamento(:'b2', (:'dieci')::timestamptz + interval '6 days 1 hour') as b3 \gset
select tests.come_amministratore();
select is(pg_temp.avvisi(), '{}'::text[], '"Spostamenti e disdette" spento: nessuna notifica dello spostamento');
update public.profili set avvisi_staff_modifiche = true where id = :'luigi';

-- ---------------------------------------------------------------------------------------------
-- Il lotto del postino

delete from public.appuntamenti where cliente_id = :'anna';
delete from private.coda_notifiche;
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'marco_utente', 'ExponentPushToken[prova-marco]', 'android'), (:'luigi', 'ExponentPushToken[prova-luigi]', 'ios');
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'dieci')::timestamptz + interval '5 days', null)) returning id as a5 \gset
select tests.come(:'bruno');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'luigi_b', :'taglio', tstzrange((:'dieci')::timestamptz + interval '5 days', null)) returning id as a6 \gset
select tests.come_amministratore();
update private.coda_notifiche set invia_dopo = now() - interval '1 minute';
create temp table lotto as select * from private.prendi_lotto(100);
select results_eq($$select tipo::text, cliente from lotto where tipo::text like 'staff%' order by cliente$$,
  $$values ('staff_nuova', 'Anna R.'), ('staff_nuova', 'Bruno V.')$$, 'gli avvisi partono con il nome breve del cliente');
select ok((select bool_and(cliente is null) from lotto where tipo::text not like 'staff%'),
  'gli altri messaggi non portano il nome del cliente');
select ok((select bool_and(email is null) from lotto where tipo::text like 'staff%'), 'e nessuna email');

update private.coda_notifiche set stato = 'in_attesa', presa = null, preso_il = null where tipo::text like 'staff%';
update public.profili set avvisi_staff_prenotazioni = false where id = :'marco_utente';
delete from private.account_barbieri where utente_id = :'luigi';
create temp table lotto2 as select * from private.prendi_lotto(100);
select is((select count(*)::int from lotto2 where tipo::text like 'staff%'), 0, 'preferenza spenta o accesso tolto: non partono');
select results_eq($$select errore from private.coda_notifiche where tipo::text like 'staff%' order by errore$$,
  $$values ('avviso spento'), ('non più dello staff')$$, 'scartati ognuno con il suo motivo');

-- Un account collegato senza ruolo (ruolo tolto) non riceve più niente.
update public.profili set avvisi_staff_prenotazioni = true where id = :'marco_utente';
update private.coda_notifiche set stato = 'in_attesa', presa = null, preso_il = null, errore = null, chiuso_il = null
where tipo::text like 'staff%' and destinatario_id = :'marco_utente';
delete from public.ruoli_utente where utente_id = :'marco_utente';
create temp table lotto3 as select * from private.prendi_lotto(100);
select is((select errore from private.coda_notifiche where tipo::text like 'staff%' and destinatario_id = :'marco_utente'),
  'non più dello staff', 'collegato ma senza ruolo: scartato');

-- Lo staff annulla dopo la prenotazione del cliente (e lo staff non avvisa): la "nuova" non parte.
insert into public.ruoli_utente (utente_id, ruolo) values (:'marco_utente', 'barbiere');
delete from public.appuntamenti where cliente_id = :'anna';
delete from private.coda_notifiche;
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange((:'dieci')::timestamptz + interval '7 days', null)) returning id as c1 \gset
select tests.come_amministratore();
select aggiornato_il as v_c1 from public.appuntamenti where id = :'c1' \gset
select tests.come(:'luigi');
select public.salone_annulla_appuntamento(:'c1', :'v_c1');
select tests.come_amministratore();
update private.coda_notifiche set invia_dopo = now() - interval '1 minute';
create temp table lotto4 as select * from private.prendi_lotto(100);
select is((select errore from private.coda_notifiche where tipo = 'staff_nuova'), 'appuntamento cambiato',
  'annullato dallo staff prima dell''invio: la "nuova prenotazione" si scarta');

-- ---------------------------------------------------------------------------------------------
-- Preferenze e scarico

select tests.come(:'anna');
select lives_ok($$update public.profili set avvisi_staff_modifiche = false where id = auth.uid()$$,
  'ognuno cambia le proprie preferenze (grant per colonna)');
select ok((select (public.esporta_miei_dati() -> 'profilo') ?& array['avvisi_staff_prenotazioni', 'avvisi_staff_modifiche']),
  'e le ritrova nello scarico dei dati');
select is((public.esporta_miei_dati() -> 'profilo' ->> 'avvisi_staff_modifiche')::boolean, false, 'con il valore scelto');

select * from finish();
rollback;
