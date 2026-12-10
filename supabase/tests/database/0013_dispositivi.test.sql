-- Dispositivi per le notifiche e preferenze dei promemoria (migrazione 0022): chi registra, chi
-- legge e toglie, il token che passa da un account all'altro, il tetto di 10, i token
-- malformati, la cascata all'eliminazione, lo scarico dei dati versione 2.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(47);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

-- ---------------------------------------------------------------------------------------------
-- Chi può registrare.
select tests.come_anonimo();
select throws_ok($$select public.registra_dispositivo('ExponentPushToken[abcdefghij]', 'ios')$$, '42501', null,
  'il visitatore non registra un telefono');
select throws_ok('select * from public.dispositivi_notifiche', '42501', null, 'né legge i dispositivi');
select tests.come_amministratore();

select tests.come(:'anna');
select lives_ok($$select public.registra_dispositivo('ExponentPushToken[telefono-di-anna]', 'ios')$$,
  'il cliente registra il suo telefono');
select is((select count(*)::int from public.dispositivi_notifiche), 1, 'e lo vede');
select lives_ok($$select public.registra_dispositivo('ExpoPushToken[tablet_di_anna_01]', 'android')$$,
  'anche con il formato ExpoPushToken e su Android');
select tests.come_amministratore();
-- Registrare di nuovo lo stesso telefono aggiorna l'ultimo uso, senza doppioni.
update public.dispositivi_notifiche set ultimo_uso = now() - interval '3 days', creato_il = now() - interval '3 days'
where token = 'ExponentPushToken[telefono-di-anna]';
select tests.come(:'anna');
select public.registra_dispositivo('ExponentPushToken[telefono-di-anna]', 'ios');
select tests.come_amministratore();
select is((select count(*)::int from public.dispositivi_notifiche where token = 'ExponentPushToken[telefono-di-anna]'), 1,
  'registrare di nuovo lo stesso telefono non crea doppioni');
select ok((select ultimo_uso > now() - interval '1 minute' and creato_il < now() - interval '1 day'
           from public.dispositivi_notifiche where token = 'ExponentPushToken[telefono-di-anna]'),
  'aggiorna l''ultimo uso e tiene la data di registrazione');

-- ---------------------------------------------------------------------------------------------
-- Token malformati.
select tests.come(:'anna');
select throws_ok(format('select public.registra_dispositivo(%L, %L)', t, 'ios'), 'P0001', 'Token del dispositivo non valido',
  'token rifiutato: ' || coalesce(nullif(left(t, 30), ''), '(vuoto)'))
from unnest(array[
  '',
  'ExponentPushToken[]',
  'ExponentPushToken[corto]',
  'ExponentPushToken[con spazi dentro]',
  'ExponentPushToken[abcdefghij]extra',
  ' ExponentPushToken[abcdefghij]',
  'FakePushToken[abcdefghij]',
  'ExponentPushToken[' || repeat('a', 201) || ']',
  'ExponentPushToken[abc''; drop table x; --]',
  'ExponentPushToken[àèìòùàèìòù]'
]) t;
select throws_ok($$select public.registra_dispositivo(null, 'ios')$$, 'P0001', 'Token del dispositivo non valido',
  'token vuoto (null) rifiutato');
select throws_ok($$select public.registra_dispositivo('ExponentPushToken[abcdefghij]', null)$$, 'P0001',
  'Token del dispositivo non valido', 'piattaforma mancante rifiutata');
select throws_ok($$select public.registra_dispositivo('ExponentPushToken[abcdefghij]', 'web')$$, '22P02', null,
  'sul sito niente push: piattaforma web rifiutata');

-- Niente scritture dirette.
select throws_ok($$insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
                   values (auth.uid(), 'ExponentPushToken[diretto-1234]', 'ios')$$, '42501', null,
  'insert diretto rifiutato: solo registra_dispositivo');
select throws_ok($$update public.dispositivi_notifiche set utente_id = utente_id$$, '42501', null,
  'update diretto rifiutato');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Un altro account sullo stesso telefono: il token passa a lui e il vecchio non riceve più.
select tests.come(:'bruno');
select is((select count(*)::int from public.dispositivi_notifiche), 0, 'bruno non vede i telefoni di anna');
delete from public.dispositivi_notifiche;
select public.registra_dispositivo('ExponentPushToken[telefono-di-anna]', 'android');
select is((select count(*)::int from public.dispositivi_notifiche), 1, 'bruno entra dal telefono di anna: ora è suo');
select tests.come_amministratore();
select is((select utente_id from public.dispositivi_notifiche where token = 'ExponentPushToken[telefono-di-anna]'),
  :'bruno'::uuid, 'il token è passato a bruno');
select ok((select creato_il > now() - interval '1 minute' from public.dispositivi_notifiche
           where token = 'ExponentPushToken[telefono-di-anna]'), 'come telefono nuovo per bruno');
select tests.come(:'anna');
select is((select count(*)::int from public.dispositivi_notifiche), 1, 'ad anna resta solo il tablet');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Togliere i propri: sì; quelli degli altri: no (la riga non si vede).
select tests.come(:'anna');
delete from public.dispositivi_notifiche where token = 'ExponentPushToken[telefono-di-anna]';
select tests.come_amministratore();
select is((select count(*)::int from public.dispositivi_notifiche where token = 'ExponentPushToken[telefono-di-anna]'), 1,
  'anna non toglie il telefono che ora è di bruno');
select tests.come(:'anna');
delete from public.dispositivi_notifiche where token = 'ExpoPushToken[tablet_di_anna_01]';
select is((select count(*)::int from public.dispositivi_notifiche), 0, 'anna toglie il suo tablet (uscita)');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Tetto di 10 per account: all'undicesimo esce quello usato meno di recente.
select tests.come(:'anna');
select public.registra_dispositivo(format('ExponentPushToken[anna-telefono-%s]', n), 'ios')
from generate_series(1, 10) n;
select tests.come_amministratore();
update public.dispositivi_notifiche set ultimo_uso = now() - make_interval(days => 20 - n)
from generate_series(1, 10) n
where token = format('ExponentPushToken[anna-telefono-%s]', n);
-- Il 3 è il meno usato di recente.
update public.dispositivi_notifiche set ultimo_uso = now() - interval '100 days'
where token = 'ExponentPushToken[anna-telefono-3]';
select tests.come(:'anna');
select public.registra_dispositivo('ExponentPushToken[anna-telefono-11]', 'android');
select is((select count(*)::int from public.dispositivi_notifiche), 10, 'all''undicesimo telefono restano 10');
select ok(not exists (select 1 from public.dispositivi_notifiche where token = 'ExponentPushToken[anna-telefono-3]'),
  'ed esce quello usato meno di recente');
select ok(exists (select 1 from public.dispositivi_notifiche where token = 'ExponentPushToken[anna-telefono-11]'),
  'il nuovo c''è');
-- Riprendere un telefono già suo non ne toglie un altro.
select public.registra_dispositivo('ExponentPushToken[anna-telefono-5]', 'ios');
select is((select count(*)::int from public.dispositivi_notifiche), 10, 'registrare di nuovo uno dei 10 non toglie nessuno');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Preferenze dei promemoria e ore del salone.
select is((select (promemoria_giorno_prima, promemoria_ora_prima)::text from public.profili where id = :'anna'),
  '(t,t)', 'promemoria accesi di partenza');
select tests.come(:'anna');
update public.profili set promemoria_ora_prima = false where id = :'anna';
update public.profili set promemoria_giorno_prima = false where id = :'bruno';
select tests.come_amministratore();
select is((select (promemoria_giorno_prima, promemoria_ora_prima)::text from public.profili where id = :'anna'),
  '(t,f)', 'il cliente spegne un suo promemoria');
select is((select promemoria_giorno_prima from public.profili where id = :'bruno'), true,
  'e non quelli degli altri');
select is((select (ora_promemoria_giorno_prima, minuti_promemoria_prima)::text from public.impostazioni_salone),
  '(18:00:00,60)', 'ore dei promemoria di partenza: alle 18 del giorno prima e 60 minuti prima (T2-07)');
select throws_ok($$update public.impostazioni_salone set minuti_promemoria_prima = 10$$, '23514', null,
  'promemoria meno di 15 minuti prima: rifiutato');
select throws_ok($$update public.impostazioni_salone set ora_promemoria_giorno_prima = '18:00:30'$$, '23514', null,
  'ora del promemoria con i secondi: rifiutata');
select tests.come(:'anna');
update public.impostazioni_salone set minuti_promemoria_prima = 30;
select tests.come_amministratore();
select is((select minuti_promemoria_prima from public.impostazioni_salone), 60, 'il cliente non cambia le ore del salone');
select tests.come(:'luigi');
update public.impostazioni_salone set minuti_promemoria_prima = 90, ora_promemoria_giorno_prima = '19:30';
select tests.come_amministratore();
select is((select (ora_promemoria_giorno_prima, minuti_promemoria_prima)::text from public.impostazioni_salone),
  '(19:30:00,90)', 'il proprietario sì');

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati versione 2 ed eliminazione dell'account.
select tests.come(:'anna');
create temp table scarico_anna as select public.esporta_miei_dati() as j;
select tests.come_amministratore();
select is((select jsonb_array_length(j -> 'dispositivi') from scarico_anna), 10, 'lo scarico elenca i telefoni registrati');
select is((select array_agg(k order by k) from scarico_anna, jsonb_object_keys(j -> 'dispositivi' -> 0) k),
  array['piattaforma', 'registrato_il', 'ultimo_uso'], 'con piattaforma e date');
select ok((select position('PushToken' in j::text) = 0 from scarico_anna), 'ma mai il token');
select is((select j -> 'profilo' -> 'promemoria_ora_prima' from scarico_anna), 'false'::jsonb,
  'e le preferenze dei promemoria');

select tests.come(:'anna');
select public.elimina_account();
select tests.come_amministratore();
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'anna'), 0,
  'eliminando l''account i telefoni spariscono in cascata');
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'bruno'), 1,
  'quelli degli altri restano');

select * from finish();
rollback;
