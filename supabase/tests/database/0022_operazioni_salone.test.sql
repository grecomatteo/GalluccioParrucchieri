-- Operazioni del salone (migrazione 0032): nuovo appuntamento nei tre modi, annulla con la
-- versione, non venuto ed "era venuto"; il marcatore delle funzioni del salone (un barbiere che
-- scrive da sé dall'API resta un cliente: prezzo, stato, durata e orario falsi non passano); le
-- chiusure su ogni strada dell'API, proprietario compreso; fuori orario con e senza conferma;
-- messaggi (uno per operazione, nessuno per "non venuto" ed "era venuto"); registro delle
-- modifiche per ogni strada (funzione, Studio, cliente) e sua pulizia; orari_liberi_salone;
-- scarico dei dati con le proprie voci del registro. Le corse tra staff e clienti sono in
-- npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(83);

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
grant execute on function pg_temp.errore(text) to authenticated;

-- I messaggi (non i promemoria) in coda per un appuntamento.
create function pg_temp.messaggi(appuntamento uuid)
returns text[]
language sql
as $$
  select coalesce(array_agg(c.tipo::text order by c.id), '{}')
  from private.coda_notifiche c
  where c.appuntamento_id = appuntamento and c.tipo::text not like 'promemoria%'
$$;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "Verdi"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset
select tests.crea_utente('gino@example.com', '{"nome": "Gino", "cognome": "Neri"}') as gino_utente \gset

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
values (:'marco', :'taglio'), (:'marco', :'barba'), (:'gino', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.assegna_ruolo(:'gino_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.collega_barbiere(:'gino', :'gino_utente');

-- Le ore dei casi, nel fuso del salone.
select ((current_date + 3) + time '10:00') at time zone 'Europe/Rome' as dieci,
       ((current_date + 3) + time '11:00') at time zone 'Europe/Rome' as undici,
       ((current_date + 3) + time '07:00') at time zone 'Europe/Rome' as sette,
       ((current_date + 3) + time '10:07') at time zone 'Europe/Rome' as dieci_e_sette,
       ((current_date + 4) + time '10:00') at time zone 'Europe/Rome' as chiuso_dieci,
       ((current_date + 5) + time '10:00') at time zone 'Europe/Rome' as cinque_dieci,
       ((current_date + 100) + time '10:00') at time zone 'Europe/Rome' as lontano \gset

-- Marco chiuso tutto il quarto giorno (dall'amministratore).
insert into public.chiusure (barbiere_id, periodo)
values (:'marco', tstzrange(((current_date + 4)::timestamp) at time zone 'Europe/Rome',
                            ((current_date + 5)::timestamp) at time zone 'Europe/Rome'));

-- ---------------------------------------------------------------------------------------------
-- Chi può chiamare

select tests.come(:'anna');
select throws_ok(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'anna', :'taglio', :'marco', :'dieci'), '42501', 'Solo il salone', 'un cliente non chiama le funzioni del salone');
select throws_ok(format($$select public.salone_annulla_appuntamento(gen_random_uuid(), now())$$),
  '42501', 'Solo il salone', 'né annulla come salone');
select throws_ok($$select * from public.orari_liberi_salone(gen_random_uuid(), gen_random_uuid(), current_date)$$,
  '42501', 'Solo il salone', 'né legge gli orari liberi dello staff');
select throws_ok($$insert into private.operazioni_salone values (txid_current())$$, '42501', null,
  'il marcatore delle funzioni del salone non si scrive dall''API');
select tests.come_anonimo();
select throws_ok(format($$select public.salone_segna_mancato(%L, true)$$, gen_random_uuid()), '42501', null,
  'il visitatore non arriva nemmeno alla funzione');

-- ---------------------------------------------------------------------------------------------
-- Nuovo appuntamento: cliente dell'app

select tests.come(:'marco_utente');
select public.salone_nuovo_appuntamento(:'anna', null, null, :'taglio', :'marco', :'dieci') as app_anna \gset
select tests.come_amministratore();
select results_eq(format($$select cliente_id, stato::text, prezzo_centesimi, upper(periodo) - lower(periodo),
    creato_da, fuori_orario_ok from public.appuntamenti where id = %L$$, :'app_anna'),
  format($$values (%L::uuid, 'prenotato', 1800, interval '30 minutes', %L::uuid, false)$$, :'anna', :'marco_utente'),
  'il barbiere segna Anna: prezzo e durata del listino, creato da lui');
select is(pg_temp.messaggi(:'app_anna'), array['confermata'], 'Anna riceve la conferma, una sola');
select ok((select count(*) from private.coda_notifiche where appuntamento_id = :'app_anna' and tipo::text like 'promemoria%') > 0,
  'e i promemoria');
select results_eq(format($$select autore, utente_id, azione from private.storico_appuntamenti where appuntamento_id = %L$$, :'app_anna'),
  format($$values ('staff', %L::uuid, 'creato')$$, :'marco_utente'), 'il registro dice chi l''ha segnato');

select tests.come(:'gino_utente');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'marco', :'dieci')) ->> 'codice', '23P01', 'stesso barbiere alla stessa ora: occupato');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'anna', :'taglio', :'gino', :'dieci')) ->> 'codice', '23P01',
  'Anna con un altro barbiere alla stessa ora: occupata anche lei');
select lives_ok(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'anna', :'taglio', :'gino', :'undici'),
  'un secondo taglio per Anna: "un solo appuntamento per servizio" non vale per il salone');
select lives_ok(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'gino', :'lontano'), 'oltre i giorni prenotabili: il salone può');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 60 * 24 * 7;
select tests.come(:'gino_utente');
select lives_ok(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'barba', :'marco', :'undici'), 'dentro il preavviso del cliente: il salone può');
select tests.come(:'bruno');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
  values (%L, %L, tstzrange(%L, null))$$, :'gino', :'taglio', :'cinque_dieci')) ->> 'hint', 'troppo_presto',
  'per il cliente il preavviso resta');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 30;

-- ---------------------------------------------------------------------------------------------
-- Nuovo appuntamento: senza app

select tests.come(:'marco_utente');
select public.salone_nuovo_appuntamento(null, null, '{"nome": "Franco", "cognome": "Pace", "telefono": "+39 347 1112223"}',
  :'taglio', :'marco', :'cinque_dieci') as app_franco \gset
select tests.come_amministratore();
select results_eq(format($$select k.nome, k.cognome, k.telefono, a.cliente_id from public.appuntamenti a
    join public.clienti_senza_app k on k.id = a.cliente_senza_app_id where a.id = %L$$, :'app_franco'),
  $$values ('Franco', 'Pace', '+393471112223', null::uuid)$$, 'una persona nuova: nasce la scheda e l''appuntamento è suo');
select is(pg_temp.messaggi(:'app_franco'), '{}'::text[], 'nessun messaggio a chi non ha l''app');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, null, '{"nome": "Piero", "telefono": "+393471112223"}', %L, %L, %L)$$,
  :'taglio', :'gino', :'cinque_dieci')) ->> 'hint', 'telefono_esistente', 'con un telefono già noto chiede "È Franco P.?"');
select lives_ok(format($$select public.salone_nuovo_appuntamento(null, null,
    '{"nome": "Piero", "telefono": "+393471112223", "crea_comunque": true}', %L, %L, %L)$$, :'taglio', :'gino', :'cinque_dieci'),
  '"No, è un''altra persona": nasce la seconda scheda');
select tests.come_amministratore();
select cliente_senza_app_id as scheda_franco from public.appuntamenti where id = :'app_franco' \gset
select tests.come(:'marco_utente');
select lives_ok(format($$select public.salone_nuovo_appuntamento(null, %L, null, %L, %L, %L)$$,
  :'scheda_franco', :'barba', :'marco', ((current_date + 6) + time '10:00') at time zone 'Europe/Rome'),
  'una scheda già segnata, la seconda volta');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, gen_random_uuid(), null, %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'non_trovato', 'scheda inesistente');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(gen_random_uuid(), null, null, %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'non_trovato', 'cliente inesistente');

-- Parametri sbagliati
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, gen_random_uuid(), null, %L, %L, %L)$$,
  :'anna', :'taglio', :'marco', :'lontano')) ->> 'hint', 'parametri_non_validi', 'due modi insieme: rifiutato');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, null, null, %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'parametri_non_validi', 'nessuno dei tre: rifiutato');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, null, '{"nome": "X", "prezzo": 0}', %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'parametri_non_validi', 'una chiave in più nella persona nuova: rifiutata');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, null, '{"nome": 42}', %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'parametri_non_validi', 'un nome che non è testo: rifiutato');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, null, '["Franco"]', %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'parametri_non_validi', 'una persona che non è un oggetto: rifiutata');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, null)$$,
  :'anna', :'taglio', :'marco')) ->> 'hint', 'parametri_non_validi', 'senza orario: rifiutato');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, null, '{"nome": " "}', %L, %L, %L)$$,
  :'taglio', :'marco', :'lontano')) ->> 'hint', 'nome_non_valido', 'nome di soli spazi: l''errore della scheda');

-- ---------------------------------------------------------------------------------------------
-- Orario per lo staff

select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'marco', :'sette')) - 'codice',
  jsonb_build_object('messaggio', 'È fuori dall''orario di Marco: conferma per segnarlo lo stesso', 'hint', 'fuori_orario'),
  'fuori orario: chiede conferma, con il nome del barbiere');
select public.salone_nuovo_appuntamento(:'bruno', null, null, :'taglio', :'marco', :'sette', true) as app_sette \gset
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'app_sette'), true,
  'con la conferma si segna, e resta scritto');
select tests.come(:'marco_utente');
select public.salone_nuovo_appuntamento(null, null, '{"nome": "Dentro"}', :'taglio', :'gino',
  ((current_date + 6) + time '15:00') at time zone 'Europe/Rome', true) as app_dentro \gset
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'app_dentro'), false,
  'la conferma del fuori orario non resta scritta su un orario dentro la fascia');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L, true)$$,
  :'bruno', :'taglio', :'marco', :'chiuso_dieci')) - 'codice',
  jsonb_build_object('messaggio', 'Marco è assente in quell''orario', 'hint', 'chiuso'),
  'dentro una chiusura no, nemmeno con la conferma');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'marco', :'dieci_e_sette')) ->> 'hint', 'orario_non_valido', 'alle 10:07: non sui 5 minuti');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, date_trunc('hour', now()) - interval '2 hours')$$,
  :'bruno', :'taglio', :'marco')) ->> 'hint', 'nel_passato', 'due ore fa: nel passato');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'barba', :'gino', :'lontano')) ->> 'hint', 'servizio_non_disponibile', 'Gino non fa la barba');

-- ---------------------------------------------------------------------------------------------
-- Un barbiere che scrive da sé dall'API resta un cliente (B1)

select tests.come(:'marco_utente');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo, stato, prezzo_centesimi)
values (:'gino', :'taglio', tstzrange(:'cinque_dieci'::timestamptz + interval '2 hours', :'cinque_dieci'::timestamptz + interval '14 hours'), 'svolto', 0)
returning id as per_se \gset
select tests.come_amministratore();
select results_eq(format($$select cliente_id, stato::text, prezzo_centesimi, upper(periodo) - lower(periodo), fuori_orario_ok
    from public.appuntamenti where id = %L$$, :'per_se'),
  format($$values (%L::uuid, 'prenotato', 1800, interval '30 minutes', false)$$, :'marco_utente'),
  'il barbiere che si segna da sé a 0 €, già svolto, per 12 ore: diventa una prenotazione da cliente');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
  values (%L, %L, tstzrange(%L, null))$$, :'gino', :'taglio', :'sette')) ->> 'hint', 'fuori_orario',
  'e fuori orario non passa');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
  values (%L, %L, tstzrange(%L, null))$$, :'marco', :'barba', :'chiuso_dieci')) ->> 'hint', 'chiuso',
  'né dentro una chiusura');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, fuori_orario_ok)
  values (%L, %L, tstzrange(%L, null), true)$$, :'gino', :'taglio', :'sette')) ->> 'codice', '42501',
  'né si dà da sé la conferma del fuori orario');

-- ---------------------------------------------------------------------------------------------
-- Chiusure per tutti (B2)

select tests.come(:'luigi');
select is(pg_temp.errore(format($$insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L, null))$$, :'bruno', :'marco', :'taglio', :'chiuso_dieci')) ->> 'hint', 'chiuso',
  'il proprietario con le policy dirette: nemmeno lui dentro una chiusura');
select is(pg_temp.errore(format($$update public.appuntamenti set periodo = tstzrange(%L, %L::timestamptz + interval '30 minutes')
  where id = %L$$, :'chiuso_dieci', :'chiuso_dieci', :'app_anna')) ->> 'hint', 'chiuso',
  'né spostandolo in place');
select lives_ok(format($$insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
  values (%L, %L, %L, tstzrange(%L::timestamptz + interval '3 hours', null), 'mancato')$$, :'bruno', :'marco', :'taglio', :'chiuso_dieci'),
  'il proprietario può segnare nello storico un appuntamento non da fare dentro una chiusura');
select is(pg_temp.errore(format($$update public.appuntamenti set stato = 'prenotato'
  where barbiere_id = %L and lower(periodo) = %L::timestamptz + interval '3 hours'$$, :'marco', :'chiuso_dieci')) ->> 'hint', 'chiuso',
  'ma rimetterlo da fare dentro la chiusura no (passando da non venuto)');
select lives_ok(format($$insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L::timestamptz - interval '1 hour', null))$$, :'bruno', :'marco', :'taglio', :'sette'),
  'fuori orario invece il proprietario resta libero, come prima');
select lives_ok(format($$update public.appuntamenti set periodo = tstzrange(%L::timestamptz + interval '30 minutes', %L::timestamptz + interval '1 hour')
  where id = %L$$, :'sette', :'sette', :'app_sette'), 'e sposta in place fuori dalle funzioni');
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'app_sette'), false,
  'spostato fuori dalle funzioni: la conferma del fuori orario si toglie');
select lives_ok(format($$insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange(%L::timestamptz + interval '2 hours', null))$$, :'bruno', :'marco', :'taglio', :'chiuso_dieci'),
  'il server (Studio, script) può scavalcare la chiusura');

-- ---------------------------------------------------------------------------------------------
-- Annulla

select tests.come(:'gino_utente');
select (public.appuntamento_salone(:'app_anna') ->> 'aggiornato_il')::timestamptz as versione_anna \gset
select is(pg_temp.errore(format($$select public.salone_annulla_appuntamento(%L, %L::timestamptz - interval '1 second')$$,
  :'app_anna', :'versione_anna')) ->> 'hint', 'appuntamento_cambiato', 'con una versione vecchia: rifiutato');
select lives_ok(format($$select public.salone_annulla_appuntamento(%L, %L)$$, :'app_anna', :'versione_anna'),
  'Gino annulla l''appuntamento di Anna con Marco (un barbiere può, su tutta l''agenda)');
select tests.come_amministratore();
select results_eq(format($$select stato::text, motivo_annullamento::text from public.appuntamenti where id = %L$$, :'app_anna'),
  $$values ('annullato', 'salone')$$, 'annullato dal salone');
select is(pg_temp.messaggi(:'app_anna'), array['confermata', 'annullata_dal_salone'], 'Anna riceve "Il salone ha annullato", uno solo');
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'app_anna'
             and tipo::text like 'promemoria%' and stato = 'in_attesa'), 0, 'e nessun promemoria resta in attesa');
select results_eq(format($$select autore, utente_id, azione, prima ->> 'stato', dopo ->> 'stato'
    from private.storico_appuntamenti where appuntamento_id = %L order by id desc limit 1$$, :'app_anna'),
  format($$values ('staff', %L::uuid, 'annullato', 'prenotato', 'annullato')$$, :'gino_utente'), 'il registro dice che l''ha annullato Gino');
select tests.come(:'gino_utente');
select (public.appuntamento_salone(:'app_anna') ->> 'aggiornato_il')::timestamptz as versione_anna \gset
select is(pg_temp.errore(format($$select public.salone_annulla_appuntamento(%L, %L)$$, :'app_anna', :'versione_anna')) ->> 'hint',
  'non_modificabile', 'una seconda volta: non è più da fare');
select is(pg_temp.errore(format($$select public.salone_annulla_appuntamento(gen_random_uuid(), now())$$)) ->> 'hint',
  'non_trovato', 'appuntamento inesistente');
select is(pg_temp.errore(format($$select public.salone_annulla_appuntamento(%L, null)$$, :'app_anna')) ->> 'hint',
  'parametri_non_validi', 'senza versione: rifiutato');

-- Un appuntamento già iniziato (dall'amministratore, iniziato dieci minuti fa)
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'bruno', :'gino', :'taglio', tstzrange(now() - interval '10 minutes', now() + interval '20 minutes'))
returning id as iniziato \gset
select aggiornato_il as versione_iniziato from public.appuntamenti where id = :'iniziato' \gset
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.salone_annulla_appuntamento(%L, %L)$$, :'iniziato', :'versione_iniziato')) ->> 'hint',
  'gia_iniziato', 'già iniziato: non si annulla, si segna non venuto');

-- ---------------------------------------------------------------------------------------------
-- Non venuto ed "era venuto" (T3-09, I3b)

select is(pg_temp.errore(format($$select public.salone_segna_mancato(%L, true)$$, :'app_franco')) ->> 'hint',
  'non_ancora_iniziato', 'non venuto due giorni prima: non è ancora il momento');
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'bruno', :'marco', :'taglio', tstzrange(date_trunc('minute', now()) + interval '40 minutes', date_trunc('minute', now()) + interval '70 minutes'))
returning id as fra_poco \gset
select tests.come(:'marco_utente');
select lives_ok(format($$select public.salone_segna_mancato(%L, true)$$, :'fra_poco'),
  'da un''ora prima dell''inizio si segna non venuto');
select lives_ok(format($$select public.salone_segna_mancato(%L, false)$$, :'fra_poco'), 'e poi "era venuto"');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'fra_poco'), 'prenotato', 'torna da fare');
select is(pg_temp.messaggi(:'fra_poco'), array['confermata'],
  'nessun messaggio né per "non venuto" né per "era venuto" (solo la conferma iniziale)');
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'fra_poco'
             and tipo::text like 'promemoria%' and stato = 'in_attesa'), 0,
  'e nessun promemoria già scaduto torna in coda (si ricreano solo quelli ancora futuri)');
select results_eq(format($$select azione from private.storico_appuntamenti where appuntamento_id = %L order by id$$, :'fra_poco'),
  $$values ('creato'), ('mancato'), ('era_venuto')$$, 'il registro ha le tre voci');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.salone_segna_mancato(%L, false)$$, :'fra_poco')) ->> 'hint',
  'non_modificabile', '"era venuto" su un appuntamento non segnato: rifiutato');
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'anna', :'marco', :'taglio', tstzrange(((current_date + 6) + time '17:00') at time zone 'Europe/Rome', null), 'mancato')
returning id as mancato_spostato \gset
select tests.come(:'luigi');
update public.appuntamenti set stato = 'prenotato', periodo = tstzrange(lower(periodo) + interval '1 hour', upper(periodo) + interval '1 hour')
where id = :'mancato_spostato';
select tests.come_amministratore();
select is(pg_temp.messaggi(:'mancato_spostato'), array['confermata'],
  'rimesso da fare a un''altra ora: il cliente lo sa (non è un "era venuto")');

-- ---------------------------------------------------------------------------------------------
-- Barbiere disattivato a metà

select tests.come_amministratore();
update public.barbieri set attivo = false where id = :'gino';
select tests.come(:'gino_utente');
select throws_ok(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'marco', :'lontano'), '42501', 'Solo il salone', 'Gino disattivato non segna più');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(%L, null, null, %L, %L, %L)$$,
  :'bruno', :'taglio', :'gino', :'lontano')) ->> 'hint', 'servizio_non_disponibile', 'né si segna con lui');
select tests.come_amministratore();
update public.barbieri set attivo = true where id = :'gino';

-- Chi non è (più) staff dentro un'operazione del salone: l'account eliminato o il collegamento
-- tolto mentre la funzione aspettava i lock. Errore chiaro, mai un appuntamento intestato a sé
-- né il vincolo un_cliente_solo (trovato dalla prova di carico). La corsa vera è in db:stress.
select private.inizia_operazione_salone();
select tests.come(:'anna');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
    values (%L, %L, tstzrange(%L::timestamptz, %L::timestamptz + interval '30 minutes'))$$,
    :'gino', :'taglio', :'cinque_dieci', :'cinque_dieci')) ->> 'codice', '42501',
  'un cliente dentro un''operazione del salone: rifiutato');
select is(pg_temp.errore(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, cliente_senza_app_id)
    values (%L, %L, tstzrange(%L::timestamptz, %L::timestamptz + interval '30 minutes'), gen_random_uuid())$$,
    :'gino', :'taglio', :'cinque_dieci', :'cinque_dieci')) ->> 'messaggio', 'Solo il salone',
  'né con una scheda senza app');
select tests.come_amministratore();
select private.finisci_operazione_salone();

-- ---------------------------------------------------------------------------------------------
-- Orari liberi per lo staff

select id as anna_gino from public.appuntamenti
where barbiere_id = :'gino' and lower(periodo) = :'undici' and stato = 'prenotato' \gset
select tests.come(:'marco_utente');
select ok(not exists (select 1 from public.orari_liberi_salone(:'taglio', :'gino', current_date + 3) where inizio = :'undici'),
  'l''orario preso non è libero');
select ok(exists (select 1 from public.orari_liberi_salone(:'taglio', :'gino', current_date + 3, :'anna_gino')
  where inizio = :'undici'), 'con ignora si libera (per lo spostamento)');
select is(pg_temp.errore($$select * from public.orari_liberi_salone(gen_random_uuid(), gen_random_uuid(), current_date - 1)$$) ->> 'hint',
  'parametri_non_validi', 'un giorno passato: rifiutato');
select is(pg_temp.errore(format($$select * from public.orari_liberi_salone(%L, %L, current_date)$$, :'barba', :'gino')) ->> 'hint',
  'servizio_non_disponibile', 'un servizio che il barbiere non fa: rifiutato');

-- ---------------------------------------------------------------------------------------------
-- Registro: ogni strada, dettaglio, scarico, account eliminati, pulizia

select tests.come(:'marco_utente');
select results_eq(format($$select e ->> 'autore', e ->> 'chi', e -> 'dopo' ->> 'barbiere'
    from jsonb_array_elements(public.appuntamento_salone(%L) -> 'storico') e$$, :'app_anna'),
  $$values ('staff', 'Marco B.', 'Marco'), ('staff', 'Gino N.', 'Marco')$$,
  'nel dettaglio: chi l''ha fatto (nome e iniziale) e i nomi di barbiere e servizio');
select ok((select jsonb_array_length(public.esporta_miei_dati() -> 'registro_modifiche') > 0
           and public.esporta_miei_dati() -> 'registro_modifiche' -> 0 ? 'dopo'
           and (public.esporta_miei_dati() -> 'registro_modifiche')::text !~ 'cliente'),
  'lo scarico dei dati di Marco ha le sue voci del registro, senza dati dei clienti');
select ok((select e -> 'dopo' ->> 'barbiere' in ('Marco', 'Gino') and e -> 'dopo' ->> 'inizio' ~ '\+0[12]:00$'
           from jsonb_array_elements(public.esporta_miei_dati() -> 'registro_modifiche') e limit 1),
  'nello scarico barbiere e servizio per nome e le date nel fuso del salone');
select tests.come_amministratore();
select is((select autore from private.storico_appuntamenti where appuntamento_id = :'iniziato'), 'sistema',
  'da Studio o dal server: "sistema"');
select is((select autore from private.storico_appuntamenti where appuntamento_id = :'per_se'), 'cliente',
  'il barbiere che si segna da sé: "cliente"');
select is((select count(*)::int from private.storico_appuntamenti where utente_id in (:'anna', :'bruno')), 0,
  'l''account di un cliente non entra mai nel registro');
select count(*) as voci_gino from private.storico_appuntamenti where utente_id = :'gino_utente' \gset
delete from auth.users where id = :'gino_utente';
select is((select count(*) from private.storico_appuntamenti where autore = 'staff' and utente_id is null), :'voci_gino'::bigint,
  'eliminato l''account di Gino, le sue voci restano senza nome');
insert into private.storico_appuntamenti (appuntamento_id, autore, azione, dopo, creato_il)
values (:'app_franco', 'sistema', 'creato', '{}', now() - interval '24 months 1 day'),
       (:'app_franco', 'sistema', 'creato', '{}', now() - interval '23 months 30 days');
select is(private.pulisci_storico_appuntamenti(), 1, 'la pulizia toglie le voci oltre i 24 mesi, non quelle dentro');

select * from finish();
rollback;
