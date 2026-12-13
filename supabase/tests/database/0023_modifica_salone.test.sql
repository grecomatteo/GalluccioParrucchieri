-- Operazioni del salone, seconda parte (migrazione 0033): lo staff sposta un appuntamento e ne
-- cambia il servizio, in place e con la versione letta. Orario, giorno e barbiere nuovi; servizio
-- nuovo con durata e prezzo del listino (lo stesso servizio tiene durata e prezzo); chiusure,
-- sovrapposizioni, servizio del barbiere e fasce con e senza conferma; versione vecchia;
-- appuntamento annullato, iniziato o inesistente; un messaggio per operazione ("spostata" o
-- "modificata_dal_salone"), nessuno alle schede né quando non cambia niente; il trigger della
-- coda anche sul solo servizio; il lotto del postino che scarta una modifica superata; registro.
-- Le corse tra barbieri e tra staff e cliente sullo stesso appuntamento sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(45);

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

-- La chiamata, scritta una volta sola.
create function pg_temp.modifica(id uuid, inizio timestamptz, barbiere uuid, servizio uuid,
                                 ok boolean, versione timestamptz)
returns text
language sql
as $$
  select format('select public.salone_modifica_appuntamento(%L, %L, %L, %L, %L, %L)',
                id, inizio, barbiere, servizio, ok, versione)
$$;
grant execute on function pg_temp.modifica(uuid, timestamptz, uuid, uuid, boolean, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset
select tests.crea_utente('gino@example.com', '{"nome": "Gino", "cognome": "Neri"}') as gino_utente \gset

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 30, 2500) returning id as colore \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
values (:'marco', :'taglio'), (:'marco', :'colore'), (:'marco', :'barba'), (:'gino', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.assegna_ruolo(:'gino_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.collega_barbiere(:'gino', :'gino_utente');

select ((current_date + 3) + time '10:00') at time zone 'Europe/Rome' as dieci,
       ((current_date + 3) + time '11:00') at time zone 'Europe/Rome' as undici,
       ((current_date + 3) + time '12:00') at time zone 'Europe/Rome' as dodici,
       ((current_date + 3) + time '07:00') at time zone 'Europe/Rome' as sette,
       ((current_date + 3) + time '10:07') at time zone 'Europe/Rome' as dieci_e_sette,
       ((current_date + 4) + time '10:00') at time zone 'Europe/Rome' as chiuso_dieci,
       date_trunc('hour', now()) - interval '2 hours' as passato \gset

insert into public.chiusure (barbiere_id, periodo)
values (:'marco', tstzrange(((current_date + 4)::timestamp) at time zone 'Europe/Rome',
                            ((current_date + 5)::timestamp) at time zone 'Europe/Rome'));

select tests.come(:'marco_utente');
select public.salone_nuovo_appuntamento(:'anna', null, null, :'taglio', :'marco', :'dieci') as app \gset
select public.salone_nuovo_appuntamento(null, null, '{"nome": "Franco"}', :'taglio', :'gino', :'dieci') as app_franco \gset
select tests.come_amministratore();
select aggiornato_il as v from public.appuntamenti where id = :'app' \gset

-- ---------------------------------------------------------------------------------------------
-- Chi può chiamare, parametri

select tests.come(:'anna');
select throws_ok(pg_temp.modifica(:'app', :'undici', :'marco', :'taglio', false, :'v'),
  '42501', 'Solo il salone', 'un cliente non sposta come salone');
select tests.come_anonimo();
select throws_ok(pg_temp.modifica(:'app', :'undici', :'marco', :'taglio', false, :'v'),
  '42501', null, 'il visitatore non arriva alla funzione');
select tests.come(:'marco_utente');
select is(pg_temp.errore(pg_temp.modifica(:'app', null, :'marco', :'taglio', false, :'v')) ->> 'hint',
  'parametri_non_validi', 'senza orario: rifiutato');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'undici', :'marco', :'taglio', null, :'v')) ->> 'hint',
  'parametri_non_validi', 'senza la conferma esplicita (vero o falso): rifiutato');
select is(pg_temp.errore(pg_temp.modifica(gen_random_uuid(), :'undici', :'marco', :'taglio', false, :'v')) ->> 'hint',
  'non_trovato', 'un appuntamento che non c''è');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'undici', :'marco', gen_random_uuid(), false, :'v')) ->> 'hint',
  'servizio_non_disponibile', 'un servizio che non c''è');

-- ---------------------------------------------------------------------------------------------
-- Sposta: ora, versione

select lives_ok(pg_temp.modifica(:'app', :'undici', :'marco', :'taglio', false, :'v'), 'Marco sposta Anna alle 11');
select tests.come_amministratore();
select results_eq(format($$select lower(periodo), upper(periodo) - lower(periodo), prezzo_centesimi, stato::text
    from public.appuntamenti where id = %L$$, :'app'),
  format($$values (%L::timestamptz, interval '30 minutes', 1800, 'prenotato')$$, :'undici'),
  'stesso appuntamento, ora nuova, durata e prezzo invariati');
select is(pg_temp.messaggi(:'app'), array['confermata', 'spostata'], 'Anna riceve "spostata", uno solo');
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'app'
           and tipo::text like 'promemoria%' and stato = 'in_attesa'), 2, 'promemoria ricreati per il nuovo orario');
select is((select periodo_previsto from private.coda_notifiche where appuntamento_id = :'app' and tipo = 'spostata'),
  (select periodo from public.appuntamenti where id = :'app'), '"spostata" porta il nuovo orario');
select tests.come(:'gino_utente');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'dodici', :'marco', :'taglio', false,
    (:'v')::timestamptz - interval '1 second')) ->> 'hint',
  'appuntamento_cambiato', 'con una versione vecchia: appuntamento_cambiato, l''app rilegge');

-- Senza cambiamenti: nessuna scrittura, nessun messaggio.
select tests.come_amministratore();
select aggiornato_il as v from public.appuntamenti where id = :'app' \gset
select count(*) as voci from private.storico_appuntamenti where appuntamento_id = :'app' \gset
select tests.come(:'marco_utente');
select lives_ok(pg_temp.modifica(:'app', :'undici', :'marco', :'taglio', true, :'v'), 'niente da cambiare: va bene');
select tests.come_amministratore();
select is(pg_temp.messaggi(:'app'), array['confermata', 'spostata'], 'e non manda niente');
select is((select count(*) from private.storico_appuntamenti where appuntamento_id = :'app'), :'voci'::bigint,
  'né scrive il registro');
select is((select fuori_orario_ok from public.appuntamenti where id = :'app'), false,
  'né scrive la conferma del fuori orario');

-- ---------------------------------------------------------------------------------------------
-- Cambia servizio

select tests.come(:'marco_utente');
select lives_ok(pg_temp.modifica(:'app', :'undici', :'marco', :'colore', false, :'v'),
  'da Taglio a Colore, stessa durata');
select tests.come_amministratore();
select results_eq(format($$select servizio_id, prezzo_centesimi, lower(periodo), upper(periodo) - lower(periodo)
    from public.appuntamenti where id = %L$$, :'app'),
  format($$values (%L::uuid, 2500, %L::timestamptz, interval '30 minutes')$$, :'colore', :'undici'),
  'prezzo del listino del servizio nuovo, orario uguale');
select is(pg_temp.messaggi(:'app'), array['confermata', 'spostata', 'modificata_dal_salone'],
  'anche con la stessa durata Anna riceve "modificata_dal_salone" (revisione, I3)');

select tests.come(:'marco_utente');
select lives_ok(pg_temp.modifica(:'app', :'undici', :'marco', :'barba', false, :'v'), 'da Colore a Barba, più corta');
select tests.come_amministratore();
select results_eq(format($$select prezzo_centesimi, upper(periodo) - lower(periodo) from public.appuntamenti where id = %L$$, :'app'),
  $$values (1000, interval '15 minutes')$$, 'fine ricalcolata dalla durata del listino');
select tests.come(:'marco_utente');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'undici', :'gino', :'barba', false, :'v')) ->> 'hint',
  'servizio_non_disponibile', 'Gino non fa la barba: rifiutato');
select lives_ok(pg_temp.modifica(:'app', :'dodici', :'gino', :'taglio', false, :'v'),
  'a Gino, alle 12, di nuovo Taglio: ora, barbiere e servizio insieme');
select tests.come_amministratore();
select results_eq(format($$select barbiere_id, servizio_id, prezzo_centesimi, lower(periodo), upper(periodo) - lower(periodo)
    from public.appuntamenti where id = %L$$, :'app'),
  format($$values (%L::uuid, %L::uuid, 1800, %L::timestamptz, interval '30 minutes')$$, :'gino', :'taglio', :'dodici'),
  'tutto nuovo, con durata e prezzo del listino');
select is((pg_temp.messaggi(:'app'))[4:], array['modificata_dal_salone', 'modificata_dal_salone'],
  'un messaggio per operazione: col servizio cambiato è sempre "modificata_dal_salone"');
select results_eq(format($$select azione, autore from private.storico_appuntamenti where appuntamento_id = %L order by id$$, :'app'),
  $$values ('creato', 'staff'), ('spostato', 'staff'), ('modificato', 'staff'), ('modificato', 'staff'), ('modificato', 'staff')$$,
  'il registro ha ogni operazione, fatta dallo staff');

-- ---------------------------------------------------------------------------------------------
-- Regole dell'orario

select tests.come(:'gino_utente');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'chiuso_dieci', :'marco', :'taglio', true, :'v')) ->> 'hint',
  'chiuso', 'dentro un''assenza di Marco: rifiutato, anche con la conferma');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'dieci', :'gino', :'taglio', false, :'v')) ->> 'codice',
  '23P01', 'sopra un altro appuntamento di Gino: occupato');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'dieci_e_sette', :'gino', :'taglio', false, :'v')) ->> 'hint',
  'orario_non_valido', 'un''ora che non va ogni 5 minuti: rifiutata');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'passato', :'gino', :'taglio', true, :'v')) ->> 'hint',
  'nel_passato', 'un orario già passato: rifiutato');
select is(pg_temp.errore(pg_temp.modifica(:'app', :'sette', :'gino', :'taglio', false, :'v')) ->> 'hint',
  'fuori_orario', 'fuori dalla fascia senza conferma: rifiutato');
select lives_ok(pg_temp.modifica(:'app', :'sette', :'gino', :'taglio', true, :'v'), 'con la conferma: spostato');
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'app'), true, 'e la conferma resta scritta');
select tests.come(:'gino_utente');
select lives_ok(pg_temp.modifica(:'app', :'undici', :'gino', :'taglio', true, :'v'), 'riportato dentro la fascia');
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'app'), false,
  'dentro la fascia la conferma non resta scritta');

-- ---------------------------------------------------------------------------------------------
-- Schede senza app, appuntamenti non modificabili

select aggiornato_il as vf from public.appuntamenti where id = :'app_franco' \gset
select tests.come(:'luigi');
select lives_ok(pg_temp.modifica(:'app_franco', :'dodici', :'marco', :'colore', false, :'vf'),
  'il proprietario sposta Franco (senza app) e gli cambia servizio');
select tests.come_amministratore();
select is(pg_temp.messaggi(:'app_franco'), '{}'::text[], 'nessun messaggio a chi non ha l''app');

select tests.come(:'marco_utente');
select public.salone_annulla_appuntamento(:'app_franco', :'vf');
select is(pg_temp.errore(pg_temp.modifica(:'app_franco', :'dieci', :'marco', :'taglio', false, :'vf')) ->> 'hint',
  'non_modificabile', 'un appuntamento annullato non si sposta');
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio', tstzrange(now() - interval '10 minutes', now() + interval '20 minutes'))
returning id as iniziato, aggiornato_il as vi \gset
select tests.come(:'marco_utente');
select is(pg_temp.errore(pg_temp.modifica(:'iniziato', :'dodici', :'gino', :'taglio', false, :'vi')) ->> 'hint',
  'gia_iniziato', 'un appuntamento già iniziato non si sposta');

-- ---------------------------------------------------------------------------------------------
-- La coda: il trigger anche sul solo servizio, il lotto che scarta una modifica superata

select tests.come_amministratore();
-- Solo le righe di questa parte in coda, così il lotto si legge.
update private.coda_notifiche set stato = 'annullata', chiuso_il = now() where stato = 'in_attesa';
update public.appuntamenti set servizio_id = :'colore' where id = :'app';
select is((pg_temp.messaggi(:'app'))[array_length(pg_temp.messaggi(:'app'), 1)], 'modificata_dal_salone',
  'un cambio del solo servizio anche fuori dalle funzioni (Studio) manda il messaggio');
select aggiornato_il as v from public.appuntamenti where id = :'app' \gset
select tests.come(:'gino_utente');
select lives_ok(pg_temp.modifica(:'app', :'dodici', :'gino', :'taglio', false, :'v'), 'e subito dopo lo staff lo sposta');
select tests.come_amministratore();
create temp table lotto as select * from private.prendi_lotto(500);
select is((select array_agg(distinct errore) from private.coda_notifiche
           where appuntamento_id = :'app' and tipo = 'modificata_dal_salone' and stato = 'annullata'
             and errore is not null),
  array['appuntamento cambiato'], 'il postino scarta la modifica superata: il messaggio giusto è l''ultimo');
select is((select array_agg(tipo::text) from lotto where tipo::text not like 'promemoria%'),
  array['modificata_dal_salone'], 'e manda solo l''ultimo, col servizio e l''orario di adesso');

-- Cambi del solo servizio con lo stesso orario: il periodo non dice niente, vince il più nuovo.
update private.coda_notifiche set stato = 'annullata', chiuso_il = now() where stato = 'in_attesa';
select aggiornato_il as v from public.appuntamenti where id = :'app' \gset
select tests.come(:'marco_utente');
select public.salone_modifica_appuntamento(:'app', :'dodici', :'gino', :'taglio', false, :'v');
select tests.come_amministratore();
update public.appuntamenti set servizio_id = :'colore' where id = :'app';
update public.appuntamenti set servizio_id = :'taglio' where id = :'app';
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'app'
           and tipo = 'modificata_dal_salone' and stato = 'in_attesa'), 2,
  'due cambi del solo servizio di fila: due messaggi in coda, stesso orario');
create temp table lotto2 as select * from private.prendi_lotto(500);
select is((select count(*)::int from lotto2 where tipo = 'modificata_dal_salone'), 1,
  'il postino ne manda uno solo, il più nuovo');

select * from finish();
rollback;
