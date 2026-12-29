-- Correzioni della revisione critica R2 della fedeltà (migrazione 0068).
begin;
set local timezone = 'UTC';
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.coda_notifiche;
delete from public.ruoli_utente;

select plan(8);

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset

-- ---------------------------------------------------------------------------------------------
-- Un messaggio già arrivato su un canale non diventa "annullato"

create function pg_temp.giornata(push boolean, posta boolean, previsto timestamptz default now()) returns void language sql as $$
  delete from private.coda_notifiche;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, previsto_il, push_fatta, email_fatta)
  select r.utente_id, 'fine_giornata', 'push_e_email', current_date, previsto, push, posta
  from public.ruoli_utente r where r.ruolo = 'proprietario'
$$;
create function pg_temp.dopo_la_presa() returns text language plpgsql as $$
begin
  perform private.prendi_lotto(10);
  return (select concat_ws(' · ', c.stato, c.errore, (c.chiuso_il is not null)::text) from private.coda_notifiche c);
end;
$$;

-- Nessun appuntamento da confermare: la giornata risulta già confermata.
select pg_temp.giornata(false, false);
select is(pg_temp.dopo_la_presa(), 'annullata · giornata già confermata · true', 'confermata prima dell''invio: annullata');
select pg_temp.giornata(true, false);
select is(pg_temp.dopo_la_presa(), 'inviata · giornata già confermata · true', 'notifica arrivata, email superata: resta inviata');
select pg_temp.giornata(false, true);
select is(pg_temp.dopo_la_presa(), 'inviata · giornata già confermata · true', 'lo stesso con l''email arrivata');
select pg_temp.giornata(true, false, now() - interval '4 hours');
select is(pg_temp.dopo_la_presa(), 'inviata · promemoria in ritardo · true', 'e quando l''email è rimasta indietro oltre le tre ore');

-- ---------------------------------------------------------------------------------------------
-- La pulizia notturna sta in fila con chi cambia il numero di timbri

create function pg_temp.serratura() returns text language sql as $$
  select string_agg(l.mode, ',') from pg_locks l
  where l.locktype = 'advisory' and l.pid = pg_backend_pid()
    and (l.classid::bigint << 32 | l.objid::bigint) = hashtextextended('carta_timbri', 0)
$$;
insert into public.clienti_senza_app (nome, creato_il) values ('Franco', now() - interval '25 months') returning id as franco \gset
update public.carte set creata_il = now() - interval '25 months' where cliente_senza_app_id = :'franco';
select is(pg_temp.serratura(), null, 'prima della pulizia nessuna serratura');
select is(private.pulisci_clienti_senza_app(), 1, 'la scheda ferma da 25 mesi sparisce');
select is(pg_temp.serratura(), 'ShareLock', 'con la serratura del numero di timbri condivisa, come chi muove una carta');

-- ---------------------------------------------------------------------------------------------
-- Eliminare un account scrive ogni appuntamento una volta sola

insert into public.appuntamenti (barbiere_id, cliente_id, servizio_id, periodo, stato)
select :'marco', :'anna', :'taglio', tstzrange(now() - g * interval '1 day', now() - g * interval '1 day' + interval '30 minutes', '[)'), 'svolto'
from generate_series(1, 5) g;
select pg_stat_get_xact_tuples_updated('public.appuntamenti'::regclass) as prima \gset
select private.cancella_account(:'anna');
select is(pg_stat_get_xact_tuples_updated('public.appuntamenti'::regclass) - :prima, 5::bigint,
  'cinque appuntamenti passati senza spostamenti: cinque scritture, non dieci');

select * from finish();
rollback;
