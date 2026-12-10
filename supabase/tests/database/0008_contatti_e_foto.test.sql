-- Migrazione 0013: contatti del salone (formati, permessi per ruolo) e foto dei barbieri
-- (formato del percorso, bucket pubblico, policy di Storage per ruolo).
-- Tipo e misura dei file li controlla il servizio Storage: si provano via HTTP in db:stress.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(80);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('marco@example.com') as marco_utente \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
select tests.collega_barbiere(:'marco', :'marco_utente');

-- Parte da contatti vuoti (il seed locale ne mette di prova).
update public.impostazioni_salone set indirizzo = null, citta = null, telefono = null,
  whatsapp = null, instagram = null, latitudine = null, longitudine = null;

-- ---------------------------------------------------------------------------------------------
-- Formati dei contatti (come amministratore: i controlli valgono per chiunque scriva)

select lives_ok($$update public.impostazioni_salone set telefono = '+390212345678', whatsapp = '+393331234567'$$,
  'telefono e WhatsApp in formato internazionale sono accettati');
select lives_ok($$update public.impostazioni_salone set telefono = '+12025550123'$$,
  'un numero estero è accettato');
select lives_ok($$update public.impostazioni_salone set telefono = '+39123456'$$,
  '8 cifre in tutto è il minimo accettato');
select lives_ok($$update public.impostazioni_salone set telefono = '+391234567890123'$$,
  '15 cifre in tutto è il massimo accettato');
select throws_ok($$update public.impostazioni_salone set telefono = '+3912345'$$, '23514', null,
  '7 cifre sono troppo poche');
select throws_ok($$update public.impostazioni_salone set telefono = '+3912345678901234'$$, '23514', null,
  '16 cifre sono troppe');
select throws_ok($$update public.impostazioni_salone set telefono = '0212345678'$$, '23514', null,
  'un numero senza prefisso internazionale è rifiutato');
select throws_ok($$update public.impostazioni_salone set telefono = '+39 02 1234 5678'$$, '23514', null,
  'gli spazi nel numero sono rifiutati (wa.me e tel: li vogliono attaccati)');
select throws_ok($$update public.impostazioni_salone set telefono = '+0391234567'$$, '23514', null,
  'un prefisso del paese che inizia con 0 è rifiutato');
select throws_ok($$update public.impostazioni_salone set telefono = '00390212345678'$$, '23514', null,
  'il prefisso 00 al posto del + è rifiutato');
select throws_ok($$update public.impostazioni_salone set telefono = '+39٠٢١٢٣٤٥٦٧٨'$$, '23514', null,
  'cifre di altri alfabeti sono rifiutate');
select throws_ok($$update public.impostazioni_salone set telefono = '+390212345678' || chr(10)$$, '23514', null,
  'un a capo in fondo al numero è rifiutato');
select throws_ok($$update public.impostazioni_salone set whatsapp = '+39021234567📞'$$, '23514', null,
  'un''emoji nel numero WhatsApp è rifiutata');
select throws_ok($$update public.impostazioni_salone set whatsapp = '+39-333-1234567'$$, '23514', null,
  'trattini nel numero WhatsApp sono rifiutati');

select lives_ok($$update public.impostazioni_salone set instagram = 'galluccio_parrucchieri.it'$$,
  'un nome Instagram con lettere, cifre, punto e trattino basso è accettato');
select lives_ok($$update public.impostazioni_salone set instagram = repeat('a', 30)$$,
  '30 caratteri è il massimo accettato per Instagram');
select throws_ok($$update public.impostazioni_salone set instagram = repeat('a', 31)$$, '23514', null,
  '31 caratteri sono troppi per Instagram');
select throws_ok($$update public.impostazioni_salone set instagram = '@galluccio'$$, '23514', null,
  'il nome Instagram con la @ è rifiutato');
select throws_ok($$update public.impostazioni_salone set instagram = 'gallùccio'$$, '23514', null,
  'le lettere accentate sono rifiutate');
select throws_ok($$update public.impostazioni_salone set instagram = 'gallu💈'$$, '23514', null,
  'le emoji sono rifiutate');
select throws_ok($$update public.impostazioni_salone set instagram = 'galluccio/../x'$$, '23514', null,
  'barre e punti doppi sono rifiutati');
select throws_ok($$update public.impostazioni_salone set instagram = '.galluccio'$$, '23514', null,
  'un punto all''inizio è rifiutato');
select throws_ok($$update public.impostazioni_salone set instagram = 'galluccio.'$$, '23514', null,
  'un punto alla fine è rifiutato');
select throws_ok($$update public.impostazioni_salone set instagram = 'gallu ccio'$$, '23514', null,
  'gli spazi in mezzo sono rifiutati');
select throws_ok($$update public.impostazioni_salone set instagram = 'https://instagram.com/x'$$, '23514', null,
  'un indirizzo web al posto del nome è rifiutato');

select lives_ok($$update public.impostazioni_salone set indirizzo = 'Via Roma 1', citta = '00100 Roma'$$,
  'indirizzo e città sono accettati');
select lives_ok($$update public.impostazioni_salone set indirizzo = repeat('a', 200), citta = repeat('b', 80)$$,
  'indirizzo di 200 e città di 80 caratteri sono il massimo accettato');
select throws_ok($$update public.impostazioni_salone set indirizzo = repeat('a', 201)$$, '23514', null,
  'un indirizzo di 201 caratteri è rifiutato');
select throws_ok($$update public.impostazioni_salone set citta = repeat('b', 81)$$, '23514', null,
  'una città di 81 caratteri è rifiutata');
select throws_ok($$update public.impostazioni_salone set indirizzo = 'Via Roma 1' || chr(10) || 'Scala B'$$, '23514', null,
  'un indirizzo su due righe è rifiutato');
select throws_ok($$update public.impostazioni_salone set citta = 'Roma' || chr(9)$$, '23514', null,
  'una tabulazione nella città è rifiutata');
select throws_ok($$update public.impostazioni_salone set indirizzo = 'Via Roma' || chr(8232) || '1'$$, '23514', null,
  'un separatore di riga Unicode nell''indirizzo è rifiutato');
select throws_ok($$update public.impostazioni_salone set indirizzo = 'Via' || chr(8203) || 'Roma'$$, '23514', null,
  'uno spazio di larghezza zero nell''indirizzo è rifiutato');
select throws_ok($$update public.impostazioni_salone set citta = 'Roma' || chr(8238) || 'amoR'$$, '23514', null,
  'un''inversione della direzione del testo nella città è rifiutata');

-- Spazi ai bordi tolti, testo vuoto = contatto assente.
update public.impostazioni_salone set indirizzo = '  Via Roma 1  ', citta = chr(160) || ' ' || chr(160), telefono = '',
  whatsapp = ' +393331234567 ', instagram = '';
select results_eq(
  'select indirizzo, citta, telefono, whatsapp, instagram from public.impostazioni_salone',
  $$values ('Via Roma 1'::text, null::text, null::text, '+393331234567'::text, null::text)$$,
  'gli spazi ai bordi (anche non separabili) si tolgono e i contatti vuoti diventano assenti');

select lives_ok($$update public.impostazioni_salone set latitudine = 41.902782, longitudine = 12.496366$$,
  'coordinate valide sono accettate');
select lives_ok($$update public.impostazioni_salone set latitudine = -90, longitudine = 180$$,
  'i confini delle coordinate sono accettati');
select lives_ok($$update public.impostazioni_salone set latitudine = null, longitudine = null$$,
  'nessuna coordinata è accettato');
select throws_ok($$update public.impostazioni_salone set latitudine = 41.9$$, '23514', null,
  'la sola latitudine è rifiutata');
select throws_ok($$update public.impostazioni_salone set latitudine = null, longitudine = 12.5$$, '23514', null,
  'la sola longitudine è rifiutata');
select throws_ok($$update public.impostazioni_salone set latitudine = 90.0001, longitudine = 12$$, '23514', null,
  'una latitudine oltre 90 è rifiutata');
select throws_ok($$update public.impostazioni_salone set latitudine = 41, longitudine = -180.5$$, '23514', null,
  'una longitudine oltre 180 è rifiutata');
select throws_ok($$update public.impostazioni_salone set latitudine = 'NaN', longitudine = 12$$, '23514', null,
  'NaN come latitudine è rifiutato');
select throws_ok($$update public.impostazioni_salone set latitudine = 41, longitudine = 'Infinity'$$, '23514', null,
  'infinito come longitudine è rifiutato');

-- ---------------------------------------------------------------------------------------------
-- Chi legge e chi modifica i contatti

update public.impostazioni_salone set telefono = '+390212345678', latitudine = null, longitudine = null;

select tests.come_anonimo();
select is((select telefono from public.impostazioni_salone), '+390212345678',
  'il visitatore legge i contatti (sono pubblici)');
select throws_ok($$update public.impostazioni_salone set telefono = '+390000000001'$$, '42501', null,
  'il visitatore non modifica i contatti');
select tests.come_amministratore();

select tests.come(:'anna');
update public.impostazioni_salone set telefono = '+390000000002', instagram = 'truffa';
select tests.come_amministratore();
select results_eq('select telefono, instagram from public.impostazioni_salone',
  $$values ('+390212345678'::text, null::text)$$, 'il cliente non modifica i contatti');

select tests.come(:'marco_utente');
update public.impostazioni_salone set whatsapp = '+390000000003';
select tests.come_amministratore();
select is((select whatsapp from public.impostazioni_salone), '+393331234567',
  'il barbiere non modifica i contatti');

select tests.come(:'luigi');
select lives_ok($$update public.impostazioni_salone set indirizzo = 'Via Nuova 2', citta = 'Milano',
  telefono = '+390298765432', whatsapp = '+393339876543', instagram = 'galluccio',
  latitudine = 45.46, longitudine = 9.19$$,
  'il proprietario modifica tutti i contatti (grant per colonna aggiunto)');
select throws_ok($$update public.impostazioni_salone set telefono = 'non è un numero'$$, '23514', null,
  'anche il proprietario riceve l''errore su un numero sbagliato');
select throws_ok($$update public.impostazioni_salone set aggiornato_il = now() - interval '1 year'$$, '42501', null,
  'il proprietario non scrive le colonne senza grant');
select tests.come_amministratore();
select results_eq('select indirizzo, citta, telefono, instagram from public.impostazioni_salone',
  $$values ('Via Nuova 2'::text, 'Milano'::text, '+390298765432'::text, 'galluccio'::text)$$,
  'i contatti del proprietario sono salvati');

-- ---------------------------------------------------------------------------------------------
-- Percorso della foto nei barbieri

select lives_ok(format($$update public.barbieri set foto_percorso = 'barbieri/3f2a9c-01_b.webp' where id = %L$$, :'marco'),
  'un percorso nella cartella barbieri/ con estensione webp è accettato');
select lives_ok(format($$update public.barbieri set foto_percorso = 'barbieri/x.jpeg' where id = %L$$, :'marco'),
  'l''estensione jpeg è accettata');
select lives_ok(format($$update public.barbieri set foto_percorso = null where id = %L$$, :'marco'),
  'un barbiere senza foto è accettato');
select throws_ok(format($$update public.barbieri set foto_percorso = 'foto.webp' where id = %L$$, :'marco'),
  '23514', null, 'un percorso fuori dalla cartella barbieri/ è rifiutato');
select throws_ok(format($$update public.barbieri set foto_percorso = 'barbieri/../segreti/x.png' where id = %L$$, :'marco'),
  '23514', null, 'un percorso con .. è rifiutato');
select throws_ok(format($$update public.barbieri set foto_percorso = 'barbieri/sotto/x.png' where id = %L$$, :'marco'),
  '23514', null, 'una sottocartella è rifiutata');
select throws_ok(format($$update public.barbieri set foto_percorso = 'barbieri/x.gif' where id = %L$$, :'marco'),
  '23514', null, 'un''estensione non ammessa è rifiutata');
select throws_ok(format($$update public.barbieri set foto_percorso = 'barbieri/x.PNG' where id = %L$$, :'marco'),
  '23514', null, 'un''estensione maiuscola è rifiutata (le policy di Storage vogliono la minuscola)');
select throws_ok(format($$update public.barbieri set foto_percorso = 'barbieri/x.png.svg' where id = %L$$, :'marco'),
  '23514', null, 'una doppia estensione è rifiutata');
select throws_ok(format($$update public.barbieri set foto_percorso = 'https://esempio.it/x.png' where id = %L$$, :'marco'),
  '23514', null, 'un indirizzo web al posto del percorso è rifiutato');
select throws_ok(format($$update public.barbieri set foto_percorso = 'barbieri/.png' where id = %L$$, :'marco'),
  '23514', null, 'un nome vuoto è rifiutato');

-- ---------------------------------------------------------------------------------------------
-- Bucket e policy di Storage

select results_eq(
  $$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'salone-pubblico'$$,
  $$values (true, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp'])$$,
  'il bucket salone-pubblico è pubblico, al massimo 5 MB, solo JPEG, PNG e WebP');
select policies_are('storage', 'objects', array[
  'salone-pubblico: il proprietario vede le foto',
  'salone-pubblico: il proprietario carica le foto dei barbieri',
  'salone-pubblico: il proprietario cancella le foto dei barbieri'
], 'su storage.objects ci sono solo le policy del bucket del salone');

-- Il servizio Storage cancella i file con questa impostazione accesa; senza, un trigger di
-- Storage rifiuta ogni delete diretto. Qui la si accende per provare le policy di cancellazione.
select set_config('storage.allow_delete_query', 'true', true);

-- Il proprietario carica nella cartella giusta…
select tests.come(:'luigi');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/nuova.webp')$$,
  'il proprietario carica una foto in barbieri/');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'altro/x.webp')$$,
  '42501', null, 'il proprietario non carica fuori da barbieri/');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/x.svg')$$,
  '42501', null, 'il proprietario non carica un file con estensione non ammessa');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/../x.webp')$$,
  '42501', null, 'il proprietario non carica un percorso con ..');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('altro-bucket', 'barbieri/x.webp')$$,
  '42501', null, 'il proprietario non carica in un altro bucket');
update storage.objects set name = 'barbieri/rinominata.webp' where name = 'barbieri/nuova.webp';
select is((select count(*)::int from storage.objects where bucket_id = 'salone-pubblico' and name = 'barbieri/nuova.webp'), 1,
  'il proprietario vede le foto del bucket e non può rinominarle (nessuna policy update; la sovrascrittura via API è provata in db:stress)');
insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/da-cancellare.webp');
insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/in-uso.webp');
select tests.come_amministratore();
update public.barbieri set foto_percorso = 'barbieri/in-uso.webp' where id = :'marco';
-- File messo dal server fuori dalla cartella barbieri/: il proprietario non lo tocca dall'app.
insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'altro/server.webp');

-- …cliente, barbiere e visitatore no.
select tests.come(:'anna');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/cliente.webp')$$,
  '42501', null, 'il cliente non carica foto');
select is_empty($$select 1 from storage.objects where bucket_id = 'salone-pubblico'$$,
  'il cliente non elenca i file del bucket');
delete from storage.objects where bucket_id = 'salone-pubblico';
select tests.come_amministratore();
select is((select count(*)::int from storage.objects where bucket_id = 'salone-pubblico' and name like any (array['barbieri/nuova.webp', 'barbieri/da-cancellare.webp', 'altro/server.webp'])), 3,
  'il cliente non cancella foto');

select tests.come(:'marco_utente');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/marco.webp')$$,
  '42501', null, 'il barbiere non carica la propria foto (la gestisce il proprietario)');
delete from storage.objects where bucket_id = 'salone-pubblico';
select tests.come_amministratore();
select is((select count(*)::int from storage.objects where bucket_id = 'salone-pubblico' and name = 'barbieri/da-cancellare.webp'), 1,
  'il barbiere non cancella foto');

-- Cancellazione: il proprietario solo in barbieri/.
select tests.come(:'luigi');
delete from storage.objects where bucket_id = 'salone-pubblico'
  and name in ('barbieri/da-cancellare.webp', 'altro/server.webp', 'barbieri/in-uso.webp');
select tests.come_amministratore();
select is((select count(*)::int from storage.objects where name = 'barbieri/in-uso.webp'), 1,
  'il proprietario non cancella una foto ancora indicata da un barbiere');
select results_eq($$select name from storage.objects where bucket_id = 'salone-pubblico' and name in ('barbieri/da-cancellare.webp', 'altro/server.webp')$$,
  $$values ('altro/server.webp'::text)$$,
  'il proprietario cancella una foto in barbieri/, non i file fuori da quella cartella');

select tests.come_anonimo();
select throws_ok($$insert into storage.objects (bucket_id, name) values ('salone-pubblico', 'barbieri/anonimo.webp')$$,
  '42501', null, 'il visitatore non carica foto');
select is_empty($$select 1 from storage.objects where bucket_id = 'salone-pubblico'$$,
  'il visitatore non elenca i file del bucket (il bucket pubblico basta per leggerli)');
select tests.come_amministratore();

select * from finish();
rollback;
