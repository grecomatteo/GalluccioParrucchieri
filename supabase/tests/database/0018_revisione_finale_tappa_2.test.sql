-- Correzioni della revisione critica di fine tappa 2 (migrazione 0028), anche nei casi strani:
-- svolto in anticipo, appuntamento passato a un altro cliente o a nessuno, eliminazione dal
-- pannello con telefoni e promemoria, canali di un avviso riusciti a metà, telefono disinstallato
-- che si scopre dalla ricevuta, conferme arrivate in ritardo, fusi orari finti.
-- Le corse tra sessioni (eliminazione dal pannello contro postino) sono in npm run db:stress.
-- Le funzioni del postino si chiamano da amministratore, come in 0014_coda_notifiche.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(57);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('carla@example.com') as carla \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Paolo', 2) returning id as paolo \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi values (:'marco', :'taglio'), (:'paolo', :'taglio');

create function pg_temp.dal_salone(cliente uuid, inizio timestamptz, barbiere uuid) returns uuid language sql as $$
  insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  select cliente, barbiere, s.id, tstzrange(inizio, null, '[)')
  from public.servizi s where s.nome = 'Taglio'
  returning id;
$$;
create function pg_temp.messaggi(app uuid, chi uuid) returns text[] language sql as $$
  select coalesce(array_agg(tipo || ' ' || stato order by id), '{}')
  from private.coda_notifiche where appuntamento_id = app and destinatario_id = chi;
$$;
-- Fa passare il tempo per una riga: pronta subito.
create function pg_temp.pronta(app uuid, t private.tipo_notifica) returns void language sql as $$
  update private.coda_notifiche set invia_dopo = now()
  where appuntamento_id = app and tipo = t and stato = 'in_attesa';
$$;
create function pg_temp.giorno(n int, ore text) returns timestamptz language sql as $$
  select ((current_date + n)::timestamp + ore::time) at time zone 'Europe/Rome';
$$;

-- ---------------------------------------------------------------------------------------------
-- R1a · Svolto e mancato solo da un'ora prima dell'inizio.
select pg_temp.dal_salone(:'anna', pg_temp.giorno(6, '10:00'), :'marco') as futuro \gset
select tests.come(:'luigi');
select throws_ok(format($$update public.appuntamenti set stato = 'svolto' where id = %L$$, :'futuro'),
  'P0001', 'Non è ancora il momento: per toglierlo annullalo, così il cliente lo sa',
  'il proprietario non segna svolto un appuntamento fra sei giorni');
select throws_ok(format($$update public.appuntamenti set stato = 'mancato' where id = %L$$, :'futuro'),
  'P0001', null, 'né mancato');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'futuro'), 'prenotato', 'e resta prenotato');
select pg_temp.dal_salone(:'anna', date_trunc('minute', now()) + interval '55 minutes', :'paolo') as tra_poco \gset
select lives_ok(format($$update public.appuntamenti set stato = 'svolto' where id = %L$$, :'tra_poco'),
  'svolto a 55 minuti dall''inizio (cliente in anticipo): ammesso');
select pg_temp.dal_salone(:'anna', now() - interval '2 hours', :'paolo') as passato \gset
select lives_ok(format($$update public.appuntamenti set stato = 'mancato' where id = %L$$, :'passato'),
  'mancato dopo l''inizio: ammesso come prima');

-- ---------------------------------------------------------------------------------------------
-- R1b · Appuntamento futuro passato a un altro cliente, o a nessuno: chi lo perde è avvisato.
select pg_temp.dal_salone(:'bruno', pg_temp.giorno(5, '11:00'), :'marco') as di_bruno \gset
update public.appuntamenti set cliente_id = :'carla' where id = :'di_bruno';
select is(pg_temp.messaggi(:'di_bruno', :'bruno'),
  array['confermata in_attesa', 'promemoria_giorno_prima annullata', 'promemoria_ora_prima annullata',
        'annullata_dal_salone in_attesa'],
  'bruno, che lo perde: promemoria tolti e avviso del salone (la conferma la scarta il postino)');
select is((select canale::text from private.coda_notifiche
           where appuntamento_id = :'di_bruno' and destinatario_id = :'bruno' and tipo = 'annullata_dal_salone'),
  'push_e_email', 'sul telefono e per email, come ogni avviso del salone');
select is(pg_temp.messaggi(:'di_bruno', :'carla'),
  array['confermata in_attesa', 'promemoria_giorno_prima in_attesa', 'promemoria_ora_prima in_attesa'],
  'carla, che lo riceve: conferma e promemoria');

-- La conferma rimasta per bruno non parte: l'appuntamento non è più suo.
create temp table l1 as select * from private.prendi_lotto(500);
select is((select stato::text || ' ' || errore from private.coda_notifiche
           where appuntamento_id = :'di_bruno' and destinatario_id = :'bruno' and tipo = 'confermata'),
  'annullata appuntamento cambiato', 'la vecchia conferma di bruno si scarta');
select ok(exists (select 1 from l1 where appuntamento_id = :'di_bruno' and tipo = 'annullata_dal_salone'),
  'l''avviso a bruno parte');
select is((select email from l1 where appuntamento_id = :'di_bruno' and tipo = 'confermata'),
  'carla@example.com', 'la conferma di carla parte con la sua email');

select pg_temp.dal_salone(:'bruno', pg_temp.giorno(5, '12:00'), :'marco') as senza \gset
update public.appuntamenti set cliente_id = null, nome_cliente = 'Signor Rossi' where id = :'senza';
select is(pg_temp.messaggi(:'senza', :'bruno'),
  array['confermata in_attesa', 'promemoria_giorno_prima annullata', 'promemoria_ora_prima annullata',
        'annullata_dal_salone in_attesa'],
  'passato a un cliente senza app: bruno è avvisato lo stesso');

select pg_temp.dal_salone(:'bruno', pg_temp.giorno(5, '13:00'), :'marco') as annullato_prima \gset
update public.appuntamenti set stato = 'annullato' where id = :'annullato_prima';
update public.appuntamenti set cliente_id = :'carla' where id = :'annullato_prima';
select is((select count(*)::int from private.coda_notifiche
           where appuntamento_id = :'annullato_prima' and tipo = 'annullata_dal_salone'), 1,
  'già annullato: cambiare cliente non manda un secondo avviso');

-- ---------------------------------------------------------------------------------------------
-- R1c · Annullato e cancellato subito: la cancellazione aspetta l'avviso.
select tests.come(:'luigi');
select is_empty(format('delete from public.appuntamenti where id = %L returning id', :'annullato_prima'),
  'con l''avviso ancora in coda, il proprietario non cancella');
select tests.come_amministratore();
update private.coda_notifiche set stato = 'fallita', chiuso_il = now()
where appuntamento_id = :'annullato_prima' and stato in ('in_attesa', 'in_invio');
select tests.come(:'luigi');
select isnt_empty(format('delete from public.appuntamenti where id = %L returning id', :'annullato_prima'),
  'avviso fallito dopo i tentativi: si cancella');
select tests.come_amministratore();
select tests.come(:'bruno');
select is(private.avvisi_da_spedire(:'di_bruno'), true,
  'avvisi_da_spedire risponde sì o no a chiunque, ma senza altri dati');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- R2 · Eliminazione dal pannello (delete da auth.users): come dall'app.
select tests.crea_utente('dario@example.com') as dario \gset
select pg_temp.dal_salone(:'dario', pg_temp.giorno(4, '15:00'), :'paolo') as di_dario \gset
select pg_temp.dal_salone(:'dario', now() - interval '3 days', :'paolo') as storico_dario \gset
update public.appuntamenti set nome_cliente = 'Dario', telefono_cliente = '+39 333 1234567' where id = :'storico_dario';
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'dario', 'ExponentPushToken[revisione-dario-1]', 'android');
-- Un promemoria in invio quando il pannello cancella.
update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid()
where appuntamento_id = :'di_dario' and tipo = 'promemoria_ora_prima';
delete from auth.users where id = :'dario';
select is((select stato::text || ' ' || motivo_annullamento::text from public.appuntamenti where id = :'di_dario'),
  'annullato account_eliminato', 'l''appuntamento futuro è annullato, non resta prenotato senza cliente');
select is((select count(*)::int from public.appuntamenti
           where id in (:'di_dario', :'storico_dario') and (nome_cliente is not null or telefono_cliente is not null)),
  0, 'nome e telefono scritti dal salone tolti anche dallo storico');
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'dario'), 0,
  'nessun messaggio rimasto per lui, nemmeno il promemoria in invio');
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'dario'), 0,
  'telefoni tolti');
select is((select count(*)::int from private.account_eliminati where id = :'dario'), 1,
  'e l''eliminazione è annotata come dall''app');

-- Dall'app (cancella_account) tutto come prima: il trigger trova tutto già fatto.
select tests.crea_utente('elena@example.com') as elena \gset
select pg_temp.dal_salone(:'elena', pg_temp.giorno(4, '16:00'), :'paolo') as di_elena \gset
select lives_ok(format('select private.cancella_account(%L)', :'elena'), 'cancella_account funziona ancora');
select is((select motivo_annullamento::text from public.appuntamenti where id = :'di_elena'), 'account_eliminato',
  'con lo stesso risultato');

-- ---------------------------------------------------------------------------------------------
-- R3a · Avviso del salone su due canali, uno riuscito e uno no.
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[revisione-anna-1]', 'ios') returning id as tel_anna \gset
update public.appuntamenti set stato = 'annullato' where id = :'futuro';
select pg_temp.pronta(:'futuro', 'annullata_dal_salone');
create temp table l2 as select * from private.prendi_lotto(500) where appuntamento_id = :'futuro' and tipo = 'annullata_dal_salone';
select is((select jsonb_array_length(dispositivi) || ' ' || email from l2), '1 anna@example.com',
  'la prima volta: telefono ed email');
select throws_ok(format($$select private.segna_parziale(%s, %L, '[]', true, true, 'x')$$,
                        (select id from l2), (select presa from l2)),
  '22023', null, 'parziale con tutti e due i canali riusciti: rifiutato (è segna_inviata)');
select is(private.segna_parziale((select id from l2), (select presa from l2),
                                 jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_anna', 'ticket', 'parziale-1')),
                                 true, false, 'email: 421 riprova più tardi'),
  'in_attesa'::private.stato_notifica, 'push riuscita, email temporanea: la riga torna in attesa');
select is((select push_fatta::text || ' ' || email_fatta::text || ' ' || tentativi from private.coda_notifiche
           where id = (select id from l2)), 'true false 1', 'con la push segnata come fatta');
select is((select count(*)::int from private.ricevute_push where ticket = 'parziale-1'), 1,
  'e la ricevuta della push salvata');
select pg_temp.pronta(:'futuro', 'annullata_dal_salone');
create temp table l3 as select * from private.prendi_lotto(500) where appuntamento_id = :'futuro' and tipo = 'annullata_dal_salone';
select is((select jsonb_array_length(dispositivi) || ' ' || email from l3), '0 anna@example.com',
  'al giro dopo solo l''email: la push non riparte');
select is(private.segna_inviata((select id from l3), (select presa from l3)), true, 'email partita: inviata');

-- Email già partita, push da riprovare, ma intanto il telefono è stato tolto: niente da fare,
-- la riga si chiude come inviata (la parte possibile è arrivata).
select pg_temp.dal_salone(:'anna', pg_temp.giorno(7, '09:00'), :'marco') as secondo \gset
update public.appuntamenti set stato = 'annullato' where id = :'secondo';
select pg_temp.pronta(:'secondo', 'annullata_dal_salone');
create temp table l4 as select * from private.prendi_lotto(500) where appuntamento_id = :'secondo' and tipo = 'annullata_dal_salone';
select is(private.segna_parziale((select id from l4), (select presa from l4), '[]', false, true, 'push: 503'),
  'in_attesa'::private.stato_notifica, 'email riuscita, push temporanea: in attesa');
delete from public.dispositivi_notifiche where id = :'tel_anna';
select pg_temp.pronta(:'secondo', 'annullata_dal_salone');
select is_empty(format('select 1 from private.prendi_lotto(500) where appuntamento_id = %L', :'secondo'),
  'senza telefoni la riga non torna al postino');
select is((select stato::text from private.coda_notifiche where appuntamento_id = :'secondo' and tipo = 'annullata_dal_salone'),
  'inviata', 'si chiude come inviata');

-- Quattro tentativi con un canale solo: inviata, con l'errore dell'altro.
select pg_temp.dal_salone(:'anna', pg_temp.giorno(8, '09:00'), :'marco') as terzo \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[revisione-anna-2]', 'ios') returning id as tel_anna2 \gset
update public.appuntamenti set stato = 'annullato' where id = :'terzo';
update private.coda_notifiche set tentativi = 3, invia_dopo = now()
where appuntamento_id = :'terzo' and tipo = 'annullata_dal_salone';
create temp table l5 as select * from private.prendi_lotto(500) where appuntamento_id = :'terzo' and tipo = 'annullata_dal_salone';
select is(private.segna_parziale((select id from l5), (select presa from l5), '[]', true, false, 'email: 451 quota'),
  'inviata'::private.stato_notifica, 'al quarto tentativo con la sola push: inviata');
select is((select errore from private.coda_notifiche where id = (select id from l5)), 'email: 451 quota',
  'con l''errore dell''email nel registro');

-- ---------------------------------------------------------------------------------------------
-- R3b · Conferma rimasta in coda oltre l'inizio dell'appuntamento: scartata.
-- Riga scritta a mano: per un appuntamento già iniziato il trigger non la creerebbe.
select pg_temp.dal_salone(:'carla', date_trunc('minute', now()) - interval '5 minutes', :'paolo') as presto \gset
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo)
select :'carla', 'confermata', 'push_o_email', id, periodo, now() - interval '1 minute'
from public.appuntamenti where id = :'presto';
create temp table l6 as select * from private.prendi_lotto(500) where appuntamento_id = :'presto';
select is((select stato::text || ' ' || errore from private.coda_notifiche where appuntamento_id = :'presto' and tipo = 'confermata'),
  'annullata appuntamento passato', 'una conferma per un appuntamento già iniziato non parte');

-- Conferma ancora in coda di un appuntamento poi annullato o spostato dal salone: racconta un
-- orario che non vale più, e il messaggio giusto (annullamento, spostamento) è già in coda.
select pg_temp.dal_salone(:'carla', pg_temp.giorno(12, '10:00'), :'paolo') as cambia \gset
update public.appuntamenti set periodo = tstzrange(pg_temp.giorno(12, '11:00'), pg_temp.giorno(12, '11:30'), '[)') where id = :'cambia';
create temp table l6b as select * from private.prendi_lotto(500) where appuntamento_id = :'cambia';
select is((select array_agg(tipo || ' ' || stato || coalesce(' ' || errore, '') order by id)
           from private.coda_notifiche where appuntamento_id = :'cambia' and tipo in ('confermata', 'spostata')),
  array['confermata annullata appuntamento cambiato', 'spostata in_invio'],
  'conferma col vecchio orario scartata, parte lo spostamento');

-- Fine dei tentativi dopo un invio a metà: un canale è arrivato, la riga è inviata, non fallita.
select pg_temp.dal_salone(:'carla', pg_temp.giorno(13, '10:00'), :'marco') as meta \gset
update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = :'meta';
update private.coda_notifiche set tentativi = 3, push_fatta = true, invia_dopo = now()
where appuntamento_id = :'meta' and tipo = 'annullata_dal_salone';
create temp table l6c as select * from private.prendi_lotto(500)
  where appuntamento_id = :'meta' and tipo = 'annullata_dal_salone';
select is(private.segna_fallita((select id from l6c), (select presa from l6c), 'email: 451', true),
  'inviata'::private.stato_notifica, 'quarto tentativo fallito con la push già arrivata: inviata');
update private.coda_notifiche set stato = 'in_invio', preso_il = now() - interval '11 minutes', presa = gen_random_uuid(),
  tentativi = 3, chiuso_il = null
where appuntamento_id = :'meta' and tipo = 'annullata_dal_salone';
create temp table l6d as select * from private.prendi_lotto(1);
update private.coda_notifiche set stato = 'in_attesa', presa = null, preso_il = null
where presa = (select presa from l6d);
select is((select stato::text from private.coda_notifiche where appuntamento_id = :'meta' and tipo = 'annullata_dal_salone'),
  'inviata', 'presa scaduta al quarto tentativo con la push già arrivata: inviata');

-- Email rimandata senza provarla: nessun tentativo consumato, push segnata, ticket salvati.
select pg_temp.dal_salone(:'carla', pg_temp.giorno(14, '10:00'), :'marco') as rinvio \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'carla', 'ExponentPushToken[revisione-carla-r]', 'ios') returning id as tel_carla_r \gset
update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = :'rinvio';
create temp table l6e as select * from private.prendi_lotto(500)
  where appuntamento_id = :'rinvio' and tipo = 'annullata_dal_salone';
select is(private.rimanda((select id from l6e), (select presa from l6e),
            jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_carla_r', 'ticket', 'carla-rinvio')), true),
  'in_attesa'::private.stato_notifica, 'rimandata: torna in attesa');
select is((select tentativi || ' ' || push_fatta || ' ' || (invia_dopo > now()) || ' ' || errore
           from private.coda_notifiche where id = (select id from l6e)),
  '0 true true email rimandata', 'senza contare un tentativo, con la push segnata, fra un minuto');
select ok(exists (select 1 from private.ricevute_push where ticket = 'carla-rinvio'), 'e il ticket salvato');
select is(private.rimanda((select id from l6e), (select presa from l6e), '[]', false), null,
  'con una presa non più valida non fa niente');
delete from public.dispositivi_notifiche where id = :'tel_carla_r';

-- ---------------------------------------------------------------------------------------------
-- R3c · Ricevuta DeviceNotRegistered sull'ultimo telefono: il messaggio riparte per email.
select pg_temp.dal_salone(:'carla', pg_temp.giorno(9, '10:00'), :'marco') as di_carla \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'carla', 'ExponentPushToken[revisione-carla-1]', 'android') returning id as tel_carla \gset
create temp table l7 as select * from private.prendi_lotto(500)
  where appuntamento_id = :'di_carla' and tipo = 'confermata';
select is((select email from l7), null, 'con un telefono, la conferma va solo sul telefono');
select is(private.segna_inviata((select id from l7), (select presa from l7),
                                jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_carla', 'ticket', 'carla-ticket'))),
  true, 'inviata con il ticket');
select private.chiudi_ricevuta('carla-ticket', true);
select is((select stato::text || ' ' || errore from private.coda_notifiche where id = (select id from l7)),
  'in_attesa telefono non più registrato: si prova l''email', 'telefono disinstallato: la conferma torna in coda');
create temp table l8 as select * from private.prendi_lotto(500) where id = (select id from l7);
select is((select jsonb_array_length(dispositivi) || ' ' || email from l8), '0 carla@example.com',
  'e riparte per email');
select private.segna_inviata((select id from l8), (select presa from l8));

-- Tutti i messaggi spediti a quel telefono ripiegano, non solo quello della ricevuta (la cascata
-- cancella le altre ricevute): due conferme valide ripartono, quella di un appuntamento poi
-- annullato no (racconterebbe un orario che non vale più), la disdetta sì.
select pg_temp.dal_salone(:'carla', pg_temp.giorno(15, '10:00'), :'marco') as c1 \gset
select pg_temp.dal_salone(:'carla', pg_temp.giorno(16, '10:00'), :'marco') as c2 \gset
select pg_temp.dal_salone(:'carla', pg_temp.giorno(17, '10:00'), :'marco') as c3 \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'carla', 'ExponentPushToken[revisione-carla-2]', 'android') returning id as tel_carla2 \gset
create temp table l11 as select * from private.prendi_lotto(500)
  where appuntamento_id in (:'c1', :'c2', :'c3') and tipo = 'confermata';
select count(*) from l11, lateral private.segna_inviata(l11.id, l11.presa,
  jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_carla2', 'ticket', 'carla-multi-' || l11.id)));
update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = :'c3';
select private.chiudi_ricevuta((select 'carla-multi-' || id from l11 where appuntamento_id = :'c1'), true);
select is((select array_agg(stato::text order by appuntamento_id = :'c1' desc, appuntamento_id = :'c2' desc)
           from private.coda_notifiche where appuntamento_id in (:'c1', :'c2', :'c3') and tipo = 'confermata'),
  array['in_attesa', 'in_attesa', 'inviata'],
  'una ricevuta DeviceNotRegistered: ripiegano tutte le conferme valide del telefono');

-- Token rifiutato subito all'invio (togli_token): stesso ripiego per i messaggi già spediti.
select pg_temp.dal_salone(:'carla', pg_temp.giorno(18, '10:00'), :'marco') as c4 \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'carla', 'ExponentPushToken[revisione-carla-3]', 'android') returning id as tel_carla3 \gset
create temp table l12 as select * from private.prendi_lotto(500) where appuntamento_id = :'c4' and tipo = 'confermata';
select private.segna_inviata((select id from l12), (select presa from l12),
  jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_carla3', 'ticket', 'carla-token')));
select is(private.togli_token('ExponentPushToken[revisione-carla-3]'), true, 'token tolto');
select is((select stato::text from private.coda_notifiche where id = (select id from l12)), 'in_attesa',
  'e la conferma già spedita a quel telefono riparte per email');

-- Con un altro telefono ancora registrato, o per un promemoria (solo push), non si ripiega.
select pg_temp.dal_salone(:'bruno', pg_temp.giorno(9, '11:00'), :'paolo') as di_bruno2 \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'bruno', 'ExponentPushToken[revisione-bruno-1]', 'android') returning id as tel_bruno1 \gset
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'bruno', 'ExponentPushToken[revisione-bruno-2]', 'ios') returning id as tel_bruno2 \gset
create temp table l9 as select * from private.prendi_lotto(500)
  where appuntamento_id = :'di_bruno2' and tipo = 'confermata';
select private.segna_inviata((select id from l9), (select presa from l9),
  jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_bruno1', 'ticket', 'bruno-ticket-1'),
                    jsonb_build_object('dispositivo_id', :'tel_bruno2', 'ticket', 'bruno-ticket-2')));
select private.chiudi_ricevuta('bruno-ticket-1', true);
select is((select stato::text from private.coda_notifiche where id = (select id from l9)), 'inviata',
  'un telefono su due disinstallato: il messaggio resta inviato (l''altro l''ha ricevuto)');
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'bruno'), 1,
  'e si toglie solo quel telefono');

update private.coda_notifiche set invia_dopo = now()
where appuntamento_id = :'di_bruno2' and tipo = 'promemoria_ora_prima';
update private.coda_notifiche set previsto_il = now()
where appuntamento_id = :'di_bruno2' and tipo = 'promemoria_ora_prima';
create temp table l10 as select * from private.prendi_lotto(500)
  where appuntamento_id = :'di_bruno2' and tipo = 'promemoria_ora_prima';
select private.segna_inviata((select id from l10), (select presa from l10),
  jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_bruno2', 'ticket', 'bruno-ticket-3')));
select private.chiudi_ricevuta('bruno-ticket-3', true);
select is((select stato::text from private.coda_notifiche where id = (select id from l10)), 'inviata',
  'promemoria (solo push) con l''ultimo telefono disinstallato: nessun ripiego per email');

-- ---------------------------------------------------------------------------------------------
-- R4, R5 · Permessi e fusi orari.
select ok(has_function_privilege('postino', 'private.segna_parziale(bigint, uuid, jsonb, boolean, boolean, text)', 'execute')
          and not has_function_privilege('authenticated', 'private.segna_parziale(bigint, uuid, jsonb, boolean, boolean, text)', 'execute')
          and not has_function_privilege('anon', 'private.avvisi_da_spedire(uuid)', 'execute')
          and has_function_privilege('postino', 'private.rimanda(bigint, uuid, jsonb, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'private.rimanda(bigint, uuid, jsonb, boolean)', 'execute')
          and not has_function_privilege('postino', 'private.togli_telefono_non_registrato(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.togli_telefono_non_registrato(uuid)', 'execute'),
  'segna_parziale e rimanda solo per il postino; avvisi_da_spedire mai per anon; il ripiego solo dalle funzioni');
select throws_ok($$update public.impostazioni_salone set fuso_orario = 'posix/Europe/Rome'$$, '23514', null,
  'un fuso posix/… è rifiutato (Node non lo conosce)');
select throws_ok($$update public.impostazioni_salone set fuso_orario = 'Factory'$$, '23514', null,
  'Factory è rifiutato');
select lives_ok($$update public.impostazioni_salone set fuso_orario = 'Europe/Rome'$$, 'Europe/Rome va bene');

select * from finish();
rollback;
