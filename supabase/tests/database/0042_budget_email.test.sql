-- Tetto giornaliero delle email (migrazione 0042): chi chiama prenota_email e rimanda; tetto
-- raggiunto a metà (domani alle 8 locali), nuovo tentativo dello stesso messaggio che non conta due
-- volte, presa scaduta o di un altro, email già fatta, email di ieri e di domani che non contano,
-- giorno locale in un fuso lontano, tetto a zero, messaggio fermo da tre giorni (rinuncia), lo
-- stesso conteggio dell'anteprima della chiusura; rimanda con l'ora (passata, lontana, nulla) e la
-- versione vecchia a quattro argomenti. La corsa di due postini sul tetto è in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
delete from private.email_di_righe_tolte;
select tests.svuota_salone();

select plan(33);

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
begin
  execute comando;
  return null;
exception when others then
  return sqlstate;
end;
$$;

-- Una riga della coda presa da un postino: restituisce id e presa.
create function pg_temp.presa(appuntamento uuid, destinatario uuid)
returns table (id bigint, presa uuid)
language sql
as $$
  insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, stato, preso_il, presa)
  select destinatario, 'annullata_per_chiusura', 'push_e_email', a.id, a.periodo, 'in_invio', now(), gen_random_uuid()
  from public.appuntamenti a where a.id = appuntamento
  returning id, presa
$$;

create function pg_temp.prenota(id bigint, presa uuid)
returns text
language sql
as $$ select esito from private.prenota_email(id, presa) $$;

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select :'marco', g, '08:00', '20:00' from generate_series(1, 7) g;
update public.impostazioni_salone set fuso_orario = 'Europe/Rome', email_al_giorno = 2;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio', tstzrange(((current_date + 5) + time '10:00') at time zone 'Europe/Rome', null))
returning id as app \gset
delete from private.coda_notifiche;

-- ---------------------------------------------------------------------------------------------
-- Permessi

select ok(has_function_privilege('postino', 'private.prenota_email(bigint, uuid)', 'execute'), 'il postino prenota');
select ok(has_function_privilege('postino', 'private.rimanda(bigint, uuid, jsonb, boolean, timestamptz)', 'execute'),
  'il postino rimanda con l''ora');
select ok(not has_function_privilege('authenticated', 'private.prenota_email(bigint, uuid)', 'execute'), 'un utente no');
select ok(not has_function_privilege('anon', 'private.prenota_email(bigint, uuid)', 'execute'), 'un visitatore no');
select ok(not has_function_privilege('authenticated', 'private.rimanda(bigint, uuid, jsonb, boolean, timestamptz)', 'execute'),
  'un utente non rimanda');

-- ---------------------------------------------------------------------------------------------
-- Tetto di due al giorno

select id as r1, presa as p1 from pg_temp.presa(:'app', :'anna') \gset
select id as r2, presa as p2 from pg_temp.presa(:'app', :'anna') \gset
select id as r3, presa as p3 from pg_temp.presa(:'app', :'anna') \gset

select is(pg_temp.prenota(:r1, :'p1'), 'invia', 'prima email: parte');
select isnt((select email_inviata_il from private.coda_notifiche where id = :r1), null, 'e si conta');
select is(pg_temp.prenota(:r2, :'p2'), 'invia', 'seconda: parte');
select is(pg_temp.prenota(:r1, :'p1'), 'invia', 'nuovo tentativo della prima oggi: parte senza contare di nuovo');
select is(private.email_inviate_il(current_date), 2, 'contate due, non tre');
select is(pg_temp.prenota(:r3, :'p3'), 'domani', 'terza: tetto raggiunto');
select is((select email_inviata_il from private.coda_notifiche where id = :r3), null, 'la rimandata non si conta');
select is((select riprova_il from private.prenota_email(:r3, :'p3')),
  ((current_date + 1) + time '08:00') at time zone 'Europe/Rome', 'riprova domani alle 8 ora del salone');

-- Presa sbagliata, riga non in invio, email già fatta.
select is(pg_temp.prenota(:r3, gen_random_uuid()), 'presa_non_valida', 'presa di un altro');
update private.coda_notifiche set stato = 'in_attesa', preso_il = null, presa = null where id = :r3;
select is(pg_temp.prenota(:r3, :'p3'), 'presa_non_valida', 'riga tornata in attesa (presa scaduta)');
update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = :'p3', email_fatta = true where id = :r3;
select is(pg_temp.prenota(:r3, :'p3'), 'presa_non_valida', 'email già partita a un giro precedente');
update private.coda_notifiche set email_fatta = false where id = :r3;

-- Le email di ieri (23:59 locali) e quelle di un altro giorno non contano oggi.
update private.coda_notifiche
set email_inviata_il = (current_date::timestamp - interval '1 minute') at time zone 'Europe/Rome' where id = :r1;
select is(private.email_inviate_il(current_date), 1, 'quella di ieri sera non conta oggi');
select is(pg_temp.prenota(:r3, :'p3'), 'invia', 'si libera un posto: parte');
select is(pg_temp.prenota(:r1, :'p1'), 'domani', 'la prenotazione di ieri non vale oggi: tetto pieno');

-- Messaggio fermo da più di tre giorni con il tetto pieno: rinuncia.
update private.coda_notifiche set previsto_il = now() - interval '3 days 1 minute' where id = :r1;
select is(pg_temp.prenota(:r1, :'p1'), 'rinuncia', 'fermo da tre giorni: si rinuncia all''email');
update private.coda_notifiche set previsto_il = now() - interval '2 days' where id = :r1;
select is(pg_temp.prenota(:r1, :'p1'), 'domani', 'da due giorni: aspetta ancora');

-- Tetto a zero: niente parte.
update public.impostazioni_salone set email_al_giorno = 0;
update private.coda_notifiche set email_inviata_il = null;
select is(pg_temp.prenota(:r1, :'p1'), 'domani', 'tetto a zero: domani');

-- Un fuso lontano (UTC+14): il giorno e le 8 sono quelli del salone.
update public.impostazioni_salone set fuso_orario = 'Pacific/Kiritimati', email_al_giorno = 0;
select is((select (riprova_il at time zone 'Pacific/Kiritimati')
           from private.prenota_email(:r1, :'p1')),
  (((now() at time zone 'Pacific/Kiritimati')::date + 1) + time '08:00')::timestamp,
  'le 8 del giorno dopo nel fuso del salone');
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';

-- Lo stesso conteggio dell'anteprima della chiusura: con una email già prenotata su un tetto di
-- uno, l'email di Anna è per domani.
update public.impostazioni_salone set email_al_giorno = 1;
select is(pg_temp.prenota(:r2, :'p2'), 'invia', 'una email prenotata');
select tests.come(:'luigi');
select results_eq(format($$select (j ->> 'email_oggi')::int, (j ->> 'email_domani')::int
    from (select public.anteprima_chiusura(null, %L, %L) as j) x$$,
    (current_date + 5)::timestamp at time zone 'Europe/Rome', (current_date + 6)::timestamp at time zone 'Europe/Rome'),
  $$values (0, 1)$$, 'l''anteprima vede la prenotazione del postino');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Rimanda con l'ora

select is(private.rimanda(:r3, :'p3', '[]'::jsonb, true, ((current_date + 1) + time '08:00') at time zone 'Europe/Rome')::text,
  'in_attesa', 'rimandata a domani');
select results_eq(format($$select invia_dopo, tentativi::int, push_fatta, errore from private.coda_notifiche where id = %s$$, :r3),
  format($$values (%L::timestamptz, 0, true, 'email rimandata: tetto del giorno')$$,
    ((current_date + 1) + time '08:00') at time zone 'Europe/Rome'),
  'domani alle 8, senza un tentativo in più, push segnata');

update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = :'p3' where id = :r3;
select is(private.rimanda(:r3, :'p3', '[]'::jsonb, false, now() - interval '1 day')::text, 'in_attesa', 'ora passata');
select is((select invia_dopo from private.coda_notifiche where id = :r3), now() + interval '1 minute',
  'un'' ora passata diventa fra un minuto');

update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = :'p3' where id = :r3;
select is(pg_temp.errore(format($$select private.rimanda(%s, %L, '[]'::jsonb, false, now() + interval '3 days')$$, :r3, :'p3')),
  '22023', 'un''ora oltre due giorni è rifiutata');
select is(private.rimanda(:r3, gen_random_uuid(), '[]'::jsonb, false, null), null, 'presa di un altro: niente');

select is(private.rimanda(:r3, :'p3', '[]'::jsonb, false)::text, 'in_attesa', 'la versione a quattro argomenti funziona ancora');
select results_eq(format($$select invia_dopo, errore from private.coda_notifiche where id = %s$$, :r3),
  $$values (now() + interval '1 minute', 'email rimandata')$$, 'fra un minuto, come prima');

select * from finish();
rollback;
