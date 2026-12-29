-- Clienti senza app e ricerca (migrazione 0031): schede con nome, cognome e telefono facoltativo
-- e non unico (telefono_esistente, poi crea_comunque), nomi e telefoni malformati o al limite,
-- cerca_clienti (solo staff, staff tra i risultati, accenti e apostrofi, +39 o no, meno di tre
-- cifre, una lettera o 61, iniezione nel modello di like, solo le ultime tre cifre, ordine),
-- eliminazione su richiesta, pulizia ai confini dei 24 mesi, vincoli sulle colonne vecchie e sui
-- due clienti insieme, nome breve nell'agenda per le schede spostate dalle colonne vecchie.
-- Lo spostamento dei dati vecchi si prova a mano sul database di prova (guida del backend); le
-- corse (due barbieri che creano la stessa persona) e i tempi sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(63);

-- Codice, hint e dettaglio di un errore, per guardare dentro telefono_esistente.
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

-- ---------------------------------------------------------------------------------------------
-- Preparazione

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('nicolo@example.com', '{"nome": "Nicolò", "cognome": "D''Àngelo"}') as nicolo \gset
select tests.crea_utente('fredo@example.com', '{"nome": "Fredo", "cognome": "Neri"}') as fredo \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi_utente \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Bianchi"}') as marco_utente \gset
update public.profili set telefono = '+39 333 1234567' where id = :'anna';
update public.profili set telefono = '333 7654321' where id = :'nicolo';
update public.profili set telefono = '+393339999999' where id = :'marco_utente';

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select :'marco', g, '08:00', '20:00' from generate_series(1, 7) g;
select tests.assegna_ruolo(:'luigi_utente', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');

-- Un appuntamento al banco (dall'amministratore) n giorni fa (negativo: nel futuro), alle 10.
create function pg_temp.al_banco(scheda uuid, giorni_fa integer, stato public.stato_appuntamento default 'svolto')
returns uuid
language sql
as $$
  insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
  select scheda, b.id, s.id,
         tstzrange((current_date - giorni_fa) + time '10:00', (current_date - giorni_fa) + time '10:30'),
         stato
  from public.barbieri b, public.servizi s where b.nome = 'Marco' and s.nome = 'Taglio'
  returning id;
$$;

-- ---------------------------------------------------------------------------------------------
-- Creare una scheda

select lives_ok($$select private.crea_cliente_senza_app('  Franco ', 'Pace', '+39 347 111 2223')$$,
  'una scheda con nome, cognome e telefono scritto con gli spazi');
select results_eq($$select nome, cognome, telefono from public.clienti_senza_app$$,
  $$values ('Franco', 'Pace', '+393471112223')$$, 'nome senza spazi ai lati, telefono nel formato E.164');
select id as franco from public.clienti_senza_app where nome = 'Franco' \gset

select is(pg_temp.errore($$select private.crea_cliente_senza_app('Piero', 'Pace', '+393471112223')$$) ->> 'hint',
  'telefono_esistente', 'lo stesso telefono di un''altra scheda si ferma');
select is((pg_temp.errore($$select private.crea_cliente_senza_app('Piero', null, '+39 347 1112223')$$) ->> 'dettaglio')::jsonb,
  jsonb_build_array(jsonb_build_object('tipo', 'senza_app', 'id', :'franco', 'nome', 'Franco P.')),
  'il dettaglio dice chi ce l''ha, con il nome breve, per "È Franco P.?"');
select is((pg_temp.errore($$select private.crea_cliente_senza_app('Anna', 'Russo', '+393331234567')$$) ->> 'dettaglio')::jsonb,
  jsonb_build_array(jsonb_build_object('tipo', 'app', 'id', :'anna', 'nome', 'Anna R.')),
  'anche il telefono di un cliente dell''app, scritto in un altro modo');
select is((pg_temp.errore($$select private.crea_cliente_senza_app('Nico', null, '+393337654321')$$) ->> 'dettaglio')::jsonb -> 0 ->> 'id',
  :'nicolo', 'anche un profilo con il numero senza prefisso');
select lives_ok($$select private.crea_cliente_senza_app('Piero', 'Pace', '+393471112223', true)$$,
  'con crea_comunque la scheda nasce lo stesso (padre e figlio)');
select is((select count(*)::int from public.clienti_senza_app where telefono = '+393471112223'), 2,
  'due schede con lo stesso telefono');
select lives_ok($$select private.crea_cliente_senza_app('Senza telefono')$$, 'il telefono è facoltativo');
select lives_ok($$select private.crea_cliente_senza_app('Ancora senza telefono')$$,
  'e senza telefono non si controlla niente');

select throws_ok($$select private.crea_cliente_senza_app('Gino', null, '3331234567')$$, 'P0001',
  'Il telefono non è valido: scrivilo con il prefisso, per esempio +39', 'telefono senza prefisso: errore chiaro');
select throws_ok($$select private.crea_cliente_senza_app('Gino', null, '+39 abc 123')$$, 'P0001', null,
  'telefono con lettere: rifiutato');
select throws_ok($$select private.crea_cliente_senza_app('Gino', null, '+3912345678901234567')$$, 'P0001', null,
  'telefono troppo lungo: rifiutato');
select throws_ok($$select private.crea_cliente_senza_app('')$$, 'P0001',
  'Scrivi il nome (al massimo 80 caratteri)', 'nome vuoto: rifiutato');
select throws_ok($$select private.crea_cliente_senza_app('   ')$$, 'P0001', null, 'nome di soli spazi: rifiutato');
select throws_ok($$select private.crea_cliente_senza_app(null)$$, 'P0001', null, 'nome mancante: rifiutato');
select lives_ok(format('select private.crea_cliente_senza_app(%L)', repeat('a', 80)), 'nome di 80 caratteri: accettato');
select throws_ok(format('select private.crea_cliente_senza_app(%L)', repeat('a', 81)), 'P0001', null,
  'nome di 81 caratteri: rifiutato');
select throws_ok(format('select private.crea_cliente_senza_app(%L, %L)', 'Gino', repeat('b', 81)), 'P0001',
  'Il cognome è troppo lungo (al massimo 80 caratteri)', 'cognome di 81 caratteri: rifiutato');
select is((select cognome from public.clienti_senza_app where id = private.crea_cliente_senza_app('Ugo', '  ')),
  null, 'un cognome di soli spazi diventa vuoto');
select tests.come(:'marco_utente');
select throws_ok($$select private.crea_cliente_senza_app('Dall''API')$$, '42501', null,
  'dall''API la scheda non si crea direttamente: solo dalle funzioni del salone (0032)');
select throws_ok('select 1 from public.clienti_senza_app', '42501', null, 'e nessuno legge la tabella');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Vincoli sugli appuntamenti

select throws_ok(format($$insert into public.appuntamenti (nome_cliente, barbiere_id, servizio_id, periodo)
  values ('Vecchio modo', %L, %L, tstzrange(now() + interval '3 days', null))$$, :'marco', :'taglio'),
  '42703', null, 'nome scritto sull''appuntamento: la colonna non c''è più (0067)');
-- Postgres non avvisa se una funzione nomina una colonna tolta: fallirebbe alla prima chiamata.
select is_empty($$
  select p.oid::regprocedure from pg_proc p where p.prosrc ~ 'nome_cliente|telefono_cliente' and p.pronamespace <> 'tests'::regnamespace$$,
  'e nessuna funzione la nomina ancora');
select throws_ok(format($$insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, %L, tstzrange(now() + interval '3 days', null))$$, :'anna', :'franco', :'marco', :'taglio'),
  '23514', null, 'mai un cliente dell''app e una scheda insieme');
select tests.come(:'anna');
select throws_ok(format($$insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
  values (%L, %L, %L, tstzrange((current_date + 3) + time '11:00', null))$$, :'franco', :'marco', :'taglio'),
  '42501', 'Solo il salone', 'un cliente non si attacca alla scheda di un altro (dalla 0032 lo rifiuta il trigger)');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Ricerca

select tests.crea_senza_app('Alfredo', 'Gialli') as alfredo \gset
select tests.crea_senza_app('Gino', 'Uno') as gino1 \gset
select tests.crea_senza_app('Gino', 'Due') as gino2 \gset
select pg_temp.al_banco(:'franco', 10) \gset
select pg_temp.al_banco(:'franco', 40) \gset
select pg_temp.al_banco(:'franco', 70, 'annullato') \gset
select pg_temp.al_banco(:'gino2', 3) \gset

select tests.come(:'anna');
select throws_ok($$select * from public.cerca_clienti('fra')$$, '42501', 'Solo il salone', 'un cliente non cerca');
select tests.come(:'marco_utente');
select results_eq($$select tipo, nome, cognome, telefono_finale, tagli from public.cerca_clienti('fra')$$,
  $$values ('senza_app', 'Franco', 'Pace', '223', 2)$$,
  'il barbiere trova la scheda: del telefono solo le ultime tre cifre, tagli svolti senza gli annullati');
select is((select ultimo_appuntamento::date from public.cerca_clienti('franco')), current_date - 10,
  'l''ultimo appuntamento non annullato');
select ok((select bool_and(telefono_finale is null or telefono_finale ~ '^[0-9]{3}$')
           from public.cerca_clienti('an', 20)), 'mai più di tre cifre del telefono nei risultati');
select results_eq($$select tipo, id from public.cerca_clienti('marco')$$,
  format('values (%L, %L::uuid)', 'app', :'marco_utente'),
  'lo staff è tra i risultati (per i suoi appuntamenti personali)');
select results_eq($$select id from public.cerca_clienti('nicolo')$$, format('values (%L::uuid)', :'nicolo'),
  'senza accento trova Nicolò');
select results_eq($$select id from public.cerca_clienti('d''ange')$$, format('values (%L::uuid)', :'nicolo'),
  'con l''apostrofo e senza accento trova D''Àngelo');
select results_eq($$select id from public.cerca_clienti('dangelo')$$, format('values (%L::uuid)', :'nicolo'),
  'anche senza apostrofo');
select results_eq($$select id from public.cerca_clienti('pace franco')$$, format('values (%L::uuid)', :'franco'),
  'cognome prima del nome');
select results_eq($$select id from public.cerca_clienti('+39 333 123')$$, format('values (%L::uuid)', :'anna'),
  'per telefono con il +39');
select results_eq($$select id from public.cerca_clienti('0039333123')$$, format('values (%L::uuid)', :'anna'),
  'per telefono con lo 0039');
select results_eq($$select id from public.cerca_clienti('7654')$$, format('values (%L::uuid)', :'nicolo'),
  'per telefono senza prefisso, anche se il profilo non ce l''ha');
select is_empty($$select * from public.cerca_clienti('12')$$, 'meno di tre cifre: nessun risultato');
select results_eq($$select id from public.cerca_clienti('fr') order by 1$$,
  format('select unnest(array[%L, %L]::uuid[]) order by 1', :'franco', :'fredo'),
  'con due lettere solo chi comincia così (nome o cognome)');
select is_empty($$select * from public.cerca_clienti('ed')$$, 'con due lettere niente "contiene"');
select results_eq($$select id from public.cerca_clienti('fred')$$,
  format('values (%L::uuid), (%L::uuid)', :'fredo', :'alfredo'),
  'chi comincia con il testo viene prima di chi lo contiene');
select results_eq($$select id from public.cerca_clienti('gino')$$,
  format('values (%L::uuid), (%L::uuid)', :'gino2', :'gino1'),
  'a parità, chi è venuto più di recente viene prima');
select is((select count(*)::int from public.cerca_clienti('gino', 1)), 1, 'il limite vale');
select is_empty($$select * from public.cerca_clienti('%%')$$, 'il % si cerca come carattere, non trova tutti');
select is_empty($$select * from public.cerca_clienti('g_no')$$, 'il _ non fa da jolly ("g_no" non trova Gino)');
select is_empty($$select * from public.cerca_clienti('g%o')$$, 'nemmeno il % in mezzo');
select lives_ok($$select * from public.cerca_clienti('a\')$$, 'una barra rovesciata non rompe la ricerca');
select throws_ok($$select * from public.cerca_clienti('a')$$, 'P0001', 'Richiesta non valida', 'una lettera sola no');
select throws_ok(format('select * from public.cerca_clienti(%L)', repeat('a', 61)), 'P0001', 'Richiesta non valida',
  '61 caratteri no');
select throws_ok($$select * from public.cerca_clienti(null)$$, 'P0001', 'Richiesta non valida', 'senza testo no');
select throws_ok($$select * from public.cerca_clienti('gino', 21)$$, 'P0001', 'Richiesta non valida',
  'più di 20 risultati no');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Nome breve nell'agenda per una scheda spostata dalle colonne vecchie (tutto in nome)

select tests.crea_senza_app('Mario De Rossi') as vecchio \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (:'vecchio', :'marco', :'taglio', tstzrange((current_date + 5) + time '16:00', (current_date + 5) + time '16:30'));
select tests.come(:'marco_utente');
select is((select a ->> 'cliente' from jsonb_array_elements(public.agenda_salone(current_date + 5)::jsonb -> 'appuntamenti') a),
  'Mario R.', 'agenda: prima parola e iniziale dell''ultima, mai il cognome intero');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Eliminazione su richiesta

select pg_temp.al_banco(:'franco', -3, 'prenotato') as futuro_franco \gset
select tests.come(:'marco_utente');
select throws_ok(format('select public.elimina_cliente_senza_app(%L)', :'franco'), '42501', 'Solo il proprietario',
  'il barbiere non toglie una scheda');
select tests.come(:'luigi_utente');
select lives_ok(format('select public.elimina_cliente_senza_app(%L)', :'franco'), 'il proprietario la toglie');
select tests.come_amministratore();
select results_eq(format($$select count(*)::int, count(cliente_senza_app_id)::int from public.appuntamenti
  where id = %L or periodo && tstzrange(current_date - 71, current_date - 9)$$, :'futuro_franco'),
  $$values (4, 0)$$, 'i suoi appuntamenti restano, anonimi (anche quello futuro: lo decide il salone)');
select tests.come(:'luigi_utente');
select throws_ok(format('select public.elimina_cliente_senza_app(%L)', :'franco'), 'P0001', 'Cliente non trovato',
  'una seconda volta: non trovato');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Pulizia dei 24 mesi (T2-12): conta l'appuntamento più lontano nel tempo, finito

delete from public.appuntamenti;
delete from public.clienti_senza_app;
select tests.crea_senza_app('Oltre') as oltre \gset
select tests.crea_senza_app('Prima') as prima \gset
select tests.crea_senza_app('Giusta') as giusta \gset
select tests.crea_senza_app('Futuro') as futuro \gset
select tests.crea_senza_app('Vuota vecchia') as vuota_vecchia \gset
select tests.crea_senza_app('Vuota nuova') as vuota_nuova \gset
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
values (:'oltre', :'marco', :'taglio', tstzrange(now() - interval '24 months 1 day 30 minutes', now() - interval '24 months 1 day'), 'svolto'),
       (:'prima', :'marco', :'taglio', tstzrange(now() - interval '24 months -1 days 30 minutes', now() - interval '24 months -1 days'), 'mancato'),
       (:'prima', :'marco', :'taglio', tstzrange(now() - interval '30 months', now() - interval '30 months' + interval '30 minutes'), 'svolto'),
       (:'giusta', :'marco', :'taglio', tstzrange(now() - interval '24 months 30 minutes', now() - interval '24 months'), 'svolto'),
       (:'futuro', :'marco', :'taglio', tstzrange(now() - interval '40 months', now() - interval '40 months' + interval '30 minutes'), 'svolto'),
       (:'futuro', :'marco', :'taglio', tstzrange(now() + interval '10 days', now() + interval '10 days 30 minutes'), 'prenotato');
update public.clienti_senza_app set creato_il = now() - interval '25 months' where id = :'vuota_vecchia';
-- Le carte nascono con le schede: qui si invecchiano insieme (0106).
update public.carte set creata_il = now() - interval '40 months' where cliente_senza_app_id in (:'oltre', :'prima', :'giusta', :'futuro', :'vuota_vecchia');
select is(private.pulisci_clienti_senza_app(), 2, 'la pulizia toglie due schede');
select results_eq($$select nome from public.clienti_senza_app order by nome$$,
  $$values ('Futuro'), ('Giusta'), ('Prima'), ('Vuota nuova')$$,
  'via chi ha l''ultimo appuntamento finito da 24 mesi e un giorno e la scheda vuota vecchia; restano chi è al giorno esatto, chi è dentro di un giorno e chi ha un appuntamento futuro');
select is((select count(*)::int from public.appuntamenti where cliente_senza_app_id is null), 1,
  'l''appuntamento della scheda tolta resta, anonimo');
select is(private.pulisci_clienti_senza_app(), 0, 'una seconda volta non toglie niente');

-- ---------------------------------------------------------------------------------------------
-- Gli indici a trigrammi servono davvero: la condizione "contiene" di cerca_clienti deve essere
-- scritta come l'espressione dell'indice, altrimenti Postgres li aggiorna e non li legge mai.

create function pg_temp.piano(sql text) returns text language plpgsql as $$
declare
  riga text;
  tutto text := '';
begin
  set local enable_seqscan = off;
  for riga in execute 'explain ' || sql loop
    tutto := tutto || riga || E'\n';
  end loop;
  reset enable_seqscan;
  return tutto;
end;
$$;

select matches(pg_temp.piano($$select 1 from public.clienti_senza_app t
  where (coalesce(t.nome_normalizzato, '') || ' ' || coalesce(t.cognome_normalizzato, '')) like '%ross%'
     or (coalesce(t.cognome_normalizzato, '') || ' ' || coalesce(t.nome_normalizzato, '')) like '%ross%'$$),
  'clienti_senza_app_nome_trgm', 'la ricerca "contiene" sulle schede usa l''indice a trigrammi');
select matches(pg_temp.piano($$select 1 from public.profili t
  where (coalesce(t.nome_normalizzato, '') || ' ' || coalesce(t.cognome_normalizzato, '')) like '%ross%'
     or (coalesce(t.cognome_normalizzato, '') || ' ' || coalesce(t.nome_normalizzato, '')) like '%ross%'$$),
  'profili_nome_trgm', 'la ricerca "contiene" sui profili usa l''indice a trigrammi');

select * from finish();
rollback;
