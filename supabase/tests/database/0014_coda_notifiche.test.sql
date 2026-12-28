-- Coda delle notifiche e funzioni del postino (migrazione 0023): ogni riga della tabella "Quali
-- cambiamenti producono quali messaggi" della specifica, i promemoria in ora locale (anche nella
-- settimana del cambio dell'ora), i casi senza messaggio, la presa dei lotti con gli scarti, i
-- tentativi, le ricevute, la pulizia, lo scarico dei dati e i permessi del ruolo postino.
-- Le corse tra postini e le invarianti sotto carico sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(113);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('eva@example.com') as eva \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
-- Eva è entrata senza email (per esempio solo con il telefono): niente modo di scriverle.
update auth.users set email = null where id = :'eva';

update public.impostazioni_salone
set fuso_orario = 'Europe/Rome', passo_minuti = 15, giorni_prenotabili = 60, minuti_preavviso = 30,
    ore_limite_modifica = 3, max_modifiche_giornaliere = 10,
    ora_promemoria_giorno_prima = '18:00', minuti_promemoria_prima = 60;

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Paolo', 2) returning id as paolo \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.barbieri_servizi
select b, s from unnest(array[:'marco', :'paolo']::uuid[]) b, unnest(array[:'taglio', :'barba']::uuid[]) s;
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'marco', :'paolo']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);

-- Anna ha un telefono registrato, Bruno no.
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[telefono-di-anna]', 'ios') returning id as tel_anna \gset

create temp table rif as select current_date + 4 as giorno;
grant select on rif to authenticated;
create function pg_temp.alle(ore text, giorni int default 0) returns timestamptz language sql as
  $$ select ((giorno + giorni)::timestamp + ore::time) at time zone 'Europe/Rome' from rif $$;
-- Il salone inserisce un appuntamento (nessun controllo di orario).
create function pg_temp.dal_salone(cliente uuid, inizio timestamptz, barbiere uuid default null,
                                   stato public.stato_appuntamento default 'prenotato') returns uuid language sql as $$
  insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
  select cliente, coalesce(barbiere, b.id), s.id, tstzrange(inizio, null, '[)'), stato
  from public.barbieri b, public.servizi s where b.nome = 'Marco' and s.nome = 'Taglio'
  returning id;
$$;
-- I messaggi di un appuntamento, in ordine: "tipo canale stato".
create function pg_temp.messaggi(app uuid) returns text[] language sql as $$
  select coalesce(array_agg(tipo || ' ' || canale || ' ' || stato order by id), '{}')
  from private.coda_notifiche where appuntamento_id = app;
$$;
create function pg_temp.in_attesa(app uuid) returns text[] language sql as $$
  select coalesce(array_agg(tipo::text order by tipo::text), '{}')
  from private.coda_notifiche where appuntamento_id = app and stato = 'in_attesa';
$$;
create function pg_temp.ora_locale(app uuid, t private.tipo_notifica) returns timestamp language sql as $$
  select invia_dopo at time zone 'Europe/Rome' from private.coda_notifiche
  where appuntamento_id = app and tipo = t and stato = 'in_attesa';
$$;

-- ---------------------------------------------------------------------------------------------
-- Prenotazione del cliente: conferma e due promemoria.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'taglio', tstzrange(pg_temp.alle('10:00'), null, '[)')) returning id as a1 \gset
select tests.come_amministratore();
select is(pg_temp.messaggi(:'a1'),
  array['confermata push_o_email in_attesa', 'promemoria_giorno_prima push in_attesa', 'promemoria_ora_prima push in_attesa'],
  'prenotazione: conferma (telefono o email) e i due promemoria');
select is(pg_temp.ora_locale(:'a1', 'promemoria_giorno_prima'),
  ((select giorno from rif) - 1) + time '18:00', 'promemoria del giorno prima alle 18:00 locali');
select is(pg_temp.ora_locale(:'a1', 'promemoria_ora_prima'),
  (select giorno from rif) + time '09:00', 'promemoria un''ora prima, alle 9:00 per le 10:00');
select is((select invia_dopo from private.coda_notifiche where appuntamento_id = :'a1' and tipo = 'confermata'),
  now(), 'la conferma parte subito');
select is((select periodo_previsto from private.coda_notifiche where appuntamento_id = :'a1' and tipo = 'confermata'),
  (select periodo from public.appuntamenti where id = :'a1'), 'il messaggio ricorda l''orario prenotato');
select is((select destinatario_id from private.coda_notifiche where appuntamento_id = :'a1' limit 1),
  :'anna'::uuid, 'destinataria: la cliente');
select is_empty($$select 1 from private.coda_notifiche where errore is not null or tentativi <> 0$$,
  'righe nuove senza errori né tentativi');

-- Una prenotazione che fallisce non lascia messaggi.
select tests.come(:'bruno');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
                          values (%L, %L, tstzrange(%L::timestamptz, null, '[)'))$$, :'marco', :'taglio', pg_temp.alle('10:00')),
  '23P01', null, 'orario occupato: prenotazione rifiutata');
select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'bruno'), 0,
  'e nessun messaggio orfano');

-- ---------------------------------------------------------------------------------------------
-- Disdetta del cliente.
select tests.come(:'anna');
select public.annulla_appuntamento(:'a1');
select tests.come_amministratore();
select is(pg_temp.messaggi(:'a1'),
  array['confermata push_o_email in_attesa', 'promemoria_giorno_prima push annullata', 'promemoria_ora_prima push annullata',
        'disdetta push_o_email in_attesa'],
  'disdetta: messaggio "disdetta" e promemoria tolti');
select is((select errore from private.coda_notifiche where appuntamento_id = :'a1' and tipo = 'promemoria_ora_prima'),
  'appuntamento cambiato', 'i promemoria tolti dicono perché');

-- ---------------------------------------------------------------------------------------------
-- Spostamento del cliente: un solo messaggio, dal nuovo appuntamento.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'marco', :'barba', tstzrange(pg_temp.alle('11:00'), null, '[)')) returning id as a2 \gset
select public.sposta_appuntamento(:'a2', pg_temp.alle('16:00', 1)) as a3 \gset
select tests.come_amministratore();
select is(pg_temp.messaggi(:'a2'),
  array['confermata push_o_email in_attesa', 'promemoria_giorno_prima push annullata', 'promemoria_ora_prima push annullata'],
  'spostamento: il vecchio non manda nulla e perde i promemoria');
select is(pg_temp.messaggi(:'a3'),
  array['spostata push_o_email in_attesa', 'promemoria_giorno_prima push in_attesa', 'promemoria_ora_prima push in_attesa'],
  'il nuovo manda "spostata" e ha i suoi promemoria');
select is(pg_temp.ora_locale(:'a3', 'promemoria_giorno_prima'), (select giorno from rif) + time '18:00',
  'promemoria del nuovo: il giorno prima del nuovo giorno');
select is(pg_temp.ora_locale(:'a3', 'promemoria_ora_prima'), (select giorno + 1 from rif) + time '15:00',
  'e un''ora prima del nuovo orario');
select is((select lower(periodo_previsto) from private.coda_notifiche where appuntamento_id = :'a3' and tipo = 'spostata'),
  pg_temp.alle('16:00', 1), '"spostata" porta il nuovo orario');

-- ---------------------------------------------------------------------------------------------
-- Il salone: annullamento, cambio di orario e di barbiere, svolto e mancato.
select pg_temp.dal_salone(:'bruno', pg_temp.alle('12:00', 2)) as b1 \gset
select is(pg_temp.messaggi(:'b1'),
  array['confermata push_o_email in_attesa', 'promemoria_giorno_prima push in_attesa', 'promemoria_ora_prima push in_attesa'],
  'prenotazione dal salone per un cliente con account: conferma e promemoria');
update public.appuntamenti set periodo = tstzrange(pg_temp.alle('17:00', 3), pg_temp.alle('17:30', 3), '[)') where id = :'b1';
select is(pg_temp.in_attesa(:'b1'), array['confermata', 'promemoria_giorno_prima', 'promemoria_ora_prima', 'spostata'],
  'cambio di orario dal salone: "spostata" e promemoria ricreati');
select is(pg_temp.ora_locale(:'b1', 'promemoria_ora_prima'), (select giorno + 3 from rif) + time '16:00',
  'i promemoria ricreati seguono il nuovo orario');
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'b1' and stato = 'annullata'), 2,
  'i vecchi promemoria sono annullati');
update public.appuntamenti set barbiere_id = :'paolo' where id = :'b1';
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'b1' and tipo = 'spostata'), 2,
  'cambio di barbiere: un altro "spostata"');
select is((select count(*)::int from private.coda_notifiche
           where appuntamento_id = :'b1' and stato = 'in_attesa' and tipo::text like 'promemoria%'), 2,
  'sempre un solo promemoria in attesa per tipo');
update public.appuntamenti set prezzo_centesimi = 900 where id = :'b1';
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'b1'), 9,
  'un cambio di prezzo non produce messaggi né tocca i promemoria');
update public.appuntamenti set stato = 'annullato' where id = :'b1';
select is((select canale::text || ' ' || stato from private.coda_notifiche where appuntamento_id = :'b1' and tipo = 'annullata_dal_salone'),
  'push_e_email in_attesa', 'annullamento del salone: avviso sul telefono e per email, sempre');
select is(pg_temp.in_attesa(:'b1'), array['annullata_dal_salone', 'confermata', 'spostata', 'spostata'],
  'e nessun promemoria rimasto');
-- Riattivato dal salone: per il cliente è una prenotazione nuova.
update public.appuntamenti set stato = 'prenotato' where id = :'b1';
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'b1' and tipo = 'confermata'), 2,
  'riattivato dal salone: nuova conferma');
select is((select count(*)::int from private.coda_notifiche
           where appuntamento_id = :'b1' and stato = 'in_attesa' and tipo::text like 'promemoria%'), 2,
  'e promemoria di nuovo in attesa');

-- Svolto e mancato si segnano da un'ora prima dell'inizio (0028): un appuntamento fra cinque
-- giorni non si toglie così, senza avviso; si annulla.
select pg_temp.dal_salone(:'bruno', pg_temp.alle('09:00', 5)) as b2 \gset
select throws_ok(format($$update public.appuntamenti set stato = 'svolto' where id = %L$$, :'b2'),
  'P0001', null, 'svolto fra cinque giorni: rifiutato (si annulla, così il cliente lo sa)');
select is(pg_temp.in_attesa(:'b2'), array['confermata', 'promemoria_giorno_prima', 'promemoria_ora_prima'],
  'e i messaggi restano com''erano');
select pg_temp.dal_salone(:'anna', date_trunc('minute', now()) + interval '40 minutes', :'paolo') as b3 \gset
update public.appuntamenti set stato = 'mancato' where id = :'b3';
select is(pg_temp.in_attesa(:'b3'), array['confermata'], 'mancato a 40 minuti dall''inizio: nessun messaggio, promemoria tolti');

-- Un appuntamento passato a un altro cliente: lui riceve la conferma e i promemoria, chi lo perde
-- l'avviso del salone (0028).
select pg_temp.dal_salone(:'bruno', pg_temp.alle('10:00', 6)) as b4 \gset
update public.appuntamenti set cliente_id = :'anna' where id = :'b4';
select is((select array_agg(destinatario_id::text || tipo order by id) from private.coda_notifiche
           where appuntamento_id = :'b4' and stato = 'in_attesa'),
  array[:'bruno' || 'confermata', :'bruno' || 'annullata_dal_salone', :'anna' || 'confermata',
        :'anna' || 'promemoria_giorno_prima', :'anna' || 'promemoria_ora_prima'],
  'cambio di cliente: avviso a chi lo perde, conferma al nuovo, promemoria solo per lui');

-- ---------------------------------------------------------------------------------------------
-- Nessun messaggio: senza account, già iniziato, inserito già annullato.
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (tests.crea_senza_app('Signor', 'Rossi'), :'marco', :'taglio', tstzrange(pg_temp.alle('15:00', 7), null, '[)')) returning id as s1 \gset
select is(pg_temp.messaggi(:'s1'), '{}'::text[], 'cliente senza account: nessun messaggio');
update public.appuntamenti set stato = 'annullato' where id = :'s1';
select is(pg_temp.messaggi(:'s1'), '{}'::text[], 'nemmeno quando il salone lo annulla');
select pg_temp.dal_salone(:'bruno', now() - interval '20 minutes') as p1 \gset
select is(pg_temp.messaggi(:'p1'), '{}'::text[], 'appuntamento già iniziato registrato dal salone: nessun messaggio');
update public.appuntamenti set stato = 'svolto' where id = :'p1';
select is(pg_temp.messaggi(:'p1'), '{}'::text[], 'né quando diventa svolto');
select pg_temp.dal_salone(:'bruno', pg_temp.alle('15:30', 7), null, 'annullato') as p2 \gset
select is(pg_temp.messaggi(:'p2'), '{}'::text[], 'inserito già annullato (storico): nessun messaggio');

-- Promemoria la cui ora è già passata: non si creano.
select pg_temp.dal_salone(:'bruno', now() + interval '40 minutes') as v1 \gset
select is(pg_temp.in_attesa(:'v1'), array['confermata'], 'fra 40 minuti: nessun promemoria');
select pg_temp.dal_salone(:'bruno', now() + interval '2 hours', :'paolo') as v2 \gset
select is(pg_temp.in_attesa(:'v2'), array['confermata', 'promemoria_ora_prima'],
  'fra 2 ore: solo quello di un''ora prima');
select is((select invia_dopo from private.coda_notifiche where appuntamento_id = :'v2' and tipo = 'promemoria_ora_prima'),
  now() + interval '1 hour', 'esattamente 60 minuti prima');

-- Le ore dei promemoria cambiate dal salone valgono per quelli creati dopo (R-20).
update public.impostazioni_salone set ora_promemoria_giorno_prima = '20:30', minuti_promemoria_prima = 120;
select pg_temp.dal_salone(:'bruno', pg_temp.alle('11:00', 8)) as r1 \gset
select is(pg_temp.ora_locale(:'r1', 'promemoria_giorno_prima'), (select giorno + 7 from rif) + time '20:30',
  'nuove ore: giorno prima alle 20:30');
select is(pg_temp.ora_locale(:'r1', 'promemoria_ora_prima'), (select giorno + 8 from rif) + time '09:00',
  'e 120 minuti prima');
select is(pg_temp.ora_locale(:'a3', 'promemoria_giorno_prima'), (select giorno from rif) + time '18:00',
  'i promemoria già in coda restano com''erano');
update public.impostazioni_salone set ora_promemoria_giorno_prima = '18:00', minuti_promemoria_prima = 60;

-- Un promemoria in attesa per tipo e appuntamento, anche scrivendo a mano.
select throws_ok(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo)
                          select destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo
                          from private.coda_notifiche where appuntamento_id = %L and tipo = 'promemoria_ora_prima' and stato = 'in_attesa'$$, :'a3'),
  '23505', null, 'due promemoria uguali in attesa: rifiutato');
select throws_ok(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
                          values (%L, 'promemoria_ora_prima', 'push_o_email', %L, '[2030-01-01,2030-01-02)')$$, :'anna', :'a3'),
  '23514', null, 'un promemoria va solo sul telefono');

-- ---------------------------------------------------------------------------------------------
-- Ora legale: il promemoria del giorno prima resta alle 18:00 locali nella settimana del cambio,
-- anche con la sessione in un altro fuso.
create temp table cambio as
select d::date as giorno
from generate_series(current_date + 2, current_date + 400, interval '1 day') d
where extract(timezone from ((d::date + time '12:00') at time zone 'Europe/Rome'))
   <> extract(timezone from ((d::date - 1 + time '12:00') at time zone 'Europe/Rome'))
order by d limit 1;
set local timezone = 'America/New_York';
select pg_temp.dal_salone(:'bruno', ((select giorno from cambio) + time '10:00') at time zone 'Europe/Rome') as d1 \gset
select pg_temp.dal_salone(:'bruno', ((select giorno + 1 from cambio) + time '10:00') at time zone 'Europe/Rome') as d2 \gset
set local timezone = 'Europe/Rome';
select is(pg_temp.ora_locale(:'d1', 'promemoria_giorno_prima'), (select giorno - 1 from cambio) + time '18:00',
  'giorno del cambio dell''ora: promemoria la sera prima alle 18:00 locali');
select is(pg_temp.ora_locale(:'d2', 'promemoria_giorno_prima'), (select giorno from cambio) + time '18:00',
  'giorno dopo il cambio: promemoria alle 18:00 del giorno del cambio');
select is(pg_temp.ora_locale(:'d1', 'promemoria_ora_prima'), (select giorno from cambio) + time '09:00',
  'un''ora prima, ora legale o no');

-- ---------------------------------------------------------------------------------------------
-- Eliminazione dell'account: nessun messaggio, la coda sparisce in cascata.
select tests.crea_utente('ugo@example.com') as ugo \gset
select pg_temp.dal_salone(:'ugo', pg_temp.alle('12:30', 9)) as u1 \gset
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'ugo'), 3, 'ugo ha i suoi messaggi');
select tests.come(:'ugo');
select public.elimina_account();
select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'ugo'), 0,
  'eliminato l''account, la sua coda sparisce');
select is(pg_temp.messaggi(:'u1'), '{}'::text[], 'e l''annullamento per account eliminato non manda nulla');

-- ---------------------------------------------------------------------------------------------
-- Il postino: presa del lotto.
delete from private.coda_notifiche;
select pg_temp.dal_salone(:'anna', pg_temp.alle('09:00', 10)) as k1 \gset
select pg_temp.dal_salone(:'bruno', pg_temp.alle('09:00', 10), :'paolo') as k2 \gset
select pg_temp.dal_salone(:'eva', pg_temp.alle('09:30', 10)) as k3 \gset

-- Contatti del salone per le email (migrazione 0027).
update public.impostazioni_salone set indirizzo = 'Via Roma 1', citta = '70100 Bari', telefono = '+390801234567';
create temp table lotto1 as select * from private.prendi_lotto(100);
select is((select count(*)::int from lotto1), 2, 'il lotto ha solo i messaggi da mandare ora (Eva non ha modo di riceverli)');
select is((select tipo::text from lotto1 where appuntamento_id = :'k1'), 'confermata', 'la conferma di Anna');
select is((select dispositivi from lotto1 where appuntamento_id = :'k1'),
  jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_anna'::uuid, 'token', 'ExponentPushToken[telefono-di-anna]')),
  'Anna ha un telefono: notifica sul telefono');
select is((select email from lotto1 where appuntamento_id = :'k1'), null, 'e niente email');
select is((select dispositivi from lotto1 where appuntamento_id = :'k2'), '[]'::jsonb, 'Bruno non ha telefoni');
select is((select email from lotto1 where appuntamento_id = :'k2'), 'bruno@example.com', 'quindi email');
select is((select array[servizio, barbiere, fuso_orario] from lotto1 where appuntamento_id = :'k2'),
  array['Taglio', 'Paolo', 'Europe/Rome'], 'con servizio, barbiere e fuso per scrivere il testo');
select is((select inizio from lotto1 where appuntamento_id = :'k2'), pg_temp.alle('09:00', 10), 'e l''orario');
select is((select array[salone_indirizzo, salone_citta, salone_telefono] from lotto1 where appuntamento_id = :'k2'),
  array['Via Roma 1', '70100 Bari', '+390801234567'], 'e i contatti del salone per l''email (0027)');
select is((select count(distinct salone_telefono)::int from lotto1), 1, 'gli stessi contatti su ogni riga del lotto');
select is((select stato || ' ' || errore from private.coda_notifiche where appuntamento_id = :'k3' and tipo = 'confermata'),
  'annullata nessun modo di recapito', 'Eva senza telefoni né email: scartato con il motivo');
select is((select count(*)::int from private.coda_notifiche where stato = 'in_invio'), 2, 'le righe prese sono in invio');
select is_empty('select * from private.prendi_lotto(100)', 'un secondo lotto non riprende le stesse righe');

-- Inviata, con le ricevute.
select is(private.segna_inviata((select id from lotto1 where appuntamento_id = :'k1'), gen_random_uuid()), false,
  'con un''altra presa non si chiude (un postino lento non chiude la presa di un altro)');
select is(private.segna_inviata((select id from lotto1 where appuntamento_id = :'k1'), (select presa from lotto1 where appuntamento_id = :'k1'),
  jsonb_build_array(jsonb_build_object('dispositivo_id', :'tel_anna'::uuid, 'ticket', 'aaaa-1111'),
                    jsonb_build_object('dispositivo_id', gen_random_uuid(), 'ticket', 'bbbb-2222'),
                    jsonb_build_object('dispositivo_id', :'tel_anna'::uuid, 'ticket', 'non valido!'))),
  true, 'segna inviata');
select is((select array_agg(ticket) from private.ricevute_push), array['aaaa-1111'],
  'tiene solo i ticket validi di telefoni esistenti');
select is(private.segna_inviata((select id from lotto1 where appuntamento_id = :'k1'), (select presa from lotto1 where appuntamento_id = :'k1')), false,
  'segnare due volte non fa nulla');
select throws_ok(format('select private.segna_inviata(%s, %L, %L)', (select id from lotto1 where appuntamento_id = :'k2'),
                         (select presa from lotto1 where appuntamento_id = :'k2'), '{"a":1}'),
  '22023', null, 'ricevute che non sono un array: errore');

-- Fallita: tentativi dopo 1, 5, 15 minuti, poi fallita.
create function pg_temp.riprendi_e_fallisci(app uuid, errore text) returns private.stato_notifica language sql as $$
  update private.coda_notifiche set invia_dopo = now() where appuntamento_id = app and tipo = 'confermata';
  select private.segna_fallita(l.id, l.presa, errore) from private.prendi_lotto(100) l where l.appuntamento_id = app;
$$;
select is(private.segna_fallita((select id from lotto1 where appuntamento_id = :'k2'), (select presa from lotto1 where appuntamento_id = :'k2'),
  'Errore 503 per bruno@example.com con ExponentPushToken[telefono-di-anna]'), 'in_attesa'::private.stato_notifica,
  'primo errore temporaneo: si riprova');
select is((select invia_dopo from private.coda_notifiche where appuntamento_id = :'k2' and tipo = 'confermata'),
  now() + interval '1 minute', 'fra un minuto');
select is((select errore from private.coda_notifiche where appuntamento_id = :'k2' and tipo = 'confermata'),
  'Errore 503 per [email] con [token]', 'l''errore salvato non ha email né token');
select pg_temp.riprendi_e_fallisci(:'k2', 'errore 2');
select is((select invia_dopo from private.coda_notifiche where appuntamento_id = :'k2' and tipo = 'confermata'),
  now() + interval '5 minutes', 'secondo errore: fra 5 minuti');
select pg_temp.riprendi_e_fallisci(:'k2', 'errore 3');
select is((select invia_dopo from private.coda_notifiche where appuntamento_id = :'k2' and tipo = 'confermata'),
  now() + interval '15 minutes', 'terzo errore: fra 15 minuti');
select is(pg_temp.riprendi_e_fallisci(:'k2', repeat('x', 1000)), 'fallita'::private.stato_notifica,
  'quarto errore: fallita');
select is((select char_length(errore) from private.coda_notifiche where appuntamento_id = :'k2' and tipo = 'confermata'),
  300, 'errore accorciato a 300 caratteri');
select is(private.segna_fallita((select id from lotto1 where appuntamento_id = :'k2'), (select presa from lotto1 where appuntamento_id = :'k2'), 'ancora'), null,
  'una riga non in invio non si tocca');
-- Errore definitivo: fallita subito.
select pg_temp.dal_salone(:'bruno', pg_temp.alle('11:00', 11)) as k4 \gset
select is((select private.segna_fallita(l.id, l.presa, 'indirizzo rifiutato', false) from private.prendi_lotto(100) l where l.appuntamento_id = :'k4'),
  'fallita'::private.stato_notifica, 'senza riprova: fallita subito');

-- Postino caduto a metà: la riga torna in attesa dopo 10 minuti, al quarto giro è fallita.
select pg_temp.dal_salone(:'anna', pg_temp.alle('12:00', 11)) as k5 \gset
select id as n5 from private.prendi_lotto(100) where appuntamento_id = :'k5' \gset
update private.coda_notifiche set preso_il = now() - interval '9 minutes' where id = :n5;
select is_empty('select * from private.prendi_lotto(100)', 'dopo 9 minuti resta in invio');
update private.coda_notifiche set preso_il = now() - interval '11 minutes' where id = :n5;
select is((select tentativi from private.prendi_lotto(100) where id = :n5), 1::smallint,
  'dopo 10 minuti si riprende, contando il tentativo');
update private.coda_notifiche set preso_il = now() - interval '11 minutes', tentativi = 3 where id = :n5;
select is_empty('select * from private.prendi_lotto(100)', 'al quarto giro non si riprende più');
select is((select stato || ' ' || errore from private.coda_notifiche where id = :n5), 'fallita presa scaduta',
  'ed è fallita');

-- Un promemoria preso dal postino mentre il salone sposta l'appuntamento: il vecchio si ferma, il
-- nuovo nasce, e né la consegna né la presa scaduta trovano doppioni (revisione critica).
delete from private.coda_notifiche;
select pg_temp.dal_salone(:'anna', pg_temp.alle('10:00', 13)) as w1 \gset
update private.coda_notifiche set invia_dopo = now() - interval '1 minute' where appuntamento_id = :'w1' and tipo = 'promemoria_ora_prima';
delete from private.coda_notifiche where appuntamento_id = :'w1' and tipo = 'confermata';
create temp table lotto3 as select * from private.prendi_lotto(100);
select is((select tipo::text from lotto3), 'promemoria_ora_prima', 'il postino prende il promemoria');
update public.appuntamenti set periodo = tstzrange(pg_temp.alle('11:00', 13), pg_temp.alle('11:30', 13)) where id = :'w1';
select is((select stato || ' ' || errore from private.coda_notifiche where id = (select id from lotto3)), 'annullata appuntamento cambiato',
  'spostato mentre era in invio: il promemoria vecchio si ferma');
select is(private.segna_inviata((select id from lotto3), (select presa from lotto3)), false,
  'e il postino lo sa quando prova a chiuderlo');
select is((select canale::text from private.coda_notifiche where appuntamento_id = :'w1' and tipo = 'spostata'), 'push_e_email',
  'lo spostamento deciso dal salone arriva sul telefono e per email');
select is((select count(*)::int from private.coda_notifiche
           where appuntamento_id = :'w1' and tipo = 'promemoria_ora_prima' and stato = 'in_attesa'), 1,
  'il promemoria nuovo è in attesa, uno solo');
update private.coda_notifiche set invia_dopo = now() - interval '1 minute'
where appuntamento_id = :'w1' and tipo = 'promemoria_ora_prima' and stato = 'in_attesa';
create temp table lotto4 as select * from private.prendi_lotto(100);
update private.coda_notifiche set preso_il = now() - interval '11 minutes' where id = (select id from lotto4 where tipo = 'promemoria_ora_prima');
select lives_ok('select * from private.prendi_lotto(100)', 'presa scaduta che torna in attesa: nessun doppione, la coda non si blocca');
select throws_ok(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo)
                          values (%L, 'promemoria_ora_prima', 'push', %L, '[2030-01-01,2030-01-02)', now() + interval '1 day')$$, :'anna', :'w1'),
  '23505', null, 'un promemoria in invio e uno in attesa dello stesso tipo: rifiutato');

-- Scarti dei promemoria.
delete from private.coda_notifiche;
select pg_temp.dal_salone(:'anna', pg_temp.alle('10:00', 12)) as m1 \gset
select pg_temp.dal_salone(:'anna', pg_temp.alle('11:00', 12)) as m2 \gset
select pg_temp.dal_salone(:'anna', pg_temp.alle('12:00', 12)) as m3 \gset
select pg_temp.dal_salone(:'bruno', pg_temp.alle('10:00', 12), :'paolo') as m4 \gset
delete from private.coda_notifiche where tipo = 'confermata';
-- m1: preferenza spenta; m2: in ritardo di 31 minuti; m3: l'appuntamento è cambiato (riga
-- vecchia); m4: Bruno non ha telefoni (i promemoria non vanno per email).
update public.profili set promemoria_ora_prima = false where id = :'anna';
update private.coda_notifiche set invia_dopo = now() - interval '29 minutes', previsto_il = now() - interval '29 minutes'
where appuntamento_id = :'m1';
update private.coda_notifiche set invia_dopo = now() - interval '31 minutes', previsto_il = now() - interval '31 minutes'
where appuntamento_id = :'m2' and tipo = 'promemoria_giorno_prima';
update private.coda_notifiche set invia_dopo = now() - interval '1 minute',
       periodo_previsto = tstzrange(lower(periodo_previsto) - interval '1 hour', upper(periodo_previsto) - interval '1 hour')
where appuntamento_id = :'m3' and tipo = 'promemoria_giorno_prima';
update private.coda_notifiche set invia_dopo = now() - interval '1 minute' where appuntamento_id = :'m4';
-- m5: ritentato da poco, ma la sua ora prevista era 31 minuti fa; m6: l'appuntamento è già
-- iniziato (riga scritta a mano: il trigger non la creerebbe).
select pg_temp.dal_salone(:'anna', pg_temp.alle('15:00', 12)) as m5 \gset
delete from private.coda_notifiche where appuntamento_id = :'m5' and tipo <> 'promemoria_giorno_prima';
update private.coda_notifiche set invia_dopo = now() - interval '1 minute', previsto_il = now() - interval '31 minutes'
where appuntamento_id = :'m5';
select pg_temp.dal_salone(:'anna', now() - interval '5 minutes', :'paolo') as m6 \gset
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo, previsto_il)
select :'anna', 'promemoria_giorno_prima', 'push', id, periodo, now() - interval '1 minute', now() - interval '1 minute'
from public.appuntamenti where id = :'m6';
create temp table lotto2 as select * from private.prendi_lotto(100);
select is((select array_agg(appuntamento_id::text || ' ' || tipo order by appuntamento_id, tipo) from lotto2),
  array[:'m1' || ' promemoria_giorno_prima'], 'nel lotto solo il promemoria ancora valido');
select is((select array_agg(c.errore order by c.errore) from private.coda_notifiche c where c.stato = 'annullata'),
  array['appuntamento cambiato', 'nessun modo di recapito', 'nessun modo di recapito',
        'promemoria in ritardo', 'promemoria in ritardo', 'promemoria in ritardo', 'promemoria spento'],
  'gli altri scartati, ognuno con il suo motivo');
update public.profili set promemoria_ora_prima = true where id = :'anna';

-- Il lotto rispetta il limite e l'ordine di invio. Righe "disdetta" con l'orario vero di m1: tante
-- conferme dello stesso appuntamento il lotto le scarterebbe tutte tranne l'ultima (0028, 0033).
delete from private.coda_notifiche;
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo)
select :'anna', 'disdetta', 'push_o_email', :'m1', (select periodo from public.appuntamenti where id = :'m1'),
       now() - make_interval(secs => g)
from generate_series(1, 7) g;
select is((select array_agg(extract(epoch from now() - c.invia_dopo)::int order by c.invia_dopo)
           from private.prendi_lotto(3) l join private.coda_notifiche c on c.id = l.id),
  array[7, 6, 5], 'lotto di 3: i tre più vecchi');
select is((select count(*)::int from private.prendi_lotto(0)), 1, 'un lotto chiesto vuoto ne prende comunque uno');
select is((select count(*)::int from private.prendi_lotto(null)), 3, 'senza numero: fino a 100');

-- ---------------------------------------------------------------------------------------------
-- Ricevute e token.
delete from private.ricevute_push;
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[secondo-di-anna]', 'android') returning id as tel_anna2 \gset
update private.coda_notifiche set stato = 'inviata', preso_il = null, chiuso_il = now();
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id, creata_il)
select t, (select min(id) from private.coda_notifiche), d::uuid, now() - q
from (values ('recente', :'tel_anna', interval '5 minutes'), ('pronta-1', :'tel_anna', interval '20 minutes'),
             ('pronta-2', :'tel_anna2', interval '23 hours'), ('scaduta', :'tel_anna', interval '25 hours')) v (t, d, q);
select is((select array_agg(ticket order by ticket) from private.ricevute_da_controllare()), array['pronta-1', 'pronta-2'],
  'ricevute da controllare: fra 15 minuti e 24 ore');
select is((select count(*)::int from private.ricevute_da_controllare(1)), 1, 'al massimo quante chieste');
select private.chiudi_ricevuta('pronta-1');
select ok(not exists (select 1 from private.ricevute_push where ticket = 'pronta-1')
          and exists (select 1 from public.dispositivi_notifiche where id = :'tel_anna'),
  'ricevuta chiusa, telefono tenuto');
select private.chiudi_ricevuta('pronta-2', true);
select ok(not exists (select 1 from public.dispositivi_notifiche where id = :'tel_anna2'),
  'DeviceNotRegistered: il telefono si toglie');
select lives_ok($$select private.chiudi_ricevuta('inesistente', true)$$, 'chiudere una ricevuta che non c''è non fa nulla');
select is(private.togli_token('ExponentPushToken[telefono-di-anna]'), true, 'togli un token rifiutato');
select is(private.togli_token('ExponentPushToken[telefono-di-anna]'), false, 'la seconda volta non c''è più');
select is((select count(*)::int from private.ricevute_push), 0, 'le sue ricevute se ne vanno con lui');

-- Pulizia: messaggi chiusi dopo 30 giorni, ricevute dopo 24 ore, telefoni dopo 180 giorni.
delete from private.coda_notifiche;
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, stato, chiuso_il, invia_dopo)
values (:'anna', 'confermata', 'push_o_email', :'m1', '[2030-01-01,2030-01-02)', 'inviata', now() - interval '31 days', now() - interval '31 days'),
       (:'anna', 'confermata', 'push_o_email', :'m1', '[2030-01-01,2030-01-02)', 'fallita', now() - interval '29 days', now() - interval '29 days'),
       (:'anna', 'confermata', 'push_o_email', :'m1', '[2030-01-01,2030-01-02)', 'in_attesa', null, now() - interval '40 days');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma, ultimo_uso)
values (:'bruno', 'ExponentPushToken[vecchio-di-bruno]', 'ios', now() - interval '181 days'),
       (:'bruno', 'ExponentPushToken[nuovo-di-bruno-1]', 'ios', now() - interval '179 days');
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id, creata_il)
select 'vecchia', min(id), (select id from public.dispositivi_notifiche where token = 'ExponentPushToken[nuovo-di-bruno-1]'),
       now() - interval '25 hours' from private.coda_notifiche;
select is(private.pulisci_notifiche(), '{"messaggi": 1, "ricevute": 1, "dispositivi": 1}'::jsonb,
  'pulizia: un messaggio vecchio, una ricevuta, un telefono');
select is((select array_agg(stato::text order by stato) from private.coda_notifiche), array['in_attesa', 'fallita'],
  'restano il messaggio recente e quello mai spedito');

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: i messaggi degli ultimi 30 giorni, senza errori.
update private.coda_notifiche set creato_il = now() - interval '45 days' where stato = 'in_attesa';
select tests.come(:'anna');
create temp table scarico as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select is((select jsonb_array_length(j -> 'messaggi') from scarico), 2,
  'lo scarico ha tutti i messaggi conservati, anche un promemoria in attesa creato 45 giorni fa');
select is((select array_agg(k order by k) from scarico, jsonb_object_keys(j -> 'messaggi' -> 0) k),
  array['canale', 'chiuso_il', 'creato_il', 'previsto_il', 'stato', 'tipo'], 'tipo, canale, stato e date; niente errori');

-- ---------------------------------------------------------------------------------------------
-- Permessi: la coda non si vede dall'API, il postino può solo le sue funzioni.
select tests.come(:'anna');
select throws_ok('select * from private.coda_notifiche', '42501', null, 'il cliente non legge la coda');
select throws_ok('select * from private.prendi_lotto()', '42501', null, 'né prende un lotto');
select tests.come_amministratore();
select is((select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text collate "C")
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and has_function_privilege('postino', p.oid, 'EXECUTE')),
  array['private.accoda_avvisi(integer)', 'private.accoda_promemoria_conferma()', 'private.chiudi_consegna_apple(uuid,text,uuid,text,boolean)', 'private.chiudi_ricevuta(text,boolean)', 'private.prendi_avvisi_inattivita(integer)', 'private.prendi_consegne_apple(integer)',
        'private.prendi_lotto(integer)', 'private.prendi_revoche_apple(integer)', 'private.prenota_email(bigint,uuid)',
        'private.ricevute_da_controllare(integer)', 'private.rimanda(bigint,uuid,jsonb,boolean)',
        'private.rimanda(bigint,uuid,jsonb,boolean,timestamp with time zone)',
        'private.segna_avviso_inattivita(uuid,uuid,text,text)',
        'private.segna_fallita(bigint,uuid,text,boolean)', 'private.segna_inviata(bigint,uuid,jsonb)',
        'private.segna_parziale(bigint,uuid,jsonb,boolean,boolean,text)', 'private.segna_revoca_apple(bigint,uuid,boolean)', 'private.togli_token(text)'],
  'il postino esegue solo le sue funzioni (la pulizia notturna la lancia la VPS, 0028; avvisi di inattività, 0029; tetto delle email, 0042; giornata da confermare, 0065; avvisi ai clienti, 0086)');
select is_empty($$
  select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'v', 'm', 'p', 'f')
    and n.nspname not in ('pg_catalog', 'information_schema', 'extensions', 'tests')
    and n.nspname !~ '^pg_(temp|toast)'
    and has_schema_privilege('postino', n.oid, 'USAGE')
    and (has_table_privilege('postino', c.oid, 'SELECT') or has_table_privilege('postino', c.oid, 'INSERT')
         or has_table_privilege('postino', c.oid, 'UPDATE') or has_table_privilege('postino', c.oid, 'DELETE'))$$,
  'il postino non legge né scrive nessuna tabella direttamente');
select is((select array_agg(p.proname::text order by p.proname)
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and p.proname in ('prendi_lotto', 'segna_inviata', 'segna_fallita',
             'ricevute_da_controllare', 'chiudi_ricevuta', 'togli_token', 'pulisci_notifiche', 'accoda_notifiche',
             'segna_parziale', 'annulla_prima_di_cancellare_profilo', 'rimanda',
             'togli_telefono_non_registrato',
             'crea_promemoria', 'togli_promemoria', 'pulisci_errore', 'togli_coda_del_profilo')
             and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
                  or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                             where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  null, 'nessuna funzione della coda è eseguibile da anon, authenticated o public');
select ok((select not rolcanlogin and not rolsuper and not rolcreaterole and not rolcreatedb and not rolbypassrls
                  and not rolinherit
           from pg_roles where rolname = 'postino'), 'il ruolo postino nasce senza login né poteri');
select is_empty($$select 1 from pg_auth_members where member = 'postino'::regrole$$,
  'il postino non eredita nessun ruolo');
select is_empty($$select r.rolname from pg_auth_members m join pg_roles r on r.oid = m.member
                  where m.roleid = 'postino'::regrole and r.rolname in ('authenticator', 'anon', 'authenticated', 'service_role')$$,
  'e l''API non può diventare postino');

select * from finish();
rollback;
