-- Premio e codici (migrazione 0055): il codice che dura due minuti, la lettura, l'uso, i timbri a
-- mano, il premio rimesso e la pulizia notturna. Il tempo che passa si finge spostando scade_il e
-- usato_il, senza attese. Le corse tra sessioni sono in npm run db:stress (scripts/stress-fedelta.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
update public.impostazioni_salone set carta_timbri = 4, carta_sconto_percento = 20, giorni_conferma = 7, fuso_orario = 'Europe/Rome';

select plan(77);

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
create function pg_temp.carta(persona uuid) returns uuid language sql stable security definer as $$
  select id from public.carte where cliente_id = persona or cliente_senza_app_id = persona
$$;
-- Timbri e premi per stato: "3 p1 u0 t2".
create function pg_temp.conto(persona uuid) returns text language sql stable security definer as $$
  select c.timbri || (select format(' p%s u%s t%s', count(*) filter (where stato = 'pronto'),
      count(*) filter (where stato = 'usato'), count(*) filter (where stato = 'tolto'))
    from public.premi where carta_id = c.id)
  from public.carte c where c.id = pg_temp.carta(persona)
$$;
create function pg_temp.codice(premio uuid) returns private.codici_premio language sql stable security definer as $$
  select * from private.codici_premio where premio_id = premio
$$;
-- Sposta indietro il codice di quanto si dice, come se il tempo fosse passato.
create function pg_temp.passa(premio uuid, quanto interval) returns void language sql security definer as $$
  update private.codici_premio set scade_il = scade_il - quanto, creato_il = creato_il - quanto,
    letto_il = letto_il - quanto where premio_id = premio
$$;
create function pg_temp.usato_da_tempo(premio uuid, quanto interval) returns void language sql security definer as $$
  update public.premi set usato_il = now() - quanto where id = premio
$$;
create function pg_temp.dai(persona uuid, quanti integer) returns jsonb language sql as $$
  select public.salone_muovi_timbri(persona, quanti, gen_random_uuid())
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco \gset
select tests.crea_senza_app('Franco Pace') as franco \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco_b \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');
select tests.collega_barbiere(:'marco_b', :'marco');

-- ---------------------------------------------------------------------------------------------
-- Permessi

select tests.come(:'anna');
select is(pg_temp.errore('select public.salone_leggi_codice(''ABCDEFGH'')'), '42501', 'il cliente non legge un codice');
select is(pg_temp.errore('select public.salone_usa_codice(''ABCDEFGH'')'), '42501', 'né lo usa');
select is(pg_temp.errore('select public.salone_usa_premio(gen_random_uuid())'), '42501', 'né usa un premio');
select is(pg_temp.errore('select public.salone_rimetti_premio(gen_random_uuid())'), '42501', 'né lo rimette');
select is(pg_temp.errore('select pg_temp.dai(auth.uid(), 4)'), '42501', 'né si dà i timbri');
select is(pg_temp.errore('select * from private.codici_premio'), '42501', 'e la tabella dei codici non si legge');
select tests.come_anonimo();
select is(pg_temp.errore('select public.mio_codice_premio()'), '42501', 'il visitatore non ha un codice');
select is(pg_temp.errore('select public.salone_usa_codice(''ABCDEFGH'')'), '42501', 'e non ne usa');

-- ---------------------------------------------------------------------------------------------
-- Timbri a mano

select tests.come(:'marco');
select is(pg_temp.dai(:'anna', 3), '{"timbri": 3, "premi_pronti": 0, "persi": 0}'::jsonb, 'tre timbri a mano');
select is(pg_temp.dai(:'franco', 4), '{"timbri": 0, "premi_pronti": 1, "persi": 0}'::jsonb, 'anche a chi non ha l''app: carta piena');
select is(pg_temp.dai(:'franco', -1), '{"timbri": 3, "premi_pronti": 0, "persi": 0}'::jsonb, 'toglierne uno disfa il premio pronto');
select is(pg_temp.errore(format('select pg_temp.dai(%L, -4)', :'anna')), 'nessun_timbro', 'non più di quanti ce ne sono');
select is(pg_temp.conto(:'anna'), '3 p0 u0 t0', 'e il rifiuto non cambia niente');
select is(array[pg_temp.errore(format('select pg_temp.dai(%L, 0)', :'anna')),
  pg_temp.errore(format('select pg_temp.dai(%L, 13)', :'anna')),
  pg_temp.errore(format('select pg_temp.dai(%L, -13)', :'anna')),
  pg_temp.errore(format('select pg_temp.dai(%L, null)', :'anna')),
  pg_temp.errore(format('select pg_temp.dai(%L, 2147483647)', :'anna')),
  pg_temp.errore(format('select pg_temp.dai(%L, -2147483648)', :'anna')),
  pg_temp.errore('select pg_temp.dai(null, 1)'),
  pg_temp.errore(format('select public.salone_muovi_timbri(%L, 1, null)', :'anna'))],
  array_fill('parametri_non_validi'::text, array[8]), 'quantità assurde e dati mancanti');
select is(pg_temp.errore('select pg_temp.dai(gen_random_uuid(), 1)'), 'non_trovato', 'cliente che non c''è');

select gen_random_uuid() as r1 \gset
select is(public.salone_muovi_timbri(:'bruno', 2, :'r1') || public.salone_muovi_timbri(:'bruno', 2, :'r1'),
  '{"timbri": 2, "premi_pronti": 0, "persi": 0}'::jsonb, 'stessa_richiesta_un_timbro');
select is(array[pg_temp.errore(format('select public.salone_muovi_timbri(%L, 2, %L)', :'anna', :'r1')),
  pg_temp.errore(format('select public.salone_muovi_timbri(%L, 1, %L)', :'bruno', :'r1'))],
  array['parametri_non_validi', 'parametri_non_validi'], 'la stessa richiesta con un altro cliente o un altro numero no');
select gen_random_uuid() as r2 \gset
select is(public.salone_muovi_timbri(:'bruno', 12, :'r2'), '{"timbri": 0, "premi_pronti": 1, "persi": 10}'::jsonb,
  'dodici timbri con 2 sulla carta: un premio, gli altri dieci si perdono');
select is(public.salone_muovi_timbri(:'bruno', 12, :'r2'), '{"timbri": 0, "premi_pronti": 1, "persi": 10}'::jsonb,
  'la stessa richiesta risponde uguale, anche se ormai la carta è piena');
select is(pg_temp.errore(format('select pg_temp.dai(%L, 1)', :'bruno')), 'carta_piena', 'a_carta_piena_niente_timbri_a_mano');
select is(pg_temp.dai(:'bruno', -3), '{"timbri": 0, "premi_pronti": 1, "persi": 0}'::jsonb, 'toglierne tre: erano tra i persi');
select is(pg_temp.dai(:'bruno', -9), '{"timbri": 2, "premi_pronti": 0, "persi": 0}'::jsonb, 'e togliendo gli altri nove si torna a due');
select is(pg_temp.conto(:'bruno') || ' ' || (pg_temp.dai(:'bruno', 3) ->> 'persi'), '2 p0 u0 t1 1', 'aggiungerne tre: uno si perde');
select is(pg_temp.dai(:'bruno', -3), '{"timbri": 2, "premi_pronti": 0, "persi": 0}'::jsonb, 'di nuovo due');

-- ---------------------------------------------------------------------------------------------
-- Il codice del cliente

select tests.come(:'anna');
select is(pg_temp.errore('select public.mio_codice_premio()'), 'premio_non_pronto', 'carta non piena: nessun codice');
select tests.come(:'marco');
select pg_temp.dai(:'anna', 6);
select tests.come(:'anna');
select public.mio_codice_premio() as k1 \gset
select ok(:'k1'::jsonb ->> 'codice' ~ '^[2-9A-HJ-NP-Z]{8}$', 'otto caratteri, senza 0, O, 1 e I');
select is((:'k1'::jsonb ->> 'scade_il')::timestamptz, now() + interval '2 minutes', 'due minuti');
select is(:'k1'::jsonb ->> 'premio_id', public.mia_carta() #>> '{premi_pronti,0,id}', 'per il premio più vecchio');
select public.mio_codice_premio() as k2 \gset
select :'k1'::jsonb ->> 'codice' as c1, :'k2'::jsonb ->> 'codice' as c2, :'k2'::jsonb ->> 'premio_id' as p1 \gset
select isnt(:'c1'::text, :'c2'::text, 'a ogni apertura cambia');
select tests.come_amministratore();
select is((select count(*)::int from private.codici_premio), 1, 'una riga per premio');

select tests.come(:'marco');
select is(pg_temp.errore(format('select public.salone_leggi_codice(%L)', :'c1')), 'codice_non_valido', 'riaprire_spegne_il_codice_di_prima');
select is(pg_temp.errore(format('select public.salone_usa_codice(%L)', :'c1')), 'codice_non_valido', 'e non si usa nemmeno');
select is((select array_agg(pg_temp.errore(format('select public.salone_leggi_codice(%L)', x))) from unnest(array[
  null, '', ' ', 'ABCDEFG', 'ABCDEFGHJ', 'ABCDEFG0', 'ABCDEFGO', 'ABCDEFG1', 'ABCDEFGI', 'https://example.com/ABCDEFGH',
  'galluccio:galluccio:ABCDEFGH', E'ABCD\nEFGÀ', repeat('A', 100000), ''' or 1=1 --', '%', '________']) x),
  array_fill('codice_non_valido'::text, array[16]), 'testi strani: codice_non_valido, mai un errore interno');

-- Passati i due minuti.
select pg_temp.passa(:'p1', interval '1 minute 59 seconds');
select is(public.salone_leggi_codice(lower(' galluccio:' || left(:'c2', 4) || '-' || right(:'c2', 4) || ' '))
  - 'premio_id' - 'numero',
  '{"cliente": "Anna R.", "sconto_percento": 20, "testo": "su un prodotto a scelta tra quelli in salone"}'::jsonb,
  'prefisso, spazi, trattini e minuscole non contano; solo il nome breve');
select is((pg_temp.codice(:'p1')).scade_il, now() + interval '5 minutes', 'dalla lettura cinque minuti');
select tests.come(:'anna');
select is(public.mio_codice_premio() ->> 'codice', :'c2', 'il_rinnovo_non_spegne_un_codice_letto');
select pg_temp.passa(:'p1', interval '3 minutes');
select tests.come(:'marco');
select public.salone_leggi_codice(:'c2') as letto \gset
select is((pg_temp.codice(:'p1')).scade_il, now() + interval '2 minutes', 'una seconda lettura non allunga');
select tests.come(:'anna');
select pg_temp.passa(:'p1', interval '2 minutes');
select tests.come(:'marco');
select is(array[pg_temp.errore(format('select public.salone_leggi_codice(%L)', :'c2')),
  pg_temp.errore(format('select public.salone_usa_codice(%L)', :'c2'))],
  array['codice_scaduto', 'codice_scaduto'], 'allo scadere esatto non vale più');
select tests.come(:'anna');
select public.mio_codice_premio() ->> 'codice' as c3 \gset
select isnt(:'c3'::text, :'c2'::text, 'scaduto anche dopo la lettura: codice nuovo');

-- ---------------------------------------------------------------------------------------------
-- Usare il codice

select tests.come(:'marco');
select public.salone_leggi_codice(:'c3') as letto \gset
select pg_temp.passa(:'p1', interval '4 minutes 59 seconds');
select is(public.salone_usa_codice(:'c3'), jsonb_build_object('usato_il', now(), 'ripetuta', false),
  'letto_in_tempo_si_applica_fino_a_cinque_minuti');
select is(pg_temp.conto(:'anna'), '0 p0 u1 t0', 'premio usato: la carta riparte da zero');
select is(public.salone_usa_codice(:'c3'), jsonb_build_object('usato_il', now(), 'ripetuta', true), 'ripetuta_dalla_stessa_persona');
select pg_temp.passa(:'p1', interval '1 hour');
select is(public.salone_usa_codice(:'c3') ->> 'ripetuta', 'true', 'anche se intanto il codice è scaduto');
select is(array[pg_temp.errore(format('select public.salone_leggi_codice(%L)', :'c3')),
  pg_temp.errore(format('select public.salone_usa_premio(%L)', :'p1'))],
  array['premio_gia_usato', 'premio_gia_usato'], 'rileggerlo o usarlo in un altro modo dice che è già usato');
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salone_usa_codice(%L)', :'c3')), 'premio_gia_usato', 'usato_da_un_altro');
create function pg_temp.dettaglio(k text) returns text language plpgsql as $$
declare
  d text;
begin
  perform public.salone_usa_codice(k);
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end;
$$;
select is((pg_temp.dettaglio(:'c3')::jsonb ->> 'usato_il')::timestamptz, now(), 'usato_da_un_altro_dice_quando');
select tests.come(:'marco');
select pg_temp.usato_da_tempo(:'p1', interval '5 minutes');
select is(pg_temp.errore(format('select public.salone_usa_codice(%L)', :'c3')), 'premio_gia_usato', 'dopo cinque minuti non è più una ripetizione');
select tests.come(:'anna');
select is(pg_temp.errore('select public.mio_codice_premio()'), 'premio_non_pronto', 'e finché non si riempie di nuovo non c''è un codice');
select tests.come(:'marco');
select pg_temp.dai(:'anna', 4);
select tests.come(:'anna');
select isnt(public.mio_codice_premio() ->> 'premio_id', :'p1', 'il codice dopo è per il premio dopo');

-- Una correzione disfa il premio mentre il cliente mostra il codice.
select public.mio_codice_premio() as k4 \gset
select :'k4'::jsonb ->> 'codice' as c4, :'k4'::jsonb ->> 'premio_id' as p2 \gset
select tests.come(:'marco');
select pg_temp.dai(:'anna', -2);
select is(array[pg_temp.errore(format('select public.salone_usa_codice(%L)', :'c4')),
  pg_temp.errore(format('select public.salone_usa_premio(%L)', :'p2')),
  pg_temp.errore(format('select public.salone_rimetti_premio(%L)', :'p2'))],
  array['codice_non_valido', 'premio_non_pronto', 'premio_non_pronto'], 'un premio disfatto non si usa in nessun modo');
select is(pg_temp.errore(format('select pg_temp.dai(%L, -4)', :'anna')), 'nessun_timbro', 'i timbri di un premio usato non si tolgono');

-- ---------------------------------------------------------------------------------------------
-- Dalla scheda, e rimettere

select pg_temp.dai(:'franco', 1);
select tests.come_amministratore();
select id as p3 from public.premi where carta_id = pg_temp.carta(:'franco') and stato = 'pronto' \gset
select tests.come(:'marco');
select is(public.salone_usa_premio(:'p3') ->> 'ripetuta', 'false', 'senza app il premio si usa dalla scheda');
select is(public.salone_usa_premio(:'p3') ->> 'ripetuta', 'true', 'doppio tocco: stesso esito');
select tests.come_amministratore();
select is((select modo || ' ' || (usato_da = :'marco')::text from public.premi where id = :'p3'), 'a_mano true', 'resta scritto come e da chi');
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salone_usa_premio(%L)', :'p3')), 'premio_gia_usato', 'un altro sa che è già usato');
select tests.come(:'marco');
select lives_ok(format('select public.salone_rimetti_premio(%L)', :'p3'), 'applicato per sbaglio: si rimette');
select is(pg_temp.conto(:'franco'), '0 p1 u0 t1', 'torna pronto');
select lives_ok(format('select public.salone_rimetti_premio(%L)', :'p3'), 'rimetterlo due volte va bene');
select is(array[pg_temp.errore('select public.salone_rimetti_premio(gen_random_uuid())'), pg_temp.errore('select public.salone_rimetti_premio(null)'),
  pg_temp.errore('select public.salone_usa_premio(gen_random_uuid())'), pg_temp.errore('select public.salone_usa_premio(null)')],
  array['non_trovato', 'parametri_non_validi', 'non_trovato', 'parametri_non_validi'], 'premi che non ci sono');

-- Il codice usato non torna buono quando il premio si rimette.
select public.salone_rimetti_premio(:'p1');
select is(pg_temp.errore(format('select public.salone_usa_codice(%L)', :'c3')), 'codice_non_valido', 'rimesso: il codice di prima non vale più');

-- Il limite: il barbiere entro i giorni della conferma, il proprietario sempre.
select public.salone_usa_premio(:'p3');
select pg_temp.usato_da_tempo(:'p3', interval '9 days');
select is(pg_temp.errore(format('select public.salone_rimetti_premio(%L)', :'p3')), 'oltre_limite', 'il barbiere dopo una settimana no');
select tests.come(:'luigi');
select lives_ok(format('select public.salone_rimetti_premio(%L)', :'p3'), 'il proprietario sì');

-- rimesso_la_carta_torna_piena: i timbri presi dopo si perdono, anche se intanto è nato un altro premio.
select public.salone_usa_premio(:'p3');
select pg_temp.dai(:'franco', 3);
select public.salone_rimetti_premio(:'p3');
select is(pg_temp.conto(:'franco'), '0 p1 u0 t1', 'rimesso_la_carta_torna_piena');
select is(pg_temp.errore(format('select pg_temp.dai(%L, 1)', :'franco')), 'carta_piena', 'e non ne prende altri');
select pg_temp.dai(:'franco', -3);
select is(pg_temp.conto(:'franco'), '0 p1 u0 t1', 'quei tre si possono ancora togliere');
select public.salone_usa_premio(:'p3');
select pg_temp.dai(:'franco', 5);
select public.salone_rimetti_premio(:'p3');
select is(pg_temp.conto(:'franco'), '0 p2 u0 t1', 'rimesso con un altro premio già pronto: restano tutti e due');
select public.salone_usa_premio(:'p3');
select is(pg_temp.conto(:'franco'), '0 p1 u1 t1', 'usato il più vecchio, la carta è ancora piena');
select public.salone_rimetti_premio(:'p3');

-- ---------------------------------------------------------------------------------------------
-- Generatore, pulizia, eliminazione

select tests.come_amministratore();
select ok((select count(distinct k) = 2000 and bool_and(k ~ '^[2-9A-HJ-NP-Z]{8}$')
  from (select private.codice_casuale() as k from generate_series(1, 2000)) x), 'duemila codici, tutti diversi e tutti validi');
select is((select count(distinct c)::int from (select private.codice_casuale() as k from generate_series(1, 500)) x,
  regexp_split_to_table(k, '') c), 32, 'e usano tutto l''alfabeto');

select tests.come(:'anna');
select public.mio_codice_premio() ->> 'premio_id' as p5 \gset
select tests.come(:'marco');
select public.salone_usa_premio(:'p3');
select tests.come_amministratore();
select private.pulisci_fedelta() as prima \gset
select is(:prima, 0, 'niente da pulire tra le cose recenti');
select pg_temp.passa(:'p5', interval '1 day 3 minutes');
select pg_temp.usato_da_tempo(:'p3', interval '24 months 1 day');
update private.movimenti_carta set creato_il = now() - interval '24 months 1 day' where richiesta = :'r1';
select is(private.pulisci_fedelta(), 3, 'la notte toglie il codice vecchio e i nomi di chi ha lavorato due anni fa');
select is((select usato_da::text || modo from public.premi where id = :'p3'), null, 'il nome non c''è più');
select is((select stato || modo from public.premi where id = :'p3'), 'usatoa_mano', 'ma il premio resta usato');
select is((select fatto_da is null and quantita = 2 from private.movimenti_carta where richiesta = :'r1'), true, 'e il movimento resta');
select is(private.pulisci_fedelta(), 0, 'la seconda volta non c''è altro');

select tests.come(:'anna');
select public.mio_codice_premio();
select tests.come_amministratore();
delete from auth.users where id = :'anna';
select is((select count(*)::int from private.codici_premio), 0, 'via l''account, via anche il codice');

select * from finish();
rollback;
