-- Appuntamento fisso per un nome nuovo (migrazione 0048): anteprima senza cliente (contano solo
-- barbiere, chiusure e orario), creazione con la scheda nella stessa transazione, gli stessi
-- controlli del nuovo appuntamento singolo (JSON malformato o con chiavi in più, nome vuoto o
-- troppo lungo, telefono malformato, telefono già noto con l'elenco e poi crea_comunque), e
-- nessuna scheda scritta quando la serie non nasce (nessuna data libera, servizio che il barbiere
-- non fa, prima data passata). Chi non è dello staff non crea niente. Le chiamate di prima, con
-- otto argomenti, funzionano come prima (le prova la 0026). La corsa con un appuntamento singolo
-- per lo stesso telefono è in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(33);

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
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint, dettaglio = pg_exception_detail;
  return jsonb_build_object('codice', codice, 'hint', suggerimento, 'dettaglio', dettaglio);
end;
$$;
grant execute on function pg_temp.errore(text) to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 90, 4000) returning id as colore \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio'), (:'marco', :'colore'), (:'gino', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '08:00', '20:00' from unnest(array[:'marco', :'gino']::uuid[]) b, generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi', 'proprietario');
update public.profili set telefono = '+393331234567' where id = :'anna';

-- d0: un giovedì tra 7 e 13 giorni da oggi.
select current_date + ((4 - extract(isodow from current_date)::int + 7) % 7) + 7 as d0 \gset
create function pg_temp.alle(giorno date, ora time)
returns timestamptz
language sql
as $$ select (giorno + ora) at time zone 'Europe/Rome' $$;
grant execute on function pg_temp.alle(date, time) to authenticated, anon;
select pg_temp.alle(:'d0', '12:30') as inizio \gset

-- Marco ha già un cliente alla seconda settimana; Anna ha un appuntamento con Gino alla terza
-- (per un nome nuovo non conta: non è lui); salone chiuso alla quarta.
select tests.come(:'anna');
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (:'gino', :'taglio', tstzrange(pg_temp.alle((:'d0')::date + 14, '12:30'), null));
select tests.come_amministratore();
select tests.crea_senza_app('Bruno', 'Verdi') as bruno \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'bruno', :'marco', :'taglio', tstzrange(pg_temp.alle((:'d0')::date + 7, '12:30'), pg_temp.alle((:'d0')::date + 7, '13:00')));
insert into public.chiusure (periodo) values (tstzrange(pg_temp.alle((:'d0')::date + 21, '00:00'), pg_temp.alle((:'d0')::date + 22, '00:00')));
delete from private.coda_notifiche;

-- Crea una serie per un nome nuovo da Luigi; restituisce l'errore o null.
create function pg_temp.crea_nuovo(nuovo jsonb, fino date, servizio uuid, barbiere uuid, inizio timestamptz)
returns jsonb
language sql
as $$ select pg_temp.errore(format(
  'select public.crea_serie(null, null, %L, %L, %L, 1, %L, nuovo_cliente => %L)',
  servizio, barbiere, inizio, fino, nuovo)) $$;
grant execute on function pg_temp.crea_nuovo(jsonb, date, uuid, uuid, timestamptz) to authenticated;
select :'d0'::date + 35 as fino \gset

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come(:'anna');
select is(pg_temp.crea_nuovo('{"nome": "Ugo"}', :'fino', :'taglio', :'marco', :'inizio') ->> 'codice', '42501',
  'un cliente non crea un fisso per un nome nuovo');
select is(pg_temp.errore(format($$select public.anteprima_serie(null, null, %L, %L, %L, 1, %L)$$,
  :'taglio', :'marco', :'inizio', :'fino')) ->> 'codice', '42501', 'né vede l''anteprima senza cliente');
select tests.come_anonimo();
select is(pg_temp.crea_nuovo('{"nome": "Ugo"}', :'fino', :'taglio', :'marco', :'inizio') ->> 'codice', '42501',
  'il visitatore nemmeno');
select tests.come_amministratore();
select is((select count(*)::int from public.clienti_senza_app where nome = 'Ugo'), 0, 'e nessuna scheda scritta');

-- ---------------------------------------------------------------------------------------------
-- Anteprima senza cliente

select tests.come(:'luigi');
select public.anteprima_serie(null, null, :'taglio', :'gino', :'inizio', 1, :'fino') as a1 \gset
select results_eq(format($$select e ->> 'esito' from json_array_elements(%L::json -> 'date') e$$, :'a1'),
  $$values ('libero'), ('libero'), ('occupato'), ('chiuso'), ('libero'), ('libero')$$,
  'da Gino: l''appuntamento di Anna occupa Gino, la chiusura salta');
select public.anteprima_serie(null, null, :'taglio', :'marco', :'inizio', 1, :'fino') as a2 \gset
select results_eq(format($$select e ->> 'esito', e ->> 'con' from json_array_elements(%L::json -> 'date') e where e ->> 'esito' = 'occupato'$$, :'a2'),
  $$values ('occupato', 'Bruno V.')$$, 'da Marco: occupato da Bruno, con il nome breve');
select is((:'a2')::jsonb -> 'conteggi', '{"libero": 4, "fuori_orario": 0, "saltate": 2}'::jsonb, 'i conteggi');
select is(pg_temp.errore(format($$select public.anteprima_serie(null, null, %L, %L, %L, 1, %L)$$,
  :'colore', :'gino', :'inizio', :'fino')) ->> 'hint', 'servizio_non_disponibile', 'senza cliente valgono gli altri controlli');
select is(pg_temp.errore(format($$select public.anteprima_serie(null, null, %L, %L, %L, 1, %L)$$,
  :'taglio', :'gino', date_trunc('minute', now()) - interval '1 hour', :'fino')) ->> 'hint', 'nel_passato', 'anche la data passata');

-- ---------------------------------------------------------------------------------------------
-- Parametri del nome nuovo

select is(pg_temp.errore(format($$select public.crea_serie(null, null, %L, %L, %L, 1, %L)$$,
  :'taglio', :'marco', :'inizio', :'fino')) ->> 'hint', 'parametri_non_validi', 'creare senza nessun cliente: no');
select is(pg_temp.errore(format($$select public.crea_serie(%L, null, %L, %L, %L, 1, %L, nuovo_cliente => '{"nome": "Ugo"}')$$,
  :'anna', :'taglio', :'marco', :'inizio', :'fino')) ->> 'hint', 'parametri_non_validi', 'un cliente e un nome nuovo insieme');
select is(pg_temp.errore(format($$select public.crea_serie(null, %L, %L, %L, %L, 1, %L, nuovo_cliente => '{"nome": "Ugo"}')$$,
  :'bruno', :'taglio', :'marco', :'inizio', :'fino')) ->> 'hint', 'parametri_non_validi', 'una scheda e un nome nuovo insieme');
select is(pg_temp.crea_nuovo('null', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint', 'parametri_non_validi', 'il null di JSON');
select is(pg_temp.crea_nuovo('["Ugo"]', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint', 'parametri_non_validi', 'un elenco');
select is(pg_temp.crea_nuovo('{}', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint', 'parametri_non_validi', 'senza nome');
select is(pg_temp.crea_nuovo('{"nome": 7}', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint', 'parametri_non_validi', 'nome numero');
select is(pg_temp.crea_nuovo('{"nome": "Ugo", "crea_comunque": "sì"}', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint',
  'parametri_non_validi', 'crea_comunque scritto come testo');
select is(pg_temp.crea_nuovo('{"nome": "Ugo", "ruolo": "proprietario"}', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint',
  'parametri_non_validi', 'una chiave in più');
select is(pg_temp.crea_nuovo('{"nome": "   "}', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint', 'nome_non_valido', 'nome di soli spazi');
select is(pg_temp.crea_nuovo(jsonb_build_object('nome', repeat('a', 81)), :'fino', :'taglio', :'marco', :'inizio') ->> 'hint',
  'nome_non_valido', 'nome di 81 caratteri');
select is(pg_temp.crea_nuovo('{"nome": "Ugo", "telefono": "333 12"}', :'fino', :'taglio', :'marco', :'inizio') ->> 'hint',
  'telefono_non_valido', 'telefono malformato');

-- ---------------------------------------------------------------------------------------------
-- Creazione

select tests.come(:'luigi');
select public.crea_serie(null, null, :'taglio', :'marco', :'inizio', 1, :'fino',
  nuovo_cliente => '{"nome": "  Ugo ", "cognome": "Neri", "telefono": "+39 347 555 0101"}') as c1 \gset
select is(((:'c1')::json ->> 'creati')::int, 4, 'le quattro date libere');
select tests.come_amministratore();
select (:'c1')::json ->> 'serie_id' as s1 \gset
select results_eq($$select nome, cognome, telefono from public.clienti_senza_app where cognome = 'Neri'$$,
  $$values ('Ugo', 'Neri', '+393475550101')$$, 'la scheda nasce come nel nuovo appuntamento singolo');
select is((select cliente_senza_app_id from public.serie_appuntamenti where id = :'s1'),
  (select id from public.clienti_senza_app where cognome = 'Neri'), 'la serie è della scheda nuova');
select is((select count(*)::int from public.appuntamenti a join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
           where a.serie_id = :'s1' and k.cognome = 'Neri'), 4, 'e anche i suoi appuntamenti');
select is((select a.id from public.appuntamenti a where a.serie_id = :'s1' order by lower(a.periodo) limit 1),
  ((:'c1')::json ->> 'primo')::uuid, 'restituisce il primo appuntamento');
select is((select count(*)::int from private.coda_notifiche), 0, 'senza app: nessun messaggio');

-- Telefono già noto: si ferma con l'elenco, poi "No, è un'altra persona".
select tests.come(:'luigi');
select pg_temp.crea_nuovo('{"nome": "Pino", "telefono": "+39 333 123 4567"}', :'fino', :'taglio', :'gino',
  pg_temp.alle(:'d0', '16:00')) as e1 \gset
select is((:'e1')::jsonb ->> 'hint', 'telefono_esistente', 'il telefono di Anna: "È Anna R.?"');
select is(((:'e1')::jsonb ->> 'dettaglio')::jsonb, jsonb_build_array(jsonb_build_object('tipo', 'app', 'id', :'anna', 'nome', 'Anna R.')),
  'con chi ce l''ha');
select is((public.crea_serie(null, null, :'taglio', :'gino', pg_temp.alle(:'d0', '16:00'), 2, :'fino',
  nuovo_cliente => '{"nome": "Pino", "telefono": "+393331234567", "crea_comunque": true}') ->> 'creati')::int, 3,
  'con crea_comunque nasce lo stesso (stesso telefono di famiglia)');

-- Nessuna serie, nessuna scheda.
select is(pg_temp.crea_nuovo('{"nome": "Saltato"}', (:'d0')::date + 21, :'taglio', :'marco', pg_temp.alle((:'d0')::date + 21, '12:30')) ->> 'hint',
  'nessuna_data', 'solo una data, in una chiusura: nessuna data libera');
select is(pg_temp.crea_nuovo('{"nome": "Saltato"}', :'fino', :'colore', :'gino', :'inizio') ->> 'hint',
  'servizio_non_disponibile', 'servizio che Gino non fa');
select tests.come_amministratore();
select is((select count(*)::int from public.clienti_senza_app where nome = 'Saltato'), 0,
  'quando la serie non nasce non resta nemmeno la scheda');

select * from finish();
rollback;
