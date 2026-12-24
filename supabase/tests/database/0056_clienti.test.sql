-- Elenco e scheda dei clienti (migrazione 0056): pagine per chiave, ricerca, filtri, chi vede il
-- telefono, la storia di una persona. I tempi con migliaia di clienti sono in npm run db:stress
-- (scripts/stress-fedelta.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
delete from public.clienti_senza_app;
update public.impostazioni_salone set carta_timbri = 4, giorni_conferma = 7, fuso_orario = 'Europe/Rome';

select plan(59);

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
-- Le pagine una dopo l'altra, fino in fondo: "nome cognome" in ordine.
create function pg_temp.pagine(testo text, filtro text, quanti integer) returns text[] language plpgsql as $$
declare
  p jsonb;
  dopo jsonb;
  tutti text[] := '{}';
begin
  for giro in 1..100 loop
    p := public.elenco_clienti(testo, filtro, dopo, quanti);
    tutti := tutti || array(select lower(btrim(concat_ws(' ', x ->> 'nome', x ->> 'cognome')))
                            from jsonb_array_elements(p -> 'clienti') with ordinality y (x, n) order by n);
    dopo := nullif(p -> 'dopo', 'null');
    if dopo is null then return tutti; end if;
  end loop;
  raise exception 'pagine senza fine';
end;
$$;
create function pg_temp.cliente(testo text) returns jsonb language sql as $$
  select public.elenco_clienti(testo, 'tutti', null) #> '{clienti,0}'
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galli"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Neri"}') as marco \gset
select tests.crea_utente('anna1@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna1 \gset
select tests.crea_utente('anna2@example.com', '{"nome": "ANNA", "cognome": "rossi"}') as anna2 \gset
select tests.crea_utente('elodie@example.com', '{"nome": "Élodie", "cognome": "D''Angelo"}') as elodie \gset
select tests.crea_utente('vuoto@example.com', '{}') as vuoto \gset
insert into public.clienti_senza_app (nome, cognome, telefono) values ('Anna', 'Rossi', '+393331112223') returning id as anna3 \gset
insert into public.clienti_senza_app (nome) values ('Bruno') returning id as bruno \gset
insert into public.clienti_senza_app (nome, telefono) values ('100% Zeno_', '+393339998887') returning id as zeno \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco_b \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800);
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');
select tests.collega_barbiere(:'marco_b', :'marco');
update public.profili set telefono = '+393331112223' where id = :'anna1';
update public.profili set telefono = '333 444 5556' where id = :'elodie';

-- ---------------------------------------------------------------------------------------------
-- Permessi e parametri

select tests.come(:'anna1');
select is(pg_temp.errore('select public.elenco_clienti('''', ''tutti'', null)'), '42501', 'il cliente non vede l''elenco');
select is(pg_temp.errore('select public.scheda_cliente(auth.uid())'), '42501', 'né una scheda, neanche la sua');
select is(pg_temp.errore('select public.storico_cliente(auth.uid())'), '42501', 'né lo storico');
select tests.come_anonimo();
select is(pg_temp.errore('select public.elenco_clienti('''', ''tutti'', null)'), '42501', 'il visitatore nemmeno');

select tests.come(:'marco');
select is((select array_agg(pg_temp.errore(format('select public.elenco_clienti(%s)', x))) from unnest(array[
  $$'', null, null$$, $$'', 'altro', null$$, $$'', 'tutti', null, 0$$, $$'', 'tutti', null, 101$$, $$'', 'tutti', null, null$$,
  $$'a', 'tutti', null$$, $$repeat('a', 61), 'tutti', null$$,
  $$'', 'tutti', '[]'$$, $$'', 'tutti', '"x"'$$, $$'', 'tutti', '{}'$$, $$'', 'tutti', '{"nome": "a"}'$$,
  $$'', 'tutti', '{"nome": "a", "id": "x"}'$$, $$'', 'tutti', '{"nome": "a", "id": null}'$$,
  $$'', 'tutti', jsonb_build_object('nome', repeat('a', 201), 'id', gen_random_uuid())$$]) x),
  array_fill('parametri_non_validi'::text, array[14]), 'richieste sbagliate: sempre lo stesso rifiuto');
select is(array[pg_temp.errore('select public.scheda_cliente(gen_random_uuid())'), pg_temp.errore('select public.scheda_cliente(null)'),
  pg_temp.errore('select public.storico_cliente(gen_random_uuid())'), pg_temp.errore('select public.storico_cliente(null)')],
  array_fill('non_trovato'::text, array[4]), 'una persona che non c''è');

-- ---------------------------------------------------------------------------------------------
-- Ordine e pagine

select is(pg_temp.pagine('', 'tutti', 100), array['100% zeno_', 'anna rossi', 'anna rossi', 'anna rossi', 'bruno',
    'élodie d''angelo', 'luigi galli', 'marco neri', ''],
  'in ordine senza badare ad accenti e maiuscole; chi non ha un nome in fondo');
select is((select array_agg(pg_temp.pagine(t, 'tutti', n) = pg_temp.pagine(t, 'tutti', 100))
  from unnest(array['', null, '  ', 'an']) t, generate_series(1, 9) n), array_fill(true, array[36]),
  'pagine di ogni grandezza, anche tra gli omonimi: nessuno manca e nessuno torna due volte');
select is(public.elenco_clienti('', 'tutti', null, 2) -> 'totale', '9'::jsonb, 'la prima pagina dice quanti sono');
select ok(not public.elenco_clienti('', 'tutti', public.elenco_clienti('', 'tutti', null, 2) -> 'dopo', 2) ? 'totale', 'le altre no');
select is(public.elenco_clienti('', 'tutti', null, 9) -> 'dopo', 'null'::jsonb, 'una pagina piena giusta giusta è l''ultima');
select tests.come(:'elodie');
select lives_ok(format('update public.profili set nome = ''Zoe'' where id = %L', :'elodie'), 'chi cambia il proprio nome');
select tests.come(:'marco');
select is((pg_temp.pagine('', 'tutti', 3))[8], 'zoe d''angelo', 'cambia posto nell''elenco');
select tests.come(:'elodie');
update public.profili set nome = 'Élodie' where id = :'elodie';
select tests.come(:'marco');

-- Un cliente nuovo tra una pagina e l'altra.
select public.elenco_clienti('', 'tutti', null, 5) -> 'dopo' as dopo5 \gset
select tests.come_amministratore();
insert into public.clienti_senza_app (nome) values ('Aldo'), ('Carlo');
select tests.come(:'marco');
select is((select array_agg(x ->> 'nome' order by n) from jsonb_array_elements(
    public.elenco_clienti('', 'tutti', :'dopo5') -> 'clienti') with ordinality y (x, n)),
  array['Carlo', 'Élodie', 'Luigi', 'Marco', ''], 'chi si aggiunge prima non sposta le pagine dopo, chi si aggiunge dopo compare');
select tests.come_amministratore();
delete from public.clienti_senza_app where nome in ('Aldo', 'Carlo');
select tests.come(:'marco');
select is(jsonb_array_length(public.elenco_clienti('', 'tutti', jsonb_build_object('nome', 'bruno', 'id', gen_random_uuid())) -> 'clienti') >= 4,
  true, 'una chiave di chi non c''è più vale lo stesso');

-- ---------------------------------------------------------------------------------------------
-- Ricerca e filtri

select is(pg_temp.pagine('rossi an', 'tutti', 2), array['anna rossi', 'anna rossi', 'anna rossi'], 'cognome prima del nome');
select is(pg_temp.pagine('dangelo', 'tutti', 2), array['élodie d''angelo'], 'apostrofi e accenti non contano');
select is(pg_temp.pagine('+39 333 111', 'tutti', 1), array['anna rossi', 'anna rossi'], 'per telefono, con e senza app');
select is(pg_temp.pagine('4445', 'con_app', 9), array['élodie d''angelo'], 'il telefono scritto con gli spazi si trova');
select is(pg_temp.pagine('+39', 'tutti', 9), '{}', 'due cifre: niente');
select is(pg_temp.pagine('100%', 'tutti', 9), array['100% zeno_'], 'il segno % si cerca come lettera');
select is(pg_temp.pagine($$x' or true --$$, 'tutti', 9), '{}', 'il testo non diventa mai SQL');
select is(pg_temp.pagine('', 'senza_app', 2), array['100% zeno_', 'anna rossi', 'bruno'], 'solo chi non ha l''app');
select is(cardinality(pg_temp.pagine('', 'con_app', 2)), 6, 'solo chi ha l''app');
select is(pg_temp.pagine('', 'premio_pronto', 2), '{}', 'nessuno sconto pronto');
select public.salone_muovi_timbri(:'bruno', 9, gen_random_uuid()), public.salone_muovi_timbri(:'elodie', 5, gen_random_uuid());
select is(pg_temp.pagine('', 'premio_pronto', 1), array['bruno', 'élodie d''angelo'], 'chi ha uno sconto pronto, con e senza app');
select is(pg_temp.pagine('br', 'premio_pronto', 1), array['bruno'], 'filtro e ricerca insieme');
select is(pg_temp.cliente('bruno') - 'id', '{"tipo": "senza_app", "nome": "Bruno", "cognome": null, "telefono_finale": null, "tagli": 0,
  "mancati": 0, "timbri": 0, "premi_pronti": 1, "prossimo": null}'::jsonb, 'timbri e sconti nella riga');

-- ---------------------------------------------------------------------------------------------
-- Il telefono: 29, 30 e 31 giorni

select tests.come_amministratore();
select pg_temp.app(:'marco_b', null, now() - interval '30 days' - interval '30 minutes', :'zeno', 'svolto') as z1 \gset
select tests.come(:'marco');
select is(public.scheda_cliente(:'zeno') -> 'telefono', 'null'::jsonb, 'finito da 30 giorni esatti: il barbiere non lo vede più');
select is(public.scheda_cliente(:'zeno') ->> 'telefono_finale', '887', 'ma vede le ultime tre cifre');
select is(public.appuntamento_salone(:'z1') #> '{cliente,telefono}', 'null'::jsonb, 'lo stesso dal dettaglio');
select tests.come(:'luigi');
select is(public.scheda_cliente(:'zeno') ->> 'telefono', '+393339998887', 'il proprietario sempre');
select is(public.appuntamento_salone(:'z1') #>> '{cliente,telefono}', '+393339998887', 'anche dal dettaglio');
select tests.come_amministratore();
update public.appuntamenti set periodo = tstzrange(lower(periodo) + interval '1 minute', upper(periodo) + interval '1 minute', '[)') where id = :'z1';
select tests.come(:'marco');
select is(public.scheda_cliente(:'zeno') ->> 'telefono', '+393339998887', 'un minuto meno: lo vede');
select is(public.appuntamento_salone(:'z1') #>> '{cliente,telefono}', '+393339998887', 'e dal dettaglio');
select is(public.scheda_cliente(:'anna3') -> 'telefono', 'null'::jsonb, 'chi non ha mai avuto un appuntamento: solo le ultime cifre');
select tests.come_amministratore();
select pg_temp.app(:'marco_b', null, now() + interval '3 days', :'anna3', 'annullato') as x1 \gset
select tests.come(:'marco');
select is(public.scheda_cliente(:'anna3') -> 'telefono', 'null'::jsonb, 'un annullato non conta');
select tests.come_amministratore();
select pg_temp.app(:'marco_b', null, now() + interval '3 days', :'anna3') as x2 \gset
select tests.come(:'marco');
select is(public.scheda_cliente(:'anna3') ->> 'telefono', '+393331112223', 'un appuntamento futuro sì');

-- ---------------------------------------------------------------------------------------------
-- Scheda

select is(public.scheda_cliente(:'anna3') -> 'prossimo', (select jsonb_build_object('id', :'x2'::uuid, 'inizio', now() + interval '3 days',
  'barbiere', 'Marco', 'servizio', 'Taglio')), 'il prossimo appuntamento');
select is(public.scheda_cliente(:'anna3') -> 'candidati', 'null'::jsonb, 'il barbiere non vede gli account con lo stesso telefono');
select is((public.scheda_cliente(:'bruno') -> 'carta') - 'numero' #- '{premi_pronti,0,id}' #- '{premi_pronti,0,pronto_il}',
  '{"timbri": 0, "timbri_totali": 4, "premi_pronti": [{"sconto_percento": 20, "testo": "su un prodotto a scelta tra quelli in salone"}]}'::jsonb,
  'la carta');
select tests.come(:'luigi');
select is(jsonb_path_query_array(public.scheda_cliente(:'anna3'), '$.candidati[*].id'), jsonb_build_array(:'anna1'::uuid),
  'il proprietario sì, anche se il numero è scritto in un altro modo');
select is(public.scheda_cliente(:'bruno') -> 'candidati', '[]'::jsonb, 'senza telefono nessun candidato');
select is(public.scheda_cliente(:'anna1') -> 'candidati', 'null'::jsonb, 'chi ha già l''account non si collega');
select ok(not exists (select 1 from unnest(array[public.elenco_clienti('', 'tutti', null)::text, public.scheda_cliente(:'anna1')::text,
    public.scheda_cliente(:'anna3')::text, public.storico_cliente(:'anna1')::text]) t
  where t ~* 'example\.com|email|nascita|consenso'), 'mai email, data di nascita o consenso, neanche al proprietario');

-- ---------------------------------------------------------------------------------------------
-- Storico

select is(public.storico_cliente(:'anna1'), '{"righe": [], "prima_di": null}'::jsonb, 'chi è appena arrivato non ha storia');
select tests.come_amministratore();
select pg_temp.app(:'marco_b', :'anna1', now() - make_interval(days => g), null, case g when 3 then 'mancato' when 4 then 'annullato' else 'svolto' end)
from generate_series(1, 6) g;
select pg_temp.app(:'marco_b', :'anna1', now() + interval '1 day');
select tests.come(:'marco');
-- Quattro svolti: un premio pronto; -3 lo disfa. Tutto nello stesso istante (la transazione del test).
select public.salone_muovi_timbri(:'anna1', -3, gen_random_uuid());
select is(jsonb_path_query_array(public.storico_cliente(:'anna1'), '$.righe[*].tipo'),
  '["appuntamento", "premio_pronto", "premio_tolto", "timbri_a_mano", "appuntamento", "appuntamento", "appuntamento", "appuntamento", "appuntamento", "appuntamento"]'::jsonb,
  'dal futuro al passato, tutto in un ordine solo');
select is((public.storico_cliente(:'anna1') #> '{righe,3}') - 'quando', '{"tipo": "timbri_a_mano", "quantita": -3, "chi": "Marco N."}'::jsonb,
  'chi ha tolto i timbri');
select is((select array_agg((x ->> 'stato') || ' ' || (x ->> 'confermato') || ' ' || (x ->> 'timbro') order by n)
  from jsonb_array_elements(public.storico_cliente(:'anna1') -> 'righe') with ordinality y (x, n) where x ->> 'tipo' = 'appuntamento'),
  array['prenotato false no', 'svolto true dato', 'svolto true dato', 'mancato false no', 'annullato false no', 'svolto true dato', 'svolto true dato'],
  'stato, conferma e timbro di ogni appuntamento');
select is(jsonb_array_length(public.storico_cliente(:'anna1', null, 2) -> 'righe'), 4, 'le righe dello stesso istante non si dividono tra due pagine');
create function pg_temp.storia(persona uuid, quanti integer) returns integer language plpgsql as $$
declare
  p jsonb;
  prima timestamptz;
  righe integer := 0;
begin
  for giro in 1..50 loop
    p := public.storico_cliente(persona, prima, quanti);
    righe := righe + jsonb_array_length(p -> 'righe');
    prima := (p ->> 'prima_di')::timestamptz;
    if prima is null then return righe; end if;
  end loop;
  return -1;
end;
$$;
select is((select array_agg(distinct pg_temp.storia(:'anna1', n)) from generate_series(1, 12) n), array[10], 'pagine di ogni grandezza: stessa storia');
select is(array[pg_temp.errore(format('select public.storico_cliente(%L, null, 0)', :'anna1')),
  pg_temp.errore(format('select public.storico_cliente(%L, null, 101)', :'anna1')), pg_temp.errore(format('select public.storico_cliente(%L, null, null)', :'anna1'))],
  array_fill('parametri_non_validi'::text, array[3]), 'pagine assurde');
select is(public.storico_cliente(:'anna1', '-infinity') -> 'righe', '[]'::jsonb, 'prima dell''inizio del tempo non c''è niente');

-- Un taglio a carta piena si distingue da chi non ha avuto il timbro.
select tests.come_amministratore();
select pg_temp.app(:'marco_b', null, now() - interval '9 days', :'bruno', 'svolto');
select tests.come(:'marco');
select is((select x ->> 'timbro' from jsonb_array_elements(public.storico_cliente(:'bruno') -> 'righe') x where x ->> 'tipo' = 'appuntamento'),
  'carta_piena', 'un taglio a carta piena si riconosce nello storico');

-- Un premio usato, poi l'account di chi l'ha applicato sparisce.
select tests.come_amministratore();
select r.id as pb from public.premi r join public.carte c on c.id = r.carta_id where c.cliente_senza_app_id = :'bruno' limit 1 \gset
select tests.come(:'marco');
select public.salone_usa_premio(:'pb');
select is((select x - 'quando' - 'testo' from jsonb_array_elements(public.storico_cliente(:'bruno') -> 'righe') x where x ->> 'tipo' = 'premio_usato'),
  jsonb_build_object('tipo', 'premio_usato', 'premio_id', :'pb'::uuid, 'sconto_percento', 20, 'modo', 'a_mano', 'chi', 'Marco N.'), 'chi ha applicato lo sconto, e come');
select tests.come_amministratore();
delete from auth.users where id = :'marco';
select tests.come(:'luigi');
select is((select x -> 'chi' from jsonb_array_elements(public.storico_cliente(:'bruno') -> 'righe') x where x ->> 'tipo' = 'premio_usato'),
  'null'::jsonb, 'senza più l''account il nome non c''è, l''uso sì');

-- ---------------------------------------------------------------------------------------------
-- Il dettaglio dell'appuntamento

select is(public.appuntamento_salone(:'x2') #>> '{carta,timbri_totali}', '4', 'il dettaglio ha la carta');
select is(public.appuntamento_salone(:'x2') -> 'confermato_il', 'null'::jsonb, 'e quando è stato confermato');
select tests.come_amministratore();
select pg_temp.app(:'marco_b', null, now() - interval '20 days') as senza \gset
select tests.come(:'luigi');
select is(public.appuntamento_salone(:'senza') -> 'carta', 'null'::jsonb, 'senza cliente nessuna carta');

select * from finish();
rollback;
