-- Fotografia dei permessi dell'API: quali tabelle e funzioni esistono e cosa possono fare
-- visitatore (anon) e utente collegato (authenticated) a livello di grant. Le policy RLS
-- restringono poi riga per riga (altri test). Se una migrazione aggiunge una tabella, una funzione
-- o un permesso, questo test fallisce finché non lo si aggiorna di proposito.
begin;
\ir ../aiuti.psql

select plan(24);

select tables_are('public', array[
  'appuntamenti', 'barbieri', 'barbieri_servizi', 'chiusure', 'impostazioni_salone',
  'orari_settimanali', 'profili', 'ruoli_utente', 'servizi'
], 'le tabelle esposte dall''API sono solo queste');
select functions_are('public', array['annulla_appuntamento', 'elimina_account', 'esporta_miei_dati'],
  'le funzioni esposte dall''API sono solo queste');

-- Visitatore: legge solo i dati pubblici del salone.
select table_privs_are('public', 'impostazioni_salone', 'anon', array['SELECT']);
select table_privs_are('public', 'servizi', 'anon', array['SELECT']);
select table_privs_are('public', 'barbieri_servizi', 'anon', array['SELECT']);
select table_privs_are('public', 'orari_settimanali', 'anon', array['SELECT']);
select table_privs_are('public', 'barbieri', 'anon', array['SELECT']);
select table_privs_are('public', 'chiusure', 'anon', array[]::text[]);
select table_privs_are('public', 'appuntamenti', 'anon', array[]::text[]);
select table_privs_are('public', 'profili', 'anon', array[]::text[]);
select table_privs_are('public', 'ruoli_utente', 'anon', array[]::text[]);
select function_privs_are('public', 'annulla_appuntamento', array['uuid'], 'anon', array[]::text[]);
select function_privs_are('public', 'elimina_account', array[]::text[], 'anon', array[]::text[]);
select function_privs_are('public', 'esporta_miei_dati', array[]::text[], 'anon', array[]::text[]);

-- Utente collegato: i grant di tabella (le policy decidono le righe, i grant di colonna i campi).
select table_privs_are('public', 'impostazioni_salone', 'authenticated', array['SELECT']);
select table_privs_are('public', 'servizi', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'barbieri_servizi', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'orari_settimanali', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'chiusure', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
select table_privs_are('public', 'barbieri', 'authenticated', array['SELECT', 'DELETE']);
select table_privs_are('public', 'appuntamenti', 'authenticated', array['SELECT', 'DELETE']);
select table_privs_are('public', 'profili', 'authenticated', array['SELECT']);
select table_privs_are('public', 'ruoli_utente', 'authenticated', array['SELECT']);
select function_privs_are('public', 'esporta_miei_dati', array[]::text[], 'authenticated', array['EXECUTE']);

select * from finish();
rollback;
