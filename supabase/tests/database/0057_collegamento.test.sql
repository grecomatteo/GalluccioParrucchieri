-- Collegare un cliente senza app al suo account (migrazione 0057). Le corse (nuovo appuntamento
-- sulla scheda, due collegamenti insieme, account eliminato, pulizia notturna) sono in
-- npm run db:stress (scripts/stress-collegamento.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
update public.impostazioni_salone set carta_timbri = 4, fuso_orario = 'Europe/Rome';

select plan(41);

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
create function pg_temp.dai(persona uuid, quanti integer) returns jsonb language sql as $$
  select public.salone_muovi_timbri(persona, quanti, gen_random_uuid())
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galli"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as b1 \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as b2 \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800);
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');
select tests.collega_barbiere(:'b1', :'marco');
select pg_temp.scheda('Anna Vecchia') as s1 \gset

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come(:'anna');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'anna')), '42501', 'il cliente non si prende una scheda');
select tests.come(:'marco');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'anna')), '42501', 'il_barbiere_non_collega');
select tests.come_anonimo();
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'anna')), '42501', 'il visitatore nemmeno');
select tests.come(:'luigi');
select is(array[pg_temp.errore(format('select pg_temp.collega(null, %L)', :'anna')), pg_temp.errore(format('select pg_temp.collega(%L, null)', :'s1')),
  pg_temp.errore(format('select pg_temp.collega(gen_random_uuid(), %L)', :'anna')), pg_temp.errore(format('select pg_temp.collega(%L, gen_random_uuid())', :'s1')),
  pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'anna', :'s1')), pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'anna', :'anna')),
  pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'s1'))],
  array['parametri_non_validi', 'parametri_non_validi', 'non_trovato', 'non_trovato', 'non_trovato', 'non_trovato', 'non_trovato'],
  'dati mancanti, inesistenti, scambiati o uguali');

-- ---------------------------------------------------------------------------------------------
-- Una storia intera

select tests.come_amministratore();
insert into public.serie_appuntamenti (cliente_senza_app_id, servizio_id, barbiere_id, giorno_settimana, ora, ogni_settimane, dal, fino_al)
select :'s1', id, :'b2', 2, '10:00', 2, current_date, current_date + 90 from public.servizi returning id as serie \gset
select pg_temp.app(:'b1', null, now() - make_interval(days => 10 * g), :'s1', 'svolto') from generate_series(1, 3) g;
select pg_temp.app(:'b1', null, now() - interval '5 days', :'s1', 'mancato') as mancato \gset
select pg_temp.app(:'b1', null, now() - interval '4 days', :'s1', 'annullato') as annullato \gset
select pg_temp.app(:'b2', null, now() + interval '5 days', :'s1') as futuro \gset
update public.appuntamenti set serie_id = :'serie' where id = :'futuro';
select pg_temp.app(:'b1', null, now() + interval '20 minutes', :'s1') as tra_poco \gset
select pg_temp.app(:'b1', :'anna', now() - make_interval(days => 100 + g), null, 'svolto') from generate_series(1, 2) g;
select private.finisci_operazione_salone();
delete from private.coda_notifiche;
select is(array[pg_temp.conto(:'s1'), pg_temp.conto(:'anna')], array['3 p0 u0 t0', '2 p0 u0 t0'], 'prima: tre timbri sulla scheda, due sull''account');

select tests.come(:'luigi');
select is(pg_temp.collega(:'s1', :'anna'), '{"appuntamenti": 7, "staccati": 0, "timbri": 0, "premi": 1, "persi": 1}'::jsonb,
  'somma_che_riempie_la_carta: tre più due fanno uno sconto, il timbro che avanza si perde');
select tests.come_amministratore();
select is(pg_temp.conto(:'anna'), '0 p1 u0 t0', 'il totale è la somma dei movimenti, nessun timbro contato due volte');
select is((select count(*)::int from public.appuntamenti where cliente_id = :'anna'), 9, 'tutti gli appuntamenti, anche annullati e mancati');
select is((select array_agg(stato::text order by stato::text) from public.appuntamenti where id in (:'mancato', :'annullato', :'futuro')),
  array['annullato', 'mancato', 'prenotato'], 'gli stati non cambiano');
select is((select cliente_id = :'anna' and cliente_senza_app_id is null from public.serie_appuntamenti where id = :'serie'), true, 'anche l''appuntamento fisso');
select is((select count(*)::int from public.clienti_senza_app where id = :'s1') + (select count(*)::int from public.carte where cliente_senza_app_id = :'s1'), 0,
  'la scheda e la sua carta non ci sono più');
-- L'unico messaggio è vero: i timbri delle due carte insieme la riempiono (0065).
select is((select array_agg(tipo::text) from private.coda_notifiche where tipo::text not like 'promemoria%'), array['premio_pronto'], 'nessuna_conferma_falsa');
select is((select array_agg(tipo::text order by tipo::text) from private.coda_notifiche where destinatario_id = :'anna' and appuntamento_id = :'futuro'),
  array['promemoria_giorno_prima', 'promemoria_ora_prima'], 'i_promemoria_futuri_ci_sono');
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'tra_poco'), 0, 'quelli già passati no');
select is((select count(*)::int from private.storico_appuntamenti where azione = 'collegato' and utente_id = :'luigi' and autore = 'staff'), 7,
  'il registro dice chi ha collegato, su ogni appuntamento');
select tests.come(:'luigi');
select is(public.appuntamento_salone(:'futuro') #>> '{storico,-1,azione}', 'collegato', 'e si vede nel dettaglio');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'anna')), 'non_trovato', 'la seconda volta la scheda non c''è più');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s1', :'bruno')), 'non_trovato', 'nemmeno per un altro account');
select is(pg_temp.errore(format($$select public.salone_nuovo_appuntamento(null, %L, null, (select id from public.servizi limit 1), %L, now() + interval '9 days')$$, :'s1', :'b1')),
  'non_trovato', 'e non prende più appuntamenti');
select is(pg_temp.errore(format($$select public.crea_serie(null, %L, (select id from public.servizi limit 1), %L, now() + interval '9 days', 1, current_date + 60)$$, :'s1', :'b1')),
  'non_trovato', 'né appuntamenti fissi');
select tests.come(:'anna');
select is(public.mia_carta() ->> 'timbri', '0', 'la cliente vede la sua carta nuova');

-- Una correzione su un appuntamento passato di mano toglie il timbro dalla carta giusta.
select tests.come_amministratore();
update public.appuntamenti set stato = 'mancato' where id = (select id from public.appuntamenti where cliente_id = :'anna' and stato = 'svolto' order by periodo desc limit 1);
select is(pg_temp.conto(:'anna'), '0 p1 u0 t0', 'la correzione dopo funziona');

-- ---------------------------------------------------------------------------------------------
-- Premi pronti e usati su tutte e due

select pg_temp.scheda('Bruno Vecchio') as s2 \gset
select tests.come(:'luigi');
select pg_temp.dai(:'s2', 9), pg_temp.dai(:'bruno', 7);
select tests.come_amministratore();
select r.id as usato from public.premi r join public.carte c on c.id = r.carta_id where c.cliente_senza_app_id = :'s2' limit 1 \gset
update public.premi set sconto_percento = 35 where id = :'usato';
select tests.come(:'luigi');
select public.salone_usa_premio(:'usato');
select is(pg_temp.collega(:'s2', :'bruno'), '{"appuntamenti": 0, "staccati": 0, "timbri": 0, "premi": 1, "persi": 0}'::jsonb,
  'una scheda senza appuntamenti; quello usato passa e il pronto resta uno');
select tests.come_amministratore();
select is(pg_temp.conto(:'bruno'), '0 p1 u1 t0', 'anche quello usato resta nella storia');
select tests.come(:'luigi');
select lives_ok(format('select public.salone_rimetti_premio(%L)', :'usato'), 'e si può rimettere');
select is((select x ->> 'sconto_percento' from jsonb_array_elements(public.storico_cliente(:'bruno') -> 'righe') x
  where x ->> 'premio_id' = :'usato' and x ->> 'tipo' = 'premio_pronto'), '35', 'con lo sconto promesso allora');
select is(pg_temp.conto(:'bruno'), '0 p2 u0 t0', 'con un altro già pronto restano due');

-- carta_piena_e_scheda_con_timbri: si perdono, e chi collega lo sa. Due carte piene: due premi.
select tests.come_amministratore();
select pg_temp.scheda('Carla Vecchia') as s4 \gset
select pg_temp.scheda('Dario Vecchio') as s5 \gset
select tests.come(:'luigi');
select pg_temp.dai(:'s4', 3), pg_temp.dai(:'s5', 4);
select is(pg_temp.collega(:'s4', :'bruno'), '{"appuntamenti": 0, "staccati": 0, "timbri": 0, "premi": 2, "persi": 3}'::jsonb,
  'carta_piena_e_scheda_con_timbri: i tre timbri si perdono');
select is(pg_temp.collega(:'s5', :'bruno'), '{"appuntamenti": 0, "staccati": 0, "timbri": 0, "premi": 3, "persi": 0}'::jsonb,
  'due_carte_piene: i premi già guadagnati restano tutti');
select tests.come_amministratore();
select is(pg_temp.conto(:'bruno'), '0 p3 u0 t0', 'e il totale torna');

-- ---------------------------------------------------------------------------------------------
-- Sovrapposti

select tests.come_amministratore();
select pg_temp.scheda('Anna Doppia') as s3 \gset
select pg_temp.app(:'b1', :'anna', now() - interval '50 days', null, 'svolto') as p1 \gset
select pg_temp.app(:'b2', null, now() - interval '50 days' + interval '10 minutes', :'s3', 'svolto') as p2 \gset
select pg_temp.app(:'b2', null, now() - interval '50 days' + interval '1 hour', :'s3', 'svolto') as p3 \gset
select pg_temp.app(:'b1', :'anna', now() + interval '8 days') as f1 \gset
select pg_temp.app(:'b2', null, now() + interval '8 days' + interval '29 minutes', :'s3') as f2 \gset
select pg_temp.conto(:'anna') as prima \gset
select tests.come(:'luigi');
select is(pg_temp.errore(format('select pg_temp.collega(%L, %L)', :'s3', :'anna')), 'appuntamenti_sovrapposti', 'sovrapposti_futuri_si_ferma_tutto');
select is(pg_temp.dettaglio(:'s3', :'anna'), jsonb_build_array(jsonb_build_object('scheda', :'f2'::uuid, 'cliente', :'f1'::uuid,
  'inizio', now() + interval '8 days' + interval '29 minutes')), 'e dice quali');
select is(array[pg_temp.conto(:'s3'), pg_temp.conto(:'anna')], array['2 p0 u0 t0', :'prima'], 'niente a metà');
select tests.come_amministratore();
update public.appuntamenti set periodo = tstzrange(lower(periodo) + interval '1 minute', upper(periodo) + interval '1 minute', '[)') where id = :'f2';
select tests.come(:'luigi');
-- Usato lo sconto, la carta di Anna è vuota: i timbri della scheda contano.
select public.salone_usa_premio((public.scheda_cliente(:'anna') #>> '{carta,premi_pronti,0,id}')::uuid) \g /dev/null
select is(pg_temp.collega(:'s3', :'anna') - 'timbri' - 'premi' - 'persi', '{"appuntamenti": 2, "staccati": 1}'::jsonb,
  'uno attaccato all''altro va bene; sovrapposti_passati_restano_senza_cliente');
select tests.come_amministratore();
select is((select num_nonnulls(cliente_id, cliente_senza_app_id) from public.appuntamenti where id = :'p2'), 0, 'il doppione resta senza cliente');
select is(pg_temp.conto(:'anna'), '2 p0 u1 t0', 'ma il suo timbro passa');
select is((select cliente_id = :'anna' from public.appuntamenti where id = :'p1'), true, 'quello dell''account resta suo');

-- Un annullato alla stessa ora non è un doppione.
select pg_temp.scheda('Anna Tris') as s4 \gset
select pg_temp.app(:'b2', null, now() + interval '8 days', :'s4', 'annullato') as f3 \gset
select tests.come(:'luigi');
select is(pg_temp.collega(:'s4', :'anna') -> 'appuntamenti', '1', 'gli annullati passano senza fermare niente');

-- ---------------------------------------------------------------------------------------------
-- Account dello staff, e il proprietario stesso

select tests.come_amministratore();
select pg_temp.scheda('Marco') as s5 \gset
select pg_temp.app(:'b2', null, now() + interval '11 days', :'s5') as f5 \gset
select pg_temp.scheda('Luigi') as s6 \gset
select pg_temp.app(:'b2', null, now() + interval '12 days', :'s6') as f6 \gset
delete from private.coda_notifiche;
select tests.come(:'luigi');
select is(array[pg_temp.collega(:'s5', :'marco') ->> 'appuntamenti', pg_temp.collega(:'s6', :'luigi') ->> 'appuntamenti'], array['1', '1'],
  'anche chi lavora in salone è cliente, proprietario compreso');
select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche where tipo::text not like 'promemoria%'), 0, 'e nessuno riceve avvisi di prenotazioni nuove');

-- Fuori dal collegamento il cambio di cliente avvisa come prima.
select pg_temp.app(:'b2', null, now() + interval '13 days', pg_temp.scheda('Altra')) as f7 \gset
update public.appuntamenti set cliente_senza_app_id = null, cliente_id = :'bruno' where id = :'f7';
select is((select count(*)::int from private.coda_notifiche where appuntamento_id = :'f7' and tipo = 'confermata'), 1, 'un cambio di cliente da SQL manda ancora la conferma');

select * from finish();
rollback;
