-- Contatti e regole delle prenotazioni cambiati dal gestionale (PR 21 della tappa 3), con le
-- stesse richieste che fa l'app (src/lib/gestionale/impostazioni.ts): un update delle sole colonne
-- cambiate, filtrato sulla versione letta (aggiornato_il). Si prova che:
-- - il proprietario scrive ogni colonna del modulo (grant per colonna) e la versione cambia;
-- - con una versione vecchia non scrive niente (un altro ha salvato prima);
-- - barbiere, cliente e visitatore non cambiano niente, nemmeno chiamando l'API a mano;
-- - il limite di disdetta cambiato vale subito per il cliente (spec, verifica 10).
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(22);

select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('dario@example.com') as dario_utente \gset
select tests.crea_utente('anna@example.com') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'dario_utente', 'barbiere');
insert into public.barbieri (nome) values ('Dario') returning id as dario \gset
select tests.collega_barbiere(:'dario', :'dario_utente');
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800)
returning id as taglio \gset
insert into public.barbieri_servizi values (:'dario', :'taglio');

create function pg_temp.hint_di(sql text) returns text language plpgsql as $$
declare h text;
begin
  execute sql;
  return 'nessun errore';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlstate);
end;
$$;

-- Righe toccate da un update, come le conta l'app (update … returning).
create function pg_temp.righe(sql text) returns integer language plpgsql as $$
declare n integer;
begin
  execute format('with t as (%s returning 1) select count(*)::int from t', sql) into n;
  return n;
end;
$$;

grant execute on all functions in schema pg_temp to authenticated, anon;

select aggiornato_il as v1 from public.impostazioni_salone \gset

-- ---------------------------------------------------------------------------------------------
-- Il proprietario

select tests.come(:'luigi');
select is(pg_temp.righe(format($$update public.impostazioni_salone set
    indirizzo = 'Via Vanvitelli 2', citta = '84085 Mercato San Severino',
    telefono = '+393338772310', whatsapp = '+393338772310', instagram = 'galluccio.parrucchieri',
    latitudine = 40.78123, longitudine = 14.63745,
    patrono_nome = 'San Matteo', patrono_giorno = 21, patrono_mese = 9
  where aggiornato_il = %L$$, :'v1')), 1,
  'il proprietario salva tutti i contatti e il patrono con la versione letta');
select isnt((select aggiornato_il from public.impostazioni_salone), :'v1'::timestamptz,
  'e la versione cambia');
select aggiornato_il as v2 from public.impostazioni_salone \gset

select is(pg_temp.righe(format($$update public.impostazioni_salone set
    passo_minuti = 30, giorni_prenotabili = 90, minuti_preavviso = 60, ore_limite_modifica = 24,
    max_modifiche_giornaliere = 5, ora_promemoria_giorno_prima = '19:00',
    minuti_promemoria_prima = 120
  where aggiornato_il = %L$$, :'v2')), 1,
  'il proprietario salva tutte le regole delle prenotazioni');
select is((select (passo_minuti, giorni_prenotabili, minuti_preavviso, ore_limite_modifica,
                   max_modifiche_giornaliere, ora_promemoria_giorno_prima, minuti_promemoria_prima)::text
           from public.impostazioni_salone),
  '(30,90,60,24,5,19:00:00,120)', 'e le regole sono quelle scritte');

select is(pg_temp.righe(format($$update public.impostazioni_salone set citta = 'Salerno'
  where aggiornato_il = %L$$, :'v1')), 0,
  'con la versione di prima non scrive niente: un altro ha salvato nel frattempo');
select is((select citta from public.impostazioni_salone), '84085 Mercato San Severino',
  'e la città resta quella salvata dall''altro');

select is(pg_temp.righe($$update public.impostazioni_salone set indirizzo = '  ', instagram = ''$$), 1,
  'un campo svuotato si salva');
select is((select (indirizzo is null and instagram is null) from public.impostazioni_salone), true,
  'e diventa "manca" (null), così non compare nell''app');

select throws_ok($$update public.impostazioni_salone set telefono = '333 877 2310'$$, '23514', null,
  'un numero non normalizzato è rifiutato: l''app lo manda già in formato internazionale');
select throws_ok($$update public.impostazioni_salone set patrono_giorno = null$$, '23514', null,
  'il patrono a metà è rifiutato (tutto o niente)');
select throws_ok($$update public.impostazioni_salone set giorni_prenotabili = 1, minuti_preavviso = 1440$$,
  '23514', null, 'un preavviso lungo quanto i giorni prenotabili è rifiutato');
select throws_ok($$update public.impostazioni_salone set aggiornato_il = now() - interval '1 day'$$,
  '42501', null, 'la versione non si scrive a mano');

-- ---------------------------------------------------------------------------------------------
-- Chi non è proprietario

select tests.come(:'dario_utente');
select is(pg_temp.righe($$update public.impostazioni_salone set ore_limite_modifica = 0$$), 0,
  'il barbiere non cambia le regole, nemmeno dall''API');
select is(pg_temp.righe($$update public.impostazioni_salone set telefono = '+393330000000'$$), 0,
  'né i contatti');
select tests.come(:'anna');
select is(pg_temp.righe($$update public.impostazioni_salone set ore_limite_modifica = 0$$), 0,
  'il cliente nemmeno');
select tests.come_anonimo();
select throws_ok($$update public.impostazioni_salone set ore_limite_modifica = 0$$, '42501', null,
  'il visitatore non ha il permesso di scrivere');
select tests.come_amministratore();
select is((select (ore_limite_modifica, telefono)::text from public.impostazioni_salone),
  '(24,+393338772310)', 'regole e contatti sono rimasti come li ha salvati il proprietario');

-- ---------------------------------------------------------------------------------------------
-- Il limite di disdetta cambiato vale subito per il cliente

-- Un appuntamento di Anna fra 5 ore (messo dal salone: l'ora non deve rispettare l'orario).
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'anna', :'dario', :'taglio', tstzrange(date_trunc('minute', now()) + interval '5 hours', null))
returning id as fra_cinque \gset

select tests.come(:'anna');
select is(pg_temp.hint_di(format('select public.annulla_appuntamento(%L)', :'fra_cinque')),
  'oltre_limite', 'con il limite a 24 ore, a 5 ore dall''inizio il cliente non disdice');

select tests.come(:'luigi');
select is(pg_temp.righe($$update public.impostazioni_salone set ore_limite_modifica = 3$$), 1,
  'il proprietario abbassa il limite a 3 ore');

select tests.come(:'anna');
select is(pg_temp.hint_di(format('select public.annulla_appuntamento(%L)', :'fra_cinque')),
  'nessun errore', 'e subito dopo il cliente disdice a 5 ore dall''inizio');
select is((select stato::text from public.appuntamenti where id = :'fra_cinque'), 'annullato',
  'l''appuntamento è annullato');

-- Il cliente legge le regole nuove (prenotazione e appuntamenti le leggono da qui).
select tests.come_anonimo();
select is((select (ore_limite_modifica, giorni_prenotabili)::text from public.impostazioni_salone),
  '(3,90)', 'chiunque legge le regole come le ha salvate il proprietario');

select * from finish();
rollback;
