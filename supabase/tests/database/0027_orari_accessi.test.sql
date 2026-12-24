-- Orari, regole e accessi dal gestionale (migrazione 0037): salva_orario (settimana tipo intera,
-- fasce che si accavallano o malformate, 24:00, giorno di riposo, salone, conferma con gli
-- appuntamenti lasciati fuori e rollback senza conferma), periodi (crea, cambia, date assurde,
-- 366 e 367 giorni, ripeti l'anno prossimo anche dal 29 febbraio, elimina), "Tieni" e poi
-- spostato, disattivazione di un barbiere con un appuntamento fra un minuto (anche con l'update
-- diretto), orario del salone copiato al barbiere nuovo, accessi dello staff (email con maiuscole e
-- spazi, inesistente, simile, non confermata, due volte la stessa persona, proprietario anche
-- barbiere, scheda già collegata, ultimo proprietario), registro e sua pulizia, permessi per ruolo.
-- Le corse (salvataggi contro prenotazioni, disattivazione contro prenotazioni, staff in parallelo
-- con l'ultimo proprietario) e i tempi sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(155);

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi_utente \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('gianni@example.com', '{"nome": "Gianni"}') as gianni \gset
select tests.crea_utente('nico@example.com', '{"nome": "Nico"}') as nico \gset
-- Tutti confermati tranne Nico.
update auth.users set email_confirmed_at = now() where email <> 'nico@example.com';

insert into public.barbieri (nome, ordine) values ('Luigi', 1) returning id as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 2) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gianni', 3) returning id as gianni_scheda \gset
insert into public.barbieri (nome, ordine, attivo) values ('Spento', 4, false) returning id as spento \gset

select tests.assegna_ruolo(:'luigi_utente', 'proprietario');
select tests.collega_barbiere(:'luigi', :'luigi_utente');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');

insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi select b, :'taglio' from unnest(array[:'luigi', :'marco', :'gianni_scheda']::uuid[]) b;

-- Orario base: Luigi e Marco tutti i giorni 9–13 e 15–19; il salone lunedì–sabato 9–19.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'luigi', :'marco']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select null, g, '09:00', '19:00' from generate_series(1, 6) g;
-- Il barbiere nuovo Gianni e lo spento hanno le loro fasce (la copia del salone è provata dopo).
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '09:00', '19:00' from unnest(array[:'gianni_scheda', :'spento']::uuid[]) b, generate_series(1, 7) g;

-- Il giorno di riferimento: fra dieci giorni (locale), e il suo giorno della settimana.
select (now() at time zone 'Europe/Rome')::date + 10 as giorno,
       extract(isodow from (now() at time zone 'Europe/Rome')::date + 10)::int as dow \gset

-- Marco ha Anna alle 10 del giorno di riferimento (da amministratore, come il server).
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio',
        tstzrange((:'giorno'::date + time '10:00') at time zone 'Europe/Rome',
                  (:'giorno'::date + time '10:30') at time zone 'Europe/Rome'))
returning id as app_anna \gset

-- La settimana tipo di Marco in JSON: tutti i giorni come adesso, tranne il giorno di riferimento.
create function pg_temp.settimana(giorno_diverso int, fasce_diverse jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('giorno', g, 'inizio', f.i, 'fine', f.f) as x
    from generate_series(1, 7) g, (values ('09:00', '13:00'), ('15:00', '19:00')) f (i, f)
    where g <> giorno_diverso
    union all
    select jsonb_build_object('giorno', giorno_diverso, 'inizio', e ->> 'inizio', 'fine', e ->> 'fine')
    from jsonb_array_elements(fasce_diverse) e
  ) t;
$$;
create function pg_temp.fasce(barbiere uuid, periodo uuid) returns text language sql as $$
  select coalesce(string_agg(format('%s %s-%s', giorno_settimana, to_char(inizio, 'HH24:MI'),
                                    case when fine = '24:00' then '24:00' else to_char(fine, 'HH24:MI') end),
                             ', ' order by giorno_settimana, inizio), '')
  from public.orari_settimanali
  where barbiere_id is not distinct from barbiere and periodo_id is not distinct from periodo;
$$;
grant execute on function pg_temp.settimana(int, jsonb) to authenticated;
grant execute on function pg_temp.fasce(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Permessi: solo il proprietario salva orari e periodi e gestisce lo staff

select tests.come(:'anna');
select throws_ok(format($$select public.salva_orario(%L, null, '[]')$$, :'marco'), '42501', null,
  'salva_orario: un cliente no');
select throws_ok('select * from public.staff()', '42501', null, 'staff: un cliente no');
select throws_ok(format('select public.tieni_fuori_orario(%L)', :'app_anna'), '42501', null,
  'tieni_fuori_orario: un cliente no');
select tests.come(:'marco_utente');
select throws_ok(format($$select public.salva_orario(%L, null, '[]')$$, :'marco'), '42501', null,
  'salva_orario: il barbiere no, nemmeno per sé');
select throws_ok(format($$select public.salva_periodo(null, %L, 'Natale', current_date, current_date, '[]')$$, :'marco'),
  '42501', null, 'salva_periodo: il barbiere no');
select throws_ok('select * from public.staff()', '42501', null, 'staff: il barbiere no');
select throws_ok($$select public.aggiungi_staff('gianni@example.com', true)$$, '42501', null,
  'aggiungi_staff: il barbiere non si dà il ruolo di proprietario');
select throws_ok(format('select public.togli_staff(%L)', :'luigi_utente'), '42501', null,
  'togli_staff: il barbiere no');
select throws_ok('select * from private.storico_staff', '42501', null,
  'il registro dello staff non si legge dall''API');
select tests.come_anonimo();
select throws_ok(format($$select public.salva_orario(%L, null, '[]')$$, :'marco'), '42501', null,
  'salva_orario: il visitatore no');
select throws_ok($$select public.aggiungi_staff('gianni@example.com', true)$$, '42501', null,
  'aggiungi_staff: il visitatore no');

-- ---------------------------------------------------------------------------------------------
-- salva_orario: fasce

select tests.come(:'luigi_utente');

-- Una settimana con tre fasce al giorno, l'ultima fino a mezzanotte.
select is(public.salva_orario(:'marco', null,
  (select jsonb_agg(jsonb_build_object('giorno', g, 'inizio', f.i, 'fine', f.f))
   from generate_series(1, 7) g, (values ('09:00', '13:00'), ('14:00', '19:30'), ('20:00', '24:00')) f (i, f))),
  0, 'salva_orario: settimana nuova, nessun appuntamento fuori (Anna resta dentro)');
select is(pg_temp.fasce(:'marco', null),
  (select string_agg(format('%s %s', g, f), ', ' order by g, f)
   from generate_series(1, 7) g, (values ('09:00-13:00'), ('14:00-19:30'), ('20:00-24:00')) x (f)),
  'salva_orario: la settimana è sostituita intera, 24:00 compresa');

-- Rimette l'orario di partenza.
select is(public.salva_orario(:'marco', null, pg_temp.settimana(0, '[]')), 0, 'salva_orario: torna come prima');

select throws_ok(format($$select public.salva_orario(%L, null, %L)$$, :'marco',
  pg_temp.settimana(3, '[{"inizio": "09:00", "fine": "13:00"}, {"inizio": "12:30", "fine": "19:00"}]')),
  'P0001', 'Due fasce dello stesso giorno si accavallano', 'salva_orario: fasce che si accavallano, rifiutate');
select is(pg_temp.fasce(:'marco', null), (select pg_temp.fasce(:'luigi', null)),
  'salva_orario: dopo il rifiuto la settimana è quella di prima, intera');

-- Il giorno sbagliato nel dettaglio e il codice nell'hint, per l'app.
create function pg_temp.errore(sql text) returns text language plpgsql as $$
declare h text; d text;
begin
  execute sql;
  return 'nessun errore';
exception when others then
  get stacked diagnostics h = pg_exception_hint, d = pg_exception_detail;
  return h || ' ' || coalesce(d, '');
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated;

select is(pg_temp.errore(format($$select public.salva_orario(%L, null, %L)$$, :'marco',
  pg_temp.settimana(5, '[{"inizio": "09:00", "fine": "13:00"}, {"inizio": "09:00", "fine": "13:00"}]'))),
  'fasce_sovrapposte 5', 'salva_orario: due fasce uguali, con il giorno nel dettaglio');
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, %L)$$, :'marco',
  pg_temp.settimana(2, '[{"inizio": "13:00", "fine": "13:00"}]'))),
  'fasce_non_valide 2', 'salva_orario: fascia vuota (fine uguale all''inizio)');
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, %L)$$, :'marco',
  pg_temp.settimana(2, '[{"inizio": "15:00", "fine": "09:00"}]'))),
  'fasce_non_valide 2', 'salva_orario: fine prima dell''inizio');
-- Si toccano senza accavallarsi: ammesse (9–13 e 13–19).
select is(public.salva_orario(:'marco', null,
  pg_temp.settimana(2, '[{"inizio": "09:00", "fine": "13:00"}, {"inizio": "13:00", "fine": "19:00"}]')),
  0, 'salva_orario: fasce che si toccano, ammesse');

select is(pg_temp.errore(format($$select public.salva_orario(%L, null, %L)$$, :'marco', v)),
  'fasce_non_valide ' || d, 'salva_orario: fasce malformate rifiutate: ' || v)
from (values
  ('{"giorno": 1}', ''),
  ('[{"giorno": 8, "inizio": "09:00", "fine": "10:00"}]', '8'),
  ('[{"giorno": 0, "inizio": "09:00", "fine": "10:00"}]', '0'),
  ('[{"giorno": 1.5, "inizio": "09:00", "fine": "10:00"}]', '1.5'),
  ('[{"giorno": "1", "inizio": "09:00", "fine": "10:00"}]', '1'),
  ('[{"giorno": 1, "inizio": "09:00:30", "fine": "10:00"}]', '1'),
  ('[{"giorno": 1, "inizio": "9:00", "fine": "10:00"}]', '1'),
  ('[{"giorno": 1, "inizio": "24:00", "fine": "24:00"}]', '1'),
  ('[{"giorno": 1, "inizio": "09:00", "fine": "24:01"}]', '1'),
  ('[{"giorno": 1, "inizio": "09:00", "fine": "25:00"}]', '1'),
  ('[{"giorno": 1, "inizio": "09:00"}]', '1'),
  ('[{"giorno": 1, "inizio": null, "fine": "10:00"}]', '1'),
  ('[1, 2]', ''),
  ('[{"giorno": 1, "inizio": "09:00''; drop table public.barbieri; --", "fine": "10:00"}]', '1')
) t (v, d);
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, null)$$, :'marco')),
  'fasce_non_valide ', 'salva_orario: fasce assenti');
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, %L)$$, :'marco',
  (select jsonb_agg(jsonb_build_object('giorno', 1, 'inizio', to_char(time '00:00' + n * interval '10 minutes', 'HH24:MI'),
                                       'fine', to_char(time '00:05' + n * interval '10 minutes', 'HH24:MI')))
   from generate_series(0, 70) n))),
  'fasce_non_valide ', 'salva_orario: più di 70 fasce');
select is(pg_temp.errore($$select public.salva_orario(gen_random_uuid(), null, '[]')$$),
  'non_trovato ', 'salva_orario: barbiere inesistente');
select is(pg_temp.fasce(:'marco', null),
  (select string_agg(x, ', ' order by x) from (
     select format('%s %s', g, f) as x
     from generate_series(1, 7) g, (values ('09:00-13:00'), ('15:00-19:00')) f (f) where g <> 2
     union all select '2 09:00-13:00' union all select '2 13:00-19:00') t),
  'salva_orario: dopo tutti i rifiuti la settimana è quella dell''ultimo salvataggio riuscito');

-- Il salone: niente conteggi, nessun lock di barbiere, solo la Home.
select is(public.salva_orario(null, null,
  '[{"giorno": 1, "inizio": "09:00", "fine": "19:00"}, {"giorno": 2, "inizio": "09:00", "fine": "19:00"}]'),
  0, 'salva_orario: l''orario base del salone');
select is(pg_temp.fasce(null, null), '1 09:00-19:00, 2 09:00-19:00', 'salva_orario: il salone ha la sua settimana nuova');
select is(pg_temp.fasce(:'marco', null) <> '', true, 'salva_orario: le fasce dei barbieri non si toccano');

-- ---------------------------------------------------------------------------------------------
-- salva_orario: appuntamenti lasciati fuori (OR-02)

-- Marco a riposo nel giorno di Anna: senza conferma si ferma e non cambia niente.
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, %L)$$, :'marco',
  pg_temp.settimana(:dow, '[]'))),
  'lascia_fuori 1', 'salva_orario: senza conferma si ferma, con il numero dei lasciati fuori');
select throws_ok(format($$select public.salva_orario(%L, null, %L)$$, :'marco', pg_temp.settimana(:dow, '[]')),
  'P0001', '1 appuntamento resta fuori dal nuovo orario', 'salva_orario: il messaggio');
select is((select count(*)::int from public.orari_settimanali where barbiere_id = :'marco' and giorno_settimana = :dow),
  2, 'salva_orario: senza conferma la settimana non cambia (rollback)');
select is(public.salva_orario(:'marco', null, pg_temp.settimana(:dow, '[]'), true), 1,
  'salva_orario: con la conferma salva e restituisce i lasciati fuori');
select is((select stato::text from public.appuntamenti where id = :'app_anna'), 'prenotato',
  'salva_orario: l''appuntamento di Anna resta valido');
select results_eq('select appuntamento_id from public.appuntamenti_fuori_orario()',
  format('values (%L::uuid)', :'app_anna'), 'salva_orario: Anna compare tra i fuori orario');
-- Un secondo salvataggio non lo conta di nuovo: non lo lascia fuori lui.
select is(public.salva_orario(:'marco', null,
  pg_temp.settimana(:dow, '[{"inizio": "15:00", "fine": "19:00"}]')), 0,
  'salva_orario: chi era già fuori non si conta di nuovo');
-- Rimettendo l'orario, Anna torna dentro.
select is(public.salva_orario(:'marco', null, pg_temp.settimana(0, '[]')), 0, 'salva_orario: Anna torna dentro');
select is((select count(*)::int from public.appuntamenti_fuori_orario()), 0, 'salva_orario: nessuno fuori orario');

-- Un appuntamento annullato o passato non si conta.
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'anna', :'marco', :'taglio',
        tstzrange((:'giorno'::date + time '16:00') at time zone 'Europe/Rome',
                  (:'giorno'::date + time '16:30') at time zone 'Europe/Rome'), 'annullato');
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'anna', :'marco', :'taglio', tstzrange(now() - interval '2 days', now() - interval '2 days' + interval '30 minutes'), 'svolto');
select tests.come(:'luigi_utente');
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, '[]')$$, :'marco')),
  'lascia_fuori 1', 'salva_orario: tutto riposo lascia fuori solo Anna (annullati e passati non contano)');

-- Il giorno del cambio dell'ora (ultima domenica di ottobre, ora ripetuta; ultima domenica di marzo,
-- ora saltata): Luigi ha due appuntamenti alle 2:30 locali (dal server) e lavora 0–4 la domenica.
-- Un orario che la domenica comincia alle 3 li lascia fuori tutti e due, uno per giorno.
select tests.come_amministratore();
select (date_trunc('year', now()) + interval '1 year 10 months')::date - 1
       - extract(isodow from (date_trunc('year', now()) + interval '1 year 10 months')::date - 1)::int % 7 as ottobre,
       (date_trunc('year', now()) + interval '1 year 3 months')::date - 1
       - extract(isodow from (date_trunc('year', now()) + interval '1 year 3 months')::date - 1)::int % 7 as marzo \gset
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
select :'luigi', :'taglio', tstzrange(t, t + interval '30 minutes')
from (values ((:'ottobre'::date + time '01:30') at time zone 'Europe/Rome'),
             ((:'marzo'::date + time '01:30') at time zone 'Europe/Rome')) v (t);
select tests.come(:'luigi_utente');
select is(public.salva_orario(:'luigi', null,
  '[{"giorno": 7, "inizio": "00:00", "fine": "04:00"}]'), 0, 'cambio dell''ora: con 0–4 la domenica sono dentro');
select is(pg_temp.errore(format($$select public.salva_orario(%L, null, '[{"giorno": 7, "inizio": "03:00", "fine": "04:00"}]')$$, :'luigi')),
  'lascia_fuori 2', 'cambio dell''ora: con 3–4 restano fuori tutti e due, uno per giorno del cambio');
select tests.come_amministratore();
delete from public.appuntamenti where barbiere_id = :'luigi' and cliente_id is null and cliente_senza_app_id is null;
select tests.come(:'luigi_utente');
select is(public.salva_orario(:'luigi', null, pg_temp.settimana(0, '[]')), 0, 'cambio dell''ora: Luigi torna all''orario di partenza');

-- ---------------------------------------------------------------------------------------------
-- "Tieni"

select is(public.salva_orario(:'marco', null, pg_temp.settimana(:dow, '[]'), true), 1, 'Tieni: Anna fuori orario');
select tests.come(:'marco_utente');
select lives_ok(format('select public.tieni_fuori_orario(%L)', :'app_anna'), 'Tieni: anche il barbiere');
select lives_ok(format('select public.tieni_fuori_orario(%L)', :'app_anna'), 'Tieni: due volte non dà errore');
select is((select count(*)::int from public.appuntamenti_fuori_orario()), 0,
  'Tieni: Anna non compare più tra i fuori orario');
select tests.come(:'luigi_utente');
select is((select fuori_orario_ok from public.appuntamenti where id = :'app_anna'), true, 'Tieni: la colonna');
select is(public.salva_orario(:'marco', null, pg_temp.settimana(:dow, '[{"inizio": "15:00", "fine": "16:00"}]')), 0,
  'Tieni: un appuntamento tenuto non si conta tra i lasciati fuori');
select is(pg_temp.errore('select public.tieni_fuori_orario(gen_random_uuid())'), 'non_trovato ',
  'Tieni: appuntamento inesistente');
select is(pg_temp.errore(format('select public.tieni_fuori_orario(%L)',
  (select id from public.appuntamenti where stato = 'annullato' and barbiere_id = :'marco' limit 1))),
  'non_modificabile ', 'Tieni: annullato, rifiutato');
select is(pg_temp.errore(format('select public.tieni_fuori_orario(%L)',
  (select id from public.appuntamenti where stato = 'svolto' and barbiere_id = :'marco' limit 1))),
  'non_modificabile ', 'Tieni: passato, rifiutato');
-- Tenuto e poi spostato (dal proprietario con l'update diretto, senza conferma): torna fuori
-- orario come ogni altro. La colonna la rimette a false il trigger della 0032.
update public.appuntamenti set periodo = tstzrange(lower(periodo) + interval '1 hour', upper(periodo) + interval '1 hour')
where id = :'app_anna';
select is((select fuori_orario_ok from public.appuntamenti where id = :'app_anna'), false,
  'Tieni e poi spostato: la colonna torna falsa');
select results_eq('select appuntamento_id from public.appuntamenti_fuori_orario()',
  format('values (%L::uuid)', :'app_anna'), 'Tieni e poi spostato: torna tra i fuori orario');
select is(public.salva_orario(:'marco', null, pg_temp.settimana(0, '[]')), 0, 'Tieni: orario di partenza');

-- ---------------------------------------------------------------------------------------------
-- Periodi

select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, 'Troppo', %L::date, %L::date + 366, '[]')$$,
  :'marco', :'giorno', :'giorno')), 'periodo_non_valido ', 'salva_periodo: 367 giorni, rifiutato');
select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, 'Al contrario', %L::date, %L::date - 1, '[]')$$,
  :'marco', :'giorno', :'giorno')), 'periodo_non_valido ', 'salva_periodo: fine prima dell''inizio');
select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, 'Infinito', %L::date, 'infinity', '[]')$$,
  :'marco', :'giorno')), 'periodo_non_valido ', 'salva_periodo: data infinita');
select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, 'Vuoto', null, null, '[]')$$, :'marco')),
  'periodo_non_valido ', 'salva_periodo: date mancanti');
select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, repeat('x', 61), %L::date, %L::date, '[]')$$,
  :'marco', :'giorno', :'giorno')), 'parametri_non_validi ', 'salva_periodo: nome di 61 caratteri');
select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, 'X', '1999-12-31', '2000-01-02', '[]')$$, :'marco')),
  'periodo_non_valido ', 'salva_periodo: prima del 2000');

-- 366 giorni sono ammessi; un periodo di riposo totale nel giorno di Anna chiede la conferma.
select is((public.salva_periodo(null, :'marco', '  Anno lungo  ', :'giorno'::date - 100, :'giorno'::date + 265,
  pg_temp.settimana(0, '[]')) ->> 'lasciati_fuori')::int, 0, 'salva_periodo: 366 giorni, ammesso');
select is((select nome from public.periodi_orario where barbiere_id = :'marco'), 'Anno lungo',
  'salva_periodo: il nome senza spazi ai lati');
select is(pg_temp.errore(format($$select public.salva_periodo(null, %L, 'Riposo', %L::date, %L::date, '[]')$$,
  :'marco', :'giorno', :'giorno')), 'lascia_fuori 1', 'salva_periodo: un periodo di riposo lascia fuori Anna');
select is((select count(*)::int from public.periodi_orario where barbiere_id = :'marco'), 1,
  'salva_periodo: senza conferma il periodo non nasce');

select public.salva_periodo(null, :'marco', 'Natale', :'giorno'::date, :'giorno'::date + 6,
  pg_temp.settimana(0, '[]')) ->> 'id' as natale \gset
select is(pg_temp.fasce(:'marco', :'natale'), pg_temp.fasce(:'marco', null), 'salva_periodo: le fasce del periodo');
select is((select validita from public.periodi_orario where id = :'natale'),
  daterange(:'giorno'::date, :'giorno'::date + 7), 'salva_periodo: date comprese, fine esclusa nella tabella');

-- Cambiare le date o le fasce del periodo segue la stessa conferma.
select is(pg_temp.errore(format($$select public.salva_periodo(%L, %L, 'Natale', %L::date, %L::date + 6, %L)$$,
  :'natale', :'marco', :'giorno', :'giorno', pg_temp.settimana(:dow, '[{"inizio": "15:00", "fine": "19:00"}]'))),
  'lascia_fuori 1', 'salva_periodo: cambiare le fasce del periodo chiede la conferma');
select is((public.salva_periodo(:'natale', :'marco', 'Natale', :'giorno'::date, :'giorno'::date + 6,
  pg_temp.settimana(:dow, '[{"inizio": "15:00", "fine": "19:00"}]'), true) ->> 'lasciati_fuori')::int, 1,
  'salva_periodo: con la conferma');
select is(pg_temp.errore(format($$select public.salva_periodo(%L, %L, 'Natale', %L::date, %L::date, '[]')$$,
  :'natale', :'luigi', :'giorno', :'giorno')), 'parametri_non_validi ', 'salva_periodo: il barbiere di un periodo non cambia');
select is(pg_temp.errore(format($$select public.salva_periodo(gen_random_uuid(), %L, 'X', %L::date, %L::date, '[]')$$,
  :'marco', :'giorno', :'giorno')), 'non_trovato ', 'salva_periodo: periodo inesistente');
select is(pg_temp.errore(format($$select public.salva_orario(%L, %L, '[]')$$, :'luigi', :'natale')),
  'parametri_non_validi ', 'salva_orario: il periodo di un altro barbiere');

-- Ripeti l'anno prossimo.
select public.ripeti_periodo(:'natale') ->> 'id' as natale_dopo \gset
select is((select validita from public.periodi_orario where id = :'natale_dopo'),
  daterange((:'giorno'::date + interval '1 year')::date, (:'giorno'::date + 6 + interval '1 year')::date + 1),
  'ripeti_periodo: le date di un anno dopo');
select is(pg_temp.fasce(:'marco', :'natale_dopo'), pg_temp.fasce(:'marco', :'natale'), 'ripeti_periodo: le stesse fasce');
select is((select nome from public.periodi_orario where id = :'natale_dopo'), 'Natale', 'ripeti_periodo: lo stesso nome');
select is(pg_temp.errore(format('select public.ripeti_periodo(%L)', :'natale')), 'periodo_esistente ',
  'ripeti_periodo: due volte, rifiutato');
select public.salva_periodo(null, null, 'Bisestile', '2028-02-29', '2028-03-01', '[]') ->> 'id' as bisestile \gset
select public.ripeti_periodo(:'bisestile') ->> 'id' as bisestile_dopo \gset
select is((select validita from public.periodi_orario where id = :'bisestile_dopo'),
  daterange('2029-02-28', '2029-03-02'), 'ripeti_periodo: il 29 febbraio diventa il 28');
select is(pg_temp.errore('select public.ripeti_periodo(gen_random_uuid())'), 'non_trovato ', 'ripeti_periodo: inesistente');
-- Fine febbraio: un periodo fino al 28/02 di un anno bisestile resta fino a fine febbraio (28/02
-- dell'anno dopo), uno fino al 28/02 di un anno normale arriva al 29/02 del bisestile.
select public.salva_periodo(null, null, 'Inverno 28', '2028-01-01', '2028-02-28', '[]') ->> 'id' as inverno_b \gset
select public.ripeti_periodo(:'inverno_b') ->> 'id' as inverno_b_dopo \gset
select is((select validita from public.periodi_orario where id = :'inverno_b_dopo'),
  daterange('2029-01-01', '2029-03-01'), 'ripeti_periodo: fino al 28/02/2028 (bisestile) diventa fino al 28/02/2029');
select public.salva_periodo(null, null, 'Inverno 27', '2027-01-01', '2027-02-28', '[]') ->> 'id' as inverno_n \gset
select public.ripeti_periodo(:'inverno_n') ->> 'id' as inverno_n_dopo \gset
select is((select validita from public.periodi_orario where id = :'inverno_n_dopo'),
  daterange('2028-01-01', '2028-03-01'), 'ripeti_periodo: fino a fine febbraio 2027 diventa fino al 29/02/2028');
select public.salva_periodo(null, null, 'Mezzo febbraio', '2027-02-01', '2027-02-14', '[]') ->> 'id' as mezzo \gset
select public.ripeti_periodo(:'mezzo') ->> 'id' as mezzo_dopo \gset
select is((select validita from public.periodi_orario where id = :'mezzo_dopo'),
  daterange('2028-02-01', '2028-02-15'), 'ripeti_periodo: un periodo a metà febbraio resta uguale');

-- Eliminare il periodo di Natale: torna l'orario base, Anna (dentro) non cambia.
select is(public.elimina_periodo(:'natale'), 0, 'elimina_periodo: niente lasciati fuori');
select is((select count(*)::int from public.orari_settimanali where periodo_id = :'natale'), 0,
  'elimina_periodo: le fasce del periodo se ne vanno');
-- Un periodo che fa lavorare Marco solo la sera del giorno di Anna, poi un periodo più corto che la
-- rimette dentro: togliere il più corto la lascia fuori.
select is((public.salva_periodo(null, :'marco', 'Sera', :'giorno'::date - 3, :'giorno'::date + 3,
  pg_temp.settimana(:dow, '[{"inizio": "18:00", "fine": "22:00"}]'), true) ->> 'lasciati_fuori')::int, 1,
  'elimina_periodo: preparazione, Anna fuori');
select public.salva_periodo(null, :'marco', 'Mattina', :'giorno'::date, :'giorno'::date,
  pg_temp.settimana(0, '[]')) ->> 'id' as mattina \gset
select is((select count(*)::int from public.appuntamenti_fuori_orario()), 0, 'elimina_periodo: il periodo più corto la rimette dentro');
select is(pg_temp.errore(format('select public.elimina_periodo(%L)', :'mattina')), 'lascia_fuori 1',
  'elimina_periodo: togliere il periodo più corto la lascia fuori, senza conferma si ferma');
select is((select count(*)::int from public.periodi_orario where id = :'mattina'), 1,
  'elimina_periodo: senza conferma il periodo resta');
select is(public.elimina_periodo(:'mattina', true), 1, 'elimina_periodo: con la conferma');
select is(pg_temp.errore('select public.elimina_periodo(gen_random_uuid())'), 'non_trovato ', 'elimina_periodo: inesistente');
delete from public.periodi_orario where barbiere_id = :'marco';
select is((select count(*)::int from public.appuntamenti_fuori_orario()), 0, 'periodi: Anna di nuovo dentro');

-- ---------------------------------------------------------------------------------------------
-- Disattivare un barbiere (T3-12)

-- Un appuntamento di Gianni fra un minuto (dal server, fuori dalle regole dei clienti).
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'gianni_scheda', :'taglio', tstzrange(now() + interval '1 minute', now() + interval '31 minutes'))
returning id as app_gianni \gset
select tests.come(:'luigi_utente');
select throws_ok(format('update public.barbieri set attivo = false where id = %L', :'gianni_scheda'),
  'P0001', 'Gianni ha 1 appuntamento da adesso in poi: chiudi i suoi giorni per avvisare i clienti, poi disattivalo',
  'disattivare: rifiutato con un appuntamento fra un minuto (update diretto)');
select is(pg_temp.errore(format('update public.barbieri set attivo = false where id = %L', :'gianni_scheda')),
  format('appuntamenti_futuri {"quanti" : 1, "ultimo" : "%s"}',
         (select to_json(upper(periodo))#>>'{}' from public.appuntamenti where id = :'app_gianni')),
  'disattivare: quanti e l''ultimo nel dettaglio');
select is((select attivo from public.barbieri where id = :'gianni_scheda'), true, 'disattivare: resta attivo');
-- Anche con un appuntamento già iniziato e non ancora finito.
select tests.come_amministratore();
update public.appuntamenti set periodo = tstzrange(now() - interval '10 minutes', now() + interval '20 minutes')
where id = :'app_gianni';
select tests.come(:'luigi_utente');
select is(pg_temp.errore(format('update public.barbieri set attivo = false where id = %L', :'gianni_scheda')) like 'appuntamenti_futuri%',
  true, 'disattivare: rifiutato anche con un appuntamento in corso');
-- Cambiare altro (nome, ordine) non passa dal controllo.
select lives_ok(format($$update public.barbieri set nome = 'Gianni', ordine = 3 where id = %L$$, :'gianni_scheda'),
  'disattivare: cambiare il nome resta libero');
-- Annullato l'appuntamento, si disattiva; poi si riattiva.
select tests.come_amministratore();
update public.appuntamenti set stato = 'annullato' where id = :'app_gianni';
select tests.come(:'luigi_utente');
select lives_ok(format('update public.barbieri set attivo = false where id = %L', :'gianni_scheda'),
  'disattivare: senza appuntamenti futuri sì (annullati e passati non contano)');
select lives_ok(format('update public.barbieri set attivo = true where id = %L', :'gianni_scheda'),
  'disattivare: riattivare è sempre libero');
-- Il server (Studio, script) salta il controllo, come le altre regole del salone.
select tests.come_amministratore();
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'gianni_scheda', :'taglio', tstzrange(now() + interval '2 days', now() + interval '2 days 30 minutes'));
select lives_ok(format('update public.barbieri set attivo = false where id = %L', :'gianni_scheda'),
  'disattivare: il server può');
update public.barbieri set attivo = true where id = :'gianni_scheda';

-- ---------------------------------------------------------------------------------------------
-- Orario del salone copiato al barbiere nuovo

select tests.come(:'luigi_utente');
insert into public.barbieri (nome) values ('Nuovo') returning id as nuovo \gset
insert into public.barbieri (nome) values ('Con orario') returning id as con_orario \gset
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (:'con_orario', 3, '10:00', '11:00');
select is(pg_temp.fasce(:'nuovo', null), '', 'barbiere nuovo: prima della fine della transazione nessuna fascia');
set constraints all immediate;
select is(pg_temp.fasce(:'nuovo', null), pg_temp.fasce(null, null), 'barbiere nuovo: nasce con l''orario base del salone');
select is(pg_temp.fasce(:'con_orario', null), '3 10:00-11:00', 'barbiere nuovo: chi ha già le sue fasce le tiene');
set constraints all deferred;

-- ---------------------------------------------------------------------------------------------
-- Accessi dello staff (T3-13)

select results_eq('select utente_id, email, proprietario, barbiere_id, barbiere from public.staff()',
  format($$values (%L::uuid, 'luigi@example.com', true, %L::uuid, 'Luigi'),
                  (%L::uuid, 'marco@example.com', false, %L::uuid, 'Marco')$$,
         :'luigi_utente', :'luigi', :'marco_utente', :'marco'),
  'staff: proprietario (anche barbiere) e barbiere, con email e scheda');

select is(pg_temp.errore($$select public.aggiungi_staff('nessuno@example.com', false, null)$$),
  'parametri_non_validi ', 'aggiungi_staff: barbiere senza scheda, rifiutato');
select is(pg_temp.errore($$select public.aggiungi_staff('nessuno@example.com', true)$$),
  'account_non_trovato ', 'aggiungi_staff: email inesistente');
select is(pg_temp.errore($$select public.aggiungi_staff('gianni@example.co', true)$$),
  'account_non_trovato ', 'aggiungi_staff: email simile, nessun suggerimento');
select is(pg_temp.errore($$select public.aggiungi_staff('gianni%', true)$$),
  'account_non_trovato ', 'aggiungi_staff: i caratteri jolly non cercano');
select is(pg_temp.errore($$select public.aggiungi_staff('   ', true)$$), 'parametri_non_validi ', 'aggiungi_staff: email vuota');
select is(pg_temp.errore($$select public.aggiungi_staff('nico@example.com', true)$$),
  'email_non_confermata ', 'aggiungi_staff: email non confermata');
select is(pg_temp.errore(format($$select public.aggiungi_staff('gianni@example.com', false, %L)$$, :'spento')),
  'barbiere_non_valido ', 'aggiungi_staff: scheda non attiva');
select is(pg_temp.errore(format($$select public.aggiungi_staff('gianni@example.com', false, %L)$$, :'marco')),
  'scheda_collegata ', 'aggiungi_staff: scheda già collegata a un altro account');

select is(public.aggiungi_staff('  GIANNI@Example.com ', false, :'gianni_scheda'), :'gianni'::uuid,
  'aggiungi_staff: email con maiuscole e spazi');
select tests.come(:'gianni');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  format('values (false, %L::uuid)', :'gianni_scheda'), 'aggiungi_staff: Gianni ora è barbiere con la sua scheda');
select tests.come(:'luigi_utente');
select lives_ok(format($$select public.aggiungi_staff('gianni@example.com', false, %L)$$, :'gianni_scheda'),
  'aggiungi_staff: due volte la stessa persona');
select is((select count(*)::int from public.ruoli_utente where utente_id = :'gianni'), 1,
  'aggiungi_staff: due volte, un ruolo solo');

-- Gianni diventa proprietario e resta barbiere.
select lives_ok(format($$select public.aggiungi_staff('gianni@example.com', true, %L)$$, :'gianni_scheda'),
  'aggiungi_staff: proprietario anche barbiere');
select tests.come(:'gianni');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  format('values (true, %L::uuid)', :'gianni_scheda'), 'aggiungi_staff: Gianni proprietario e barbiere');
-- Ora Gianni toglie Luigi dai proprietari (Luigi resta barbiere): ce n'è un altro.
select lives_ok(format($$select public.aggiungi_staff('luigi@example.com', false, %L)$$, :'luigi'),
  'aggiungi_staff: un proprietario ne trasforma un altro in barbiere');
-- Gianni è l'ultimo proprietario: non si trasforma in barbiere né si toglie.
select is(pg_temp.errore(format($$select public.aggiungi_staff('gianni@example.com', false, %L)$$, :'gianni_scheda')),
  'ultimo_proprietario ', 'aggiungi_staff: l''ultimo proprietario non diventa barbiere');
select is(pg_temp.errore(format('select public.togli_staff(%L)', :'gianni')),
  'ultimo_proprietario ', 'togli_staff: l''ultimo proprietario non si toglie, nemmeno da solo');
select lives_ok($$select public.aggiungi_staff('luigi@example.com', true)$$,
  'aggiungi_staff: Luigi torna proprietario, senza scheda');
select results_eq(format('select barbiere_id from public.staff() where utente_id = %L', :'luigi_utente'),
  $$values (null::uuid)$$, 'aggiungi_staff: senza scheda il collegamento se ne va');
select lives_ok(format('select public.togli_staff(%L)', :'gianni'),
  'togli_staff: con un altro proprietario si toglie anche se stesso');
select results_eq('select proprietario, barbiere_id from public.mio_ruolo()',
  $$values (false, null::uuid)$$, 'togli_staff: Gianni torna cliente, subito');
select throws_ok('select * from public.staff()', '42501', null, 'togli_staff: e non entra più');

select tests.come(:'luigi_utente');
select lives_ok(format('select public.togli_staff(%L)', :'marco_utente'), 'togli_staff: il barbiere');
select is((select count(*)::int from public.staff() where utente_id = :'marco_utente'), 0,
  'togli_staff: Marco non è più nello staff');
select tests.come_amministratore();
select is((select count(*)::int from private.account_barbieri where utente_id = :'marco_utente'), 0,
  'togli_staff: collegamento alla scheda tolto');
select tests.come(:'luigi_utente');
select is(pg_temp.errore(format('select public.togli_staff(%L)', :'anna')), 'non_trovato ',
  'togli_staff: chi non è staff');
select is(pg_temp.errore('select public.togli_staff(null)'), 'non_trovato ', 'togli_staff: nessuno');

-- Il registro: chi, a chi, cosa.
select tests.come_amministratore();
select results_eq($$select azione, (dopo ->> 'proprietario')::boolean from private.storico_staff
                    where utente_id = (select id from auth.users where email = 'gianni@example.com') order by id$$,
  $$values ('aggiunto', false), ('cambiato', true), ('tolto', null::boolean)$$,
  'registro: aggiunto, cambiato, tolto (il secondo aggiungi uguale non scrive)');
select is((select count(*)::int from private.storico_staff where fatto_da is null), 0, 'registro: c''è sempre chi l''ha fatto');

-- Nello scarico dei dati (art. 15): le righe che riguardano la persona e quelle fatte da lei,
-- senza id né email di altri.
select tests.come(:'gianni');
select results_eq($$select e ->> 'azione', (e ->> 'riguarda_me')::boolean, (e ->> 'fatto_da_me')::boolean
                    from jsonb_array_elements(public.esporta_miei_dati() -> 'registro_accessi_staff') e$$,
  $$values ('aggiunto', true, false), ('cambiato', true, false), ('cambiato', false, true),
           ('cambiato', false, true), ('tolto', true, true)$$,
  'scarico: Gianni ritrova gli accessi ricevuti e quelli dati da lui, in ordine');
select ok((select (public.esporta_miei_dati() -> 'registro_accessi_staff')::text !~* (:'luigi_utente' || '|luigi@')
             and (public.esporta_miei_dati() #>> '{registro_accessi_staff,0,dopo,barbiere}') is not null),
  'scarico: niente id né email di chi ha agito o ricevuto, la scheda per nome');
select tests.come(:'marco_utente');
select results_eq($$select e ->> 'azione', (e ->> 'riguarda_me')::boolean, (e ->> 'fatto_da_me')::boolean, e -> 'dopo'
                    from jsonb_array_elements(public.esporta_miei_dati() -> 'registro_accessi_staff') e$$,
  $$values ('tolto', true, false, 'null'::jsonb)$$,
  'scarico: Marco, tolto dallo staff, lo ritrova anche se non è più staff');
select tests.come_amministratore();

-- Eliminando l'account di chi ha ricevuto il ruolo resta la riga, senza id.
delete from auth.users where id = :'gianni';
select is((select count(*)::int from private.storico_staff where utente_id is null), 3,
  'registro: l''account eliminato diventa vuoto, le righe restano');
select is((select count(*)::int from private.storico_staff where fatto_da is null), 3,
  'registro: anche dove era lui ad agire (Luigi cambiato due volte, poi si è tolto da solo)');

-- Pulizia a 24 mesi: un giorno prima resta, un giorno dopo se ne va.
update private.storico_staff set il = now() - interval '24 months' + interval '1 day' where azione = 'aggiunto';
update private.storico_staff set il = now() - interval '24 months' - interval '1 day' where azione = 'tolto';
select is(private.pulisci_storico_staff(), 2, 'pulizia: tolte le righe più vecchie di 24 mesi');
select is((select count(*)::int from private.storico_staff where azione = 'aggiunto'), 1,
  'pulizia: quelle di un giorno più giovani restano');

-- ---------------------------------------------------------------------------------------------
-- Fuori orario a pagine (revisione R6): oltre 1000 righe PostgREST taglierebbe senza errore.
-- Un barbiere senza fasce (la copia dell'orario del salone arriva solo alla fine della
-- transazione) con 1100 appuntamenti: tutti fuori orario.

select tests.come_amministratore();
insert into public.barbieri (nome, ordine) values ('Pagine', 9) returning id as pagine \gset
insert into public.clienti_senza_app (nome) values ('Prova pagine') returning id as scheda_pagine \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select :'scheda_pagine', :'pagine', :'taglio', tstzrange(t, t + interval '30 minutes')
from generate_series(1, 275) g, generate_series(0, 3) k,
     lateral (select ((current_date + g)::timestamp + time '10:00' + k * interval '1 hour')
                     at time zone 'Europe/Rome' as t) x;
select tests.come(:'luigi_utente');
create temp table pagina_1 as select * from public.appuntamenti_fuori_orario(366, null, null, 1000);
select x.inizio as ultimo_inizio, x.appuntamento_id as ultimo_id from pagina_1 x
order by x.inizio desc, x.appuntamento_id desc limit 1 \gset
create temp table pagina_2 as
  select * from public.appuntamenti_fuori_orario(366, :'ultimo_inizio', :'ultimo_id', 1000);
select is((select count(*)::int from pagina_1), 1000, 'fuori orario a pagine: la prima pagina ha 1000 righe');
select ok((select count(*) from pagina_2) between 100 and 999,
  'fuori orario a pagine: la seconda ha il resto, meno di una pagina (fine dell''elenco)');
select is((select count(*)::int from (select appuntamento_id from pagina_1 union select appuntamento_id from pagina_2) u
           join public.appuntamenti a on a.id = u.appuntamento_id where a.barbiere_id = :'pagine'), 1100,
  'fuori orario a pagine: tutte le 1100 righe, nessuna doppia né persa');
select is((select count(*)::int from public.appuntamenti_fuori_orario(366)), 500,
  'fuori orario a pagine: senza quanti, 500 righe');
select is(pg_temp.errore('select * from public.appuntamenti_fuori_orario(366, null, null, 1001)'),
  'parametri_non_validi ', 'fuori orario a pagine: mai più di 1000 righe');
select is(pg_temp.errore(format('select * from public.appuntamenti_fuori_orario(366, %L, null, 10)', :'ultimo_inizio')),
  'parametri_non_validi ', 'fuori orario a pagine: inizio senza id rifiutato');
select tests.come_amministratore();

select * from finish();
rollback;
