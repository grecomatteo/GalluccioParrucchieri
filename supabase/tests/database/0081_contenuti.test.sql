-- Lavori, prodotti e categorie (migrazione 0081, F1-15, T5-08, T5-09): chi legge e cosa, nessuna
-- scrittura diretta, i file del bucket, le pagine, i vincoli e l'eliminazione dell'account.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from public.lavori;
delete from public.prodotti;
delete from public.categorie;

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
-- Un file già caricato nel bucket, come lo lascia il servizio Storage.
create function pg_temp.carica(percorso text, da interval default '0', bucket text default 'salone-pubblico')
returns text
language sql
security definer
as $$
  insert into storage.objects (bucket_id, name, created_at) values (bucket, percorso, now() - da) returning name
$$;
grant execute on function pg_temp.errore(text), pg_temp.carica(text, interval, text) to anon, authenticated;

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
select tests.assegna_ruolo(:'marco_utente', 'barbiere') \g /dev/null
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.barbieri (nome) values ('Andrea') returning id as andrea \gset
insert into public.barbieri (nome, attivo) values ('Ex', false) returning id as ex \gset
select tests.collega_barbiere(:'marco', :'marco_utente');

insert into public.categorie (ambito, nome, ordine) values ('lavori', 'Sfumature', 1) returning id as sfumature \gset
insert into public.categorie (ambito, nome, ordine) values ('lavori', 'Barba', 2) returning id as barba \gset
insert into public.categorie (ambito, nome, ordine) values ('vetrina', 'Capelli', 2) returning id as capelli \gset
insert into public.categorie (ambito, nome, ordine) values ('vetrina', 'Barba', 1) returning id as r_barba \gset
insert into public.lavori (file, larghezza, altezza, categoria_id, barbiere_id, persona, consenso_da, consenso_il, visibile, creato_il, richiesta) values
  ('lavori/uno.webp', 1080, 1440, :'sfumature', :'marco', 'consenso', :'luigi', now(), true, now() - interval '3 hours', gen_random_uuid()),
  ('lavori/due.webp', 1080, 1440, :'barba', :'andrea', 'nessuno', null, null, true, now() - interval '2 hours', gen_random_uuid()),
  ('lavori/tre.webp', 1080, 1440, :'barba', :'ex', 'nessuno', null, null, true, now() - interval '1 hour', gen_random_uuid()),
  ('lavori/nascosto.webp', 1080, 1440, :'barba', :'marco', 'nessuno', null, null, false, now(), gen_random_uuid());
insert into public.prodotti (foto, larghezza, altezza, nome, prezzo_centesimi, quantita, unita, categoria_id, visibile, ordine, richiesta) values
  ('prodotti/cera.webp', 900, 900, 'Cera', 1400, 100, 'ml', :'capelli', true, 2, gen_random_uuid()),
  ('prodotti/olio.webp', 900, 900, 'Olio', 990, 75.5, 'g', :'r_barba', true, 3, gen_random_uuid()),
  ('prodotti/spazzola.webp', 900, 900, 'Spazzola', 700, null, 'pezzo', :'r_barba', true, 1, gen_random_uuid()),
  ('prodotti/nascosto.webp', 900, 900, 'Nascosto', 700, null, 'pezzo', :'r_barba', false, 0, gen_random_uuid());

create function pg_temp.visti() returns text language sql as $$
  select coalesce(string_agg(l ->> 'file', ',' order by n), '') from jsonb_array_elements(public.elenco_lavori(null, null, null) -> 'lavori') with ordinality x (l, n)
$$;
create function pg_temp.scritture(chi text) returns setof text language sql as $$
  select is(pg_temp.errore(c), '42501', chi || ' non scrive: ' || c) from unnest(array[
    'insert into public.lavori default values', 'update public.lavori set visibile = false', 'delete from public.lavori',
    'insert into public.prodotti default values', 'update public.prodotti set prezzo_centesimi = 1', 'delete from public.prodotti',
    'insert into public.categorie default values', 'update public.categorie set attiva = false', 'delete from public.categorie']) c
$$;

-- ---------------------------------------------------------------------------------------------
-- Chi legge

-- anon_non_legge_il_permesso
select tests.come_anonimo();
select is(pg_temp.errore(format('select %I from public.lavori', k)), '42501', 'anon_non_legge_il_permesso: ' || k)
from unnest(array['persona', 'consenso_da', 'consenso_il', 'richiesta', 'visibile']) k;
select is(pg_temp.errore('select richiesta from public.prodotti'), '42501', 'né la richiesta di un prodotto');
select is(pg_temp.errore('select id, file, larghezza, altezza, categoria_id, barbiere_id, creato_il from public.lavori'), 'nessuno', 'le colonne da mostrare sì');
select ok(public.elenco_lavori(null, null, null)::text !~ 'consenso|persona|richiesta|Luigi', 'e le funzioni pubbliche non lo dicono');
select ok(public.contenuti_home()::text !~ 'consenso|persona|richiesta|Luigi', 'nemmeno la Home');
select pg_temp.scritture('il visitatore');

-- lavoro_nascosto_o_categoria_spenta_non_si_vede
select is(pg_temp.visti(), 'lavori/tre.webp,lavori/due.webp,lavori/uno.webp', 'dal più recente, senza il nascosto');
select is((select count(*)::int from public.lavori), 3, 'nemmeno dalla tabella');
select is((public.elenco_lavori(null, null, null) #> '{lavori,1}') - 'id' - 'creato_il',
  jsonb_build_object('tipo', 'foto', 'file', 'lavori/due.webp', 'copertina', null, 'larghezza', 1080, 'altezza', 1440, 'durata_secondi', null,
    'categoria_id', :'barba', 'categoria', 'Barba', 'barbiere_id', :'andrea', 'barbiere', 'Andrea'), 'le chiavi di un lavoro');
select is(public.elenco_lavori(null, null, null) #> '{lavori,0,barbiere}', 'null'::jsonb, 'barbiere spento: il lavoro si vede senza il suo nome');
select is(jsonb_path_query_array(public.elenco_lavori(null, null, null), '$.barbieri[*].nome'), '["Andrea", "Marco"]', 'e non è un filtro');
select is(public.elenco_lavori(null, :'ex', null) -> 'lavori', '[]'::jsonb, 'nemmeno chiedendolo per id');
select is(public.elenco_lavori(null, :'ex', null) -> 'categorie', '[]'::jsonb, 'e non si offrono categorie che sarebbero vuote');
select is(jsonb_path_query_array(public.elenco_lavori(null, :'marco', null), '$.categorie[*].nome'), '["Sfumature"]', 'filtri: solo le categorie che hanno lavori visibili di quel barbiere');
select is(jsonb_path_query_array(public.elenco_vetrina(), '$.prodotti[*].nome'), '["Spazzola", "Cera", "Olio"]', 'la vetrina nell''ordine del salone, senza i nascosti');
select is((public.elenco_vetrina() #> '{prodotti,1}') - 'id', jsonb_build_object('foto', 'prodotti/cera.webp', 'larghezza', 900, 'altezza', 900, 'nome', 'Cera', 'descrizione', '',
  'prezzo_centesimi', 1400, 'quantita', 100, 'unita', 'ml', 'categoria_id', :'capelli', 'categoria', 'Capelli'), 'le chiavi di un prodotto');
select is(jsonb_path_query_array(public.elenco_vetrina(), '$.reparti[*].nome'), '["Barba", "Capelli"]', 'i reparti in ordine');
select is(jsonb_path_query_array(public.contenuti_home(), '$.prodotti[*].nome'), '["Spazzola", "Cera", "Olio"]', 'in Home nello stesso ordine');

select tests.come(:'anna');
select is(pg_temp.errore('select persona from public.lavori'), '42501', 'nemmeno un cliente legge il permesso');
select pg_temp.scritture('il cliente');
select tests.come(:'marco_utente');
select pg_temp.scritture('il barbiere');
select tests.come(:'luigi');
select is(pg_temp.visti(), 'lavori/tre.webp,lavori/due.webp,lavori/uno.webp', 'il proprietario nelle pagine pubbliche vede quello che vedono i clienti');
select is(public.elenco_lavori(null, null, null) #> '{lavori,0,barbiere}', 'null'::jsonb, 'anche lui senza il nome del barbiere spento');
select is(pg_temp.errore('select consenso_da from public.lavori'), '42501', 'il permesso lo legge solo dalle sue funzioni');
select pg_temp.scritture('il proprietario, senza funzioni,');

select tests.come_amministratore();
update public.categorie set attiva = false where id in (:'barba', :'r_barba');
select tests.come_anonimo();
select is(pg_temp.visti(), 'lavori/uno.webp', 'categoria spenta: i suoi lavori non si vedono');
select is((select count(*)::int from public.lavori) || ',' || (select count(*)::int from public.prodotti), '1,1', 'nemmeno dalle tabelle');
select is(jsonb_path_query_array(public.contenuti_home(), '$.prodotti[*].nome'), '["Cera"]', 'né in Home');
select is((select count(*)::int from public.categorie), 2, 'la categoria spenta non si legge');
select tests.come_amministratore();
update public.categorie set attiva = id in (:'barba', :'r_barba');
delete from public.prodotti where categoria_id = :'r_barba';
delete from public.lavori where categoria_id = :'barba';
select tests.come_anonimo();
select is(public.contenuti_home(), '{"lavori": [], "prodotti": []}'::jsonb, 'niente da mostrare: elenchi vuoti, mai null');
select is(public.elenco_vetrina(), '{"reparti": [], "prodotti": []}'::jsonb, 'anche in vetrina');
select tests.come_amministratore();
update public.categorie set attiva = true;

-- Un barbiere eliminato e una categoria usata.
delete from public.barbieri where id = :'marco';
select is((select barbiere_id from public.lavori where file = 'lavori/uno.webp'), null, 'barbiere eliminato: il lavoro resta senza autore');
select ok(pg_temp.errore(format('delete from public.categorie where id = %L', :'sfumature')) in ('23503', '23001'), 'categoria_usata_non_si_elimina, nemmeno dal server');

-- Un tipo di taglio non è un reparto; il permesso di chi compare va sempre scelto.
create function pg_temp.lavoro(valori text) returns text language sql as $$
  select pg_temp.errore('insert into public.lavori (file, larghezza, altezza, richiesta, categoria_id' || valori || ')')
$$;
select is(pg_temp.lavoro(format(', persona) values (''lavori/a.webp'', 1, 1, gen_random_uuid(), %L, ''nessuno''', :'capelli')), '23503', 'un lavoro non sta in un reparto');
select is(pg_temp.errore(format('update public.prodotti set categoria_id = %L', :'sfumature')), '23503', 'un prodotto non sta in un tipo di taglio');
select ok(pg_temp.errore(format($$update public.categorie set ambito = 'vetrina', nome = 'Altro' where id = %L$$, :'sfumature')) in ('23503', '23001'), 'una categoria usata non cambia ambito');
select is(pg_temp.lavoro(format(') values (''lavori/a.webp'', 1, 1, gen_random_uuid(), %L', :'sfumature')), '23502', 'senza_scelta_sul_permesso_non_si_pubblica');
select is(pg_temp.lavoro(format(', persona) values (''lavori/a.webp'', 1, 1, gen_random_uuid(), %L, ''forse''', :'sfumature')), '23514', 'né con una scelta inventata');
select ok(not private.testo_leggibile(repeat(chr(160), 2), 2, 30), 'due spazi non separabili non sono un nome');

-- ---------------------------------------------------------------------------------------------
-- File

select pg_temp.carica(x) from unnest(array['lavori/uno.webp', 'prodotti/cera.webp', 'lavori/libera.webp', 'lavori/mai.webp', 'barbieri/libera.webp']) x \g /dev/null
select set_config('storage.allow_delete_query', 'true', true) \g /dev/null
update public.lavori set visibile = false;
select tests.come(:'luigi');
delete from storage.objects where name in ('lavori/uno.webp', 'prodotti/cera.webp', 'lavori/libera.webp', 'barbieri/libera.webp');
select is((select string_agg(name, ',' order by name) from storage.objects where name ~ '(uno|cera|libera).webp$'), 'lavori/uno.webp,prodotti/cera.webp',
  'un file in uso non si cancella, nemmeno di un lavoro nascosto; uno libero sì');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'prodotti/dal-telefono.webp'), ('salone-pubblico', 'lavori/dal-telefono.webp')$$, 'il proprietario carica nelle due cartelle nuove');
select is(pg_temp.errore(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'salone-pubblico', p)), '42501', 'percorso_fuori_cartella_rifiutato: ' || p)
from unnest(array['lavori/../x.webp', 'lavori/x.mp4', 'altro/x.webp', 'lavori/a/b.webp', 'Lavori/x.webp', 'lavori/.webp', 'lavori/x.webp ', '/lavori/x.webp']) p;
select tests.come(:'marco_utente');
delete from storage.objects where name = 'lavori/mai.webp';
select is(pg_temp.errore($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'lavori/barbiere.webp')$$), '42501', 'il barbiere non carica');
select tests.come_anonimo();
select is(pg_temp.errore($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'prodotti/anonimo.webp')$$), '42501', 'il visitatore non carica');
select tests.come_amministratore();
select is((select count(*)::int from storage.objects where name = 'lavori/mai.webp'), 1, 'e il barbiere non cancella');

-- ---------------------------------------------------------------------------------------------
-- pagine_senza_doppioni_ne_buchi: 60 lavori, molti con la stessa data

select tests.come_amministratore();
delete from public.lavori;
insert into public.lavori (tipo, file, larghezza, altezza, categoria_id, barbiere_id, persona, richiesta, creato_il)
select 'foto', 'lavori/p' || i || '.webp', 100, 100, case when i % 2 = 0 then :'barba'::uuid else :'sfumature'::uuid end, case when i % 3 = 0 then :'andrea'::uuid end,
       'nessuno', gen_random_uuid(), now() - (i / 10) * interval '1 day'
from generate_series(1, 60) i;
create function pg_temp.pagine(categoria uuid, barbiere uuid) returns table (pagina int, file text) language plpgsql as $$
declare
  dopo jsonb;
  risposta jsonb;
begin
  for n in 1..10 loop
    risposta := public.elenco_lavori(categoria, barbiere, dopo);
    return query select n, l ->> 'file' from jsonb_array_elements(risposta -> 'lavori') l;
    dopo := risposta -> 'dopo';
    exit when dopo = 'null'::jsonb;
  end loop;
end;
$$;
select tests.come_anonimo();
select results_eq('select pagina, count(*)::int from pg_temp.pagine(null, null) group by 1 order by 1', 'values (1, 24), (2, 24), (3, 12)', 'pagine da 24');
select is((select count(distinct file)::int from pg_temp.pagine(null, null)), 60, 'pagine_senza_doppioni_ne_buchi');
select is((select count(distinct file)::int from pg_temp.pagine(:'barba', :'andrea')), 10, 'anche con i due filtri');
select is(jsonb_path_query_array(public.elenco_lavori(:'barba', :'andrea', null), '$.categorie[*].nome'), '["Sfumature", "Barba"]', 'con un barbiere scelto si offrono i suoi tipi di taglio');
select is(public.elenco_lavori(null, null, '{"creato_il": "2020-01-01T00:00:00Z", "id": "00000000-0000-0000-0000-000000000000"}'),
  '{"lavori": [], "dopo": null, "categorie": null, "barbieri": null}'::jsonb, 'oltre la fine; i filtri arrivano solo con la prima pagina');
select is(public.elenco_lavori(gen_random_uuid(), null, null) -> 'lavori', '[]'::jsonb, 'categoria che non esiste');
select is(pg_temp.errore(format('select public.elenco_lavori(null, null, %L)', d)), 'parametri_non_validi', 'segnalibro malformato: ' || d)
from unnest(array['{}', '[]', '1', '"x"', '{"creato_il": "ieri mattina", "id": "x"}', '{"creato_il": "2026-01-01", "id": "x"}', '{"creato_il": null, "id": null}']) d;
select is(jsonb_array_length(public.contenuti_home() -> 'lavori'), 10, 'in Home gli ultimi dieci');

-- ---------------------------------------------------------------------------------------------
-- Le regole tengono anche senza le funzioni

select tests.come_amministratore();
select is(pg_temp.errore(format('insert into public.lavori (tipo, file, copertina, larghezza, altezza, durata_secondi, categoria_id, persona, consenso_il, richiesta) values (%s, 1, 1, %s, %L, %s, %L)',
  a, b, :'barba', c, gen_random_uuid())), '23514', 'vincolo: ' || d)
from (values
  ($$'foto', 'lavori/a.webp', 'lavori/b.webp'$$, 'null', $$'nessuno', null$$, 'foto con la copertina'),
  ($$'foto', 'lavori/a.webp', null$$, '10', $$'nessuno', null$$, 'foto con la durata'),
  ($$'video', 'lavori/a.mp4', null$$, '10', $$'nessuno', null$$, 'video senza copertina'),
  ($$'video', 'lavori/a.mp4', 'lavori/b.webp'$$, '31', $$'nessuno', null$$, 'video di 31 secondi'),
  ($$'video', 'lavori/a.webp', 'lavori/b.webp'$$, '10', $$'nessuno', null$$, 'video che è una foto'),
  ($$'foto', 'lavori/a.webp', null$$, 'null', $$'consenso', null$$, 'permesso senza data'),
  ($$'foto', 'lavori/a.webp', null$$, 'null', $$'nessuno', now()$$, 'data senza permesso'),
  ($$'foto', 'prodotti/a.webp', null$$, 'null', $$'nessuno', null$$, 'cartella sbagliata')) x (a, b, c, d);

create function pg_temp.prodotto(valori text) returns text language sql as $$
  select pg_temp.errore(format('insert into public.prodotti (nome, descrizione, prezzo_centesimi, quantita, unita, foto, larghezza, altezza, categoria_id, richiesta) values (%s, %L, 1, 1, (select id from public.categorie where ambito = %L limit 1), gen_random_uuid())',
    valori, 'prodotti/prova.webp', 'vetrina'))
$$;
select is(pg_temp.prodotto(v), '23514', 'vincolo di un prodotto: ' || d) from (values
  ($$'Olio', '', 990, null, 'ml'$$, 'prodotto_senza_quantita_ne_pezzo_rifiutato'),
  ($$'Olio', '', 990, 75, 'pezzo'$$, 'a pezzo con una quantità'),
  ($$'Olio', '', 990, 0, 'ml'$$, 'quantità zero'),
  ($$'Olio', '', 990, 'NaN', 'ml'$$, 'quantità che non è un numero'),
  ($$'Olio', '', 0, 75, 'ml'$$, 'prezzo zero'),
  ($$'Olio', '', 100000, 75, 'ml'$$, 'prezzo oltre 999,99'),
  ($$'O', '', 990, 75, 'ml'$$, 'nome corto'),
  ($$' Olio', '', 990, 75, 'ml'$$, 'spazio davanti al nome'),
  ($$E'Olio\nx', '', 990, 75, 'ml'$$, 'a capo nel nome'),
  ($$'Olio' || chr(8238), '', 990, 75, 'ml'$$, 'caratteri che girano il testo'),
  ($$'Olio', repeat('d', 141), 990, 75, 'ml'$$, 'descrizione lunga')) x (v, d);
select is(pg_temp.prodotto($$'Olio di ricino', 'Per la barba', 990, 75.5, 'ml'$$), 'nessuno', 'un prodotto giusto passa');
select is(pg_temp.errore($$insert into public.categorie (ambito, nome) values ('lavori', 'BARBA')$$), '23505', 'nome doppio nello stesso ambito, senza guardare le maiuscole');

-- Il proprietario elimina il suo account: i lavori restano, con la data del permesso e senza il nome.
insert into public.lavori (tipo, file, larghezza, altezza, categoria_id, persona, consenso_da, consenso_il, richiesta)
values ('foto', 'lavori/permesso.webp', 1, 1, :'barba', 'consenso', :'luigi', now(), gen_random_uuid());
select tests.crea_utente('seconda@example.com') as seconda \gset
select tests.assegna_ruolo(:'seconda', 'proprietario') \g /dev/null
select tests.come(:'luigi');
select lives_ok('select public.elimina_account()', 'il proprietario che ha segnato il permesso elimina l''account');
select tests.come_amministratore();
select results_eq($$select consenso_da is null, consenso_il is not null from public.lavori where file = 'lavori/permesso.webp'$$, 'values (true, true)', 'resta la data, non la persona');

select * from finish();
rollback;
