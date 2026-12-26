-- Avvisi: tabelle, funzioni del proprietario e del cliente (migrazione 0083, T5-03, T5-06): testi con il
-- nome, limiti di ogni campo, versioni, richieste ripetute, avvisi partiti e fermati, campanella,
-- scarico dei dati, pulizia e permessi. Chi li riceve e quando partono è nel test 0084.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from public.avvisi;

select no_plan();

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
begin
  execute comando;
  return 'nessuno';
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint;
  return case when codice = 'P0001' then suggerimento else codice end;
end;
$$;
grant execute on function pg_temp.errore(text) to anon, authenticated;

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('barbiere@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna", "consenso_promozioni": true}') as anna \gset
select tests.crea_utente('bea@example.com', '{"nome": "Bea", "consenso_promozioni": true}') as bea \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
select tests.assegna_ruolo(:'marco_utente', 'barbiere') \g /dev/null
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
select tests.collega_barbiere(:'marco', :'marco_utente') \g /dev/null
-- Un giorno qualunque alle 12 (ora del salone), tra 10 giorni: dentro gli orari di partenza.
select ((current_date + 10) + time '12:00') at time zone 'Europe/Rome' as mezzogiorno \gset

-- ---------------------------------------------------------------------------------------------
-- Il nome nei testi: nome_vuoto_senza_buchi

select is(private.con_nome(t, n), atteso, format('nome_vuoto_senza_buchi: %s con "%s"', t, coalesce(n, 'niente'))) from (values
  ('Tanti auguri, [nome]!', 'Marco', 'Tanti auguri, Marco!'),
  ('Tanti auguri, [nome]!', '', 'Tanti auguri!'),
  ('Tanti auguri [nome]!', null, 'Tanti auguri!'),
  ('[nome], ti aspettiamo', '  ', 'Ti aspettiamo'),
  ('Ciao [nome], come va? A presto, [nome].', 'Lia', 'Ciao Lia, come va? A presto, Lia.'),
  ('Ciao [nome], come va? A presto, [nome].', '', 'Ciao, come va? A presto.'),
  ('Ciao [nome]', '[nome]', 'Ciao [nome]'),
  ('Ciao [nome]', 'a\1$&b', 'Ciao a\1$&b'),
  ('Senza segnaposto', 'Marco', 'Senza segnaposto'),
  ('Ciao [Nome]', 'Marco', 'Ciao [Nome]'),
  ('[nome]', '', '')) x (t, n, atteso);

-- ---------------------------------------------------------------------------------------------
-- Avvisi pronti

select results_eq('select count(*)::int, count(*) filter (where attivo)::int from public.avvisi_automatici', 'values (5, 0)', 'cinque avvisi pronti, tutti spenti');
select tests.come(:'luigi');
select is(jsonb_path_query_array(public.salone_avvisi(), '$.pronti[*].tipo'), '["compleanno", "onomastico", "natale", "pasqua", "assenza"]', 'il gestionale li vede in ordine');
select is(public.salone_avvisi() - 'pronti' - 'adesso', '{"programmati": [], "conclusi": [], "email_al_giorno": 0, "avvisi_per_cliente": 2}'::jsonb, 'elenchi vuoti, email spente di partenza, due avvisi per cliente');
select tests.come_amministratore();
select aggiornato_il as v from public.avvisi_automatici where tipo = 'compleanno' \gset
select tests.come(:'luigi');
create function pg_temp.auto(tipo text, titolo text default 'Auguri, [nome]!', testo text default 'Buon compleanno dal salone.', azione text default null,
  ora text default '10:30', percento int default 20, giorni int default 30, settimane int default 5, attivo boolean default true)
returns text language sql as $$
  select pg_temp.errore(format('select public.salva_avviso_automatico(%L, %L, %L, %L, %L, %L, false, %L, %L, %L, %L)', tipo, attivo, titolo, testo, azione, ora, percento, giorni, settimane,
    (select x ->> 'versione' from jsonb_array_elements(public.salone_avvisi() -> 'pronti') x where x ->> 'tipo' = auto.tipo)))
$$;
select is(pg_temp.auto('compleanno', titolo => 'Au'), 'titolo_non_valido', 'titolo corto');
select is(pg_temp.auto('compleanno', titolo => repeat('a', 41)), 'titolo_non_valido', 'titolo lungo');
select is(pg_temp.auto('compleanno', titolo => '[nome]!'), 'titolo_non_valido', 'solo il nome: a chi non ce l''ha arriverebbe vuoto');
select is(pg_temp.auto('compleanno', titolo => 'Auguri' || chr(8203)), 'titolo_non_valido', 'caratteri invisibili');
select is(pg_temp.auto('compleanno', testo => 'Corto'), 'testo_non_valido', 'testo corto');
select is(pg_temp.auto('compleanno', testo => repeat('a', 161)), 'testo_non_valido', 'testo lungo');
select is(pg_temp.auto('compleanno', azione => 'compra'), 'parametri_non_validi', 'pulsante che non esiste');
select is(pg_temp.auto('compleanno', ora => o), 'ora_non_valida', 'ora ' || o) from unnest(array['08:59', '20:31', '09:00:30', '24:00']) o;
select is(pg_temp.auto('compleanno', percento => 4), 'sconto_non_valido', 'sconto 4%');
select is(pg_temp.auto('compleanno', percento => 51), 'sconto_non_valido', 'sconto 51%');
select is(pg_temp.auto('compleanno', percento => null), 'sconto_non_valido', 'senza sconto');
select is(pg_temp.auto('compleanno', giorni => 91), 'sconto_non_valido', 'valido 91 giorni');
select is(pg_temp.auto('assenza', settimane => 2), 'settimane_non_valide', 'due settimane');
select is(pg_temp.auto('assenza', settimane => 27), 'settimane_non_valide', 'ventisette settimane');
select is(pg_temp.auto('altro'), 'non_trovato', 'un avviso che non esiste');
select is(pg_temp.errore(format('select public.salva_avviso_automatico(%L, true, %L, %L, null, %L, false, 15, 30, null, %L)', 'compleanno', 'Auguri!', 'Buon compleanno dal salone.', '09:00', '2020-01-01')),
  'contenuto_cambiato', 'versione vecchia');
select is(pg_temp.errore('select public.salva_avviso_automatico(null, null, null, null, null, null, null, null, null, null, null)'), 'parametri_non_validi', 'tutto vuoto');
select public.salva_avviso_automatico('compleanno', true, ' Auguri,  [nome]! ', 'Buon compleanno dal salone.', 'prenota', '10:30', true, 20, 45, 9, :'v') as a \gset
select is((:'a'::jsonb) - 'versione', '{"tipo": "compleanno", "attivo": true, "titolo": "Auguri, [nome]!", "testo": "Buon compleanno dal salone.", "azione": "prenota", "ora": "10:30",
  "email": true, "sconto_percento": 20, "sconto_giorni": 45, "settimane": null}'::jsonb, 'salvato, con gli spazi sistemati e senza le settimane, che non lo riguardano');
select tests.come_amministratore();
select attivo_da as acceso from public.avvisi_automatici where tipo = 'compleanno' \gset
select tests.come(:'luigi');
select is(pg_temp.auto('compleanno', titolo => 'Tanti auguri!'), 'nessuno', 'cambiare il testo');
select tests.come_amministratore();
select is(attivo_da, :'acceso'::timestamptz, 'non cambia da quando è acceso') from public.avvisi_automatici where tipo = 'compleanno';
select tests.come(:'luigi');
select is(pg_temp.auto('compleanno', ora => '09:00'), 'nessuno', 'cambiare l''ora');
select tests.come_amministratore();
select ok(attivo_da > :'acceso'::timestamptz, 'invece sì: un''ora già passata non fa partire oggi') from public.avvisi_automatici where tipo = 'compleanno';
select tests.come(:'luigi');
select is(pg_temp.auto('compleanno', attivo => false), 'nessuno', 'spegnere');
select tests.come_amministratore();
select is(attivo_da, null, 'da spento non ha una data') from public.avvisi_automatici where tipo = 'compleanno';

-- ---------------------------------------------------------------------------------------------
-- Avvisi scritti a mano

select tests.come(:'luigi');
create function pg_temp.scrivi(quando text, a_chi text default 'tutti', settimane text default null, barbiere text default null, avviso text default null,
  versione text default null, titolo text default 'Posti liberi oggi', richiesta uuid default gen_random_uuid())
returns text language sql as $$
  select pg_temp.errore(format('select public.salva_avviso(%L, %L, %L, null, false, %L, %L, %L, %L, %L, %L)', avviso, titolo, 'Ciao [nome], oggi c''è posto.', a_chi, settimane, barbiere, quando, richiesta, versione))
$$;
select gen_random_uuid() as r \gset
select public.salva_avviso(null, ' Posti  liberi', 'Ciao [nome], oggi c''è posto.', 'prenota', true, 'tutti', 12, :'marco', :'mezzogiorno', :'r') as a \gset
select (:'a'::jsonb) ->> 'id' as avviso, (:'a'::jsonb) ->> 'versione' as v \gset
select is((:'a'::jsonb) - 'id' - 'versione' - 'creato_il' - 'invia_il', '{"titolo": "Posti liberi", "testo": "Ciao [nome], oggi c''è posto.", "azione": "prenota", "email": true, "a_chi": "tutti",
  "settimane": null, "barbiere_id": null, "barbiere": null, "stato": "programmato", "inviati": 0, "saltati": 0, "concluso_il": null}'::jsonb,
  'programmato: settimane e barbiere restano solo se servono');
select is(((:'a'::jsonb) ->> 'invia_il')::timestamptz, :'mezzogiorno'::timestamptz, 'all''ora scelta');
select is(public.salva_avviso(null, 'Altro titolo', 'Un altro testo qualunque.', null, false, 'tutti', null, null, :'mezzogiorno', :'r'), :'a'::jsonb, 'richiesta ripetuta: l''avviso già salvato');
select is(pg_temp.scrivi(:'mezzogiorno', richiesta => null), 'parametri_non_validi', 'senza richiesta non si crea');
select is(pg_temp.scrivi(:'mezzogiorno', a_chi => 'qualcuno'), 'parametri_non_validi', 'destinatari sconosciuti');
select is(pg_temp.scrivi(:'mezzogiorno', titolo => 'No'), 'titolo_non_valido', 'titolo corto');
select is(pg_temp.scrivi(:'mezzogiorno', a_chi => 'assenti', settimane => s), 'settimane_non_valide', 'settimane ' || coalesce(s, 'mancanti')) from unnest(array['2', '41', null]) s;
select is(pg_temp.scrivi(:'mezzogiorno', a_chi => 'barbiere', barbiere => b), 'barbiere_non_valido', 'barbiere ' || coalesce('inesistente', 'mancante')) from unnest(array[gen_random_uuid()::text, null]) b;
select is(pg_temp.scrivi((now() - interval '1 hour')::text), 'data_passata', 'un''ora fa');
select is(pg_temp.scrivi((:'mezzogiorno'::timestamptz + interval '13 months')::text), 'data_troppo_lontana', 'tra più di 12 mesi');
select is(pg_temp.scrivi('infinity'), 'data_troppo_lontana', 'mai');
select is(pg_temp.scrivi('-infinity'), 'data_passata', 'da sempre');
select is(pg_temp.scrivi((((current_date + 10) + o::time) at time zone 'Europe/Rome')::text), atteso, 'alle ' || o)
from (values ('08:59', 'ora_non_valida'), ('09:00', 'nessuno'), ('20:30', 'nessuno'), ('20:31', 'ora_non_valida')) x (o, atteso);
-- "Invia adesso": vale solo se tra cinque minuti è ancora orario.
select is(pg_temp.scrivi(null), case when (clock_timestamp() + interval '5 minutes') at time zone 'Europe/Rome' - ((clock_timestamp() + interval '5 minutes') at time zone 'Europe/Rome')::date
  between interval '9 hours' and interval '20 hours 30 minutes' then 'nessuno' else 'ora_non_valida' end, 'adesso, che vuol dire tra cinque minuti');
select is((public.salva_avviso(:'avviso', 'Titolo nuovo', 'Ciao [nome], oggi c''è posto.', null, false, 'assenti', 6, null, :'mezzogiorno', null, :'v')) ->> 'settimane', '6', 'cambiato prima che parta');
select is(pg_temp.scrivi(:'mezzogiorno', avviso => :'avviso', versione => :'v'), 'contenuto_cambiato', 'versione vecchia');
select is(pg_temp.scrivi(:'mezzogiorno', avviso => gen_random_uuid()::text, versione => :'v'), 'non_trovato', 'avviso che non c''è');
select tests.come_amministratore();
insert into public.avvisi (titolo, testo, a_chi, invia_il, richiesta)
select 'Riempitivo', 'Un testo qualunque.', 'tutti', :'mezzogiorno', gen_random_uuid() from generate_series(1, 20 - (select count(*)::int from public.avvisi where stato = 'programmato'));
select tests.come(:'luigi');
select is(pg_temp.scrivi(:'mezzogiorno'), 'troppi_avvisi', 'il ventunesimo in attesa');
select is(jsonb_array_length(public.salone_avvisi() -> 'programmati'), 20, 'e in elenco sono venti');

-- Un barbiere con un avviso a suo nome non si elimina.
select tests.come_amministratore();
delete from public.avvisi where titolo = 'Riempitivo';
select tests.come(:'luigi');
select is(pg_temp.scrivi(:'mezzogiorno', a_chi => 'barbiere', barbiere => :'marco'), 'nessuno', 'ai clienti di un barbiere');
select ok(pg_temp.errore(format('delete from public.barbieri where id = %L', :'marco')) in ('23503', '23001'), 'un barbiere con un avviso a suo nome non si elimina: si spegne');

-- ---------------------------------------------------------------------------------------------
-- Fermare

select tests.come_amministratore();
update public.avvisi set stato = 'in_invio', inviati = 2, saltati = 3, fatti_fino_a = :'bea' where id = :'avviso';
select aggiornato_il as v from public.avvisi where id = :'avviso' \gset
insert into public.avvisi_ricevuti (cliente_id, avviso_id, titolo, testo, scade_il, creato_il, letto_il) values
  (:'anna', :'avviso', 'Titolo nuovo', 'Ciao Anna, oggi c''è posto.', now() + interval '3 days', now() - interval '2 minutes', now()),
  (:'bea', :'avviso', 'Titolo nuovo', 'Ciao Bea, oggi c''è posto.', now() + interval '3 days', now() - interval '2 minutes', null);
select tests.come(:'luigi');
select is(pg_temp.scrivi(:'mezzogiorno', avviso => :'avviso', versione => :'v'), 'avviso_partito', 'un avviso partito non si cambia');
select is(pg_temp.errore(format('select public.annulla_avviso(%L, %L)', :'avviso', '2020-01-01')), 'contenuto_cambiato', 'versione vecchia');
select is((public.annulla_avviso(:'avviso', :'v') - 'concluso_il') -> 'inviati', '1', 'fermato: conta solo chi l''ha letto');
select is(public.annulla_avviso(:'avviso', :'v') ->> 'stato', 'annullato', 'fermarlo due volte non è un errore');
select is(jsonb_path_query_array(public.salone_avvisi(), '$.conclusi[*].titolo'), '["Titolo nuovo"]', 'ora è tra i conclusi');
select tests.come(:'bea');
select is(public.miei_avvisi() - 'adesso', '{"da_leggere": 0, "avvisi": []}'::jsonb, 'chi non l''aveva letto non lo trova più');
select tests.come(:'anna');
select is(jsonb_array_length(public.miei_avvisi() -> 'avvisi'), 1, 'chi l''aveva letto lo tiene');
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.annulla_avviso(%L, now())', gen_random_uuid())), 'non_trovato', 'avviso che non c''è');
select tests.come_amministratore();
update public.avvisi set stato = 'inviato' where id = :'avviso';
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.annulla_avviso(%L, now())', :'avviso')), 'avviso_concluso', 'un avviso inviato non si annulla');

-- ---------------------------------------------------------------------------------------------
-- Campanella

select tests.come_amministratore();
delete from public.avvisi_ricevuti;
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il, creato_il, sconto_percento, sconto_fino_al)
select :'anna', 'natale', current_date - i, 'Avviso ' || i, 'Un testo qualunque.', now(), now() - i * interval '1 day', 15, current_date from generate_series(0, 60) i;
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il, creato_il) values
  (:'bea', 'natale', current_date, 'Per Bea', 'Un testo qualunque.', now(), now() - interval '1 hour'),
  (:'bea', 'pasqua', current_date, 'Vecchio', 'Un testo qualunque.', now(), now() - interval '91 days');
select tests.come(:'anna');
select is(jsonb_array_length(public.miei_avvisi() -> 'avvisi'), 50, 'al più cinquanta');
select is((public.miei_avvisi() #> '{avvisi,0}') - 'id' - 'creato_il' - 'sconto_fino_al', '{"tipo": "natale", "titolo": "Avviso 0", "testo": "Un testo qualunque.", "azione": null, "sconto_percento": 15, "letto": false}'::jsonb, 'dal più recente');
select ok(public.miei_avvisi()::text !~ 'Bea', 'solo i propri');
select array_agg(a ->> 'id') as mostrati from (select a from jsonb_array_elements(public.miei_avvisi() -> 'avvisi') with ordinality x (a, n) where n > 10) x \gset
select public.segna_avvisi_letti(:'mostrati');
select is((public.miei_avvisi() ->> 'da_leggere')::int, 10, 'letti quelli mostrati: gli altri, anche più vecchi, restano da leggere');
select is(pg_temp.errore('select public.segna_avvisi_letti(null)'), 'parametri_non_validi', 'senza elenco');
select is(pg_temp.errore('select public.segna_avvisi_letti(array_fill(gen_random_uuid(), array[101]))'), 'parametri_non_validi', 'né con più di cento');
select tests.come_amministratore();
select id as di_bea from public.avvisi_ricevuti where titolo = 'Per Bea' \gset
select tests.come(:'anna');
select public.segna_avvisi_letti(array[:'di_bea']::uuid[]);
select tests.come(:'bea');
select is(jsonb_path_query_array(public.miei_avvisi(), '$.avvisi[*].titolo'), '["Per Bea"]', 'oltre 90 giorni non si vede più');
select is((public.miei_avvisi() ->> 'da_leggere')::int, 1, 'e quelli di Anna non segnano i suoi');
select is(jsonb_path_query_array(public.esporta_miei_dati(), '$.avvisi_ricevuti[*].titolo'), '["Vecchio", "Per Bea"]', 'nello scarico dei dati ci sono tutti i propri');
select is(public.esporta_miei_dati() #>> '{avvisi_ricevuti,1,giorno}', current_date::text, 'con il giorno a cui si riferiscono');
select ok(public.esporta_miei_dati() ?& array['ultimi_auguri_il', 'avvisi_telegram', 'consensi'], 'con l''ultimo augurio, e il resto dov''era');
select tests.come_amministratore();
select is(private.pulisci_avvisi_ricevuti(), 1, 'la pulizia toglie quelli oltre i 90 giorni');
select is(private.pulisci_avvisi_ricevuti(), 0, 'e basta');
-- Lo sconto di 90 giorni vale fino a sera dell'ultimo giorno: l'avviso da mostrare resta fino ad allora.
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il, creato_il, sconto_percento, sconto_fino_al)
select :'bea', 'compleanno', o, 'Auguri ' || o, 'Un testo qualunque.', now(), now() - interval '90 days 1 minute', 15, f
from (values (current_date - 90, current_date + 1), (current_date - 91, current_date - 3)) x (o, f);
select tests.come(:'bea');
select is(jsonb_array_length(public.miei_avvisi() -> 'avvisi'), 2, 'uno sconto ancora valido si vede anche dopo 90 giorni, uno finito no');
select tests.come_amministratore();
select is(private.pulisci_avvisi_ricevuti(), 1, 'e la pulizia toglie solo quello finito');
insert into private.auguri_compleanno values (:'bea', current_date);
select tests.come(:'bea');
select is(public.esporta_miei_dati() ->> 'ultimi_auguri_il', current_date::text, 'la persona ritrova il suo ultimo augurio');
select tests.come(:'bea');
select lives_ok('select public.elimina_account()', 'chi ha degli avvisi elimina l''account');
select tests.come_amministratore();
select is((select count(*)::int from public.avvisi_ricevuti where cliente_id = :'bea') + (select count(*)::int from private.auguri_compleanno), 0, 'e gli avvisi con lui');

-- ---------------------------------------------------------------------------------------------
-- Permessi

create temp table comandi (n text, c text);
grant select on comandi to anon, authenticated;
insert into comandi values
  ('salone_avvisi', 'select public.salone_avvisi()'),
  ('salva_avviso_automatico', $$select public.salva_avviso_automatico('natale', true, 'Auguri a tutti', 'Buon Natale a tutti voi.', null, '09:00', false, null, null, null, now())$$),
  ('salva_avviso', $$select public.salva_avviso(null, 'Titolo', 'Un testo qualunque.', null, false, 'tutti', null, null, now(), gen_random_uuid())$$),
  ('annulla_avviso', 'select public.annulla_avviso(gen_random_uuid(), now())'),
  ('avvisi', 'select 1 from public.avvisi'), ('avvisi_automatici', 'update public.avvisi_automatici set attivo = true'),
  ('avvisi_ricevuti', 'select 1 from public.avvisi_ricevuti'), ('scrittura', 'delete from public.avvisi_ricevuti'),
  ('chi ha avuto gli auguri', 'select 1 from private.auguri_compleanno');
select tests.come(:'anna');
select is(pg_temp.errore(c), '42501', 'cliente rifiutato: ' || n) from comandi;
select tests.come(:'marco_utente');
select is(pg_temp.errore(c), '42501', 'barbiere rifiutato: ' || n) from comandi;
select tests.come_anonimo();
select is(pg_temp.errore(c), '42501', 'visitatore rifiutato: ' || n) from comandi;
select is(pg_temp.errore(c), '42501', 'visitatore rifiutato: ' || c) from unnest(array['select public.miei_avvisi()', $$select public.segna_avvisi_letti('{}')$$]) c;
select tests.come(:'luigi');
select is(pg_temp.errore(c), '42501', 'nemmeno il proprietario tocca le tabelle: ' || n) from comandi where c !~ 'public.sal|annulla';

select * from finish();
rollback;
