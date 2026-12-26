-- Correzioni della revisione critica R1 (migrazione 0038).
-- 1. "Tieni" scrive fuori_orario_ok solo su un appuntamento davvero fuori orario: tenuto dentro
--    l'orario, un cambio d'orario dopo lo deve ancora contare tra i lasciati fuori e mostrare.
-- 2. appuntamento_salone: il telefono del cliente al barbiere solo per gli appuntamenti futuri o
--    finiti da al più 30 giorni; il proprietario lo vede sempre.
-- 3. Elenchi oltre 1000 righe (R6): ogni funzione dell'API che restituisce righe ha un limite noto.
--    Una funzione nuova fa fallire il test finché non si aggiunge qui, con il suo limite scritto
--    nella guida del backend ("Elenchi lunghi").
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(16);

create function pg_temp.errore(comando text)
returns jsonb
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
  dettaglio text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint,
                          dettaglio = pg_exception_detail;
  return jsonb_build_object('codice', codice, 'hint', suggerimento, 'dettaglio', dettaglio);
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated;

-- Le fasce di tutti i giorni dalle "da" alle "a", per salva_orario.
create function pg_temp.settimana(da text, a text)
returns jsonb
language sql
as $$
  select jsonb_agg(jsonb_build_object('giorno', g, 'inizio', da, 'fine', a)) from generate_series(1, 7) g
$$;
grant execute on function pg_temp.settimana(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset
update public.profili set telefono = '+39 333 1234567' where id = :'anna';

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select :'marco', g, '08:00', '20:00' from generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.crea_senza_app('Franco', 'Verdi', '+393471112222') as franco \gset

select ((current_date + 3) + time '10:00') at time zone 'Europe/Rome' as dieci,
       ((current_date + 3) + time '16:00') at time zone 'Europe/Rome' as sedici \gset

-- ---------------------------------------------------------------------------------------------
-- 1. "Tieni" dentro l'orario non scrive niente

select tests.come(:'marco_utente');
select public.salone_nuovo_appuntamento(:'anna', null, null, :'taglio', :'marco', :'dieci', false) as dentro \gset
select public.salone_nuovo_appuntamento(null, :'franco', null, :'taglio', :'marco', :'sedici', false) as pomeriggio \gset

select lives_ok(format('select public.tieni_fuori_orario(%L)', :'dentro'),
  'Tieni su un appuntamento dentro l''orario non dà errore');
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'dentro'), false,
  '... ma non lo segna come tenuto');

-- Marco ora lavora solo dalle 14 alle 20: l'appuntamento delle 10 resta fuori e il salvataggio lo
-- dice (prima della correzione lo saltava, perché "tenuto").
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salva_orario(%L, null, %L::jsonb, false)',
            :'marco', pg_temp.settimana('14:00', '20:00'))) ->> 'hint', 'lascia_fuori',
  'Il cambio d''orario conta l''appuntamento tenuto quando era dentro');
select is(public.salva_orario(:'marco', null, pg_temp.settimana('14:00', '20:00'), true), 1,
  'Con la conferma: 1 lasciato fuori');
select is((select array_agg(appuntamento_id) from public.appuntamenti_fuori_orario(30)),
  array[:'dentro'::uuid], 'Ed è nell''elenco dei fuori orario');

-- Adesso è fuori davvero: "Tieni" lo segna e lo toglie dall'elenco.
select tests.come(:'marco_utente');
select lives_ok(format('select public.tieni_fuori_orario(%L)', :'dentro'), 'Tieni su un fuori orario');
select is((select count(*)::integer from public.appuntamenti_fuori_orario(30)), 0,
  'Tenuto: sparisce dall''elenco');
select tests.come_amministratore();
select is((select fuori_orario_ok from public.appuntamenti where id = :'dentro'), true,
  '... e resta segnato');

-- ---------------------------------------------------------------------------------------------
-- 2. Il telefono nel dettaglio

-- Due appuntamenti passati, inseriti dal server (nessun controllo): finiti 29 e 31 giorni fa.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'anna', :'marco', :'taglio',
        tstzrange(now() - interval '29 days' - interval '30 minutes', now() - interval '29 days'), 'svolto')
returning id as recente \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
values (:'franco', :'marco', :'taglio',
        tstzrange(now() - interval '31 days' - interval '30 minutes', now() - interval '31 days'), 'svolto')
returning id as vecchio \gset

select tests.come(:'marco_utente');
select is(public.appuntamento_salone(:'dentro') #>> '{cliente,telefono}', '+39 333 1234567',
  'Il barbiere vede il telefono di un appuntamento futuro');
select is(public.appuntamento_salone(:'recente') #>> '{cliente,telefono}', '+39 333 1234567',
  '... e di uno finito da 29 giorni');
select is(public.appuntamento_salone(:'vecchio') #>> '{cliente,telefono}', null,
  '... ma non di uno finito da 31 giorni');
select is(public.appuntamento_salone(:'vecchio') #>> '{cliente,nome}', 'Franco',
  '... di cui vede ancora nome e conteggi');
select is(public.appuntamento_salone(:'pomeriggio') #>> '{cliente,telefono}', '+393471112222',
  'Anche per chi non ha l''app, se futuro');

select tests.come(:'luigi');
select is(public.appuntamento_salone(:'vecchio') #>> '{cliente,telefono}', '+393471112222',
  'Il proprietario vede sempre il telefono');

-- ---------------------------------------------------------------------------------------------
-- 3. Funzioni che restituiscono righe (R6)

-- PostgREST restituisce al più 1000 righe senza errore (max_rows). Ogni funzione qui sotto ha un
-- limite più basso o si legge a pagine; il limite è scritto nella guida del backend.
select tests.come_amministratore();
select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proretset
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute'))),
  array['appuntamenti_fuori_orario', 'cerca_clienti', 'miei_appuntamenti',
        'mio_ruolo', 'orari_liberi', 'orari_liberi_salone', 'orari_salone', 'primi_posti_liberi',
        'staff'],
  'Le funzioni a righe dell''API sono quelle con un limite noto (guida, "Elenchi lunghi")');

-- Lo stesso per le tabelle e le viste che l'API legge direttamente: i loro elenchi restano piccoli
-- (catalogo del salone, righe proprie dell'account).
select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
     and (has_any_column_privilege('anon', c.oid, 'select')
          or has_any_column_privilege('authenticated', c.oid, 'select'))),
  array['appuntamenti', 'barbieri', 'barbieri_servizi', 'categorie', 'chiusure', 'dispositivi_notifiche',
        'impostazioni_salone', 'lavori', 'orari_settimanali', 'periodi_orario', 'prodotti', 'profili', 'ruoli_utente',
        'servizi'],
  'Le tabelle lette dall''API sono quelle con un limite noto (guida, "Elenchi lunghi")');

select * from finish();
rollback;
