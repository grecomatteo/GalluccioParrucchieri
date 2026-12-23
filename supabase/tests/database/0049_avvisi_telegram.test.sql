-- Avvisi su Telegram per il proprietario (migrazione 0049): chi può chiedere un codice, come si
-- collega una chat, codici scaduti, usati o rubati, ruolo tolto, account eliminato, chat bloccata,
-- scarico dei dati. Le corse (due "/start" insieme, ruolo tolto mentre si collega) sono in
-- npm run db:stress (scripts/stress-avvisi.js).
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(72);

-- ---------------------------------------------------------------------------------------------
-- Permessi

select ok(not has_table_privilege(r, 'private.' || t, 'select'), format('%s non legge private.%s', r, t))
from unnest(array['anon', 'authenticated', 'service_role', 'postino']) r,
     unnest(array['destinatari_avvisi', 'codici_avvisi', 'bot_avvisi']) t;
select ok((select bool_and(c.relrowsecurity) from pg_class c
           where c.oid in ('private.destinatari_avvisi'::regclass, 'private.codici_avvisi'::regclass,
                           'private.bot_avvisi'::regclass)), 'RLS attiva sulle tre tabelle');
select ok(not has_function_privilege(r, f, 'execute'), format('%s non chiama %s', r, f))
from unnest(array['anon', 'authenticated', 'postino']) r,
     unnest(array['private.collega_chat_avvisi(text, bigint)', 'private.chat_avvisi_salone()',
                  'private.togli_chat_avvisi(bigint)', 'private.imposta_bot_avvisi(text)',
                  'private.esporta_miei_dati_base()']) f;
select ok(not has_function_privilege('anon', 'public.collega_avvisi_telegram()', 'execute'),
  'il visitatore non chiede codici');

-- ---------------------------------------------------------------------------------------------
-- Persone

select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('sara@example.com') as sara \gset
select tests.crea_utente('marco@example.com') as marco \gset
select tests.crea_utente('anna@example.com') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'sara', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');

-- Senza bot configurato sul server.
select tests.come(:'luigi');
select is(public.avvisi_telegram(), '{"bot": null, "collegato_il": null, "chat_finale": null}'::jsonb,
  'senza bot: lo stato lo dice e non c''è niente di collegato');
select throws_ok($$ select public.collega_avvisi_telegram() $$, 'P0001',
  'Gli avvisi su Telegram non sono ancora attivi sul server', 'senza bot non si chiede un codice');

select tests.come_amministratore();
select throws_ok($$ select private.imposta_bot_avvisi('non valido') $$, '23514', null,
  'un nome del bot assurdo non entra');
select throws_ok($$ select private.imposta_bot_avvisi('galluccio_allarmi') $$, '23514', null,
  'un nome che non finisce in bot non entra');
select lives_ok($$ select private.imposta_bot_avvisi('GalluccioAllarmiBot') $$, 'il nome del bot si salva');
select lives_ok($$ select private.imposta_bot_avvisi('GalluccioAllarmiBot') $$, 'lo stesso nome di nuovo: niente da fare');

-- Barbiere e cliente: niente.
select tests.come(:'marco');
select throws_ok($$ select public.avvisi_telegram() $$, '42501', 'Solo il proprietario', 'il barbiere non vede lo stato');
select throws_ok($$ select public.collega_avvisi_telegram() $$, '42501', 'Solo il proprietario', 'il barbiere non chiede un codice');
select tests.come(:'anna');
select throws_ok($$ select public.collega_avvisi_telegram() $$, '42501', 'Solo il proprietario', 'il cliente non chiede un codice');
select throws_ok($$ select public.scollega_avvisi_telegram() $$, '42501', 'Solo il proprietario', 'il cliente non scollega');

-- ---------------------------------------------------------------------------------------------
-- Collegamento

select tests.come(:'luigi');
select public.collega_avvisi_telegram() ->> 'codice' as primo \gset
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset
select ok(:'codice_luigi' ~ '^[0-9a-f]{32}$', 'il codice ha 32 caratteri esadecimali');
select is(public.collega_avvisi_telegram() ->> 'bot', 'GalluccioAllarmiBot', 'con il codice arriva il nome del bot');
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset

select tests.come_amministratore();
select is((select count(*)::int from private.codici_avvisi where utente_id = :'luigi'), 1, 'un solo codice per account');
select is(private.collega_chat_avvisi(:'primo', 111), 'codice_non_valido', 'un codice sostituito non vale più');
select is(private.collega_chat_avvisi('x'' or ''1''=''1', 111), 'codice_non_valido', 'un codice inventato non collega');
select is(private.collega_chat_avvisi(null, 111), 'codice_non_valido', 'senza codice non collega');
select is(private.collega_chat_avvisi(:'codice_luigi', -5), 'codice_non_valido', 'una chat di gruppo (negativa) non collega');
select is(private.collega_chat_avvisi(:'codice_luigi', 111), 'collegato', 'il codice giusto collega la chat');
select is(private.collega_chat_avvisi(:'codice_luigi', 222), 'codice_non_valido', 'lo stesso codice non vale una seconda volta');
select is((select chat_id from private.destinatari_avvisi where utente_id = :'luigi'), 111::bigint,
  'resta la chat del primo "/start"');

select tests.come(:'luigi');
select ok(public.avvisi_telegram() ->> 'collegato_il' is not null, 'lo stato dice che è collegato');
select tests.come(:'sara');
select is(public.avvisi_telegram() ->> 'collegato_il', null, 'Sara non vede il collegamento di Luigi');

-- Codice scaduto.
select public.collega_avvisi_telegram() ->> 'codice' as codice_sara \gset
select tests.come_amministratore();
update private.codici_avvisi set scade_il = now() - interval '1 second' where utente_id = :'sara';
select is(private.collega_chat_avvisi(:'codice_sara', 333), 'codice_non_valido', 'un codice scaduto non collega');
select is((select count(*)::int from private.codici_avvisi where utente_id = :'sara'), 0, 'i codici scaduti si tolgono');

-- La stessa chat collegata da un altro proprietario passa a lui.
select tests.come(:'sara');
select public.collega_avvisi_telegram() ->> 'codice' as codice_sara \gset
select tests.come_amministratore();
select is(private.collega_chat_avvisi(:'codice_sara', 111), 'collegato', 'Sara collega la stessa chat di Luigi');
select is((select array_agg(utente_id) from private.destinatari_avvisi where chat_id = 111), array[:'sara'::uuid],
  'la chat ora è solo di Sara');

-- Codice chiesto, poi il ruolo tolto prima del "/start".
select tests.come(:'luigi');
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset
select tests.come_amministratore();
update public.ruoli_utente set ruolo = 'barbiere' where utente_id = :'luigi' and ruolo = 'proprietario';
select is(private.collega_chat_avvisi(:'codice_luigi', 444), 'codice_non_valido', 'ruolo cambiato: il codice aperto non vale più');
-- Un codice rimasto a chi non è proprietario (per esempio scritto a mano) non collega comunque.
insert into private.codici_avvisi (utente_id, codice, scade_il)
values (:'marco', repeat('a', 32), now() + interval '5 minutes');
select is(private.collega_chat_avvisi(repeat('a', 32), 445), 'non_proprietario', 'chi non è proprietario non si collega');
select is((select count(*)::int from private.destinatari_avvisi where utente_id = :'luigi'), 0, 'nessuna chat per lui');
update public.ruoli_utente set ruolo = 'proprietario' where utente_id = :'luigi';
-- Collegato, poi il ruolo cambiato da proprietario a barbiere: via la chat.
select tests.come(:'luigi');
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset
select tests.come_amministratore();
select private.collega_chat_avvisi(:'codice_luigi', 999);
update public.ruoli_utente set ruolo = 'barbiere' where utente_id = :'luigi';
select is((select count(*)::int from private.destinatari_avvisi where utente_id = :'luigi'), 0,
  'da proprietario a barbiere: via la chat');
update public.ruoli_utente set ruolo = 'proprietario' where utente_id = :'luigi';

-- ---------------------------------------------------------------------------------------------
-- A chi vanno gli avvisi

select tests.come(:'luigi');
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset
select tests.come_amministratore();
select private.collega_chat_avvisi(:'codice_luigi', 555);
select is(array(select private.chat_avvisi_salone()), array[111, 555]::bigint[], 'le chat dei due proprietari');
-- Una riga rimasta senza ruolo (scritta a mano) non riceve niente.
insert into private.destinatari_avvisi (utente_id, chat_id) values (:'marco', 666);
select is(array(select private.chat_avvisi_salone()), array[111, 555]::bigint[], 'il barbiere non riceve gli avvisi');

-- Ruolo tolto: via chat e codice.
select tests.come(:'sara');
select public.collega_avvisi_telegram();
select tests.come_amministratore();
delete from public.ruoli_utente where utente_id = :'sara';
select is((select count(*)::int from private.destinatari_avvisi where utente_id = :'sara'), 0, 'ruolo tolto: via la chat');
select is((select count(*)::int from private.codici_avvisi where utente_id = :'sara'), 0, 'ruolo tolto: via il codice aperto');

-- Chat bloccata (Telegram risponde 403).
select is(private.togli_chat_avvisi(555), 1, 'la chat che ha bloccato il bot si toglie');
select is(private.togli_chat_avvisi(555), 0, 'una seconda volta non c''è più niente');

-- ---------------------------------------------------------------------------------------------
-- Scollega, scarico dei dati, eliminazione dell'account

select tests.come(:'luigi');
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset
select tests.come_amministratore();
select private.collega_chat_avvisi(:'codice_luigi', 777);
select tests.come(:'luigi');
select is((public.esporta_miei_dati() -> 'avvisi_telegram' ->> 'chat')::bigint, 777::bigint, 'lo scarico contiene la chat collegata');
select ok(public.esporta_miei_dati() ? 'account', 'lo scarico contiene ancora tutto il resto');
select lives_ok($$ select public.scollega_avvisi_telegram() $$, 'Luigi scollega');
select lives_ok($$ select public.scollega_avvisi_telegram() $$, 'scollegare di nuovo non è un errore');
select is(public.avvisi_telegram() ->> 'collegato_il', null, 'non è più collegato');
select is(public.esporta_miei_dati() -> 'avvisi_telegram', 'null'::jsonb, 'nello scarico non c''è più');

select tests.come(:'luigi');
select public.collega_avvisi_telegram() ->> 'codice' as codice_luigi \gset
select tests.come_amministratore();
select private.collega_chat_avvisi(:'codice_luigi', 888);
delete from auth.users where id = :'luigi';
select is((select count(*)::int from private.destinatari_avvisi where chat_id = 888), 0, 'account eliminato: via la chat');

select * from finish();
rollback;
