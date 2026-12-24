-- Conferma di fine giornata (migrazione 0054): giorni da confermare, la giornata, la conferma in
-- blocco, la correzione di un appuntamento, i limiti di persona e di tempo, i casi rari (cambio
-- dell'ora, mezzanotte, liste sbagliate, cose cambiate intanto). Le corse tra sessioni sono in
-- npm run db:stress (scripts/stress-fedelta.js).
--
-- L'orologio è quello vero: i giorni si contano da oggi. "ora(g, t)" è l'istante t di g giorni fa
-- nel fuso del salone.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
update public.impostazioni_salone set carta_timbri = 10, giorni_conferma = 7, fuso_orario = 'Europe/Rome';

select plan(81);

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint;
  return case when codice = 'P0001' then suggerimento else codice end;
end;
$$;
create function pg_temp.oggi() returns date language sql stable security definer as $$
  select (now() at time zone fuso_orario)::date from public.impostazioni_salone
$$;
create function pg_temp.ora(giorni_fa integer, t time) returns timestamptz language sql stable security definer as $$
  select ((pg_temp.oggi() - giorni_fa) + t) at time zone fuso_orario from public.impostazioni_salone
$$;
-- Un appuntamento, da amministratore (nessuna regola sull'orario).
create function pg_temp.app(barbiere uuid, cliente uuid, inizio timestamptz, scheda uuid default null, minuti integer default 30)
returns uuid
language sql
security definer
as $$
  insert into public.appuntamenti (barbiere_id, cliente_id, cliente_senza_app_id, servizio_id, periodo)
  select barbiere, cliente, scheda, s.id, tstzrange(inizio, inizio + make_interval(mins => minuti), '[)')
  from public.servizi s limit 1
  returning id
$$;
create function pg_temp.timbri(persona uuid) returns integer language sql stable security definer as $$
  select timbri::int from public.carte where cliente_id = persona or cliente_senza_app_id = persona
$$;
create function pg_temp.stato(app uuid) returns text language sql stable security definer as $$
  select stato || case when confermato_il is not null then '+' else '' end from public.appuntamenti where id = app
$$;
create function pg_temp.versione(app uuid) returns timestamptz language sql stable security definer as $$
  select aggiornato_il from public.appuntamenti where id = app
$$;
create function pg_temp.conferma(giorni_fa integer, venuti uuid[], non_venuti uuid[] default '{}') returns jsonb language sql as $$
  select public.conferma_giornata(pg_temp.oggi() - giorni_fa, venuti, non_venuti)
$$;
create function pg_temp.correggi(app uuid, venuto boolean) returns text language sql as $$
  select public.salone_correggi_presenza(app, venuto, pg_temp.versione(app)) ->> 'timbro'
$$;
-- I motivi dei saltati, in ordine alfabetico.
create function pg_temp.motivi(esito jsonb) returns text language sql as $$
  select string_agg(x ->> 'motivo', ',' order by x ->> 'motivo') from jsonb_array_elements(esito -> 'saltati') x
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------------------------------------
-- Preparazione: Luigi proprietario, Marco e Gino barbieri

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('gino@example.com', '{"nome": "Gino"}') as gino_utente \gset
select tests.crea_senza_app('Franco Pace') as franco \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Gino', 2) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800);
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
select tests.assegna_ruolo(:'gino_utente', 'barbiere');
select tests.collega_barbiere(:'marco', :'marco_utente');
select tests.collega_barbiere(:'gino', :'gino_utente');

-- ---------------------------------------------------------------------------------------------
-- Permessi

select tests.come(:'anna');
select is(pg_temp.errore('select public.giornate_da_confermare()'), '42501', 'il cliente non vede le giornate');
select is(pg_temp.errore('select public.fine_giornata(current_date)'), '42501', 'né la fine giornata');
select is(pg_temp.errore('select pg_temp.conferma(0, ''{}'')'), '42501', 'né conferma');
select is(pg_temp.errore('select public.salone_correggi_presenza(gen_random_uuid(), true, now())'), '42501', 'né corregge');
select tests.come_anonimo();
select is(pg_temp.errore('select public.giornate_da_confermare()'), '42501', 'il visitatore nemmeno');

-- ---------------------------------------------------------------------------------------------
-- Una giornata: ieri

select tests.come_amministratore();
select pg_temp.app(:'marco', :'anna', pg_temp.ora(1, '09:00')) as m1 \gset
select pg_temp.app(:'marco', null, pg_temp.ora(1, '10:00'), :'franco') as m2 \gset
select pg_temp.app(:'marco', null, pg_temp.ora(1, '11:00')) as m3 \gset
select pg_temp.app(:'gino', :'bruno', pg_temp.ora(1, '09:00')) as g1 \gset
select pg_temp.app(:'gino', :'anna', pg_temp.ora(1, '12:00')) as g2 \gset

select tests.come(:'marco_utente');
select is(public.giornate_da_confermare(), jsonb_build_object('oltre_limite', '[]'::jsonb, 'giornate',
  jsonb_build_array(jsonb_build_object('giorno', pg_temp.oggi() - 1, 'da_confermare', 3, 'giorni_rimasti', 6))),
  'il barbiere vede solo i suoi');
select is(jsonb_path_query_array(public.fine_giornata(pg_temp.oggi() - 1), '$.appuntamenti[*].cliente'),
  '["Anna R.", "Franco P.", null]'::jsonb, 'nomi brevi, anche per le schede vecchie con nome e cognome insieme');
select is(jsonb_path_query_array(public.fine_giornata(pg_temp.oggi() - 1), '$.appuntamenti[*].prende_timbro'),
  '[true, true, false]'::jsonb, 'senza cliente niente timbro');
select is(pg_temp.errore(format('select pg_temp.conferma(1, array[%L, %L]::uuid[])', :'m1', :'g1')), 'non_tuo',
  'il_barbiere_non_conferma_per_un_altro');
select is(pg_temp.stato(:'m1'), 'prenotato', 'e il rifiuto non lascia niente a metà');

select tests.come(:'luigi');
select is(public.giornate_da_confermare() #>> '{giornate,0,da_confermare}', '5', 'il proprietario vede tutti');
select tests.come(:'marco_utente');
select is(pg_temp.conferma(1, array[:'m1', :'m2']::uuid[]),
  '{"venuti": 2, "non_venuti": 0, "timbri": 2, "carta_piena": 0, "premi": 0, "restano": 1, "saltati": []}'::jsonb,
  'chi_e_arrivato_dopo_resta_da_confermare: ciò che non è in lista si conta e basta');
select is(array[pg_temp.stato(:'m1'), pg_temp.stato(:'m2'), pg_temp.stato(:'m3')], array['svolto+', 'svolto+', 'prenotato'], 'stati');
select is(array[pg_temp.timbri(:'anna'), pg_temp.timbri(:'franco')], array[1, 1], 'un timbro anche a chi non ha l''app');
select is(pg_temp.conferma(1, array[:'m1', :'m2']::uuid[]) - 'saltati',
  '{"venuti": 0, "non_venuti": 0, "timbri": 0, "carta_piena": 0, "premi": 0, "restano": 1}'::jsonb, 'ripetere_non_cambia_niente');
select is(pg_temp.motivi(pg_temp.conferma(1, array[:'m1', :'m2']::uuid[])), 'gia_confermato,gia_confermato', 'e dice perché');
select is(pg_temp.timbri(:'anna'), 1, 'nessun timbro doppio');

select tests.come(:'luigi');
select is(pg_temp.conferma(1, array[:'g2', :'m3']::uuid[], array[:'g1']::uuid[]) - 'saltati',
  '{"venuti": 2, "non_venuti": 1, "timbri": 1, "carta_piena": 0, "premi": 0, "restano": 0}'::jsonb, 'il proprietario conferma per tutti');
select is(pg_temp.stato(:'g1'), 'mancato+', 'non venuto, confermato');
select is(pg_temp.timbri(:'bruno'), 0, 'e senza timbro');
select is(public.giornate_da_confermare() -> 'giornate', '[]'::jsonb, 'niente più da confermare');
select is(pg_temp.conferma(1, null, null) -> 'venuti', '0'::jsonb, 'liste vuote: niente da fare, nessun errore');

-- "Non venuto" segnato durante il giorno: entra nella schermata, si conferma o si ribalta.
select tests.come_amministratore();
select pg_temp.app(:'marco', :'bruno', pg_temp.ora(2, '09:00')) as n1 \gset
select pg_temp.app(:'marco', :'anna', pg_temp.ora(2, '10:00')) as n2 \gset
select tests.come(:'marco_utente');
select public.salone_segna_mancato(:'n1', true);
select public.salone_segna_mancato(:'n2', true);
select is(jsonb_path_query_array(public.fine_giornata(pg_temp.oggi() - 2), '$.appuntamenti[*].confermato'), '[false, false]'::jsonb,
  'segnati non venuti durante il giorno: ancora da confermare');
select is(pg_temp.conferma(2, array[:'n2']::uuid[], array[:'n1']::uuid[]) - 'saltati',
  '{"venuti": 1, "non_venuti": 1, "timbri": 1, "carta_piena": 0, "premi": 0, "restano": 0}'::jsonb, 'conferma e ribalta');
select tests.come_amministratore();
select is((select count(*)::int from private.storico_appuntamenti where appuntamento_id = :'n1' and azione = 'mancato'), 1,
  'confermare un non venuto già segnato non aggiunge voci al registro');
select tests.come(:'marco_utente');
select is(pg_temp.errore(format('select public.salone_segna_mancato(%L, false)', :'n1')), 'gia_confermato',
  'dopo la conferma "Era venuto" passa dalla correzione');
select is(pg_temp.errore(format('select public.salone_segna_mancato(%L, true)', :'n2')), 'gia_confermato', 'e "non venuto" pure');

-- ---------------------------------------------------------------------------------------------
-- Il limite dei giorni

select tests.come_amministratore();
select pg_temp.app(:'marco', :'anna', pg_temp.ora(7, '00:00')) as l7 \gset
select pg_temp.app(:'marco', :'bruno', pg_temp.ora(8, '23:30')) as l8 \gset
select tests.come(:'marco_utente');
select is(public.giornate_da_confermare() -> 'giornate' -> 0,
  jsonb_build_object('giorno', pg_temp.oggi() - 7, 'da_confermare', 1, 'giorni_rimasti', 0), 'il settimo giorno è l''ultimo');
select is(public.giornate_da_confermare() -> 'oltre_limite', '[]'::jsonb, 'l''elenco oltre il limite non è del barbiere');
select is((pg_temp.conferma(7, array[:'l7']::uuid[])) ->> 'timbri', '1', 'ultimo_giorno_utile_compreso');
select is(pg_temp.errore(format('select pg_temp.conferma(8, array[%L]::uuid[])', :'l8')), 'oltre_limite', 'il primo giorno oltre è rifiutato');
select is(pg_temp.errore(format('select pg_temp.correggi(%L, true)', :'l8')), 'oltre_limite', 'anche uno alla volta, per il barbiere');
select is((public.fine_giornata(pg_temp.oggi() - 8) ->> 'si_puo')::boolean, false, 'la schermata lo sa');
select tests.come(:'luigi');
select is(public.giornate_da_confermare() #>> '{oltre_limite,0,appuntamento_id}', :'l8', 'il proprietario vede chi è rimasto oltre il limite');
select is(public.giornate_da_confermare() #>> '{oltre_limite,0,cliente_id}', :'bruno', 'con il cliente, per aprirne la scheda');
select is(pg_temp.errore(format('select pg_temp.conferma(8, array[%L]::uuid[])', :'l8')), 'oltre_limite', 'in blocco nemmeno lui');
select is(pg_temp.correggi(:'l8', true), 'dato', 'uno alla volta sì');
select is(pg_temp.errore('select pg_temp.conferma(-1, ''{}'')'), 'oltre_limite', 'domani non si conferma');

-- "Era venuto" oltre il limite lascerebbe un appuntamento che nessuno può più confermare.
select tests.come_amministratore();
select pg_temp.app(:'marco', :'anna', pg_temp.ora(9, '10:00')) as l9 \gset
update public.appuntamenti set stato = 'mancato' where id = :'l9';
select tests.come(:'luigi');
select is(pg_temp.errore(format('select public.salone_segna_mancato(%L, false)', :'l9')), 'oltre_limite', 'Era venuto oltre il limite: no');

-- ---------------------------------------------------------------------------------------------
-- Correzioni

select tests.come(:'marco_utente');
select pg_temp.timbri(:'anna') as prima \gset
select is(pg_temp.correggi(:'m1', false), 'tolto', 'da venuto a non venuto: timbro tolto');
select is(pg_temp.correggi(:'m1', false), 'nessuno', 'di nuovo lo stesso: niente');
select is(pg_temp.correggi(:'m1', true), 'dato', 'e ritorno');
select is(pg_temp.timbri(:'anna'), :prima, 'la carta torna com''era');
select is(pg_temp.correggi(:'m3', false), 'nessuno', 'senza cliente si corregge senza timbri');
select is(pg_temp.errore(format('select public.salone_correggi_presenza(%L, false, now() - interval ''1 day'')', :'m1')),
  'appuntamento_cambiato', 'versione vecchia: si rilegge');
select is(pg_temp.errore(format('select pg_temp.correggi(%L, false)', :'g2')), 'non_tuo', 'non corregge gli appuntamenti di un altro');
select is(pg_temp.errore('select public.salone_correggi_presenza(gen_random_uuid(), true, now())'), 'non_trovato', 'appuntamento inventato');

-- Timbro consumato: la carta si è riempita, il premio è stato usato.
select tests.come_amministratore();
select private.muovi_carta((select id from public.carte where cliente_id = :'bruno'), 'a_mano', 9 - pg_temp.timbri(:'bruno')) \g /dev/null
select pg_temp.app(:'marco', :'bruno', pg_temp.ora(3, '09:00')) as decimo \gset
select tests.come(:'marco_utente');
select is(pg_temp.conferma(3, array[:'decimo']::uuid[]) ->> 'premi', '1', 'la conferma dice quanti premi sono nati');
select tests.come_amministratore();
update public.premi set stato = 'usato', usato_il = now(), modo = 'a_mano' where stato = 'pronto';
select tests.come(:'marco_utente');
select is(pg_temp.correggi(:'decimo', false), 'consumato', 'premio già usato: il timbro resta consumato');
select is(public.fine_giornata(pg_temp.oggi() - 3) #>> '{appuntamenti,0,prende_timbro}', 'false', 'e non ne prenderà un altro');
select is(pg_temp.correggi(:'decimo', true), 'consumato', 'tornato venuto non ne prende un altro');

-- a_carta_piena_niente_timbro: si vede prima, lo dice la conferma, e correggere non toglie niente.
select tests.come_amministratore();
select private.muovi_carta((select id from public.carte where cliente_id = :'bruno'), 'a_mano', 10 - pg_temp.timbri(:'bruno')) \g /dev/null
select pg_temp.app(:'marco', :'bruno', pg_temp.ora(3, '10:00')) as pieno \gset
select pg_temp.app(:'marco', :'anna', pg_temp.ora(3, '11:00')) as normale \gset
create function pg_temp.riga(app uuid) returns jsonb language sql as $$
  select jsonb_build_array(x -> 'prende_timbro', x -> 'carta_piena')
  from jsonb_array_elements(public.fine_giornata(pg_temp.oggi() - 3) -> 'appuntamenti') x where x ->> 'id' = app::text
$$;
grant execute on function pg_temp.riga(uuid) to authenticated;
select tests.come(:'marco_utente');
select is(array[pg_temp.riga(:'pieno'), pg_temp.riga(:'normale')], array['[false, true]', '[true, false]']::jsonb[],
  'fine_giornata dice chi ha la carta piena');
select is(pg_temp.riga(:'decimo'), '[true, false]'::jsonb, 'chi il timbro l''ha già avuto non cambia');
select is(pg_temp.conferma(3, array[:'pieno', :'normale']::uuid[]) - 'saltati',
  '{"venuti": 2, "non_venuti": 0, "timbri": 1, "carta_piena": 1, "premi": 0, "restano": 0}'::jsonb,
  'a_carta_piena_niente_timbro, e la conferma lo conta a parte');
select is(pg_temp.riga(:'pieno'), '[false, true]'::jsonb, 'resta scritto anche dopo');
select is(pg_temp.correggi(:'pieno', false), 'nessuno', 'corretto: non c''era un timbro da togliere');
select is(pg_temp.correggi(:'pieno', true), 'carta_piena', 'e tornato venuto la carta è ancora piena');
select tests.come_amministratore();
update public.premi set stato = 'usato', usato_il = now(), modo = 'a_mano' where stato = 'pronto';
select tests.come(:'marco_utente');
select is(pg_temp.riga(:'pieno'), '[false, true]'::jsonb, 'usato il premio, quel taglio resta senza timbro');
select is(pg_temp.correggi(:'pieno', false), 'nessuno', 'e correggerlo non tocca la carta nuova');
select is(pg_temp.riga(:'pieno'), '[true, false]'::jsonb, 'da qui un timbro lo prenderebbe');
select is(pg_temp.correggi(:'pieno', true), 'dato', 'conta la carta com''è alla conferma, non l''ora del taglio');
select is(pg_temp.timbri(:'bruno'), 1, 'primo timbro della carta nuova');

-- uno_svolto_confermato_si_puo_annullare (il proprietario, da Studio)
select tests.come(:'luigi');
update public.appuntamenti set stato = 'annullato' where id = :'m1';
select is(pg_temp.stato(:'m1'), 'annullato', 'uno_svolto_confermato_si_puo_annullare e non resta confermato');
select is(pg_temp.errore(format('select pg_temp.correggi(%L, true)', :'m1')), 'non_modificabile', 'un annullato non si corregge');

-- ---------------------------------------------------------------------------------------------
-- Cose cambiate intanto e liste sbagliate

select tests.come_amministratore();
select pg_temp.app(:'marco', :'anna', pg_temp.ora(4, '09:00')) as c1 \gset
select pg_temp.app(:'marco', :'anna', pg_temp.ora(4, '10:00')) as c2 \gset
select pg_temp.app(:'marco', :'anna', pg_temp.ora(4, '11:00')) as c3 \gset
update public.appuntamenti set stato = 'annullato' where id = :'c1';
update public.appuntamenti set periodo = tstzrange(pg_temp.ora(5, '10:00'), pg_temp.ora(5, '10:30'), '[)') where id = :'c2';
select tests.come(:'marco_utente');
select is(pg_temp.motivi(pg_temp.conferma(4, array[:'c1', :'c2', :'c3', gen_random_uuid()]::uuid[])), 'annullato,cambiato,non_trovato',
  'annullato, spostato e cancellato si saltano senza fermare gli altri');
select is(pg_temp.stato(:'c3'), 'svolto+', 'chi non è cambiato è confermato');
select is(pg_temp.errore(format('select pg_temp.conferma(5, array[%L, %L]::uuid[])', :'c2', :'c2')), 'parametri_non_validi', 'lo stesso due volte');
select is(pg_temp.errore(format('select pg_temp.conferma(5, array[%L]::uuid[], array[%L]::uuid[])', :'c2', :'c2')), 'parametri_non_validi', 'venuto e non venuto insieme');
select is(pg_temp.errore('select pg_temp.conferma(5, array[null]::uuid[])'), 'parametri_non_validi', 'un id vuoto');
select is(pg_temp.errore('select pg_temp.conferma(5, array(select gen_random_uuid() from generate_series(1, 301)))'), 'parametri_non_validi', 'più di 300');
select is(pg_temp.errore('select public.conferma_giornata(''infinity'', ''{}'', ''{}'')'), 'parametri_non_validi', 'una data infinita');

-- Oggi: chi non è ancora iniziato non si conferma e fa rifiutare tutta la lista. Vicino alla
-- mezzanotte "tra 5 minuti" è domani: allora lo ferma il saltato, non il rifiuto.
select tests.come_amministratore();
select pg_temp.app(:'marco', :'anna', now() + interval '5 minutes') as poi \gset
select tests.come(:'marco_utente');
select is(pg_temp.errore(format('select pg_temp.conferma(0, array[%L]::uuid[])', :'poi')), 'non_ancora_iniziato', 'non iniziato');
select is(pg_temp.errore(format('select pg_temp.correggi(%L, true)', :'poi')), 'non_ancora_iniziato', 'nemmeno da solo');
select tests.come_amministratore();
delete from public.appuntamenti where id = :'poi';

-- Un barbiere disattivato o scollegato non è più staff.
update public.barbieri set attivo = false where id = :'gino';
select tests.come(:'gino_utente');
select is(pg_temp.errore('select pg_temp.conferma(1, ''{}'')'), '42501', 'barbiere disattivato: niente');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Mezzanotte, cambio dell'ora, altro fuso

delete from public.appuntamenti;
-- A cavallo della mezzanotte: vale il giorno in cui comincia.
select pg_temp.app(:'marco', :'anna', pg_temp.ora(3, '23:45')) as notte \gset
select tests.come(:'marco_utente');
select is(public.giornate_da_confermare() #>> '{giornate,0,giorno}', (pg_temp.oggi() - 3)::text, 'a cavallo della mezzanotte: il giorno di inizio');
select is(jsonb_array_length(public.fine_giornata(pg_temp.oggi() - 2) -> 'appuntamenti'), 0, 'e non compare in quello dopo');
select is(pg_temp.conferma(3, array[:'notte']::uuid[]) ->> 'venuti', '1', 'si conferma lì');

-- giorno_del_cambio_dell_ora: le due domeniche hanno 23 e 25 ore; l'ultimo appuntamento della
-- sera è ancora di quel giorno e il primo del giorno dopo no.
select tests.come_amministratore();
update public.impostazioni_salone set giorni_conferma = 30;
select tests.come(:'luigi');
select is((select array_agg(jsonb_array_length(public.fine_giornata(g.giorno) -> 'appuntamenti') order by g.giorno)
  from (values (date '2026-03-29'), (date '2026-10-25')) g (giorno)), array[0, 0], 'giorni vuoti senza errori');
select tests.come_amministratore();
select pg_temp.app(:'marco', :'anna', timestamptz '2026-03-29 00:00+01');
select pg_temp.app(:'marco', :'anna', timestamptz '2026-03-29 23:30+02');
select pg_temp.app(:'marco', :'anna', timestamptz '2026-03-30 00:00+02');
select pg_temp.app(:'marco', :'anna', timestamptz '2026-10-25 00:00+02');
select pg_temp.app(:'marco', :'anna', timestamptz '2026-10-25 23:30+01');
select pg_temp.app(:'marco', :'anna', timestamptz '2026-10-26 00:00+01');
select tests.come(:'luigi');
select is((select array_agg(jsonb_array_length(public.fine_giornata(g.giorno) -> 'appuntamenti') order by g.giorno)
  from (values (date '2026-03-29'), (date '2026-10-25')) g (giorno)), array[2, 2], 'giorno_del_cambio_dell_ora');

-- Lo stesso istante è un altro giorno in un altro fuso.
select tests.come_amministratore();
delete from public.appuntamenti;
update public.impostazioni_salone set fuso_orario = 'Pacific/Auckland', giorni_conferma = 7;
select pg_temp.app(:'marco', :'anna', pg_temp.ora(1, '08:00')) as lontano \gset
select tests.come(:'marco_utente');
select is(public.giornate_da_confermare() #>> '{giornate,0,giorno}', (pg_temp.oggi() - 1)::text, 'il giorno è quello del fuso del salone');
select is(pg_temp.conferma(1, array[:'lontano']::uuid[]) ->> 'timbri', '1', 'e la conferma lo segue');
select tests.come_amministratore();

select * from finish();
rollback;
