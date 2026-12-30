-- Numeri del salone (migrazioni 0087 e 0108, T5-10): confronto a parità di tempo, settimane del cambio
-- dell'ora, mesi di lunghezza diversa, clienti nuovi, carte, permessi. In fondo gli stessi conti,
-- scritti in un altro modo, su 200 periodi a caso.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
select no_plan();

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('barbiere@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bea@example.com', '{"nome": "Bea"}') as bea \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
select tests.assegna_ruolo(:'marco_utente', 'barbiere') \g /dev/null
select tests.crea_senza_app('Carlo') as carlo \gset
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.barbieri (nome, attivo) values ('Andrea', false) returning id as andrea \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi)
select 'Servizio ' || lpad(n::text, 2, '0'), 30, 1000 from generate_series(1, 10) n;
select id as servizio from public.servizi where nome = 'Servizio 01' \gset

-- Dati nel passato e nel futuro: senza trigger, come le altre prove dei conteggi.
create function pg_temp.app(ora_locale timestamp, stato text, cliente uuid default null, scheda uuid default null,
                            barbiere text default 'Marco', servizio text default 'Servizio 01')
returns uuid
language plpgsql
as $$
declare
  nato uuid;
begin
  set local session_replication_role = replica;
  insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, motivo_annullamento)
  select cliente, scheda, b.id, s.id, tstzrange(i, i + interval '30 minutes'), 1800, stato::public.stato_appuntamento,
         case when stato = 'annullato' then 'disdetta_cliente'::public.motivo_annullamento end
  from public.barbieri b, public.servizi s, (select ora_locale at time zone 'Europe/Rome') x (i)
  where b.nome = barbiere and s.nome = servizio
  returning id into nato;
  set local session_replication_role = origin;
  return nato;
end;
$$;
create function pg_temp.alle(periodo text, giorno date, ora_locale timestamp)
returns jsonb
language sql
as $$ select private.numeri_salone_alle(periodo, giorno, ora_locale at time zone 'Europe/Rome') $$;
create function pg_temp.pulisci() returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.appuntamenti;
  delete from public.premi;
  set local session_replication_role = origin;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Salone vuoto e permessi

select is(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'confronto', 'null'::jsonb, 'vuoto: nessun confronto');
select is(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'primo_giorno', 'null'::jsonb, 'vuoto: nessun primo giorno');
select is(jsonb_array_length(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'per_giorno'), 7, 'vuoto: sette giorni lo stesso');
select is(jsonb_array_length(pg_temp.alle('anno', null, '2026-06-10 15:00') -> 'per_mese'), 12, 'vuoto: dodici mesi lo stesso');
select is(pg_temp.alle('anno', null, '2026-06-10 15:00') -> 'per_giorno', 'null'::jsonb, 'anno: niente giorni della settimana');
select is(pg_temp.alle('mese', null, '2026-06-10 15:00') -> 'per_mese', 'null'::jsonb, 'mese: niente mesi');

select tests.come(:'luigi');
select lives_ok($$select public.numeri_salone('settimana', null)$$, 'il proprietario legge');
select tests.come(:'marco_utente');
select throws_ok($$select public.numeri_salone('settimana', null)$$, '42501', 'Solo il proprietario', 'barbiere_rifiutato');
select tests.come(:'anna');
select throws_ok($$select public.numeri_salone('settimana', null)$$, '42501', 'Solo il proprietario', 'il cliente no');
select throws_ok($$select private.numeri_salone_alle('settimana', null, now())$$, '42501', null, 'la funzione interna non si chiama');
select tests.come_anonimo();
select throws_ok($$select public.numeri_salone('settimana', null)$$, '42501', null, 'il visitatore no');
select tests.come_amministratore();

select throws_ok(format('select pg_temp.alle(%s, %s, %L)', c.periodo, c.giorno, '2026-06-10 15:00'), 'P0001', 'Periodo non valido', c.caso)
from (values ('''giorno''', 'null', 'periodo sconosciuto'), ('null', 'null', 'periodo mancante'),
             ('''settimana''', '''2026-06-15''', 'la settimana prossima'), ('''mese''', '''2026-07-01''', 'il mese prossimo'),
             ('''anno''', '''2027-01-01''', 'l''anno prossimo'), ('''anno''', '''infinity''', 'data infinita'),
             ('''anno''', '''-infinity''', 'data meno infinita'), ('''mese''', '''4713-01-01 BC''', 'data assurda')) c (periodo, giorno, caso);

-- ---------------------------------------------------------------------------------------------
-- Settimana: da lunedì, a parità di tempo. Mercoledì 10 giugno 2026 alle 15.

select is(x.j ->> 'da' || ' ' || (x.j ->> 'a') || ' ' || (x.j ->> 'finito'), '2026-06-08 2026-06-14 false', 'settimana: da lunedì a domenica compresa')
from (select pg_temp.alle('settimana', '2026-06-14', '2026-06-10 15:00') as j) x;
select pg_temp.app('2026-06-03 14:30', 'svolto', :'anna'), pg_temp.app('2026-06-03 15:00', 'svolto', :'bea'),
       pg_temp.app('2026-06-03 15:30', 'svolto', null, :'carlo'), pg_temp.app('2026-06-07 10:00', 'mancato', :'anna') \g /dev/null
select pg_temp.app('2026-06-08 09:00', 'svolto', :'anna'), pg_temp.app('2026-06-09 09:00', 'mancato', :'bea'),
       pg_temp.app('2026-06-10 14:00', 'prenotato', :'bea'), pg_temp.app('2026-06-10 14:45', 'prenotato', :'anna', null, 'Andrea'),
       pg_temp.app('2026-06-10 15:30', 'prenotato', :'anna'), pg_temp.app('2026-06-10 11:00', 'annullato', :'anna') \g /dev/null
create temp table sett as select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j;
select is(j -> 'totali' ->> 'appuntamenti', '4', 'iniziati e non annullati, compreso quello in corso') from sett;
select is(j -> 'totali' ->> 'da_confermare', '1', 'da_confermare_a_parte: solo quello finito') from sett;
select is(j -> 'totali' ->> 'svolti' || (j -> 'totali' ->> 'mancati'), '11', 'uno svolto e uno mancato') from sett;
select is(j -> 'confronto' -> 'totali' ->> 'appuntamenti', '2', 'confronto_a_parita_di_tempo: fino alle 15 compresa, non le 15:30 né domenica') from sett;
select is((j -> 'confronto' ->> 'fino_a')::timestamptz, '2026-06-03 15:00 Europe/Rome'::timestamptz, 'fino_a: mercoledì prima alle 15') from sett;
select is(j ->> 'primo_giorno', '2026-06-03', 'primo giorno del salone') from sett;
select is((select string_agg((g ->> 'appuntamenti') || '/' || (g ->> 'prima'), ' ' order by (g ->> 'giorno_settimana')::int)
           from jsonb_array_elements(j -> 'per_giorno') g), '1/0 1/0 2/2 0/0 0/0 0/0 0/0', 'per giorno, con il confronto') from sett;
-- Art. 4 dello Statuto dei lavoratori (0108): niente che dica quanto ha lavorato ognuno.
select is((select array_agg(k order by k) from sett, jsonb_object_keys(j) k),
          array['a', 'adesso', 'confronto', 'da', 'finito', 'per_giorno', 'per_mese', 'per_servizio', 'periodo', 'primo_giorno', 'totali'],
          'solo queste voci: un elenco nuovo va deciso prima');
select ok(j::text !~* 'barbier|Marco|Andrea' and strpos(j::text, :'marco') = 0 and strpos(j::text, :'andrea') = 0,
          'nessun barbiere nella risposta: né nome, né id, né conteggio') from sett;
select ok(j::text !~* 'prezzo|centesim|incass|euro|1800', 'nessun_importo_nella_risposta') from sett;
select ok(j::text !~ 'Anna|Bea|Carlo', 'nessun nome di cliente') from sett;
create temp table finita as select pg_temp.alle('settimana', '2026-06-03', '2026-06-10 15:00') as j;
select is(j ->> 'finito' || (j -> 'totali' ->> 'appuntamenti'), 'true4', 'una settimana finita è intera') from finita;
select is(j -> 'confronto', 'null'::jsonb, 'la settimana del primo appuntamento non ha un prima') from finita;
select is(j -> 'per_giorno' -> 0 -> 'prima', 'null'::jsonb, 'e nemmeno gli elenchi') from finita;
select is(j -> 'totali' ->> 'clienti_nuovi', '3', 'nuovi con e senza app') from finita;
select is(pg_temp.alle('settimana', '2020-01-01', '2026-06-10 15:00') -> 'totali' ->> 'appuntamenti', '0', 'prima dell''apertura: zero, non un errore');

-- ---------------------------------------------------------------------------------------------
-- Clienti nuovi

select is(j -> 'totali' ->> 'clienti_nuovi', '0', 'chi era già venuto non è nuovo') from sett;
select is(j -> 'confronto' -> 'totali' ->> 'clienti_nuovi', '2', 'nel confronto, i nuovi fino a quell''ora') from sett;
select pg_temp.app('2026-06-10 13:00', 'svolto', null, :'carlo') \g /dev/null
select is(x.j -> 'totali' ->> 'clienti_nuovi' || (x.j -> 'confronto' -> 'totali' ->> 'clienti_nuovi'), '02',
          'venuto dopo l''ora del confronto: non è nuovo in nessuno dei due')
from (select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j) x;
-- Il cliente senza app si collega al suo account: una persona sola, con la storia più vecchia.
select tests.crea_utente('carlo@example.com', '{"nome": "Carlo"}') as carlo_app \gset
select pg_temp.app('2026-06-10 12:00', 'svolto', :'carlo_app') \g /dev/null
select is(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'totali' ->> 'clienti_nuovi', '1', 'prima del collegamento sono due persone');
select tests.come(:'luigi');
select public.salone_collega_cliente(:'carlo', :'carlo_app') \g /dev/null
select tests.come_amministratore();
select is(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'totali' ->> 'clienti_nuovi', '0', 'cliente_collegato_contato_una_volta');
select pg_temp.app('2026-06-09 16:00', 'svolto') \g /dev/null
select is(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'totali' ->> 'clienti_nuovi', '0', 'un appuntamento senza persona conta, ma non è un cliente nuovo');

-- ---------------------------------------------------------------------------------------------
-- Cambio dell'ora, mesi e anni

select pg_temp.pulisci();
-- Domenica 25 ottobre 2026 l'orologio torna indietro: la settimana dura 169 ore.
select pg_temp.app('2026-10-18 23:15', 'svolto', :'anna'), pg_temp.app('2026-10-25 23:15', 'svolto', :'anna'),
       pg_temp.app('2026-10-26 00:00', 'svolto', :'anna') \g /dev/null
select is(x.j -> 'totali' ->> 'appuntamenti' || (x.j -> 'confronto' -> 'totali' ->> 'appuntamenti'), '11', 'settimana_del_cambio_dell_ora: domenica sera sta nella sua settimana')
from (select pg_temp.alle('settimana', '2026-10-25', '2026-10-30 12:00') as j) x;
select is((pg_temp.alle('settimana', null, '2026-10-25 23:30') -> 'confronto' ->> 'fino_a')::timestamptz,
          '2026-10-18 23:30 Europe/Rome'::timestamptz, 'il confronto usa l''ora dell''orologio, non le ore passate');
-- Il 29 marzo 2026 le 2:30 non esistono.
select lives_ok($$select pg_temp.alle('settimana', null, '2026-04-05 02:30')$$, 'un''ora che nella settimana prima non c''era');

select pg_temp.pulisci();
select pg_temp.app('2026-01-05 10:00', 'svolto', :'anna'), pg_temp.app('2026-02-28 18:00', 'svolto', :'anna'), pg_temp.app('2026-03-01 10:00', 'svolto', :'anna') \g /dev/null
create temp table marzo as select pg_temp.alle('mese', null, '2026-03-31 12:00') as j;
select is(j -> 'confronto' ->> 'da' || ' ' || (j -> 'confronto' ->> 'a'), '2026-02-01 2026-02-28', 'marzo_31_contro_febbraio: tutto febbraio') from marzo;
select is(j -> 'confronto' -> 'totali' ->> 'appuntamenti', '1', 'e nessun giorno di marzo') from marzo;
select is((j -> 'confronto' ->> 'fino_a')::timestamptz, '2026-03-01 00:00 Europe/Rome'::timestamptz, 'fermo alla fine di febbraio') from marzo;
select is((select sum((g ->> 'appuntamenti')::int)::int from jsonb_array_elements(j -> 'per_giorno') g), 1, 'nel mese i giorni della settimana si sommano') from marzo;
select is(x.j ->> 'da' || ' ' || (x.j ->> 'a'), '2024-02-01 2024-02-29', 'febbraio bisestile')
from (select pg_temp.alle('mese', '2024-02-29', '2026-03-31 12:00') as j) x;
select is(pg_temp.alle('anno', null, '2026-03-31 12:00') -> 'per_mese' -> 2 ->> 'appuntamenti', '1', 'anno: marzo');
select is(x.j -> 'confronto' ->> 'da', '2027-01-01', 'il 31 dicembre bisestile si confronta con l''anno prima')
from (select pg_temp.alle('anno', null, '2028-12-31 12:00') as j) x;

-- Nell'anno si confronta la stessa data, non lo stesso numero di giorni: con il bisestile marzo slitterebbe.
select is((pg_temp.alle('anno', null, x.adesso) -> 'confronto' ->> 'fino_a')::timestamptz, x.fino at time zone 'Europe/Rome', x.caso)
from (values (timestamp '2028-03-01 12:00', timestamp '2027-03-01 12:00', 'anno bisestile: il 1° marzo con il 1° marzo'),
             ('2029-03-01 12:00', '2028-03-01 12:00', 'dopo un bisestile: il 1° marzo con il 1° marzo, non con il 29 febbraio'),
             ('2028-02-29 12:00', '2027-03-01 00:00', 'il 29 febbraio con tutto febbraio'),
             ('2028-12-31 12:00', '2027-12-31 12:00', 'il 31 dicembre con il 31 dicembre'),
             ('2027-01-01 00:00', '2026-01-01 00:00', 'il primo istante dell''anno')) x (adesso, fino, caso);

-- ---------------------------------------------------------------------------------------------
-- Confini: l'istante esatto, il fuso, il primo giorno

select pg_temp.pulisci();
-- Lunedì 1 giugno alle 00:15: in UTC è domenica 31 maggio.
select pg_temp.app('2026-06-01 00:15', 'svolto', :'anna') \g /dev/null
select is(pg_temp.alle('mese', null, '2026-06-20 12:00') -> 'per_giorno' -> 0 ->> 'appuntamenti', '1', 'il giorno della settimana è quello del salone');
select is(pg_temp.alle('anno', null, '2026-06-20 12:00') -> 'per_mese' -> 5 ->> 'appuntamenti', '1', 'e anche il mese');
select pg_temp.app('2026-06-10 15:00', 'svolto', :'bea'), pg_temp.app('2026-06-10 14:30', 'prenotato', :'anna') \g /dev/null
select is(x.j -> 'totali' ->> 'appuntamenti' || (x.j -> 'totali' ->> 'da_confermare'), '21', 'chi inizia in questo istante conta, chi finisce in questo istante è da confermare')
from (select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j) x;

select pg_temp.pulisci();
select pg_temp.app('2026-06-01 10:00', 'annullato', :'anna'), pg_temp.app('2026-06-12 10:00', 'prenotato', :'anna') \g /dev/null
select is(x.j -> 'primo_giorno', 'null'::jsonb, 'primo giorno: non un annullato né uno che deve ancora iniziare')
from (select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j) x;
select is(pg_temp.alle('settimana', null, '2026-06-10 15:00') -> 'confronto', 'null'::jsonb, 'e quindi nessun confronto');

-- Chi la prima volta non si è presentato è nuovo quando viene davvero.
select pg_temp.app('2026-06-02 10:00', 'mancato', :'bea'), pg_temp.app('2026-06-09 10:00', 'svolto', :'bea') \g /dev/null
select is(x.j -> 'totali' ->> 'clienti_nuovi' || (x.j -> 'confronto' -> 'totali' ->> 'clienti_nuovi'), '10', 'nuovo dal primo appuntamento svolto, non dal primo preso')
from (select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j) x;

-- Lo stesso lavoro fatto da uno o diviso tra due dà la stessa risposta: nessun conteggio per persona.
select pg_temp.app('2026-06-09 12:00', 'svolto', :'anna') as di_marco \gset
create temp table uno_solo as select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j;
set local session_replication_role = replica;
update public.appuntamenti set barbiere_id = :'andrea' where id = :'di_marco';
set local session_replication_role = origin;
select is((select b.nome from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id where a.id = :'di_marco'), 'Andrea', 'il barbiere è cambiato davvero');
select is(pg_temp.alle('settimana', null, '2026-06-10 15:00'), j, 'cambiare barbiere non cambia nessun numero') from uno_solo;

-- ---------------------------------------------------------------------------------------------
-- Carte completate

select pg_temp.pulisci();
select pg_temp.app('2026-05-01 10:00', 'svolto', :'anna') \g /dev/null
set local session_replication_role = replica;
insert into public.premi (carta_id, sconto_percento, testo, timbri_spesi, stato, pronto_il, usato_il, modo)
select c.id, 50, 'Metà prezzo', 10, x.stato::public.stato_premio, x.il::timestamp at time zone 'Europe/Rome', x.usato::timestamp at time zone 'Europe/Rome', case when x.stato = 'usato' then 'a_mano' end
from public.carte c, (values ('pronto', '2026-06-08 10:00', null), ('usato', '2026-06-09 10:00', '2026-06-10 10:00'),
  ('tolto', '2026-06-09 11:00', null), ('usato', '2026-06-02 10:00', '2026-06-09 10:00'), ('pronto', '2026-06-06 10:00', null)) x (stato, il, usato)
where c.cliente_id = :'anna';
set local session_replication_role = origin;
select is(x.j -> 'totali' ->> 'carte_completate' || (x.j -> 'totali' ->> 'carte_usate'), '21', 'premio_disfatto_non_conta')
from (select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j) x;
select is(x.j -> 'confronto' -> 'totali' ->> 'carte_completate' || (x.j -> 'confronto' -> 'totali' ->> 'carte_usate'), '11', 'nel confronto solo fino a quell''ora')
from (select pg_temp.alle('settimana', null, '2026-06-10 15:00') as j) x;

-- ---------------------------------------------------------------------------------------------
-- Servizi: i primi otto e gli altri

select pg_temp.pulisci();
select pg_temp.app('2026-06-08 08:00'::timestamp + n * interval '1 hour' + k * interval '1 day', 'svolto', null, null, 'Marco', 'Servizio ' || lpad(n::text, 2, '0'))
from generate_series(1, 8) n, generate_series(0, 1) k \g /dev/null
select is(jsonb_array_length(pg_temp.alle('settimana', '2026-06-08', '2026-06-30 12:00') -> 'per_servizio'), 8, 'otto servizi: niente "altri"');
select pg_temp.app('2026-06-10 09:00', 'svolto', null, null, 'Marco', 'Servizio 09'), pg_temp.app('2026-06-10 10:00', 'svolto', null, null, 'Marco', 'Servizio 10') \g /dev/null
create temp table servizi_letti as select pg_temp.alle('settimana', '2026-06-08', '2026-06-30 12:00') -> 'per_servizio' as j;
select is(jsonb_array_length(j), 9, 'dieci servizi: otto e "altri"') from servizi_letti;
select is(j -> 8, '{"nome": null, "prima": null, "servizio_id": null, "appuntamenti": 2}'::jsonb, 'gli altri, sommati, per ultimi') from servizi_letti;

-- ---------------------------------------------------------------------------------------------
-- Gli stessi conti in un altro modo: giorno per giorno, con le ore locali scritte come testo.

select pg_temp.pulisci();
set local session_replication_role = replica;
insert into public.clienti_senza_app (nome) select 'Scheda ' || n from generate_series(1, 60) n;
select setseed(0.87);
insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, motivo_annullamento)
select case when chi < 0.2 then :'anna'::uuid when chi < 0.4 then :'bea'::uuid when chi < 0.6 then :'carlo_app'::uuid end,
       case when chi between 0.6 and 0.9 then (select c.id from public.clienti_senza_app c where c.nome = 'Scheda ' || (1 + (n * 7) % least(60, 1 + n / 40))) end,
       (select id from public.barbieri where nome = case when n % 3 = 0 then 'Andrea' else 'Marco' end),
       (select id from public.servizi where nome = 'Servizio ' || lpad((1 + n % 10)::text, 2, '0')),
       tstzrange(i, i + interval '30 minutes'), 1800, stato::public.stato_appuntamento,
       case when stato = 'annullato' then 'disdetta_cliente'::public.motivo_annullamento end
from (select n, random() as chi, timestamptz '2025-01-15 00:00 Europe/Rome' + n * interval '5 hours' + floor(random() * 8) * interval '30 minutes' as i,
             (array['svolto', 'svolto', 'svolto', 'mancato', 'prenotato', 'annullato'])[1 + floor(random() * 6)::int] as stato
      from generate_series(1, 3200) n) x;
set local session_replication_role = origin;
create temp table ingenuo as
select a.stato::text as stato, to_char(lower(a.periodo) at time zone 'Europe/Rome', 'YYYY-MM-DD HH24:MI:SS') as ora, upper(a.periodo) as fine,
       b.nome as barbiere, s.nome as servizio,
       a.stato = 'svolto' and num_nonnulls(a.cliente_id, a.cliente_senza_app_id) = 1
         and row_number() over (partition by a.cliente_id, a.cliente_senza_app_id, a.stato order by lower(a.periodo)) = 1 as prima_volta
from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id join public.servizi s on s.id = a.servizio_id
where a.stato <> 'annullato';
create function pg_temp.conta(da text, a text, adesso timestamptz) returns jsonb language sql as $$
  select jsonb_build_object('appuntamenti', count(*), 'svolti', count(*) filter (where stato = 'svolto'),
    'mancati', count(*) filter (where stato = 'mancato'), 'da_confermare', count(*) filter (where stato = 'prenotato' and fine <= adesso),
    'clienti_nuovi', count(*) filter (where prima_volta), 'carte_completate', 0, 'carte_usate', 0)
  from ingenuo where ora >= da and ora <= a
$$;
create temp table prove as
select n, p.periodo, g.adesso, (g.adesso - random() * interval '400 days')::date as giorno
from generate_series(1, 200) n,
  lateral (select (array['settimana', 'mese', 'anno'])[1 + n % 3] as periodo) p,
  lateral (select date_trunc('second', timestamp '2025-02-01 08:00' + (n * 0 + random()) * interval '650 days') as adesso) g;
-- Un terzo guarda il periodo in corso. Le ore dell'ora doppia si saltano: scritte come testo sono ambigue.
update prove set giorno = adesso::date where n % 3 = (n / 3) % 3;
update prove set adesso = adesso + interval '4 hours' where adesso::time between '01:59' and '03:01';
create temp table esiti as
select p.*, pg_temp.alle(p.periodo, p.giorno, p.adesso) as j,
       u.da, u.dopo, u.prima, p.adesso at time zone 'Europe/Rome' as istante
from prove p, lateral (
  select d.da, case p.periodo when 'settimana' then d.da + 7 when 'mese' then (d.da + interval '1 month')::date else make_date(extract(year from d.da)::int + 1, 1, 1) end as dopo,
         case p.periodo when 'settimana' then d.da - 7 when 'mese' then (d.da - interval '1 month')::date else make_date(extract(year from d.da)::int - 1, 1, 1) end as prima
  from (select case p.periodo when 'settimana' then p.giorno - (extract(isodow from p.giorno)::int - 1)
               when 'mese' then make_date(extract(year from p.giorno)::int, extract(month from p.giorno)::int, 1)
               else make_date(extract(year from p.giorno)::int, 1, 1) end as da) d) u;
select is((select count(*)::int from esiti e
  where e.j -> 'totali' is distinct from pg_temp.conta(e.da::text, least((e.dopo - 1)::text || ' 23:59:59', to_char(e.adesso, 'YYYY-MM-DD HH24:MI:SS')), e.istante)), 0,
  'ingenuo: i totali sono gli stessi su 200 periodi a caso');
select is((select count(*)::int from esiti e
  where e.j -> 'confronto' <> 'null'
    and e.j -> 'confronto' -> 'totali' is distinct from pg_temp.conta(e.prima::text,
      case when e.dopo::timestamp <= e.adesso then (e.da - 1)::text || ' 23:59:59'
           else least((e.da - 1)::text || ' 23:59:59',
                      case e.periodo when 'anno' then extract(year from e.prima) || to_char(e.adesso, '-MM-DD HH24:MI:SS')
                                     else to_char(e.prima::timestamp + (e.adesso - e.da::timestamp), 'YYYY-MM-DD HH24:MI:SS') end) end, e.istante)), 0,
  'ingenuo: e anche i confronti');
select cmp_ok((select count(*)::int from esiti e where e.j -> 'confronto' <> 'null'), '>', 80, 'e i confronti provati sono tanti');
select cmp_ok((select count(*)::int from ingenuo where prima_volta), '>', 50, 'e i clienti nuovi sono tanti');
-- Settimana, mese e anno, con e senza confronto: le stesse voci, e mai un barbiere.
select is((select count(distinct k)::int from esiti e, jsonb_object_keys(e.j) k), 11, 'ogni periodo ha le stesse undici voci');
select is((select count(*)::int from esiti e where e.j::text ~* 'barbier|Marco|Andrea'), 0, 'nessun barbiere in 200 periodi a caso');
-- Un elenco per riga: ogni elenco somma al totale del periodo e, con il confronto, al suo.
select is((select count(*)::int from esiti e
  cross join lateral (values (coalesce(nullif(e.j -> 'per_giorno', 'null'), e.j -> 'per_mese')), (e.j -> 'per_servizio')) l (elenco)
  cross join lateral (select coalesce(sum((x ->> 'appuntamenti')::int), 0) as ora, coalesce(sum((x ->> 'prima')::int), 0) as prima
                      from jsonb_array_elements(l.elenco) x) t
  where t.ora <> (e.j -> 'totali' ->> 'appuntamenti')::int
     or t.prima <> coalesce((e.j -> 'confronto' -> 'totali' ->> 'appuntamenti')::int, 0)), 0,
  'giorni, mesi e servizi sommano sempre al totale, adesso e prima');

select * from finish();
rollback;
