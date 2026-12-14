-- Servizi e prezzi dal gestionale (migrazione 0041): salva_servizio (nuovo e cambiato, nome con
-- spazi e maiuscole, nome doppio anche scritto in modo diverso, limiti di durata e prezzo, 0 euro,
-- descrizione lunga, elenco dei barbieri malformato, ripetuto, inesistente, durata per barbiere,
-- barbieri disattivati che restano, conferma per gli appuntamenti futuri con passati e annullati
-- che non contano, servizio già spento), salva_servizi_barbiere, riordino (elenco completo,
-- mancante, in più, ripetuto, vuoto), cancellazione (con e senza appuntamenti), permessi per ruolo
-- e l'indice dei nomi con la scrittura diretta. Le corse contro le prenotazioni sono in
-- npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(93);

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi_utente \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset

insert into public.barbieri (nome, ordine) values ('Luigi', 1) returning id as luigi \gset
insert into public.barbieri (nome, ordine) values ('Marco', 2) returning id as marco \gset
insert into public.barbieri (nome, ordine, attivo) values ('Spento', 3, false) returning id as spento \gset
select tests.assegna_ruolo(:'luigi_utente', 'proprietario');
select tests.collega_barbiere(:'luigi', :'luigi_utente');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');

insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine)
values ('Taglio', 30, 1800, 1) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine)
values ('Barba', 20, 1200, 2) returning id as barba \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, :'taglio' from unnest(array[:'luigi', :'marco', :'spento']::uuid[]) b;
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'luigi', :'barba');

insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '09:00', '19:00' from unnest(array[:'luigi', :'marco']::uuid[]) b, generate_series(1, 7) g;

select (now() at time zone 'Europe/Rome')::date + 10 as giorno \gset

-- Futuri: Anna con Marco per il Taglio, Anna con Luigi per il Taglio. Annullato e passato con
-- Luigi per la Barba: non contano.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'marco', :'taglio',
        tstzrange((:'giorno'::date + time '10:00') at time zone 'Europe/Rome',
                  (:'giorno'::date + time '10:30') at time zone 'Europe/Rome'))
returning id as app_marco \gset
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'luigi', :'taglio',
        tstzrange((:'giorno'::date + 1 + time '11:00') at time zone 'Europe/Rome',
                  (:'giorno'::date + 1 + time '11:30') at time zone 'Europe/Rome'));
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'anna', :'luigi', :'barba',
        tstzrange((:'giorno'::date + time '16:00') at time zone 'Europe/Rome',
                  (:'giorno'::date + time '16:20') at time zone 'Europe/Rome'), 'annullato');
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (:'anna', :'luigi', :'barba',
        tstzrange(now() - interval '2 days', now() - interval '2 days' + interval '20 minutes'), 'svolto');

-- L'esito di una chiamata: "nessun errore", il codice dell'app (hint) con il dettaglio, o il
-- codice di Postgres.
create function pg_temp.errore(sql text) returns text language plpgsql as $$
declare h text; d text; c text;
begin
  execute sql;
  return 'nessun errore';
exception when others then
  get stacked diagnostics h = pg_exception_hint, d = pg_exception_detail, c = returned_sqlstate;
  return coalesce(nullif(h, '') || coalesce(' ' || nullif(d, ''), ''), c);
end;
$$;
grant execute on function pg_temp.errore(text) to anon, authenticated;

-- I barbieri di un servizio con la durata: "Luigi 45, Marco -".
create function pg_temp.chi(servizio uuid) returns text language sql as $$
  select coalesce(string_agg(b.nome || ' ' || coalesce(bs.durata_minuti::text, '-'), ', ' order by b.nome), '')
  from public.barbieri_servizi bs join public.barbieri b on b.id = bs.barbiere_id
  where bs.servizio_id = servizio;
$$;
grant execute on function pg_temp.chi(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Permessi: solo il proprietario

select tests.come_anonimo();
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[]')$$), '42501',
  'anonimo: salva_servizio no');
select is(pg_temp.errore($$select public.riordina_servizi('{}')$$), '42501', 'anonimo: riordina_servizi no');

select tests.come(:'anna');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[]')$$), '42501',
  'cliente: salva_servizio no');
select is(pg_temp.errore(format($$select public.salva_servizi_barbiere(%L, '[]')$$, :'marco')), '42501',
  'cliente: salva_servizi_barbiere no');
select is(pg_temp.errore(format($$select public.riordina_servizi(array[%L, %L]::uuid[])$$, :'barba', :'taglio')),
  '42501', 'cliente: riordina_servizi no');
select is(pg_temp.errore(format($$select public.riordina_barbieri(array[%L]::uuid[])$$, :'luigi')), '42501',
  'cliente: riordina_barbieri no');
select is(pg_temp.errore(format($$select public.elimina_servizio(%L)$$, :'barba')), '42501',
  'cliente: elimina_servizio no');

select tests.come(:'marco_utente');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[]')$$), '42501',
  'barbiere: salva_servizio no');
select is(pg_temp.errore(format($$select public.salva_servizi_barbiere(%L, '[]')$$, :'marco')), '42501',
  'barbiere: salva_servizi_barbiere no, nemmeno per sé');
select is(pg_temp.errore(format($$select public.riordina_servizi(array[%L, %L]::uuid[])$$, :'barba', :'taglio')),
  '42501', 'barbiere: riordina_servizi no');
select is(pg_temp.errore(format($$select public.riordina_barbieri(array[%L, %L, %L]::uuid[])$$,
  :'marco', :'luigi', :'spento')), '42501', 'barbiere: riordina_barbieri no');
select is(pg_temp.errore(format($$select public.elimina_servizio(%L)$$, :'barba')), '42501',
  'barbiere: elimina_servizio no');

-- ---------------------------------------------------------------------------------------------
-- Campi del servizio

select tests.come(:'luigi_utente');

select is(pg_temp.errore($$select public.salva_servizio(null, '', '', 30, 0, true, '[]')$$), 'nome_non_valido',
  'nome vuoto');
select is(pg_temp.errore($$select public.salva_servizio(null, E'  \t\n ', '', 30, 0, true, '[]')$$),
  'nome_non_valido', 'nome di soli spazi');
select is(pg_temp.errore($$select public.salva_servizio(null, null, '', 30, 0, true, '[]')$$), 'nome_non_valido',
  'nome mancante');
select is(pg_temp.errore(format($$select public.salva_servizio(null, %L, '', 30, 0, true, '[]')$$, repeat('a', 81))),
  'nome_non_valido', 'nome di 81 caratteri');
select is(pg_temp.errore(format($$select public.salva_servizio(null, %L, %L, 30, 0, true, '[]')$$, 'Lungo', repeat('d', 501))),
  'descrizione_non_valida', 'descrizione di 501 caratteri');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 4, 0, true, '[]')$$), 'durata_non_valida',
  'durata 4');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 485, 0, true, '[]')$$), 'durata_non_valida',
  'durata 485');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 33, 0, true, '[]')$$), 'durata_non_valida',
  'durata fuori passo (33)');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', null, 0, true, '[]')$$), 'durata_non_valida',
  'durata mancante');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', -5, 0, true, '[]')$$), 'durata_non_valida',
  'durata negativa');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, -1, true, '[]')$$), 'prezzo_non_valido',
  'prezzo negativo');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 100001, true, '[]')$$), 'prezzo_non_valido',
  'prezzo oltre 1.000 euro');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, null, true, '[]')$$), 'prezzo_non_valido',
  'prezzo mancante');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, null, '[]')$$), 'parametri_non_validi',
  'visibile mancante');
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'X', '', 30, 0, true, '[]')$$, gen_random_uuid())),
  'non_trovato', 'servizio inesistente');

-- Elenco dei barbieri malformato.
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '{}')$$), 'parametri_non_validi',
  'barbieri: un oggetto invece di un elenco');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, null)$$), 'parametri_non_validi',
  'barbieri: mancanti');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '["abc"]')$$), 'parametri_non_validi',
  'barbieri: un testo invece di un oggetto');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": "non-un-id"}]')$$),
  'parametri_non_validi', 'barbieri: id non valido');
select is(pg_temp.errore($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"durata_minuti": 30}]')$$),
  'parametri_non_validi', 'barbieri: senza id');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": %s}, {"id": %s}]')$$,
  to_json(:'marco'::text), to_json(:'marco'::text))), 'parametri_non_validi', 'barbieri: ripetuto');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": %s}]')$$,
  to_json(gen_random_uuid()::text))), 'non_trovato', 'barbieri: inesistente');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": %s, "durata_minuti": 7}]')$$,
  to_json(:'marco'::text))), 'durata_non_valida', 'barbieri: durata fuori passo');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": %s, "durata_minuti": "30"}]')$$,
  to_json(:'marco'::text))), 'parametri_non_validi', 'barbieri: durata scritta come testo');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": %s, "durata_minuti": 30.5}]')$$,
  to_json(:'marco'::text))), 'parametri_non_validi', 'barbieri: durata con la virgola');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, '[{"id": %s, "durata_minuti": 99999999999}]')$$,
  to_json(:'marco'::text))), 'parametri_non_validi', 'barbieri: durata enorme');
select is(pg_temp.errore(format($$select public.salva_servizio(null, 'X', '', 30, 0, true, %L)$$,
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid())) from generate_series(1, 201)))),
  'parametri_non_validi', 'barbieri: più di 200');
select is((select count(*)::int from public.servizi where nome = 'X'), 0, 'nessun servizio creato dagli errori');

-- Nome doppio, anche con maiuscole e spazi diversi.
select is(pg_temp.errore($$select public.salva_servizio(null, '  TAGLIO ', '', 30, 0, true, '[]')$$), 'nome_doppio',
  'nome doppio con maiuscole e spazi');
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'taglio', '', 20, 1200, true, '[]')$$, :'barba')),
  'nome_doppio', 'nome doppio cambiando un altro servizio');

-- ---------------------------------------------------------------------------------------------
-- Nuovo servizio

select public.salva_servizio(null, '  Sfumatura   e  barba ', ' Con il panno caldo ', 60, 2800, true,
  format('[{"id": %s, "durata_minuti": 75}, {"id": %s, "durata_minuti": null}]',
         to_json(:'luigi'::text), to_json(:'marco'::text))::jsonb) as sfumatura \gset
select results_eq(
  format('select nome, descrizione, durata_minuti, prezzo_centesimi, attivo, ordine from public.servizi where id = %L', :'sfumatura'),
  $$values ('Sfumatura e barba'::text, 'Con il panno caldo'::text, 60, 2800, true, 3)$$,
  'nuovo: nome e descrizione puliti, in fondo all''elenco');
select is(pg_temp.chi(:'sfumatura'), 'Luigi 75, Marco -', 'nuovo: barbieri con la loro durata');
select isnt(public.salva_servizio(null, 'Gratis', '', 5, 0, false, '[]'), null, 'nuovo: 0 euro, 5 minuti, spento, nessuno');
select isnt(public.salva_servizio(null, 'Lunghissimo', repeat('d', 500), 480, 100000, true, '[]'), null,
  'nuovo: 480 minuti, 1.000 euro, descrizione di 500');
-- Lo stesso servizio si risalva con il suo nome.
select is(public.salva_servizio(:'sfumatura', 'Sfumatura e barba', '', 60, 2800, true,
  format('[{"id": %s, "durata_minuti": 75}, {"id": %s}]', to_json(:'luigi'::text), to_json(:'marco'::text))::jsonb),
  :'sfumatura'::uuid, 'cambiato: lo stesso nome va bene');

-- ---------------------------------------------------------------------------------------------
-- Cambiare un servizio con appuntamenti futuri

-- Prezzo e durata nuovi: gli appuntamenti già presi restano come sono.
select public.salva_servizio(:'taglio', 'Taglio', '', 45, 2000, true,
  format('[{"id": %s}, {"id": %s}]', to_json(:'luigi'::text), to_json(:'marco'::text))::jsonb);
select tests.come_amministratore();
select results_eq(format('select upper(periodo) - lower(periodo), prezzo_centesimi from public.appuntamenti where id = %L', :'app_marco'),
  $$values (interval '30 minutes', 1800)$$, 'cambiato: l''appuntamento già preso tiene durata e prezzo');
select is(pg_temp.chi(:'taglio'), 'Luigi -, Marco -, Spento -', 'cambiato: il barbiere disattivato non elencato resta');
select tests.come(:'luigi_utente');

-- Togliere Marco, che ha un appuntamento futuro: senza conferma si ferma e non cambia niente.
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'Taglio', 'Nuova', 45, 2500, true, '[{"id": %s}]')$$,
  :'taglio', to_json(:'luigi'::text))), 'tocca_appuntamenti 1', 'togliere Marco: chiede conferma, con il numero');
select throws_ok(format($$select public.salva_servizio(%L, 'Taglio', '', 45, 2500, true, '[{"id": %s}]')$$,
  :'taglio', to_json(:'luigi'::text)), 'P0001', '1 appuntamento futuro: il cliente potrà solo disdirlo',
  'togliere Marco: il messaggio dice cosa succede');
select results_eq(format('select descrizione, prezzo_centesimi from public.servizi where id = %L', :'taglio'),
  $$values (''::text, 2000)$$, 'senza conferma non cambia niente');
select is(pg_temp.chi(:'taglio'), 'Luigi -, Marco -, Spento -', 'senza conferma Marco lo fa ancora');
-- Con la conferma: Marco non lo fa più, l'appuntamento resta.
select is(public.salva_servizio(:'taglio', 'Taglio', '', 45, 2000, true,
  format('[{"id": %s, "durata_minuti": 40}]', to_json(:'luigi'::text))::jsonb, true), :'taglio'::uuid,
  'togliere Marco con conferma');
select is(pg_temp.chi(:'taglio'), 'Luigi 40, Spento -', 'Marco tolto, Luigi con la sua durata');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'app_marco'), 'prenotato',
  'l''appuntamento di Marco resta prenotato');
select tests.come(:'luigi_utente');
-- Rimettere Marco non chiede niente; togliere la durata di Luigi nemmeno.
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'Taglio', '', 45, 2000, true, '[{"id": %s}, {"id": %s}]')$$,
  :'taglio', to_json(:'luigi'::text), to_json(:'marco'::text))), 'nessun errore', 'rimettere Marco: nessuna conferma');
select is(pg_temp.chi(:'taglio'), 'Luigi -, Marco -, Spento -', 'Marco di nuovo, Luigi con la durata del servizio');

-- Spegnere il Taglio: contano gli appuntamenti futuri di tutti i barbieri.
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'Taglio', '', 45, 2000, false, '[{"id": %s}, {"id": %s}]')$$,
  :'taglio', to_json(:'luigi'::text), to_json(:'marco'::text))), 'tocca_appuntamenti 2', 'spegnere: 2 appuntamenti futuri');
select throws_ok(format($$select public.salva_servizio(%L, 'Taglio', '', 45, 2000, false, '[{"id": %s}, {"id": %s}]')$$,
  :'taglio', to_json(:'luigi'::text), to_json(:'marco'::text)), 'P0001',
  '2 appuntamenti futuri: i clienti potranno solo disdirli', 'spegnere: il messaggio al plurale');
select is(public.salva_servizio(:'taglio', 'Taglio', '', 45, 2000, false,
  format('[{"id": %s}, {"id": %s}]', to_json(:'luigi'::text), to_json(:'marco'::text))::jsonb, true),
  :'taglio'::uuid, 'spegnere con conferma');
-- Il cliente non lo vede più; il proprietario sì.
select tests.come(:'anna');
select is((select count(*)::int from public.servizi where id = :'taglio'), 0, 'spento: il cliente non lo vede');
select tests.come(:'luigi_utente');
select is((select count(*)::int from public.servizi where id = :'taglio'), 1, 'spento: il proprietario lo vede');
-- Già spento: togliere barbieri non chiede conferma.
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'Taglio', '', 45, 2000, false, '[]')$$, :'taglio')),
  'nessun errore', 'già spento: togliere tutti i barbieri non chiede conferma');
select is(pg_temp.chi(:'taglio'), 'Spento -', 'già spento: resta solo il disattivato');

-- Spegnere la Barba: l'annullato e il passato non contano.
select is(pg_temp.errore(format($$select public.salva_servizio(%L, 'Barba', '', 20, 1200, false, '[{"id": %s}]')$$,
  :'barba', to_json(:'luigi'::text))), 'nessun errore', 'spegnere: annullati e passati non contano');

-- ---------------------------------------------------------------------------------------------
-- Servizi di un barbiere (dal suo modulo)

select public.salva_servizio(:'barba', 'Barba', '', 20, 1200, true,
  format('[{"id": %s}]', to_json(:'luigi'::text))::jsonb);
select public.salva_servizio(:'taglio', 'Taglio', '', 45, 2000, true,
  format('[{"id": %s}, {"id": %s}]', to_json(:'luigi'::text), to_json(:'marco'::text))::jsonb);
select is(pg_temp.errore(format($$select public.salva_servizi_barbiere(%L, '[{"id": %s, "durata_minuti": 25}]')$$,
  :'marco', to_json(:'barba'::text))), 'tocca_appuntamenti 1', 'barbiere: togliergli il Taglio chiede conferma');
select is(public.salva_servizi_barbiere(:'marco',
  format('[{"id": %s, "durata_minuti": 25}]', to_json(:'barba'::text))::jsonb, true), 1,
  'barbiere: con conferma, restituisce gli appuntamenti toccati');
select is(pg_temp.chi(:'barba'), 'Luigi -, Marco 25', 'barbiere: Marco fa la Barba in 25 minuti');
select is(pg_temp.chi(:'taglio'), 'Luigi -, Spento -', 'barbiere: Marco non fa più il Taglio');
select is(pg_temp.errore(format($$select public.salva_servizi_barbiere(%L, '[]')$$, gen_random_uuid())), 'non_trovato',
  'barbiere: inesistente');
select is(pg_temp.errore($$select public.salva_servizi_barbiere(null, '[]')$$), 'non_trovato', 'barbiere: mancante');
select is(pg_temp.errore(format($$select public.salva_servizi_barbiere(%L, '[{"id": %s}]')$$, :'marco',
  to_json(gen_random_uuid()::text))), 'non_trovato', 'barbiere: servizio inesistente');
-- Un servizio spento che fa non si tocca se non è nell'elenco.
select public.salva_servizio(:'sfumatura', 'Sfumatura e barba', '', 60, 2800, false,
  format('[{"id": %s}, {"id": %s}]', to_json(:'luigi'::text), to_json(:'marco'::text))::jsonb);
select is(public.salva_servizi_barbiere(:'marco', format('[{"id": %s}]', to_json(:'barba'::text))::jsonb), 0,
  'barbiere: nessun appuntamento toccato');
select is(pg_temp.chi(:'sfumatura'), 'Luigi -, Marco -', 'barbiere: il servizio spento non elencato resta');

-- ---------------------------------------------------------------------------------------------
-- Ordine

select array_agg(id order by ordine, nome) as tutti from public.servizi \gset
select is(pg_temp.errore(format('select public.riordina_servizi(%L::uuid[])', :'tutti')), 'nessun errore',
  'riordino: lo stesso ordine');
select public.riordina_servizi((select array_agg(id order by nome desc) from public.servizi));
select is((select array_agg(nome order by ordine) from public.servizi),
  (select array_agg(nome order by nome desc) from public.servizi), 'riordino: nuovo ordine');
select is((select array_agg(ordine order by ordine) from public.servizi),
  (select array_agg(n::int) from generate_series(1, (select count(*) from public.servizi)) n), 'riordino: ordine da 1 senza buchi');
select is(pg_temp.errore(format('select public.riordina_servizi(%L::uuid[])', (:'tutti'::uuid[])[2:])), 'elenco_cambiato',
  'riordino: ne manca uno');
select is(pg_temp.errore(format('select public.riordina_servizi(%L::uuid[])', :'tutti'::uuid[] || gen_random_uuid())),
  'elenco_cambiato', 'riordino: uno in più');
select is(pg_temp.errore(format('select public.riordina_servizi(%L::uuid[])',
  (:'tutti'::uuid[])[2:] || (:'tutti'::uuid[])[2])), 'elenco_cambiato', 'riordino: uno ripetuto al posto di un altro');
select is(pg_temp.errore(format('select public.riordina_servizi(%L::uuid[])', (:'tutti'::uuid[])[2:] || null::uuid)),
  'elenco_cambiato', 'riordino: un elemento vuoto');
select is(pg_temp.errore($$select public.riordina_servizi('{}')$$), 'elenco_cambiato', 'riordino: elenco vuoto');
select is(pg_temp.errore('select public.riordina_servizi(null)'), 'elenco_cambiato', 'riordino: mancante');
select public.riordina_barbieri(array[:'spento', :'marco', :'luigi']::uuid[]);
select is((select array_agg(nome order by ordine) from public.barbieri), array['Spento', 'Marco', 'Luigi'],
  'riordino dei barbieri, anche i disattivati');

-- ---------------------------------------------------------------------------------------------
-- Cancellazione

select public.salva_servizio(null, 'Da togliere', '', 30, 1000, true,
  format('[{"id": %s}]', to_json(:'marco'::text))::jsonb) as da_togliere \gset
select is(pg_temp.errore(format('select public.elimina_servizio(%L)', :'taglio')), 'ha_appuntamenti',
  'cancellare: con appuntamenti no');
select is(pg_temp.errore(format('select public.elimina_servizio(%L)', :'barba')), 'ha_appuntamenti',
  'cancellare: anche solo annullati e passati no');
select is(pg_temp.errore(format('select public.elimina_servizio(%L)', :'da_togliere')), 'nessun errore',
  'cancellare: senza appuntamenti sì');
select is((select count(*)::int from public.barbieri_servizi where servizio_id = :'da_togliere'), 0,
  'cancellare: spariscono anche i suoi barbieri');
select is(pg_temp.errore(format('select public.elimina_servizio(%L)', :'da_togliere')), 'non_trovato',
  'cancellare: due volte');
select is(pg_temp.errore('select public.elimina_servizio(null)'), 'non_trovato', 'cancellare: mancante');

-- ---------------------------------------------------------------------------------------------
-- L'indice dei nomi vale anche per la scrittura diretta del proprietario

select is(pg_temp.errore($$insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('barba  ', 20, 0)$$),
  '23505', 'scrittura diretta: nome doppio rifiutato dall''indice');
select is(pg_temp.errore($$insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Shampoo', 10, 500)$$),
  'nessun errore', 'scrittura diretta: un nome nuovo va');

select * from finish();
rollback;
