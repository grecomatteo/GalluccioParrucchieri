-- Calendari collegati (migrazione 0088, T5-11): chi può farli, il gettone che esce una volta sola,
-- l'indirizzo che si spegne con il ruolo o la scheda, che cosa si legge nel file e il suo formato.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
select no_plan();

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('andrea@example.com', '{"nome": "Andrea"}') as andrea_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossini", "telefono": "+39 333 1234567"}') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
select tests.assegna_ruolo(:'marco_utente', 'barbiere') \g /dev/null
select tests.assegna_ruolo(:'andrea_utente', 'barbiere') \g /dev/null
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.barbieri (nome) values ('Andrea') returning id as andrea \gset
select tests.collega_barbiere(:'marco', :'marco_utente') \g /dev/null
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.clienti_senza_app (nome) values ('Carlo Bianchini') returning id as carlo \gset

create function pg_temp.app(inizio timestamptz, stato text default 'prenotato', cliente uuid default null, scheda uuid default null, barbiere text default 'Marco')
returns uuid
language plpgsql
as $$
declare
  nato uuid;
begin
  set local session_replication_role = replica;
  insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, motivo_annullamento)
  select cliente, scheda, b.id, s.id, tstzrange(inizio, inizio + interval '30 minutes'), 1800, stato::public.stato_appuntamento,
         case when stato = 'annullato' then 'disdetta_cliente'::public.motivo_annullamento end
  from public.barbieri b, public.servizi s where b.nome = barbiere
  returning id into nato;
  set local session_replication_role = origin;
  return nato;
end;
$$;
create function pg_temp.file(gettone text) returns text language sql as $$ select private.calendario_alle(gettone, '2026-06-10 12:00+00') $$;

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come_anonimo();
select throws_ok($$select public.miei_calendari()$$, '42501', null, 'il visitatore no');
select throws_ok($$select public.collega_calendario('Google', false, false)$$, '42501', null, 'il visitatore non collega');
select tests.come(:'anna');
select throws_ok($$select public.miei_calendari()$$, '42501', 'Solo il salone', 'il cliente no');
select throws_ok($$select public.collega_calendario('Google', false, false)$$, '42501', 'Solo il salone', 'il cliente non collega');
select throws_ok($$select public.scollega_calendario(gen_random_uuid())$$, '42501', 'Solo il salone', 'il cliente non scollega');
select throws_ok($$select private.calendario_alle('x', now())$$, '42501', null, 'la funzione interna non si chiama');
select throws_ok($$select * from private.calendari_collegati$$, '42501', null, 'la tabella non si legge');
select tests.come(:'andrea_utente');
select is(public.miei_calendari(), '{"calendari": [], "puo_tutto": false, "puo_suoi": false, "massimo": 5}'::jsonb, 'barbiere senza scheda: vede che non può');
select throws_ok($$select public.collega_calendario('Google', false, false)$$, 'P0001', 'Serve una scheda barbiere collegata al tuo account', 'senza scheda non collega');
select tests.come(:'luigi');
select is(public.miei_calendari() - 'calendari', '{"puo_tutto": true, "puo_suoi": false, "massimo": 5}'::jsonb, 'il proprietario può tutto il salone');
select throws_ok($$select public.collega_calendario('Google', false, false)$$, 'P0001', 'Serve una scheda barbiere collegata al tuo account', 'il proprietario senza scheda non ha i "suoi"');
select tests.come(:'marco_utente');
select throws_ok($$select public.collega_calendario('Google', true, false)$$, 'P0001', 'Tutto il salone lo vede solo il proprietario', 'il barbiere non collega tutto il salone');
select throws_ok(format('select public.collega_calendario(%s, %s, %s)', c.nome, c.tutto, c.mostra), 'P0001', null, c.caso)
from (values ('null', 'false', 'false', 'nome mancante'), ('''  ''', 'false', 'false', 'nome di soli spazi'),
             ('repeat(''x'', 31)', 'false', 'false', 'nome troppo lungo'), ('''Google''', 'null', 'false', 'tutto mancante'),
             ('''Google''', 'false', 'null', 'mostra_nome mancante')) c (nome, tutto, mostra, caso);

-- ---------------------------------------------------------------------------------------------
-- Collegare: il gettone esce una volta sola

create temp table nati (chi text, j jsonb);
grant all on nati to authenticated;
insert into nati select 'marco', public.collega_calendario('  Il   mio iPhone ', false, false);
select is(j -> 'calendario' ->> 'nome', 'Il mio iPhone', 'gli spazi in più si tolgono') from nati where chi = 'marco';
select is((j -> 'calendario') - 'id' - 'creato_il', '{"nome": "Il mio iPhone", "tutto": false, "mostra_nome": false}'::jsonb, 'nome_nascosto_di_partenza') from nati where chi = 'marco';
select ok(j ->> 'gettone' ~ '^[0-9a-f]{64}$', 'gettone di 32 byte casuali') from nati where chi = 'marco';
select is(public.miei_calendari() -> 'calendari', (select jsonb_build_array(j -> 'calendario') from nati where chi = 'marco'), 'si ritrova in elenco, senza gettone');
select tests.come(:'luigi');
insert into nati select 'luigi', public.collega_calendario('Google', true, true);
select is(public.miei_calendari() -> 'calendari' -> 0 ->> 'tutto', 'true', 'il proprietario ha tutto il salone');
select is(jsonb_array_length(public.miei_calendari() -> 'calendari'), 1, 'ognuno vede solo i suoi');
select tests.come_amministratore();
select is((select count(*)::int from private.calendari_collegati c, nati n
           where to_jsonb(c)::text like '%' || (n.j ->> 'gettone') || '%' or encode(c.impronta, 'escape') = n.j ->> 'gettone'), 0, 'gettone_mai_nel_database');

select j ->> 'gettone' as gettone, j -> 'calendario' ->> 'id' as calendario from nati where chi = 'marco' \gset
select j ->> 'gettone' as gettone_tutto, j -> 'calendario' ->> 'id' as calendario_tutto from nati where chi = 'luigi' \gset

-- ---------------------------------------------------------------------------------------------
-- Il file

select is(pg_temp.file(:'gettone'), E'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Galluccio Parrucchieri//Agenda//IT\r\nCALSCALE:GREGORIAN\r\nX-WR-CALNAME:Il mio iPhone\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H\r\nX-PUBLISHED-TTL:PT1H\r\nEND:VCALENDAR\r\n', 'vuoto: un calendario valido senza eventi');

select pg_temp.app('2026-06-11 08:00+00', 'prenotato', :'anna') as suo \gset
select pg_temp.app('2026-06-11 09:00+00', 'annullato', :'anna'), pg_temp.app('2026-06-09 09:00+00', 'mancato', null, :'carlo'),
       pg_temp.app('2026-06-11 08:00+00', 'prenotato', null, :'carlo', 'Andrea'), pg_temp.app('2026-06-12 08:00+00') \g /dev/null
-- I due confini: 30 giorni fa compreso, 12 mesi avanti escluso.
select pg_temp.app('2026-05-11 12:00+00', 'svolto'), pg_temp.app('2026-05-11 11:00+00', 'svolto'), pg_temp.app('2027-06-10 12:00+00'), pg_temp.app('2027-06-10 11:30+00') \g /dev/null
select is((select count(*)::int from regexp_matches(pg_temp.file(:'gettone'), 'BEGIN:VEVENT', 'g')), 5, 'da 30 giorni fa a 12 mesi avanti, senza annullati né gli altri barbieri');
select is((select array_agg(m[1] order by n) from regexp_matches(pg_temp.file(:'gettone'), 'DTSTART:(\S+)', 'g') with ordinality x (m, n)),
          array['20260511T120000Z', '20260609T090000Z', '20260611T080000Z', '20260612T080000Z', '20270610T113000Z'], 'in ordine, ore in UTC');
select ok(pg_temp.file(:'gettone') like E'%BEGIN:VEVENT\r\nUID:' || :'suo' || E'\r\nDTSTAMP:%Z\r\nDTSTART:20260611T080000Z\r\nDTEND:20260611T083000Z\r\nSUMMARY:Taglio · 30 min\r\nEND:VEVENT\r\n%', 'un evento intero: l''identificativo è quello dell''appuntamento');
-- Senza identificativi e date, che a caso possono contenere le stesse cifre.
create function pg_temp.parole(file text) returns text language sql as
$$ select regexp_replace(file, '(UID|DTSTAMP|DTSTART|DTEND):\S+', '', 'g') $$;
select ok(pg_temp.parole(pg_temp.file(:'gettone')) !~* 'anna|rossini|carlo|bianchini|333|nota|1800|18,00', 'con il nome nascosto non c''è niente del cliente');
select is((select count(*)::int from regexp_matches(pg_temp.file(:'gettone_tutto'), 'BEGIN:VEVENT', 'g')), 6, 'tutto il salone: anche gli altri barbieri');
select ok(pg_temp.file(:'gettone_tutto') like '%SUMMARY:Taglio · Anna R. · Marco%', 'nome e iniziale, e il barbiere');
select ok(pg_temp.file(:'gettone_tutto') like '%SUMMARY:Taglio · Carlo B. · Andrea%', 'anche per chi ha solo la scheda con nome e cognome insieme');
select ok(pg_temp.file(:'gettone_tutto') like '%SUMMARY:Taglio · 30 min · Marco%', 'senza cliente resta la durata');
select ok(pg_temp.parole(pg_temp.file(:'gettone_tutto')) !~* 'rossini|bianchini|333|nota|1800', 'mai_telefono_ne_cognome');

-- Formato: caratteri speciali e righe lunghe.
update public.servizi set nome = E'Taglio, barba; "sfumatura" \\ è àèìòù perché più lungo di così non sta' where id = :'taglio';
create temp table righe as select r from regexp_split_to_table(pg_temp.file(:'gettone_tutto'), E'\r\n') r;
select is((select max(octet_length(r)) from righe) <= 75, true, 'righe_a_75_byte_con_accenti');
select ok((select count(*) from righe where r like ' %') > 0, 'e qualcuna è davvero spezzata');
select ok(replace(pg_temp.file(:'gettone_tutto'), E'\r\n ', '') like E'%SUMMARY:Taglio\\\\, barba\\\\; "sfumatura" \\\\\\\\ è àèìòù perché più lungo di così non sta · Anna R. · Marco%', 'virgole_protette: ricucite, le righe dicono il testo intero');
select is(private.testo_ical(E'a\r\nb\rc\nd\te\x07'), 'a\nb\nc\nd e ', 'virgole_e_a_capo_protetti: nessun a capo vero, nessun carattere di controllo');
select is(private.riga_ical(repeat('x', 75)), repeat('x', 75), 'a 75 byte giusti non si spezza');
select is(private.riga_ical(repeat('x', 76)), repeat('x', 75) || E'\r\n x', 'a 76 sì');
select is((select max(octet_length(r)) from regexp_split_to_table(private.riga_ical(repeat('€', 200)), E'\r\n') r), 75, 'tre byte a lettera: mai oltre');
select is(replace(private.riga_ical(repeat('😀è', 100)), E'\r\n ', ''), repeat('😀è', 100), 'e nessuna lettera tagliata');

-- Uno spostamento dal gestionale sposta l'evento: stesso UID, ora nuova e DTSTAMP più recente. Con i
-- trigger accesi, perché l'ultima modifica la scrivono loro.
set local session_replication_role = replica;
update public.appuntamenti set aggiornato_il = now() - interval '1 hour' where id = :'suo';
set local session_replication_role = origin;
select to_char(aggiornato_il at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as prima_modifica from public.appuntamenti where id = :'suo' \gset
select ok(pg_temp.file(:'gettone') like '%' || :'suo' || E'\r\nDTSTAMP:' || :'prima_modifica' || E'\r\n%', 'DTSTAMP è l''ultima modifica');
update public.appuntamenti set periodo = tstzrange('2026-06-11 13:00+00', '2026-06-11 13:30+00') where id = :'suo';
select to_char(aggiornato_il at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as dopo_modifica from public.appuntamenti where id = :'suo' \gset
select ok(:'dopo_modifica' > :'prima_modifica', 'spostandolo l''ultima modifica avanza');
select ok(pg_temp.file(:'gettone') like '%' || :'suo' || E'\r\nDTSTAMP:' || :'dopo_modifica' || E'\r\nDTSTART:20260611T130000Z%', 'spostato: stesso evento, ora nuova, DTSTAMP nuovo');

-- ---------------------------------------------------------------------------------------------
-- L'indirizzo, come lo chiama il calendario

select tests.come_anonimo();
select ok(convert_from(public.calendario(:'gettone'), 'UTF8') like 'BEGIN:VCALENDAR%', 'chi ha l''indirizzo legge senza accesso');
select is(current_setting('response.headers')::jsonb, '[{"Content-Type": "text/calendar; charset=utf-8"}, {"Cache-Control": "no-store"}]'::jsonb, 'dice al calendario che cos''è, e di non tenerlo');
select throws_ok(format('select public.calendario(%L)', c.g), 'PT404', 'Non trovato', c.caso)
from (values (null, 'gettone mancante'), ('', 'gettone vuoto'), (repeat('0', 64), 'gettone inventato'), (upper(:'gettone'), 'gettone in maiuscolo'),
             (:'gettone' || ' ', 'gettone con uno spazio'), ('%', 'gettone con un jolly'), (repeat('a', 100000), 'gettone enorme')) c (g, caso);
select tests.come(:'marco_utente');
select throws_ok(format('select public.calendario(%L)', :'gettone'), '42501', null, 'non è una funzione dell''app');

-- ---------------------------------------------------------------------------------------------
-- Rigenerare, cambiare, scollegare

select throws_ok(format('select public.rigenera_calendario(%L)', :'calendario_tutto'), 'P0001', 'Questo calendario non c''è più', 'non si rigenera quello di un altro');
select throws_ok(format('select public.cambia_calendario(%L, %L, true)', :'calendario_tutto', 'Mio'), 'P0001', 'Questo calendario non c''è più', 'non si cambia quello di un altro');
select lives_ok(format('select public.scollega_calendario(%L)', :'calendario_tutto'), 'scollegare quello di un altro non dice niente');
insert into nati select 'rigenerato', public.rigenera_calendario(:'calendario');
select is(public.cambia_calendario(:'calendario', 'Google', true) - 'creato_il',
          jsonb_build_object('id', :'calendario', 'nome', 'Google', 'tutto', false, 'mostra_nome', true), 'nome e scelta si cambiano');
select throws_ok(format('select public.cambia_calendario(%L, %L, null)', :'calendario', 'Google'), 'P0001', null, 'mostra_nome mancante');
select tests.come_amministratore();
select isnt(pg_temp.file(:'gettone_tutto'), null, 'e infatti quello di Luigi c''è ancora');
select is(pg_temp.file(:'gettone'), null, 'rigenerato_il_vecchio_da_404');
select j ->> 'gettone' as nuovo from nati where chi = 'rigenerato' \gset
select ok(pg_temp.file(:'nuovo') like '%· Anna R.%', 'il nuovo funziona, e il cambio di scelta vale senza un indirizzo nuovo');

select tests.come(:'marco_utente');
select public.collega_calendario('Numero ' || n, false, false) from generate_series(2, 5) n \g /dev/null
select throws_ok($$select public.collega_calendario('Sesto', false, false)$$, 'P0001', 'Hai già cinque calendari: scollegane uno', 'sei_calendari_rifiutato');
select lives_ok(format('select public.scollega_calendario(%L)', :'calendario'), 'si scollega');
select lives_ok(format('select public.scollega_calendario(%L)', :'calendario'), 'ripeterlo non è un errore');
select is(jsonb_array_length(public.miei_calendari() -> 'calendari'), 4, 'uno in meno');
insert into nati select 'ultimo', public.collega_calendario('Di nuovo', false, false);
select tests.come_amministratore();
select is(pg_temp.file(:'nuovo'), null, 'scollegato: 404');
select j ->> 'gettone' as ultimo, j -> 'calendario' ->> 'id' as calendario_ultimo from nati where chi = 'ultimo' \gset

-- ---------------------------------------------------------------------------------------------
-- Scheda e ruolo persi

update public.barbieri set attivo = false where id = :'marco';
select is(pg_temp.file(:'ultimo'), null, 'barbiere spento: 404');
select tests.come(:'marco_utente');
select is(public.miei_calendari() ->> 'puo_suoi' || jsonb_array_length(public.miei_calendari() -> 'calendari'), 'false5', 'spento vede ancora i suoi calendari');
select throws_ok(format('select public.rigenera_calendario(%L)', :'calendario_ultimo'), 'P0001', 'Serve una scheda barbiere collegata al tuo account', 'ma non li rigenera');
select lives_ok(format('select public.scollega_calendario(%L)', (select c ->> 'id' from jsonb_array_elements(public.miei_calendari() -> 'calendari') c where c ->> 'nome' = 'Numero 2')), 'e li può scollegare');
select is(jsonb_array_length(public.miei_calendari() -> 'calendari'), 4, 'davvero');
select is(jsonb_array_length(public.esporta_miei_dati() -> 'calendari_collegati'), 4, 'lo scarico dei dati li elenca');
select is((select array_agg(k order by k) from jsonb_object_keys(public.esporta_miei_dati() -> 'calendari_collegati' -> 0) k),
          array['creato_il', 'mostra_nome', 'nome', 'tutto'], 'senza impronta né gettone');
select tests.come(:'anna');
select is(public.esporta_miei_dati() -> 'calendari_collegati', '[]'::jsonb, 'un cliente non ne ha');
select tests.come_amministratore();
update public.barbieri set attivo = true where id = :'marco';
select isnt(pg_temp.file(:'ultimo'), null, 'riacceso: torna');

-- Gli accessi cambiano dal gestionale, che cancella e riscrive ruolo e scheda: conta com'è alla fine.
-- La pulizia è alla conferma della transazione: "immediate" la fa scattare qui.
update auth.users set email_confirmed_at = now();
create function pg_temp.accesso(chi uuid, email text, proprietario boolean, barbiere uuid default null)
returns void
language plpgsql
as $$
declare
  utente uuid := (select u.id from auth.users u where u.email = accesso.email);
begin
  perform tests.come(chi);
  if proprietario is null then
    perform public.togli_staff(utente);
  else
    perform public.aggiungi_staff(email, proprietario, barbiere);
  end if;
  perform tests.come_amministratore();
  set constraints all immediate;
  set constraints all deferred;
end;
$$;
create function pg_temp.rimasti(chi uuid) returns integer language sql as
$$ select count(*)::integer from private.calendari_collegati where persona_id = chi $$;

select pg_temp.accesso(:'luigi', 'marco@example.com', true, :'marco') \g /dev/null
select is(pg_temp.rimasti(:'marco_utente'), 4, 'promosso proprietario con la stessa scheda: tiene i suoi calendari');
select isnt(pg_temp.file(:'ultimo'), null, 'e funzionano');
select pg_temp.accesso(:'luigi', 'marco@example.com', false, :'marco') \g /dev/null
select isnt(pg_temp.file(:'ultimo'), null, 'di nuovo solo barbiere: anche');
select pg_temp.accesso(:'luigi', 'marco@example.com', false, :'andrea') \g /dev/null
select is(pg_temp.rimasti(:'marco_utente'), 0, 'scheda cambiata: i calendari di quella vecchia si cancellano');
select pg_temp.accesso(:'luigi', 'marco@example.com', false, :'marco') \g /dev/null
select is(pg_temp.file(:'ultimo'), null, 'scheda_staccata_404: riavuta la scheda, l''indirizzo vecchio non torna');
select tests.come(:'marco_utente');
insert into nati select 'ancora', public.collega_calendario('Ancora', false, false);
select tests.come_amministratore();
select isnt((select pg_temp.file(j ->> 'gettone') from nati where chi = 'ancora'), null, 'se ne collega uno nuovo');
select pg_temp.accesso(:'luigi', 'marco@example.com', null) \g /dev/null
select is(pg_temp.rimasti(:'marco_utente'), 0, 'ruolo_tolto_404: i calendari si cancellano, così non tornano con il ruolo');

-- Un proprietario che diventa barbiere perde tutto il salone, non i calendari della sua scheda.
select pg_temp.accesso(:'luigi', 'andrea@example.com', true) \g /dev/null
select pg_temp.accesso(:'luigi', 'luigi@example.com', true, :'marco') \g /dev/null
select tests.come(:'luigi');
insert into nati select 'suoi', public.collega_calendario('Suoi', false, false);
select tests.come_amministratore();
select isnt(pg_temp.file(:'gettone_tutto'), null, 'prima vede tutto, anche dopo che gli si è aggiunta la scheda');
select pg_temp.accesso(:'andrea_utente', 'luigi@example.com', false, :'marco') \g /dev/null
select is(pg_temp.file(:'gettone_tutto'), null, 'non più proprietario: il calendario di tutto il salone è spento');
select isnt((select pg_temp.file(j ->> 'gettone') from nati where chi = 'suoi'), null, 'i suoi restano');
select is(pg_temp.rimasti(:'luigi'), 1, 'quello di tutto il salone è proprio cancellato');
delete from auth.users where id = :'luigi';
select is((select count(*)::int from private.calendari_collegati), 0, 'eliminato l''account, eliminati i calendari');

select * from finish();
rollback;
