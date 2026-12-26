-- Avvisi di inattività dentro il tetto delle email (migrazione 0044): contano nello stesso conteggio
-- delle notifiche, il postino ne prende solo finché la prima metà del tetto ha posto, un nuovo
-- tentativo lo stesso giorno non conta due volte, il giorno dopo ripartono, tetto a zero o dispari,
-- e la pulizia notturna non chiama "in ritardo" un'attesa dovuta al tetto. Le corse con
-- prenota_email sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
delete from private.email_di_righe_tolte;
select tests.svuota_salone();

select plan(14);

-- Un account fermo da 30 mesi, email confermata.
create function pg_temp.invecchia(utente uuid) returns void language plpgsql as $$
declare
  quando timestamptz := now() - interval '30 months';
begin
  update auth.users
  set created_at = quando, updated_at = quando, last_sign_in_at = quando, email_confirmed_at = quando
  where id = utente;
  set local session_replication_role = replica;
  update public.profili set aggiornato_il = quando, creato_il = quando where id = utente;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.oggi() returns integer language sql as $$
  select private.email_inviate_il((now() at time zone 'Europe/Rome')::date)
$$;

update public.impostazioni_salone set fuso_orario = 'Europe/Rome', email_al_giorno = 6;
select pg_temp.invecchia(tests.crea_utente(format('fermo%s@example.com', g))) from generate_series(1, 6) g;
select is((private.gestisci_account_inattivi(false) ->> 'avvisi_nuovi')::int, 6, 'sei avvisi da spedire');

-- ---------------------------------------------------------------------------------------------
-- Metà del tetto

create temp table presi as select * from private.prendi_avvisi_inattivita(10);
select is((select count(*)::int from presi), 3, 'tetto di 6: il postino prende 3 avvisi, la metà');
select is(pg_temp.oggi(), 3, 'e contano nelle email del giorno');
select is((select count(*)::int from private.prendi_avvisi_inattivita(10)), 0, 'metà piena: nessun altro avviso oggi');

-- Le notifiche contano insieme agli avvisi.
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
select tests.crea_utente('anna@example.com') as anna \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio', tstzrange(now() + interval '5 days', null)) returning id as app \gset
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, stato, chiuso_il, email_inviata_il)
select :'anna', 'confermata', 'push_o_email', :'app', periodo, 'inviata', now(), now() from public.appuntamenti where id = :'app';
select is(pg_temp.oggi(), 4, 'tre avvisi e una notifica: quattro email oggi');

-- ---------------------------------------------------------------------------------------------
-- Nuovo tentativo lo stesso giorno

-- Un avviso preso torna in attesa per un errore del server; gli altri tre non sono ancora pronti.
select private.segna_avviso_inattivita(p.utente_id, p.presa, 'temporaneo', 'timeout')
from (select * from presi limit 1) p;
update private.avvisi_inattivita set invia_dopo = now() + interval '1 hour' where stato = 'in_attesa' and email_inviata_il is null;
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where stato = 'in_attesa' and email_inviata_il is not null;
update public.impostazioni_salone set email_al_giorno = 10;
select is((select count(*)::int from private.prendi_avvisi_inattivita(10)), 1, 'con posto, riprende l''avviso da riprovare');
select is(pg_temp.oggi(), 4, 'senza contarlo una seconda volta');

-- ---------------------------------------------------------------------------------------------
-- Il giorno dopo

update private.avvisi_inattivita set email_inviata_il = email_inviata_il - interval '1 day' where email_inviata_il is not null;
update private.coda_notifiche set email_inviata_il = email_inviata_il - interval '1 day';
update private.avvisi_inattivita set invia_dopo = now() - interval '1 second' where stato = 'in_attesa';
update public.impostazioni_salone set email_al_giorno = 7;
select is((select count(*)::int from private.prendi_avvisi_inattivita(10)), 3, 'il giorno dopo ripartono; tetto dispari 7: tre');
select is(pg_temp.oggi(), 3, 'contati oggi, quelli di ieri no');

-- Tetto a zero: nessun avviso.
update private.avvisi_inattivita set stato = 'in_attesa', presa = null, preso_il = null, invia_dopo = now() - interval '1 second',
  email_inviata_il = null where stato = 'in_invio';
update public.impostazioni_salone set email_al_giorno = 0;
select is((select count(*)::int from private.prendi_avvisi_inattivita(10)), 0, 'tetto a zero: niente');

-- ---------------------------------------------------------------------------------------------
-- La pulizia notturna e gli avvisi in attesa del tetto

update private.avvisi_inattivita set creato_il = now() - interval '3 days';
select is((private.gestisci_account_inattivi(false) ->> 'avvisi_in_ritardo')::int, 6,
  'fermi da tre giorni e nessuno partito: è un guasto');
update public.impostazioni_salone set email_al_giorno = 2;
select private.segna_avviso_inattivita(p.utente_id, p.presa, 'inviato') from private.prendi_avvisi_inattivita(10) p;
select is((select count(*)::int from private.avvisi_inattivita where stato = 'inviato'), 1, 'uno partito oggi');
select is((private.gestisci_account_inattivi(false) ->> 'avvisi_in_ritardo')::int, 0,
  'gli altri aspettano il tetto, non un guasto');
update private.avvisi_inattivita set chiuso_il = now() - interval '2 days' where stato = 'inviato';
select is((private.gestisci_account_inattivi(false) ->> 'avvisi_in_ritardo')::int, 5,
  'nessun avviso partito nelle ultime 24 ore: di nuovo un guasto');

select * from finish();
rollback;
