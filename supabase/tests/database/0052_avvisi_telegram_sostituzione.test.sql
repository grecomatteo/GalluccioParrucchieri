-- Avvisi su Telegram, revisione finale della tappa 3 (migrazione 0052): la chat sostituita si
-- dice allo script, l'app vede le ultime cifre della chat. Casi rari: codice usato esattamente
-- alla scadenza, account eliminato tra la richiesta del codice e il "/start", scollega con un
-- codice aperto, pulizia degli account inattivi.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(22);

select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('sara@example.com') as sara \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'sara', 'proprietario');
select tests.come_amministratore();
select private.imposta_bot_avvisi('GalluccioAllarmiBot');

-- Un codice nuovo di Luigi, come lo chiede l'app.
create function pg_temp.codice(utente uuid) returns text language plpgsql as $$
declare
  c text;
begin
  perform tests.come(utente);
  c := public.collega_avvisi_telegram() ->> 'codice';
  perform tests.come_amministratore();
  return c;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Sostituzione della chat

select is(private.collega_chat_avvisi(pg_temp.codice(:'luigi'), 1234567890), 'collegato',
  'primo collegamento: nessuna chat sostituita');
select is(private.collega_chat_avvisi(pg_temp.codice(:'luigi'), 1234567890), 'collegato',
  'di nuovo la stessa chat: niente da avvisare');
select is(private.collega_chat_avvisi(pg_temp.codice(:'luigi'), 98765), 'collegato:1234567890',
  'un''altra chat: lo script sa quale avvisare');
select is(array(select chat_id from private.destinatari_avvisi where utente_id = :'luigi'),
  array[98765]::bigint[], 'una chat sola per account: quella nuova');
select is(array(select private.chat_avvisi_salone()), array[98765]::bigint[],
  'gli avvisi vanno solo alla chat nuova');

select tests.come(:'luigi');
select is(public.avvisi_telegram() ->> 'chat_finale', '8765', 'l''app vede le ultime quattro cifre');
select tests.come(:'sara');
select is(public.avvisi_telegram() ->> 'chat_finale', null, 'Sara non vede la chat di Luigi');
select tests.come_amministratore();

-- Una chat corta (un numero piccolo) non dà errori.
select is(private.collega_chat_avvisi(pg_temp.codice(:'sara'), 7), 'collegato', 'chat con una cifra');
select tests.come(:'sara');
select is(public.avvisi_telegram() ->> 'chat_finale', '7', 'una cifra sola: si vede quella');
select tests.come_amministratore();

-- La chat di Sara passa a Luigi: Luigi sostituisce la sua, Sara la perde (è la stessa persona
-- su Telegram, che vede il "Fatto").
select is(private.collega_chat_avvisi(pg_temp.codice(:'luigi'), 7), 'collegato:98765',
  'chat di un altro account: si avvisa la chat di prima di Luigi');
select is((select count(*)::int from private.destinatari_avvisi where utente_id = :'sara'), 0,
  'Sara non ha più la chat');

-- ---------------------------------------------------------------------------------------------
-- Confini e casi rari

-- Codice usato esattamente all'istante della scadenza: vale ancora (scade_il >= now()).
select pg_temp.codice(:'sara') as al_limite \gset
update private.codici_avvisi set scade_il = now() where utente_id = :'sara';
select is(private.collega_chat_avvisi(:'al_limite', 555), 'collegato', 'codice usato all''istante esatto della scadenza');
select pg_temp.codice(:'sara') as oltre \gset
update private.codici_avvisi set scade_il = now() - interval '1 microsecond' where utente_id = :'sara';
select is(private.collega_chat_avvisi(:'oltre', 556), 'codice_non_valido', 'un microsecondo dopo non vale più');
select is((select chat_id from private.destinatari_avvisi where utente_id = :'sara'), 555::bigint,
  'resta la chat di prima');

-- Scollega con un codice aperto: via anche il codice.
select pg_temp.codice(:'sara') as aperto \gset
select tests.come(:'sara');
select public.scollega_avvisi_telegram();
select tests.come_amministratore();
select is((select count(*)::int from private.codici_avvisi where utente_id = :'sara'), 0,
  'scollega toglie anche il codice aperto');
select is(private.collega_chat_avvisi(:'aperto', 557), 'codice_non_valido',
  'il codice di prima di Scollega non collega più');

-- Account eliminato tra la richiesta del codice e il "/start".
select tests.crea_utente('nadia@example.com') as nadia \gset
select tests.assegna_ruolo(:'nadia', 'proprietario');
select pg_temp.codice(:'nadia') as di_nadia \gset
delete from auth.users where id = :'nadia';
select is(private.collega_chat_avvisi(:'di_nadia', 558), 'codice_non_valido',
  'account eliminato prima del "/start": il codice non vale più');
select is((select count(*)::int from private.destinatari_avvisi where chat_id = 558), 0,
  'e nessuna chat orfana');

-- Pulizia degli account inattivi: un proprietario non si elimina mai da lì (è staff), quindi la
-- sua chat resta; se perde il ruolo, la chat va via subito con il trigger, prima della pulizia.
update auth.users set created_at = now() - interval '5 years', updated_at = now() - interval '5 years',
  last_sign_in_at = now() - interval '5 years', email_confirmed_at = now() - interval '5 years'
where id = :'luigi';
select private.gestisci_account_inattivi();
select is((select count(*)::int from private.avvisi_inattivita where utente_id = :'luigi'), 0,
  'il proprietario inattivo non riceve l''avviso di eliminazione');
select is((select count(*)::int from private.destinatari_avvisi where utente_id = :'luigi'), 1,
  'e la sua chat resta');
delete from public.ruoli_utente where utente_id = :'luigi';
select is((select count(*)::int from private.destinatari_avvisi where utente_id = :'luigi'), 0,
  'tolto il ruolo, la chat va via subito');
-- Eliminazione dell'account con la stessa funzione della pulizia notturna.
select private.collega_chat_avvisi(pg_temp.codice(:'sara'), 559);
select private.cancella_account(:'sara');
select is((select count(*)::int from private.destinatari_avvisi where chat_id = 559), 0,
  'account eliminato dalla pulizia: via la chat');

select * from finish();
rollback;
