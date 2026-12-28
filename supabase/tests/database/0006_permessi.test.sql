-- Fotografia dei permessi dell'API: quali tabelle e funzioni esistono e cosa possono fare
-- visitatore (anon) e utente collegato (authenticated) a livello di grant. Le policy RLS
-- restringono poi riga per riga (altri test). Se una migrazione aggiunge una tabella, una funzione
-- o un permesso, questo test fallisce finché non lo si aggiorna di proposito.
begin;
\ir ../aiuti.psql

select plan(185);

select tables_are('public', array[
  'appuntamenti', 'avvisi', 'avvisi_automatici', 'avvisi_ricevuti', 'barbieri', 'barbieri_servizi', 'carte', 'categorie', 'chiusure', 'clienti_senza_app', 'dispositivi_notifiche', 'impostazioni_salone', 'lavori',
  'orari_settimanali', 'periodi_orario', 'premi', 'prodotti', 'profili', 'ruoli_utente', 'serie_appuntamenti', 'servizi'
], 'le tabelle esposte dall''API sono solo queste');
select functions_are('public', array[
  'agenda_salone', 'aggiungi_staff', 'annulla_appuntamento', 'annulla_avviso', 'annullati_salone', 'anteprima_avviso', 'anteprima_carta_fedelta',
  'anteprima_chiusura', 'anteprima_serie', 'appuntamenti_fuori_orario', 'appuntamento_salone', 'avvisi_telegram', 'azzera_secondo_fattore', 'calendario', 'cambia_calendario', 'cambia_consenso', 'cambia_serie',
  'cerca_clienti', 'chiudi_e_annulla', 'chiusure_salone', 'collega_avvisi_telegram', 'collega_calendario', 'conferma_giornata', 'conferma_registrazione', 'consegna_accesso_apple', 'contenuti_home',
  'crea_serie', 'disiscrivi', 'elenco_clienti', 'elenco_lavori', 'elenco_vetrina', 'elimina_account', 'elimina_cliente_senza_app', 'elimina_periodo',
  'elimina_servizio',
  'esporta_miei_dati', 'ferma_serie', 'festivita_proposte', 'fine_giornata', 'giornate_da_confermare', 'mia_carta', 'miei_appuntamenti', 'miei_avvisi', 'miei_calendari',
  'mio_codice_premio', 'mio_ruolo', 'numeri_salone', 'orari_liberi', 'orari_liberi_salone', 'orari_salone', 'ordina_categorie', 'ordina_prodotti', 'primi_posti_liberi',
  'registra_dispositivo', 'registra_errore', 'riapri_chiusura', 'rigenera_calendario', 'riepilogo_chiusura', 'riordina_barbieri', 'riordina_servizi', 'ripeti_periodo', 'salone_annulla_appuntamento',
  'salone_avvisi', 'salone_carta_senza_app', 'salone_categorie', 'salone_collega_cliente', 'salone_correggi_presenza', 'salone_lavori', 'salone_leggi_codice',
  'salone_modifica_appuntamento', 'salone_muovi_timbri', 'salone_nuovo_appuntamento', 'salone_rimetti_premio', 'salone_segna_mancato', 'salone_usa_codice',
  'salone_usa_premio', 'salone_vetrina', 'salva_avviso', 'salva_avviso_automatico', 'salva_carta_fedelta', 'salva_categoria', 'salva_lavoro', 'salva_orario',
  'salva_periodo', 'salva_prodotto', 'salva_servizi_barbiere', 'salva_servizio', 'scheda_cliente', 'scollega_avvisi_telegram', 'scollega_calendario', 'segna_avvisi_letti',
  'sposta_appuntamento', 'staff', 'storico_cliente', 'tieni_fuori_orario', 'togli_categoria', 'togli_lavoro', 'togli_prodotto', 'togli_staff'],
  'le funzioni esposte dall''API sono solo queste');

-- Visitatore: legge solo i dati pubblici del salone.
select table_privs_are('public', 'impostazioni_salone', 'anon', array['SELECT']);
select table_privs_are('public', 'servizi', 'anon', array['SELECT']);
select table_privs_are('public', 'barbieri_servizi', 'anon', array['SELECT']);
select table_privs_are('public', 'orari_settimanali', 'anon', array['SELECT']);
select table_privs_are('public', 'barbieri', 'anon', array['SELECT']);
select table_privs_are('public', 'chiusure', 'anon', array[]::text[]);
select table_privs_are('public', 'serie_appuntamenti', 'anon', array[]::text[]);
select table_privs_are('public', 'serie_appuntamenti', 'authenticated', array[]::text[]);
select column_privs_are('public', 'appuntamenti', 'serie_id', 'authenticated', array['SELECT']); -- mai insert né update
select table_privs_are('public', 'appuntamenti', 'anon', array[]::text[]);
select table_privs_are('public', 'profili', 'anon', array[]::text[]);
select table_privs_are('public', 'dispositivi_notifiche', 'anon', array[]::text[]);
select function_privs_are('public', 'registra_dispositivo', array['text', 'piattaforma_dispositivo'], 'anon', array[]::text[]);
select table_privs_are('public', 'ruoli_utente', 'anon', array[]::text[]);
select function_privs_are('public', 'annulla_appuntamento', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'elimina_account', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'consegna_accesso_apple', array['text', 'text'], 'anon', array[]::text[]);
select function_privs_are('public', 'esporta_miei_dati', array[]::text[], 'anon', array[]::text[]);
-- Consensi (0080): il visitatore può solo smettere, dal collegamento di un'email. Il consenso nuovo e
-- le date non si scrivono direttamente; registro e gettoni non li legge nessun ruolo dell'API.
select function_privs_are('public', 'cambia_consenso', array['text', 'boolean', 'smallint'], 'anon', array[]::text[]);
select function_privs_are('public', 'cambia_consenso', array['text', 'boolean', 'smallint'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'disiscrivi', array['uuid'], 'anon', array['EXECUTE']);
select function_privs_are('public', 'disiscrivi', array['uuid'], 'authenticated', array['EXECUTE']);
select column_privs_are('public', 'profili', 'consenso_abitudini', 'authenticated', array['SELECT']);
select column_privs_are('public', 'profili', 'consenso_abitudini_il', 'authenticated', array['SELECT']);
select table_privs_are('private', 'registro_consensi', 'authenticated', array[]::text[]);
select table_privs_are('private', 'registro_consensi', 'service_role', array[]::text[]);
select table_privs_are('private', 'disiscrizioni', 'authenticated', array[]::text[]);
select table_privs_are('private', 'auguri_compleanno', 'authenticated', array[]::text[]);
select table_privs_are('private', 'disiscrizioni', 'anon', array[]::text[]);
-- Lavori, prodotti e categorie (0081): tutti leggono le colonne da mostrare, nessuno scrive. Il permesso
-- di chi compare non ha nessun privilegio.
select table_privs_are('public', t, r, array[]::text[], format('%s: nessun permesso su tutta la tabella per %s', t, r))
from unnest(array['lavori', 'prodotti']) t, unnest(array['anon', 'authenticated']) r;
select table_privs_are('public', 'categorie', r, array['SELECT']) from unnest(array['anon', 'authenticated']) r;
select results_eq($$
  select distinct x.* from (
    select table_name::text collate "C", string_agg(column_name::text, ', ' order by column_name::text)::text collate "C"
    from information_schema.column_privileges
    where table_schema = 'public' and table_name in ('lavori', 'prodotti') and grantee in ('anon', 'authenticated')
    group by table_name, grantee) x order by 1$$,
  $$values ('lavori' collate "C", 'altezza, barbiere_id, categoria_id, copertina, creato_il, durata_secondi, file, id, larghezza, tipo' collate "C"),
           ('prodotti', 'altezza, categoria_id, descrizione, foto, id, larghezza, nome, ordine, prezzo_centesimi, quantita, unita')$$,
  'lavori e prodotti: le colonne da mostrare, le stesse per chi ha un account e chi no');
select is((select count(*)::int from information_schema.column_privileges
           where table_schema = 'public' and table_name in ('lavori', 'prodotti', 'categorie') and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT'),
  0, 'e nessuna si scrive');
select function_privs_are('public', 'contenuti_home', array[]::text[], r, array['EXECUTE']) from unnest(array['anon', 'authenticated']) r;
select function_privs_are('public', 'elenco_vetrina', array[]::text[], r, array['EXECUTE']) from unnest(array['anon', 'authenticated']) r;
select function_privs_are('public', 'elenco_lavori', array['uuid', 'uuid', 'jsonb'], r, array['EXECUTE']) from unnest(array['anon', 'authenticated']) r;
select ok(has_function_privilege('authenticated', 'private.file_pubblico_in_uso(text)', 'execute')
          and not has_function_privilege('anon', 'private.file_pubblico_in_uso(text)', 'execute')
          and not has_function_privilege('anon', 'private.percorso_pubblico_valido(text)', 'execute'),
  'i controlli delle policy di Storage: solo gli utenti collegati');
-- Password mai confermata (0091): l'hash messo da parte non lo legge nessun ruolo dell'API.
select function_privs_are('public', 'conferma_registrazione', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'conferma_registrazione', array['uuid'], 'authenticated', array['EXECUTE']);
select table_privs_are('private', 'registrazioni_da_completare', 'anon', array[]::text[]);
select table_privs_are('private', 'registrazioni_da_completare', 'authenticated', array[]::text[]);
select table_privs_are('private', 'registrazioni_da_completare', 'service_role', array[]::text[]);
-- Registro degli errori dell'app (0101): tutti ci scrivono, anche prima di entrare; nessuno lo legge.
select function_privs_are('public', 'registra_errore', array['codice_errore_app', 'schermata_app', 'text', 'text'], r, array['EXECUTE']) from unnest(array['anon', 'authenticated']) r;
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r where has_table_privilege(r, 'private.errori_app', 'select, insert, update, delete')),
  0, 'registro degli errori: nessun ruolo dell''API lo tocca');
-- Orari liberi solo con un account (T2-10).
select function_privs_are('public', 'orari_liberi', array['uuid', 'uuid', 'date', 'integer', 'uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'primi_posti_liberi', array['uuid', 'uuid', 'uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'sposta_appuntamento', array['uuid', 'timestamp with time zone', 'uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'miei_appuntamenti', array[]::text[], 'anon', array[]::text[]);
-- Periodi di orario (0026): i periodi li legge solo lo staff; l'orario del salone che ne esce lo
-- vede anche il visitatore, come le fasce; gli appuntamenti fuori orario solo lo staff.
select table_privs_are('public', 'periodi_orario', 'anon', array[]::text[]);
select function_privs_are('public', 'orari_salone', array['date', 'integer'], 'anon', array['EXECUTE']);
select function_privs_are('public', 'appuntamenti_fuori_orario', array['integer', 'timestamp with time zone', 'uuid', 'integer'], 'anon', array[]::text[]);
-- Azzerare il secondo fattore di un barbiere (0103): dentro, solo il proprietario.
select function_privs_are('public', 'azzera_secondo_fattore', array['uuid'], 'anon', array[]::text[]);
-- Agenda del salone (0030): solo con un account; dentro le funzioni controllano lo staff.
select function_privs_are('public', 'mio_ruolo', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'agenda_salone', array['date', 'integer', 'uuid[]'], 'anon', array[]::text[]);
select function_privs_are('public', 'annullati_salone', array['date', 'integer'], 'anon', array[]::text[]);
select function_privs_are('public', 'appuntamento_salone', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'chiusure_salone', array['date', 'date'], 'anon', array[]::text[]);
-- Clienti senza app (0031): la tabella non si legge dall'API, nemmeno con un account; la ricerca e
-- l'eliminazione passano dalle funzioni, che controllano lo staff e il proprietario.
select table_privs_are('public', 'clienti_senza_app', 'anon', array[]::text[]);
select function_privs_are('public', 'cerca_clienti', array['text', 'integer'], 'anon', array[]::text[]);
select function_privs_are('public', 'elimina_cliente_senza_app', array['uuid'], 'anon', array[]::text[]);

-- Orari, periodi, "Tieni" e accessi dello staff (0037): solo con un account; dentro le funzioni
-- controllano il proprietario (o lo staff, per "Tieni").
select function_privs_are('public', 'salva_orario', array['uuid', 'uuid', 'jsonb', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'salva_periodo', array['uuid', 'uuid', 'text', 'date', 'date', 'jsonb', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'ripeti_periodo', array['uuid', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'elimina_periodo', array['uuid', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'tieni_fuori_orario', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'staff', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'aggiungi_staff', array['text', 'boolean', 'uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'togli_staff', array['uuid'], 'anon', array[]::text[]);
-- Impostazioni della carta (0066): solo con un account; dentro le funzioni controllano il proprietario.
select function_privs_are('public', 'salva_carta_fedelta', array['integer', 'integer', 'text', 'integer', 'time without time zone', 'timestamp with time zone'], 'anon', array[]::text[]);
select function_privs_are('public', 'salva_carta_fedelta', array['integer', 'integer', 'text', 'integer', 'time without time zone', 'timestamp with time zone'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'anteprima_carta_fedelta', array['integer'], 'anon', array[]::text[]);
select function_privs_are('public', 'anteprima_carta_fedelta', array['integer'], 'authenticated', array['EXECUTE']);
-- Servizi e prezzi (0041): solo con un account; dentro le funzioni controllano il proprietario.
select function_privs_are('public', 'salva_servizio', array['uuid', 'text', 'text', 'integer', 'integer', 'boolean', 'jsonb', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'salva_servizi_barbiere', array['uuid', 'jsonb', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'riordina_servizi', array['uuid[]'], 'anon', array[]::text[]);
select function_privs_are('public', 'riordina_barbieri', array['uuid[]'], 'anon', array[]::text[]);
select function_privs_are('public', 'elimina_servizio', array['uuid'], 'anon', array[]::text[]);

-- Utente collegato: i grant di tabella (le policy decidono le righe, i grant di colonna i campi).
select table_privs_are('public', 'impostazioni_salone', 'authenticated', array['SELECT']);
select table_privs_are('public', 'servizi', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'barbieri_servizi', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'orari_settimanali', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'chiusure', 'authenticated', array[]::text[]);
select column_privs_are('public', 'chiusure', 'periodo', 'authenticated', array['SELECT']);
select column_privs_are('public', 'chiusure', 'motivo', 'authenticated', array[]::text[]);
select table_privs_are('public', 'barbieri', 'authenticated', array['SELECT', 'DELETE']);
select table_privs_are('public', 'appuntamenti', 'authenticated', array['SELECT', 'DELETE']);
select table_privs_are('public', 'profili', 'authenticated', array['SELECT']);
-- Dispositivi: si leggono e si tolgono i propri, si registrano solo con registra_dispositivo.
select table_privs_are('public', 'dispositivi_notifiche', 'authenticated', array['SELECT', 'DELETE']);
select function_privs_are('public', 'registra_dispositivo', array['text', 'piattaforma_dispositivo'], 'authenticated', array['EXECUTE']);
select table_privs_are('public', 'ruoli_utente', 'authenticated', array['SELECT']);
select function_privs_are('public', 'esporta_miei_dati', array[]::text[], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'orari_liberi', array['uuid', 'uuid', 'date', 'integer', 'uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'primi_posti_liberi', array['uuid', 'uuid', 'uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'sposta_appuntamento', array['uuid', 'timestamp with time zone', 'uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'miei_appuntamenti', array[]::text[], 'authenticated', array['EXECUTE']);
select table_privs_are('public', 'periodi_orario', 'authenticated', array['SELECT', 'DELETE']);
select results_eq($$
  select string_agg(privilege_type || ' ' || column_name, ', ' order by privilege_type, column_name)::text collate "C"
  from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'periodi_orario'
    and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE')$$,
  $$values ('INSERT barbiere_id, INSERT nome, INSERT validita, UPDATE nome, UPDATE validita' collate "C")$$,
  'periodi_orario: il barbiere si sceglie solo creando il periodo');
select function_privs_are('public', 'orari_salone', array['date', 'integer'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'appuntamenti_fuori_orario', array['integer', 'timestamp with time zone', 'uuid', 'integer'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'mio_ruolo', array[]::text[], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'azzera_secondo_fattore', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'agenda_salone', array['date', 'integer', 'uuid[]'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'annullati_salone', array['date', 'integer'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'appuntamento_salone', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'chiusure_salone', array['date', 'date'], 'authenticated', array['EXECUTE']);
select table_privs_are('public', 'clienti_senza_app', 'authenticated', array[]::text[]);
select function_privs_are('public', 'cerca_clienti', array['text', 'integer'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'elimina_cliente_senza_app', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('private', 'crea_cliente_senza_app', array['text', 'text', 'text', 'boolean'],
  'authenticated', array[]::text[]);
-- Operazioni del salone (0032): solo con un account, il ruolo si controlla dentro; il marcatore
-- e il registro non si toccano dall'API.
select function_privs_are('public', 'salone_nuovo_appuntamento',
  array['uuid', 'uuid', 'jsonb', 'uuid', 'uuid', 'timestamp with time zone', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_nuovo_appuntamento',
  array['uuid', 'uuid', 'jsonb', 'uuid', 'uuid', 'timestamp with time zone', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_annulla_appuntamento', array['uuid', 'timestamp with time zone'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_segna_mancato', array['uuid', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_modifica_appuntamento',
  array['uuid', 'timestamp with time zone', 'uuid', 'uuid', 'boolean', 'timestamp with time zone'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_modifica_appuntamento',
  array['uuid', 'timestamp with time zone', 'uuid', 'uuid', 'boolean', 'timestamp with time zone'], 'anon', array[]::text[]);
select function_privs_are('public', 'orari_liberi_salone', array['uuid', 'uuid', 'date', 'uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('private', 'inizia_operazione_salone', array[]::text[], 'authenticated', array[]::text[]);
select table_privs_are('private', 'operazioni_salone', 'authenticated', array[]::text[]);
select table_privs_are('private', 'storico_appuntamenti', 'authenticated', array[]::text[]);
select is_empty($$
  select privilege_type from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'appuntamenti' and column_name = 'fuori_orario_ok'
    and grantee in ('anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE')$$,
  'appuntamenti: fuori_orario_ok non si scrive dall''API');

select function_privs_are('public', 'salva_orario', array['uuid', 'uuid', 'jsonb', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salva_periodo', array['uuid', 'uuid', 'text', 'date', 'date', 'jsonb', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'ripeti_periodo', array['uuid', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'elimina_periodo', array['uuid', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'tieni_fuori_orario', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'staff', array[]::text[], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'aggiungi_staff', array['text', 'boolean', 'uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'togli_staff', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salva_servizio', array['uuid', 'text', 'text', 'integer', 'integer', 'boolean', 'jsonb', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salva_servizi_barbiere', array['uuid', 'jsonb', 'boolean'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'riordina_servizi', array['uuid[]'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'riordina_barbieri', array['uuid[]'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'elimina_servizio', array['uuid'], 'authenticated', array['EXECUTE']);
-- Carta fedeltà (0053): le tabelle non si leggono dall'API; il cliente ha solo mia_carta().
select table_privs_are('public', 'carte', 'anon', array[]::text[]);
select table_privs_are('public', 'carte', 'authenticated', array[]::text[]);
select table_privs_are('public', 'premi', 'anon', array[]::text[]);
select table_privs_are('public', 'premi', 'authenticated', array[]::text[]);
select table_privs_are('private', 'movimenti_carta', 'authenticated', array[]::text[]);
select function_privs_are('public', 'mia_carta', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'mia_carta', array[]::text[], 'authenticated', array['EXECUTE']);
-- Conferma di fine giornata (0054): dentro controllano che chi chiama sia dello staff.
select function_privs_are('public', 'giornate_da_confermare', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'giornate_da_confermare', array[]::text[], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'fine_giornata', array['date'], 'anon', array[]::text[]);
select function_privs_are('public', 'fine_giornata', array['date'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'conferma_giornata', array['date', 'uuid[]', 'uuid[]'], 'anon', array[]::text[]);
select function_privs_are('public', 'conferma_giornata', array['date', 'uuid[]', 'uuid[]'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_correggi_presenza', array['uuid', 'boolean', 'timestamp with time zone'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_correggi_presenza', array['uuid', 'boolean', 'timestamp with time zone'], 'authenticated', array['EXECUTE']);
-- Premio e codici (0055): la tabella dei codici non si legge; il cliente ha solo il proprio.
select table_privs_are('private', 'codici_premio', 'authenticated', array[]::text[]);
select function_privs_are('public', 'mio_codice_premio', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'mio_codice_premio', array[]::text[], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_leggi_codice', array['text'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_leggi_codice', array['text'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_usa_codice', array['text'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_usa_codice', array['text'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_usa_premio', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_usa_premio', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_rimetti_premio', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_rimetti_premio', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_muovi_timbri', array['uuid', 'integer', 'uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_muovi_timbri', array['uuid', 'integer', 'uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'salone_carta_senza_app', array['uuid', 'boolean'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_carta_senza_app', array['uuid', 'boolean'], 'authenticated', array['EXECUTE']);
-- Elenco e scheda dei clienti (0056).
select function_privs_are('public', 'elenco_clienti', array['text', 'text', 'jsonb', 'integer'], 'anon', array[]::text[]);
select function_privs_are('public', 'elenco_clienti', array['text', 'text', 'jsonb', 'integer'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'scheda_cliente', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'scheda_cliente', array['uuid'], 'authenticated', array['EXECUTE']);
select function_privs_are('public', 'storico_cliente', array['uuid', 'timestamp with time zone', 'integer'], 'anon', array[]::text[]);
select function_privs_are('public', 'storico_cliente', array['uuid', 'timestamp with time zone', 'integer'], 'authenticated', array['EXECUTE']);
-- Collegamento (0057): dentro controlla che sia il proprietario.
select function_privs_are('public', 'salone_collega_cliente', array['uuid', 'uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'salone_collega_cliente', array['uuid', 'uuid'], 'authenticated', array['EXECUTE']);
-- Le funzioni interne (orari liberi 0020, spostamento 0021, coda 0023) non si chiamano da fuori: solo
-- tramite orari_liberi, primi_posti_liberi e il trigger, che girano come proprietario.
-- Motivo dell'annullamento e appuntamento sostituito li scrivono solo funzioni e trigger (R-19).
select is_empty($$
  select privilege_type || ' ' || column_name from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'appuntamenti'
    and column_name in ('motivo_annullamento', 'sostituisce_id')
    and grantee in ('anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE')$$,
  'appuntamenti: motivo_annullamento e sostituisce_id non si scrivono dall''API');
select is_empty($$
  select r.rolname || ' ' || p.proname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated'), ('public')) r (rolname)
  where n.nspname = 'private'
    and p.proname in ('ora_locale_valida', 'limite_prenotazioni', 'orario_prenotabile',
                      'orari_liberi_periodo', 'controlla_richiesta_orari',
                      'modifiche_recenti', 'controlla_modificabile', 'cancella_account',
                      'togli_promemoria', 'crea_promemoria', 'accoda_notifiche', 'pulisci_errore',
                      'regola_premi_tutte', 'fuori_silenzio', 'accoda_premio_pronto', 'da_confermare',
                      'accoda_promemoria_conferma', 'accoda_promemoria_conferma_alle',
                      'prendi_lotto', 'segna_inviata', 'segna_fallita', 'ricevute_da_controllare',
                      'chiudi_ricevuta', 'togli_token', 'pulisci_notifiche',
                      'fasce_effettive', 'controlla_periodo_orario', 'controlla_fascia_periodo',
                      'leggi_fasce', 'fuori_orario_futuri', 'blocca_orario', 'conta_lasciati_fuori',
                      'scrivi_fasce', 'solo_proprietario', 'periodo_del_barbiere', 'controlla_barbiere',
                      'validita_periodo', 'controlla_disattivazione_barbiere', 'copia_orario_salone',
                      'accesso_staff', 'resta_un_proprietario', 'pulisci_storico_staff',
                      'durata', 'durata_minima', 'buco_inutile', 'fascia_istanti', 'lascia_buco', 'istante_locale',
                      'blocca_numero_timbri', 'regola_premi', 'muovi_carta', 'timbra_appuntamento',
                      'crea_carta', 'riempi_carte', 'giorni_per_confermare', 'puo_confermare',
                      'rifiuta_conferma', 'nome_breve_scheda',
                      'codice_casuale', 'codice_pulito', 'blocca_carta', 'rifiuta_premio_usato', 'blocca_codice',
                      'usa_premio', 'blocca_premio', 'pulisci_fedelta', 'stato_per_lo_scarico',
                      'telefono_per', 'telefono_finale', 'ricerca_cliente', 'carta_salone', 'barbieri_della_scheda',
                      'persi_per', 'controlla_misure', 'controlla_file_nuovo', 'controlla_categoria',
                      'file_orfani', 'controlla_ordine', 'categoria_json', 'lavoro_json', 'prodotto_json',
                      'con_nome', 'testo_avviso_valido', 'avviso_automatico_json', 'avviso_json', 'controlla_testi_avviso',
                      'pulisci_avvisi_ricevuti', 'giorno_auguri', 'clienti_ammessi', 'ultime_visite', 'destinatari_avviso',
                      'accoda_automatico', 'accoda_avvisi', 'accoda_avvisi_alle', 'accoda_consegna', 'email_di_servizio_il')
    and (case when r.rolname = 'public'
              then exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                           where a.grantee = 0 and a.privilege_type = 'EXECUTE')
              else has_function_privilege(r.rolname, p.oid, 'EXECUTE') end)$$,
  'le funzioni interne di orari liberi, periodi di orario, spostamento, eliminazione, coda delle notifiche, agenda, orari e accessi dal gestionale non sono eseguibili da anon, authenticated o public');
-- private.e_staff() la usano le policy: eseguibile dagli utenti collegati, mai dai visitatori.
select ok(has_function_privilege('authenticated', 'private.e_staff()', 'execute')
          and not has_function_privilege('anon', 'private.e_staff()', 'execute'),
  'private.e_staff(): solo gli utenti collegati (per le policy)');

-- Colonne che l'utente collegato può aggiornare dove l'update è concesso colonna per colonna
-- (le policy restringono poi al proprietario o al titolare della riga).
select results_eq($$
  select string_agg(column_name::text, ', ' order by column_name::text)::text collate "C"
  from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'impostazioni_salone'
    and grantee = 'authenticated' and privilege_type = 'UPDATE'$$,
  $$values ('citta, fuso_orario, giorni_prenotabili, indirizzo, instagram, latitudine, longitudine, max_modifiche_giornaliere, minuti_preavviso, minuti_promemoria_prima, ora_promemoria_giorno_prima, ore_limite_modifica, passo_minuti, patrono_giorno, patrono_mese, patrono_nome, telefono, whatsapp' collate "C")$$,
  'impostazioni_salone: colonne aggiornabili (regole, preavviso, limite, promemoria, contatti e patrono; mai il budget delle email)');
select results_eq($$
  select count(*)::int from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'impostazioni_salone'
    and grantee = 'anon' and privilege_type <> 'SELECT'$$,
  $$values (0)$$,
  'impostazioni_salone: il visitatore non scrive nessuna colonna');

select * from finish();
rollback;
