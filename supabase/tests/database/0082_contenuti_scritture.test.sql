-- Il gestionale di lavori, prodotti e categorie (migrazione 0082, F1-15, T5-08, T5-09): chi scrive, la
-- scelta sul permesso di chi compare, i file, le richieste ripetute, le versioni, l'ordine, i limiti e i
-- valori assurdi.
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

-- ---------------------------------------------------------------------------------------------
-- Categorie

select tests.come(:'luigi');
select public.salva_categoria(null, 'lavori', '  Sfumature ', true, null) as c \gset
select (:'c'::jsonb) ->> 'id' as sfumature, (:'c'::jsonb) ->> 'versione' as v_sfumature \gset
select is((:'c'::jsonb) - 'id' - 'versione', '{"ambito": "lavori", "nome": "Sfumature", "attiva": true, "ordine": 1}'::jsonb,
  'categoria nuova: nome ripulito, in fondo all''elenco');
select (public.salva_categoria(null, 'lavori', 'Barba', true, null)) ->> 'id' as barba \gset
select (public.salva_categoria(null, 'vetrina', 'Barba', true, null)) ->> 'id' as r_barba \gset
select (public.salva_categoria(null, 'vetrina', 'Capelli', true, null)) ->> 'id' as r_capelli \gset
select pass('lo stesso nome va bene in un altro ambito');
select is(pg_temp.errore($$select public.salva_categoria(null, 'lavori', 'SFUMATURE', true, null)$$), 'nome_doppio', 'nome doppio, senza guardare le maiuscole');
select is(pg_temp.errore($$select public.salva_categoria(null, 'altro', 'Nuova', true, null)$$), 'parametri_non_validi', 'ambito che non esiste');
select is(pg_temp.errore($$select public.salva_categoria(null, 'lavori', 'x', true, null)$$), 'nome_non_valido', 'nome troppo corto');
select is(pg_temp.errore(format('select public.salva_categoria(null, %L, %L, true, null)', 'lavori', repeat('x', 31))), 'nome_non_valido', 'nome troppo lungo');
select is(pg_temp.errore(format('select public.salva_categoria(null, %L, %L, true, null)', 'lavori', 'Ta' || chr(8203) || 'glio')), 'nome_non_valido', 'caratteri invisibili rifiutati');
select is(pg_temp.errore($$select public.salva_categoria(null, 'lavori', null, true, null)$$), 'nome_non_valido', 'nome mancante');
select is(pg_temp.errore($$select public.salva_categoria(null, 'lavori', 'Nuova', null, null)$$), 'parametri_non_validi', 'visibilità mancante');
select is(pg_temp.errore(format('select public.salva_categoria(%L, %L, %L, true, now() - interval %L)', :'sfumature', 'lavori', 'Altro', '1 day')), 'contenuto_cambiato', 'versione vecchia');
select is(pg_temp.errore(format('select public.salva_categoria(%L, %L, %L, true, null)', :'sfumature', 'lavori', 'Altro')), 'contenuto_cambiato', 'versione mancante');
select is(pg_temp.errore(format('select public.salva_categoria(%L, %L, %L, true, %L)', :'sfumature', 'vetrina', 'Altro', :'v_sfumature')), 'non_trovato', 'una categoria non cambia ambito');
select is(pg_temp.errore(format('select public.salva_categoria(%L, %L, %L, true, %L)', :'sfumature', 'lavori', 'barba', :'v_sfumature')), 'nome_doppio', 'rinominare su un nome che c''è già');

-- ---------------------------------------------------------------------------------------------
-- Pubblicare un lavoro

select pg_temp.carica('lavori/uno.webp') \g /dev/null
select gen_random_uuid() as r1 \gset
-- senza_scelta_sul_permesso_non_si_pubblica
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 1080, 1440, %L, %L, null, true, %L, null)', 'lavori/uno.webp', :'sfumature', :'marco', :'r1')),
  'permesso_mancante', 'senza_scelta_sul_permesso_non_si_pubblica');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 1080, 1440, %L, %L, %L, true, %L, null)', 'lavori/uno.webp', :'sfumature', :'marco', 'forse', :'r1')),
  'permesso_mancante', 'una scelta che non esiste non vale');
select public.salva_lavoro(null, 'lavori/uno.webp', 1080, 1440, :'sfumature', :'marco', 'consenso', true, :'r1', null) as l1 \gset
select (:'l1'::jsonb) ->> 'id' as uno, (:'l1'::jsonb) ->> 'versione' as v1 \gset
select is((:'l1'::jsonb) - 'id' - 'versione' - 'creato_il' - 'consenso_il',
  jsonb_build_object('tipo', 'foto', 'file', 'lavori/uno.webp', 'copertina', null, 'larghezza', 1080, 'altezza', 1440,
    'durata_secondi', null, 'categoria_id', :'sfumature', 'categoria', 'Sfumature', 'barbiere_id', :'marco', 'barbiere', 'Marco',
    'persona', 'consenso', 'consenso_da', 'Luigi', 'visibile', true), 'il lavoro salvato, con chi ha segnato il permesso');
select ok((:'l1'::jsonb) ->> 'consenso_il' is not null, 'e quando');

-- richiesta_ripetuta_un_lavoro
select is(public.salva_lavoro(null, 'lavori/uno.webp', 1080, 1440, :'sfumature', :'marco', 'consenso', true, :'r1', null), :'l1'::jsonb,
  'richiesta_ripetuta_un_lavoro: stessa risposta');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 1080, 1440, %L, null, %L, true, %L, null)', 'lavori/uno.webp', :'sfumature', 'nessuno', gen_random_uuid())),
  'file_non_valido', 'la stessa foto non è due lavori');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 1080, 1440, %L, null, %L, true, null, null)', 'lavori/uno.webp', :'sfumature', 'nessuno')),
  'parametri_non_validi', 'senza richiesta non si crea');

-- percorso_fuori_cartella_rifiutato
select pg_temp.carica(x) from unnest(array['prodotti/altro.webp', 'barbieri/faccia.webp', 'lavori/due.webp', 'lavori/tre.webp', 'lavori/quattro.webp']) x \g /dev/null
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 100, 100, %L, null, %L, true, %L, null)', p, :'sfumature', 'nessuno', gen_random_uuid())), 'file_non_valido',
  'percorso_fuori_cartella_rifiutato: ' || coalesce(p, 'mancante'))
from unnest(array['prodotti/altro.webp', 'barbieri/faccia.webp', 'lavori/../barbieri/faccia.webp', 'lavori/sotto/x.webp', 'lavori/x.svg', '/lavori/due.webp',
  'https://example.com/lavori/due.webp', 'lavori/due.webp ', E'lavori/due.webp\n', '', null]) p;
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 100, 100, %L, null, %L, true, %L, null)', 'lavori/mai-caricata.webp', :'sfumature', 'nessuno', gen_random_uuid())),
  'file_mancante', 'mai una riga senza il suo file');
-- Un file vecchio potrebbe sparire in questo istante con la pulizia degli orfani: vale sotto i 55 minuti.
select pg_temp.carica('lavori/vecchia.webp', '56 minutes'), pg_temp.carica('prodotti/vecchia.webp', '56 minutes'),
  pg_temp.carica('lavori/in-tempo.webp', '54 minutes'), pg_temp.carica('prodotti/in-tempo.webp', '54 minutes') \g /dev/null
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 100, 100, %L, null, %L, true, %L, null)', 'lavori/vecchia.webp', :'sfumature', 'nessuno', gen_random_uuid())),
  'file_mancante', 'un file di 56 minuti non si pubblica');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, %s, %s, %L, null, %L, true, %L, null)', 'lavori/due.webp', l, a, :'sfumature', 'nessuno', gen_random_uuid())),
  'misure_non_valide', format('misure %s × %s', l, a))
from (values ('0', '100'), ('100', '-1'), ('null', '100'), ('100', '10001'), ('2147483647', '1')) m (l, a);
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 100, 100, %L, null, %L, true, %L, null)', 'lavori/due.webp', :'r_barba', 'nessuno', gen_random_uuid())),
  'categoria_non_valida', 'un reparto della vetrina non è un tipo di taglio');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 100, 100, null, null, %L, true, %L, null)', 'lavori/due.webp', 'nessuno', gen_random_uuid())),
  'categoria_non_valida', 'senza tipo di taglio');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 100, 100, %L, %L, %L, true, %L, null)', 'lavori/due.webp', :'sfumature', b, 'nessuno', gen_random_uuid())),
  'barbiere_non_valido', 'barbiere spento o che non esiste') from unnest(array[:'ex', gen_random_uuid()::text]) b;

select public.salva_lavoro(null, 'lavori/due.webp', 800, 800, :'barba', null, 'nessuno', true, gen_random_uuid(), null) as l2 \gset
select (:'l2'::jsonb) ->> 'id' as due, (:'l2'::jsonb) ->> 'versione' as v2 \gset
select is(jsonb_build_array((:'l2'::jsonb) -> 'consenso_da', (:'l2'::jsonb) -> 'consenso_il', (:'l2'::jsonb) -> 'barbiere'), '[null, null, null]'::jsonb,
  'nessuno si riconosce: niente permesso da ricordare, e il barbiere è facoltativo');

-- Cambiare.
select is(pg_temp.errore(format('select public.salva_lavoro(%L, %L, 800, 800, %L, null, %L, true, null, %L)', :'due', 'lavori/due.webp', :'barba', 'nessuno', '2020-01-01')),
  'contenuto_cambiato', 'versione vecchia');
select is(pg_temp.errore(format('select public.salva_lavoro(%L, %L, 800, 800, %L, null, %L, true, null, %L)', :'due', 'lavori/tre.webp', :'barba', 'nessuno', :'v2')),
  'file_non_valido', 'la foto di un lavoro non si cambia');
select is(pg_temp.errore(format('select public.salva_lavoro(%L, null, null, null, %L, null, %L, true, null, %L)', gen_random_uuid(), :'barba', 'nessuno', :'v2')), 'non_trovato', 'lavoro tolto');
select public.salva_lavoro(:'due', null, null, null, :'barba', :'andrea', 'consenso', true, null, :'v2') as l2b \gset
select is(jsonb_build_array((:'l2b'::jsonb) -> 'persona', (:'l2b'::jsonb) -> 'consenso_da', (:'l2b'::jsonb) -> 'file', (:'l2b'::jsonb) -> 'larghezza'),
  '["consenso", "Luigi", "lavori/due.webp", 800]'::jsonb, 'si cambia tutto tranne la foto, che si può non ripetere');
select ok((:'l2b'::jsonb) ->> 'versione' > (:'l2'::jsonb) ->> 'versione', 'la versione va avanti anche nella stessa transazione');
select public.salva_lavoro(:'due', null, null, null, :'sfumature', :'andrea', 'consenso', true, null, ((:'l2b'::jsonb) ->> 'versione')::timestamptz) as l2c \gset
select is((:'l2c'::jsonb) ->> 'consenso_il', (:'l2b'::jsonb) ->> 'consenso_il', 'cambiare altro non cambia la data del permesso');
select public.salva_lavoro(:'due', null, null, null, :'barba', :'andrea', 'nessuno', true, null, ((:'l2c'::jsonb) ->> 'versione')::timestamptz) as l2d \gset
select is((:'l2d'::jsonb) -> 'consenso_il', 'null'::jsonb, 'tolta la persona, sparisce anche il permesso');

-- ---------------------------------------------------------------------------------------------
-- barbiere_e_cliente_non_scrivono

select tests.come_amministratore();
create temp table comandi (n text, c text);
grant select on comandi to anon, authenticated;
insert into comandi values
  ('salva_lavoro', format('select public.salva_lavoro(null, %L, 1, 1, %L, null, %L, true, %L, null)', 'lavori/tre.webp', :'barba', 'nessuno', gen_random_uuid())),
  ('togli_lavoro', format('select public.togli_lavoro(%L)', :'uno')),
  ('salva_prodotto', format('select public.salva_prodotto(null, %L, 1, 1, %L, %L, 100, null, %L, %L, true, %L, null)', 'prodotti/altro.webp', 'Cera', '', 'pezzo', :'r_barba', gen_random_uuid())),
  ('togli_prodotto', format('select public.togli_prodotto(%L)', gen_random_uuid())),
  ('salva_categoria', $$select public.salva_categoria(null, 'lavori', 'Nuova', true, null)$$),
  ('togli_categoria', format('select public.togli_categoria(%L)', :'barba')),
  ('ordina_prodotti', $$select public.ordina_prodotti('{}')$$),
  ('ordina_categorie', $$select public.ordina_categorie('lavori', '{}')$$),
  ('salone_lavori', 'select public.salone_lavori(null)'),
  ('salone_vetrina', 'select public.salone_vetrina()'),
  ('salone_categorie', 'select public.salone_categorie()'),
  ('insert lavori', 'insert into public.lavori default values'),
  ('update lavori', 'update public.lavori set visibile = false'),
  ('delete lavori', 'delete from public.lavori'),
  ('update prodotti', 'update public.prodotti set prezzo_centesimi = 1'),
  ('delete categorie', 'delete from public.categorie');
select tests.come(:'marco_utente');
select is(pg_temp.errore(c), '42501', 'barbiere rifiutato: ' || n) from comandi;
select tests.come(:'anna');
select is(pg_temp.errore(c), '42501', 'cliente rifiutato: ' || n) from comandi;
select tests.come_anonimo();
select is(pg_temp.errore(c), '42501', 'visitatore rifiutato: ' || n) from comandi;
select tests.come(:'luigi');
select is(pg_temp.errore(c), '42501', 'nemmeno il proprietario scrive le tabelle senza funzioni: ' || n) from comandi where n ~ ' ';

-- anon_non_legge_il_permesso
select tests.come_anonimo();
select is(pg_temp.errore(format('select %I from public.lavori', k)), '42501', 'anon_non_legge_il_permesso: ' || k)
from unnest(array['persona', 'consenso_da', 'consenso_il', 'richiesta']) k;
select is(pg_temp.errore('select richiesta from public.prodotti'), '42501', 'né la richiesta di un prodotto');
select is(pg_temp.errore('select id, file, larghezza, altezza, categoria_id, barbiere_id, creato_il from public.lavori'), 'nessuno', 'le colonne da mostrare sì');
select ok(public.elenco_lavori(null, null, null)::text !~ 'consenso|persona|richiesta|Luigi', 'e le funzioni pubbliche non lo dicono');
select ok(public.contenuti_home()::text !~ 'consenso|persona|richiesta|Luigi', 'nemmeno la Home');

-- ---------------------------------------------------------------------------------------------
-- lavoro_nascosto_o_categoria_spenta_non_si_vede

create function pg_temp.visti() returns text language sql as $$
  select coalesce(string_agg(l ->> 'file', ',' order by n), '') from jsonb_array_elements(public.elenco_lavori(null, null, null) -> 'lavori') with ordinality x (l, n)
$$;
select is(pg_temp.visti(), 'lavori/due.webp,lavori/uno.webp', 'dal più recente');
select tests.come(:'luigi');
select (public.salva_lavoro(:'due', null, null, null, :'barba', :'andrea', 'nessuno', false, null, ((:'l2d'::jsonb) ->> 'versione')::timestamptz)) ->> 'versione' as v2 \gset
select is(pg_temp.visti(), 'lavori/uno.webp', 'il proprietario nelle pagine pubbliche vede quello che vedono i clienti');
select is((select count(*)::int from public.lavori), 1, 'anche dalla tabella');
select is(jsonb_array_length(public.salone_lavori(null) -> 'lavori'), 2, 'nel gestionale vede anche i nascosti');
select tests.come_anonimo();
select is(pg_temp.visti(), 'lavori/uno.webp', 'un lavoro nascosto non si vede');
select is((select count(*)::int from public.lavori), 1, 'nemmeno dalla tabella');
select is(jsonb_path_query_array(public.elenco_lavori(null, null, null), '$.categorie[*].nome'), '["Sfumature"]', 'si offrono solo i filtri che hanno lavori');
select is(jsonb_path_query_array(public.elenco_lavori(null, null, null), '$.barbieri[*].nome'), '["Marco"]', 'e solo i barbieri che ne hanno');
select tests.come(:'luigi');
select (public.salva_categoria(:'sfumature', 'lavori', 'Sfumature', false, :'v_sfumature')) ->> 'versione' as v_sfumature \gset
select tests.come_anonimo();
select is(pg_temp.visti(), '', 'categoria spenta: i suoi lavori non si vedono');
select is(public.contenuti_home(), '{"lavori": [], "prodotti": []}'::jsonb, 'Home senza contenuti: elenchi vuoti, mai null');
select is((select count(*)::int from public.categorie where nome = 'Sfumature'), 0, 'la categoria spenta non si legge');
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 1, 1, %L, null, %L, true, %L, null)', 'lavori/tre.webp', :'sfumature', 'nessuno', gen_random_uuid())),
  'categoria_non_valida', 'in una categoria spenta non si pubblica');
select is(pg_temp.errore(format('select public.salva_lavoro(%L, null, null, null, %L, %L, %L, true, null, %L)', :'uno', :'sfumature', :'marco', 'consenso', :'v1')),
  'nessuno', 'ma un lavoro che c''è già si può cambiare');
select is(pg_temp.errore(format('select public.salva_categoria(%L, %L, %L, true, %L)', :'sfumature', 'lavori', 'Sfumature', :'v_sfumature')), 'nessuno', 'riaccesa');

-- Un barbiere che non lavora più: il lavoro resta, il nome no.
select tests.come_amministratore();
update public.barbieri set attivo = false where id = :'marco';
select tests.come_anonimo();
select is(public.elenco_lavori(null, null, null) #> '{lavori,0,barbiere}', 'null'::jsonb, 'barbiere spento: il lavoro si vede senza il suo nome');
select is(public.elenco_lavori(null, null, null) -> 'barbieri', '[]'::jsonb, 'e non è un filtro');
select tests.come(:'luigi');
select is(public.elenco_lavori(null, null, null) #> '{lavori,0,barbiere}', 'null'::jsonb, 'uguale per il proprietario, che pure legge i barbieri spenti');
select tests.come_amministratore();
delete from public.barbieri where id = :'marco';
select is((select barbiere_id from public.lavori where id = :'uno'), null, 'barbiere eliminato: il lavoro resta senza autore');

-- ---------------------------------------------------------------------------------------------
-- categoria_usata_non_si_elimina

select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.togli_categoria(%L)', :'sfumature')), 'categoria_usata', 'categoria_usata_non_si_elimina');
select is(pg_temp.errore(format('select public.togli_categoria(%L)', :'barba')), 'categoria_usata', 'anche se il suo lavoro è nascosto');
select (public.salva_categoria(null, 'lavori', 'Disegni', true, null)) ->> 'id' as disegni \gset
select lives_ok(format('select public.togli_categoria(%L)', :'disegni'), 'una categoria vuota si elimina');
select lives_ok(format('select public.togli_categoria(%L)', :'disegni'), 'due volte: nessun errore');
select is(jsonb_path_query_array(public.salone_categorie(), '$.lavori[*].nome'), '["Sfumature", "Barba"]', 'le categorie dei lavori, in ordine');
select is(jsonb_path_query_array(public.salone_categorie(), '$.lavori[*].usata'), '[1, 1]', 'e quanto sono usate');

-- Ordine delle categorie.
select lives_ok(format('select public.ordina_categorie(%L, array[%L, %L]::uuid[])', 'lavori', :'barba', :'sfumature'), 'ordine nuovo');
select is(jsonb_path_query_array(public.salone_categorie(), '$.lavori[*].nome'), '["Barba", "Sfumature"]', 'salvato');
select is(pg_temp.errore(format('select public.ordina_categorie(%L, array[%L, %L]::uuid[])', 'lavori', :'barba', :'r_barba')), 'elenco_cambiato', 'categorie di un altro ambito');
select is(pg_temp.errore($$select public.ordina_categorie('altro', '{}')$$), 'parametri_non_validi', 'ambito che non esiste');

-- ---------------------------------------------------------------------------------------------
-- Togliere un lavoro, e i file

select set_config('storage.allow_delete_query', 'true', true) \g /dev/null
select pg_temp.carica('lavori/orfana-vecchia.webp', '2 hours') \g /dev/null
select pg_temp.carica('lavori/orfana-nuova.webp', '59 minutes') \g /dev/null
select pg_temp.carica('prodotti/orfana.webp', '2 hours') \g /dev/null
select is(public.salone_lavori(null) -> 'orfani', '["lavori/orfana-vecchia.webp"]'::jsonb, 'file senza riga da più di un''ora, solo di questa cartella');
delete from storage.objects where name in ('lavori/uno.webp', 'lavori/due.webp', 'lavori/orfana-vecchia.webp');
select is((select string_agg(name, ',' order by name) from storage.objects where name in ('lavori/uno.webp', 'lavori/due.webp', 'lavori/orfana-vecchia.webp')),
  'lavori/due.webp,lavori/uno.webp', 'un file in uso non si cancella, nemmeno se il lavoro è nascosto; un orfano sì');
select is(public.togli_lavoro(:'uno'), '{"file": ["lavori/uno.webp"]}'::jsonb, 'togliere risponde quali file cancellare');
select is(public.togli_lavoro(:'uno'), '{"file": []}'::jsonb, 'togliere due volte non è un errore');
delete from storage.objects where name = 'lavori/uno.webp';
select is((select count(*)::int from storage.objects where name = 'lavori/uno.webp'), 0, 'e ora il file si cancella');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'prodotti/dal-telefono.webp'), ('salone-pubblico', 'lavori/dal-telefono.webp')$$, 'il proprietario carica nelle due cartelle nuove');
select is(pg_temp.errore(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'salone-pubblico', p)), '42501', 'caricamento rifiutato: ' || p)
from unnest(array['lavori/../x.webp', 'lavori/x.mp4', 'altro/x.webp', 'lavori/a/b.webp', 'Lavori/x.webp']) p;
select tests.come(:'marco_utente');
select is(pg_temp.errore($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'lavori/barbiere.webp')$$), '42501', 'il barbiere non carica');
select tests.come_anonimo();
select is(pg_temp.errore($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'prodotti/anonimo.webp')$$), '42501', 'il visitatore non carica');

-- ---------------------------------------------------------------------------------------------
-- Prodotti

select tests.come(:'luigi');
select pg_temp.carica('prodotti/' || x || '.webp') from unnest(array['cera', 'olio', 'spazzola', 'cera2']) x \g /dev/null
select gen_random_uuid() as rp \gset
select public.salva_prodotto(null, 'prodotti/cera.webp', 900, 900, ' Cera  opaca ', ' Tenuta forte ', 1400, 100, 'ml', :'r_capelli', true, :'rp', null) as p1 \gset
select (:'p1'::jsonb) ->> 'id' as cera, (:'p1'::jsonb) ->> 'versione' as vp1 \gset
select is((:'p1'::jsonb) - 'id' - 'versione', jsonb_build_object('foto', 'prodotti/cera.webp', 'larghezza', 900, 'altezza', 900, 'nome', 'Cera opaca', 'descrizione', 'Tenuta forte',
  'prezzo_centesimi', 1400, 'quantita', 100, 'unita', 'ml', 'categoria_id', :'r_capelli', 'categoria', 'Capelli', 'visibile', true, 'ordine', 1, 'file_da_togliere', null),
  'il prodotto salvato');
select is(public.salva_prodotto(null, 'prodotti/cera.webp', 900, 900, 'Cera opaca', '', 1400, 100, 'ml', :'r_capelli', true, :'rp', null) ->> 'id', :'cera', 'richiesta ripetuta: un prodotto solo');

-- prodotto_senza_quantita_ne_pezzo_rifiutato
create function pg_temp.prodotto(nome text, descrizione text, prezzo text, quantita text, unita text) returns text language sql as $$
  select pg_temp.errore(format('select public.salva_prodotto(null, %L, 10, 10, %L, %L, %s, %s, %L, (select id from public.categorie where nome = %L), true, %L, null)',
    'prodotti/olio.webp', nome, descrizione, prezzo, quantita, unita, 'Capelli', gen_random_uuid()))
$$;
select is(pg_temp.prodotto('Olio', '', '990', 'null', null), 'quantita_non_valida', 'prodotto_senza_quantita_ne_pezzo_rifiutato');
select is(pg_temp.prodotto('Olio', '', '990', 'null', 'ml'), 'quantita_non_valida', 'millilitri senza quantità');
select is(pg_temp.prodotto('Olio', '', '990', '75', 'pezzo'), 'quantita_non_valida', 'a pezzo con una quantità');
select is(pg_temp.prodotto('Olio', '', '990', '0', 'g'), 'quantita_non_valida', 'quantità zero');
select is(pg_temp.prodotto('Olio', '', '990', '0.001', 'g'), 'quantita_non_valida', 'quantità che arrotondata fa zero');
select is(pg_temp.prodotto('Olio', '', '990', '1000000', 'g'), 'quantita_non_valida', 'quantità enorme');
select is(pg_temp.prodotto('Olio', '', '990', '''NaN''', 'g'), 'quantita_non_valida', 'quantità che non è un numero');
select is(pg_temp.prodotto('Olio', '', '990', '75', 'litri'), 'quantita_non_valida', 'unità che non esiste');
select is(pg_temp.prodotto('Olio', '', '0', '75', 'ml'), 'prezzo_non_valido', 'prezzo zero');
select is(pg_temp.prodotto('Olio', '', '100000', '75', 'ml'), 'prezzo_non_valido', 'prezzo oltre 999,99');
select is(pg_temp.prodotto('Olio', '', 'null', '75', 'ml'), 'prezzo_non_valido', 'senza prezzo');
select is(pg_temp.prodotto('O', '', '990', '75', 'ml'), 'nome_non_valido', 'nome corto');
select is(pg_temp.prodotto(repeat('o', 61), '', '990', '75', 'ml'), 'nome_non_valido', 'nome lungo');
select is(pg_temp.prodotto('Olio' || chr(8238) || 'x', '', '990', '75', 'ml'), 'nome_non_valido', 'caratteri che girano il testo');
select is(pg_temp.prodotto('Olio', repeat('d', 141), '990', '75', 'ml'), 'descrizione_non_valida', 'descrizione lunga');
select (public.salva_prodotto(null, 'prodotti/olio.webp', 10, 10, 'Olio', null, 990, 75.5, 'g', :'r_barba', true, gen_random_uuid(), null)) ->> 'id' as olio \gset
select (public.salva_prodotto(null, 'prodotti/spazzola.webp', 10, 10, 'Spazzola', '', 99999, null, 'pezzo', :'r_barba', false, gen_random_uuid(), null)) ->> 'id' as spazzola \gset

-- La foto di un prodotto si cambia, e la vecchia si può cancellare.
select public.salva_prodotto(:'cera', 'prodotti/cera2.webp', 500, 600, 'Cera opaca', '', 1500, 100, 'ml', :'r_capelli', true, null, :'vp1') as p1b \gset
select is(jsonb_build_array((:'p1b'::jsonb) -> 'file_da_togliere', (:'p1b'::jsonb) -> 'foto', (:'p1b'::jsonb) -> 'altezza'), '["prodotti/cera.webp", "prodotti/cera2.webp", 600]'::jsonb, 'foto cambiata: risponde la vecchia da cancellare');
select is(pg_temp.errore(format('select public.salva_prodotto(%L, %L, 10, 10, %L, %L, 990, null, %L, %L, true, null, %L)', :'cera', 'prodotti/olio.webp', 'Cera', '', 'pezzo', :'r_capelli', (:'p1b'::jsonb) ->> 'versione')),
  'file_non_valido', 'la foto di un altro prodotto no');
select is(pg_temp.errore(format('select public.salva_prodotto(%L, %L, 10, 10, %L, %L, 990, null, %L, %L, true, null, %L)', :'cera', 'prodotti/cera2.webp', 'Cera', '', 'pezzo', :'r_capelli', :'vp1')),
  'contenuto_cambiato', 'versione vecchia');

-- riordino_su_elenco_vecchio_rifiutato
select is(pg_temp.errore(format('select public.ordina_prodotti(array[%L, %L]::uuid[])', :'olio', :'cera')), 'elenco_cambiato', 'riordino_su_elenco_vecchio_rifiutato: manca il prodotto nascosto');
select is(pg_temp.errore(format('select public.ordina_prodotti(array[%L, %L, %L]::uuid[])', :'olio', :'cera', :'cera')), 'elenco_cambiato', 'un prodotto due volte');
select is(pg_temp.errore('select public.ordina_prodotti(null)'), 'elenco_cambiato', 'elenco mancante');
select is(pg_temp.errore(format('select public.ordina_prodotti(array[%L, %L, null]::uuid[])', :'olio', :'cera')), 'elenco_cambiato', 'elenco con un vuoto');
select lives_ok(format('select public.ordina_prodotti(array[%L, %L, %L]::uuid[])', :'olio', :'spazzola', :'cera'), 'ordine nuovo');
select is(jsonb_path_query_array(public.salone_vetrina(), '$.prodotti[*].nome'), '["Olio", "Spazzola", "Cera opaca"]', 'il gestionale li vede tutti, in ordine');
select tests.come_anonimo();
select is(jsonb_path_query_array(public.elenco_vetrina(), '$.prodotti[*].nome'), '["Olio", "Cera opaca"]', 'il cliente solo i visibili');
select is(jsonb_path_query_array(public.elenco_vetrina(), '$.reparti[*].nome'), '["Barba", "Capelli"]', 'e solo i reparti che ne hanno');
select is(jsonb_path_query_array(public.contenuti_home(), '$.prodotti[*].nome'), '["Olio", "Cera opaca"]', 'in Home nello stesso ordine');
select tests.come(:'luigi');
select is(public.togli_prodotto(:'cera'), '{"file": ["prodotti/cera2.webp"]}'::jsonb, 'prodotto tolto');
select is(pg_temp.errore(format('select public.togli_categoria(%L)', :'r_barba')), 'categoria_usata', 'un reparto usato non si elimina');
select lives_ok(format('select public.togli_categoria(%L)', :'r_capelli'), 'uno vuoto sì');

-- ---------------------------------------------------------------------------------------------
-- Il massimo

select tests.come_amministratore();
delete from public.lavori;
insert into public.lavori (tipo, file, larghezza, altezza, categoria_id, persona, richiesta)
select 'foto', 'lavori/m' || i || '.webp', 1, 1, :'barba', 'nessuno', gen_random_uuid() from generate_series(1, 500) i;
insert into public.prodotti (foto, larghezza, altezza, nome, prezzo_centesimi, unita, categoria_id, richiesta, ordine)
select 'prodotti/m' || i || '.webp', 1, 1, 'Prodotto ' || i, 100, 'pezzo', :'r_barba', gen_random_uuid(), i from generate_series(3, 100) i;
select tests.come(:'luigi');
select is((public.salone_lavori(null) ->> 'totale')::int, 500, 'il gestionale sa quanti sono');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 1, 1, %L, null, %L, true, %L, null)', 'lavori/quattro.webp', :'barba', 'nessuno', gen_random_uuid())), 'troppi_lavori', 'il lavoro 501');
select is(pg_temp.errore(format('select public.salva_prodotto(null, %L, 1, 1, %L, null, 100, null, %L, %L, true, %L, null)', 'prodotti/cera.webp', 'Di troppo', 'pezzo', :'r_barba', gen_random_uuid())), 'troppi_prodotti', 'il prodotto 101');
select is((select string_agg(pg_temp.errore(format('select public.salva_categoria(null, %L, %L, true, null)', 'lavori', 'Tipo ' || i)), ',' order by i) from generate_series(3, 31) i),
  repeat('nessuno,', 28) || 'troppe_categorie', 'la categoria 31');

-- ---------------------------------------------------------------------------------------------
-- La regola dei 55 minuti nei tre modi di usare un file, e lo scarico dei dati

select tests.come_amministratore();
delete from public.prodotti;
delete from public.lavori;
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salva_prodotto(null, %L, 9, 9, %L, %L, 100, null, %L, %L, true, %L)', 'prodotti/vecchia.webp', 'Pettine', '', 'pezzo', :'r_barba', gen_random_uuid())),
  'file_mancante', 'nemmeno per un prodotto nuovo');
select public.salva_prodotto(null, 'prodotti/in-tempo.webp', 9, 9, 'Pettine', '', 100, null, 'pezzo', :'r_barba', true, gen_random_uuid()) as pettine \gset
select is(:'pettine'::jsonb ->> 'foto', 'prodotti/in-tempo.webp', 'uno di 54 minuti sì');
select is(pg_temp.errore(format('select public.salva_prodotto(%L, %L, 9, 9, %L, %L, 100, null, %L, %L, true, null, %L)', :'pettine'::jsonb ->> 'id', 'prodotti/vecchia.webp', 'Pettine', '', 'pezzo', :'r_barba', :'pettine'::jsonb ->> 'versione')),
  'file_mancante', 'né cambiando la foto di un prodotto');
select tests.come_amministratore();
insert into storage.buckets (id, name) values ('altro', 'altro');
select pg_temp.carica('lavori/altrove.webp', '0', 'altro') \g /dev/null
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salva_lavoro(null, %L, 9, 9, %L, null, %L, true, %L)', 'lavori/altrove.webp', :'sfumature', 'nessuno', gen_random_uuid())),
  'file_mancante', 'un file con lo stesso nome in un altro bucket non vale');
select public.salva_lavoro(null, 'lavori/in-tempo.webp', 9, 9, :'sfumature', null, 'consenso', true, gen_random_uuid()) as segnato \gset
select ok(public.esporta_miei_dati() -> 'permessi_segnati' @> '[{"file": "lavori/in-tempo.webp"}]', 'scarico dei dati: chi ha segnato un permesso lo ritrova');
select tests.come(:'anna');
select is(public.esporta_miei_dati() -> 'permessi_segnati', '[]'::jsonb, 'gli altri non vedono niente');

select * from finish();
rollback;
