-- Collegare una scheda mentre un suo appuntamento, iniziato e senza presenza, è insieme a uno
-- dell'account (migrazione 0069). Prima il doppione restava senza cliente e la conferma di fine
-- giornata non dava il timbro. Le corse sono in npm run db:stress (scripts/stress-collegamento.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
update public.impostazioni_salone set carta_timbri = 4, fuso_orario = 'Europe/Rome';

select plan(20);

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint;
  return case when codice = 'P0001' then suggerimento else codice end;
end;
$$;
create function pg_temp.app(barbiere uuid, cliente uuid, inizio timestamptz, scheda uuid default null, stato text default 'prenotato')
returns uuid
language sql
security definer
as $$
  insert into public.appuntamenti (barbiere_id, cliente_id, cliente_senza_app_id, servizio_id, periodo, stato)
  select barbiere, cliente, scheda, s.id, tstzrange(inizio, inizio + interval '30 minutes', '[)'), stato::public.stato_appuntamento
  from public.servizi s limit 1
  returning id
$$;
create function pg_temp.scheda(nome text) returns uuid language sql security definer as $$
  insert into public.clienti_senza_app (nome, telefono) values (nome, '+393331112223') returning id
$$;
-- Timbri e premi per stato, e se il totale è ancora la somma dei movimenti.
create function pg_temp.conto(persona uuid) returns text language sql stable security definer as $$
  select c.timbri || (select format(' p%s u%s t%s', count(*) filter (where stato = 'pronto'),
      count(*) filter (where stato = 'usato'), count(*) filter (where stato = 'tolto'))
    from public.premi where carta_id = c.id)
    || case when c.timbri = coalesce((select sum(m.quantita) from private.movimenti_carta m where m.carta_id = c.id), 0)
            then '' else ' SOMMA SBAGLIATA' end
  from public.carte c where c.cliente_id = persona or c.cliente_senza_app_id = persona
$$;
create function pg_temp.collega(scheda uuid, cliente uuid) returns jsonb language sql as $$
  select public.salone_collega_cliente(scheda, cliente)
$$;
create function pg_temp.dettaglio(scheda uuid, cliente uuid) returns jsonb language plpgsql as $$
declare
  d text;
begin
  perform public.salone_collega_cliente(scheda, cliente);
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d::jsonb;
end;
$$;

-- Lo stato di un appuntamento della scheda finita: a chi è intestato, e i timbri dell'account.
create function pg_temp.esito(appuntamento uuid, persona uuid) returns text language sql stable security definer as $$
  select format('%s %s, carta %s', a.stato, case when a.cliente_id = persona then 'suo' when a.cliente_senza_app_id is not null then 'della scheda' else 'di nessuno' end,
    pg_temp.conto(persona))
  from public.appuntamenti a where a.id = appuntamento
$$;
create function pg_temp.versione(appuntamento uuid) returns timestamptz language sql stable security definer as $$
  select aggiornato_il from public.appuntamenti where id = appuntamento
$$;
-- Dice se è venuto, come fa l'app: con la versione che ha letto.
create function pg_temp.presenza(appuntamento uuid, venuto boolean) returns text language sql as $$
  select public.salone_correggi_presenza(appuntamento, venuto,
    pg_temp.versione(appuntamento)) ->> 'timbro'
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galli"}') as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as b1 \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as b2 \gset
insert into public.barbieri (nome, ordine) values ('Aldo', 3) returning id as b3 \gset
insert into public.barbieri (nome, ordine) values ('Ugo', 4) returning id as b4 \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800);
select tests.assegna_ruolo(:'luigi', 'proprietario');

-- ---------------------------------------------------------------------------------------------
-- In poltrona adesso: nessun timbro si perde

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select pg_temp.scheda('Anna in poltrona') as s1 \gset
select pg_temp.app(:'b1', null, now() - interval '10 minutes', :'s1') as x1 \gset
select pg_temp.app(:'b2', :'anna', now() + interval '15 minutes') as y1 \gset
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'anna')), 'presenza_da_confermare', 'iniziato e senza presenza: prima si dice se è venuta');
select is(pg_temp.dettaglio(:'s1', :'anna'), jsonb_build_array(jsonb_build_object('scheda', :'x1'::uuid, 'cliente', :'y1'::uuid,
  'inizio', now() - interval '10 minutes')), 'e dice quale');
select tests.come_amministratore();
select is(pg_temp.esito(:'x1', :'anna'), 'prenotato della scheda, carta 0 p0 u0 t0', 'niente a metà');
select tests.come(:'luigi');
select is(pg_temp.presenza(:'x1', true), 'dato', 'si segna subito, senza aspettare la fine');
select is(pg_temp.collega(:'s1', :'anna'), '{"appuntamenti": 0, "staccati": 1, "timbri": 1, "premi": 0, "persi": 0}'::jsonb, 'poi si collega, con il timbro');
select tests.come_amministratore();
select is(pg_temp.esito(:'x1', :'anna'), 'svolto di nessuno, carta 1 p0 u0 t0', 'il doppione resta senza cliente, il timbro è sull''account');

-- ---------------------------------------------------------------------------------------------
-- Finito, ma la giornata non è confermata: aspettare la fine non basta

select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select pg_temp.scheda('Bruno di ieri') as s2 \gset
select pg_temp.app(:'b1', null, now() - interval '1 day', :'s2') as x2 \gset
select pg_temp.app(:'b2', :'bruno', now() - interval '1 day' + interval '29 minutes') as y2 \gset
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s2', :'bruno')), 'presenza_da_confermare', 'anche finito da un giorno');
select is(public.conferma_giornata((now() at time zone 'Europe/Rome' - interval '1 day')::date, array[:'x2']::uuid[], array[:'y2']::uuid[]) ->> 'timbri', '1',
  'la conferma della giornata basta');
select is(pg_temp.collega(:'s2', :'bruno') - 'premi' - 'persi', '{"appuntamenti": 0, "staccati": 1, "timbri": 1}'::jsonb, 'e il timbro passa');

-- Oltre i giorni della conferma non resta bloccato: il proprietario può sempre dirlo. Non venuto, niente timbro.
select tests.come_amministratore();
select tests.crea_utente('carla@example.com', '{"nome": "Carla"}') as carla \gset
select pg_temp.scheda('Carla di mesi fa') as s3 \gset
select pg_temp.app(:'b1', null, now() - interval '200 days', :'s3') as x3 \gset
select pg_temp.app(:'b2', :'carla', now() - interval '200 days', null, 'svolto') as y3 \gset
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s3', :'carla')), 'presenza_da_confermare', 'anche di mesi fa');
select is(array[pg_temp.presenza(:'x3', false), pg_temp.collega(:'s3', :'carla') ->> 'timbri'], array['nessuno', '1'], 'non venuta: si collega e resta il suo timbro');

-- ---------------------------------------------------------------------------------------------
-- Confini esatti. now() è fermo per tutta la prova.

select tests.come_amministratore();
select tests.crea_utente('dario@example.com', '{"nome": "Dario"}') as dario \gset
select pg_temp.scheda('Dario') as s4 \gset
select pg_temp.app(:'b3', null, now() + interval '1 microsecond', :'s4') as x4 \gset
select pg_temp.app(:'b4', :'dario', now() + interval '10 minutes') as y4 \gset
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s4', :'dario')), 'appuntamenti_sovrapposti', 'un microsecondo prima dell''inizio si sposta ancora');
select tests.come_amministratore();
update public.appuntamenti set periodo = tstzrange(now(), now() + interval '30 minutes', '[)') where id = :'x4';
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s4', :'dario')), 'presenza_da_confermare', 'all''inizio esatto si segna la presenza');
select is(pg_temp.presenza(:'x4', true), 'dato', 'e in quell''istante si può già');
select tests.come_amministratore();
update public.appuntamenti set stato = 'prenotato' where id = :'x4';
update public.appuntamenti set periodo = tstzrange(now() - interval '30 minutes', now(), '[)') where id = :'x4';
update public.appuntamenti set periodo = tstzrange(now() - interval '1 microsecond', now() + interval '30 minutes', '[)') where id = :'y4';
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s4', :'dario')), 'presenza_da_confermare', 'alla fine esatta, con un microsecondo in comune');
select tests.come_amministratore();
update public.appuntamenti set periodo = tstzrange(now(), now() + interval '30 minutes', '[)') where id = :'y4';
select tests.come(:'luigi');
select is(pg_temp.collega(:'s4', :'dario') - 'premi' - 'persi', '{"appuntamenti": 1, "staccati": 0, "timbri": 0}'::jsonb,
  'attaccati non sono insieme: passa da confermare, e il timbro arriverà');
select tests.come(:'luigi');
select is(pg_temp.presenza(:'x4', true), 'dato', 'e infatti arriva');

-- ---------------------------------------------------------------------------------------------
-- Uno futuro e uno iniziato: prima si sposta, poi si segna. Annullato, non è un doppione.

select tests.come_amministratore();
select tests.crea_utente('elena@example.com', '{"nome": "Elena"}') as elena \gset
select pg_temp.scheda('Elena') as s5 \gset
select pg_temp.app(:'b1', null, now() - interval '3 hours', :'s5') as x5 \gset
select pg_temp.app(:'b2', :'elena', now() - interval '3 hours') \g /dev/null
select pg_temp.app(:'b1', null, now() + interval '9 days', :'s5') as x6 \gset
select pg_temp.app(:'b2', :'elena', now() + interval '9 days') \g /dev/null
select tests.come(:'luigi');
select pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s5', :'elena')) as primo \gset
select tests.come_amministratore();
update public.appuntamenti set stato = 'annullato' where id = :'x6';
select tests.come(:'luigi');
select pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s5', :'elena')) as secondo \gset
select tests.come_amministratore();
update public.appuntamenti set stato = 'annullato' where id = :'x5';
select tests.come(:'luigi');
select is(array[:'primo', :'secondo', pg_temp.collega(:'s5', :'elena') ->> 'staccati'], array['appuntamenti_sovrapposti', 'presenza_da_confermare', '0'],
  'un passo alla volta, e annullati passano tutti e due');

-- ---------------------------------------------------------------------------------------------
-- Cambio d'ora del 25 ottobre 2026: le 02:30 ci sono due volte, a un'ora di distanza.

select tests.come_amministratore();
select tests.crea_utente('fabio@example.com', '{"nome": "Fabio"}') as fabio \gset
select pg_temp.scheda('Fabio') as s6 \gset
select pg_temp.app(:'b1', null, '2026-10-25 02:30+02', :'s6') as x7 \gset
select pg_temp.app(:'b2', :'fabio', '2026-10-25 02:30+01', null, 'svolto') \g /dev/null
select tests.come(:'luigi');
select is(pg_temp.collega(:'s6', :'fabio') - 'timbri' - 'premi' - 'persi', '{"appuntamenti": 1, "staccati": 0}'::jsonb, 'stessa ora scritta, istanti diversi: non sono insieme');
select tests.come_amministratore();
select pg_temp.scheda('Fabio bis') as s7 \gset
select pg_temp.app(:'b1', null, '2026-10-25 02:45+01', :'s7') as x8 \gset
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s7', :'fabio')), 'presenza_da_confermare', 'nella seconda ora ripetuta invece sì');

select * from finish();
rollback;
