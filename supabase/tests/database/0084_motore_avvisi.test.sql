-- Avvisi: chi li riceve e quando (migrazione 0084, T5-01, T5-03, T5-06). Il motore si prova con l'ora
-- scelta dal test (accoda_avvisi_alle): consensi, indirizzo, età, staff, limite in 30 giorni, finestre,
-- feste, orari di partenza, lotti, avvisi scaduti, anteprima uguale al motore.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from public.avvisi;
-- Gli altri account di prova non devono entrare nei conti.
delete from public.ruoli_utente;
delete from auth.users;
-- Qui contano solo data, stato e barbiere: gli appuntamenti del passato si scrivono senza le regole.
alter table public.appuntamenti disable trigger user;

select no_plan();
-- Qui è il 2030: il trigger della 0104 guarda la data vera e spegnerebbe il consenso a chi oggi è minorenne.
alter table public.profili disable trigger avvisi_dai_18_anni;

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  codice text;
  suggerimento text;
begin
  execute comando;
  return 'nessuno';
exception when others then
  get stacked diagnostics codice = returned_sqlstate, suggerimento = pg_exception_hint;
  return case when codice = 'P0001' then suggerimento else codice end;
end;
$$;
grant execute on function pg_temp.errore(text) to anon, authenticated;

create temp table persone (chi text primary key, id uuid);
grant select on persone to authenticated;
-- Un cliente con tutto a posto; i parametri tolgono una cosa per volta.
create function pg_temp.cliente(chi text, nome text default null, nascita date default null, promozioni boolean default true,
  abitudini boolean default true, confermato boolean default true) returns uuid language plpgsql as $$
declare
  nuovo uuid := tests.crea_utente(chi || '@example.com', jsonb_build_object('nome', coalesce(nome, initcap(chi)), 'consenso_promozioni', promozioni));
begin
  update auth.users set email_confirmed_at = case when confermato then now() end where auth.users.id = nuovo;
  -- La conferma spegne il consenso della registrazione (0090): come fa l'app, si riaccende dopo.
  if confermato and promozioni then
    perform tests.come(nuovo);
    perform public.cambia_consenso('promozioni', true);
    perform tests.come_amministratore();
  end if;
  if nascita is not null then update public.profili set data_nascita = nascita where profili.id = nuovo; end if;
  if promozioni and abitudini then
    perform tests.come(nuovo);
    perform public.cambia_consenso('abitudini', true, 3::smallint);
    perform tests.come_amministratore();
  end if;
  insert into persone values (chi, nuovo);
  return nuovo;
end $$;
create function pg_temp.di(cercato text) returns uuid language sql stable as $$ select id from persone where chi = cercato $$;
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.barbieri (nome) values ('Andrea') returning id as andrea \gset
-- Ognuno alla sua ora, così due clienti dello stesso giorno non si sovrappongono.
create function pg_temp.visita(chi text, giorno date, stato text default 'svolto', barbiere text default 'Marco', ora time default null) returns void language sql as $$
  insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, motivo_annullamento)
  select pg_temp.di(chi), b.id, s.id, tstzrange(x.da at time zone 'Europe/Rome', (x.da + interval '30 minutes') at time zone 'Europe/Rome'), 1800, stato::public.stato_appuntamento, case when stato = 'annullato' then 'disdetta_cliente'::public.motivo_annullamento end
  from public.barbieri b, public.servizi s,
    (select giorno + coalesce(ora, time '08:00' + interval '30 minutes' * (select count(*) from persone p where p.chi < visita.chi)) as da) x
  where b.nome = barbiere
$$;
create function pg_temp.alle(giorno date, ora time, quanti int default 500) returns int language sql as $$
  select private.accoda_avvisi_alle(quanti, (giorno + ora) at time zone 'Europe/Rome')
$$;
-- Chi ha ricevuto un avviso, in ordine alfabetico.
create function pg_temp.ricevuto(titolo text) returns text language sql as $$
  select coalesce(string_agg(p.chi, ',' order by p.chi), '') from public.avvisi_ricevuti r join persone p on p.id = r.cliente_id where r.titolo = ricevuto.titolo
$$;
create function pg_temp.scritto(titolo text, giorno date, ora time, a_chi text default 'tutti', settimane int default null, barbiere uuid default null) returns uuid language sql as $$
  insert into public.avvisi (titolo, testo, a_chi, settimane, barbiere_id, invia_il, richiesta)
  values (titolo, 'Ciao [nome], ti aspettiamo.', a_chi, settimane, barbiere, (giorno + ora) at time zone 'Europe/Rome', gen_random_uuid()) returning id
$$;
create function pg_temp.accendi(quale text, da timestamptz) returns void language sql as $$
  update public.avvisi_automatici set attivo = true, attivo_da = da where tipo = quale
$$;
create function pg_temp.pulito() returns void language sql as $$
  delete from public.avvisi_ricevuti; delete from public.avvisi; delete from public.appuntamenti;
  update public.avvisi_automatici set attivo = false, attivo_da = null;
  delete from private.auguri_compleanno;
$$;

-- ---------------------------------------------------------------------------------------------
-- Chi può riceverli

select pg_temp.cliente('ada') as ada \gset
select pg_temp.cliente('bruno', abitudini => false) as bruno \gset
select pg_temp.cliente('carlo', promozioni => false) \g /dev/null
select pg_temp.cliente('dina', confermato => false) \g /dev/null
select pg_temp.cliente('ezio') as ezio \gset
select pg_temp.cliente('fede') as fede \gset
-- 14 anni il 2 marzo 2030. Oggi non potrebbe avere un account (0105): qui si prova che gli avvisi lo
-- escluderebbero comunque.
alter table public.profili disable trigger controlla_eta_minima;
select pg_temp.cliente('gino', nascita => date '2016-03-02') \g /dev/null
alter table public.profili enable trigger controlla_eta_minima;
select tests.assegna_ruolo(:'ezio', 'proprietario') \g /dev/null
select tests.collega_barbiere(:'andrea', :'fede') \g /dev/null
select pg_temp.scritto('Per tutti', '2030-03-01', '12:00') \g /dev/null
select is(pg_temp.alle('2030-03-01', '12:00'), 2, 'due clienti possono riceverlo');
select is(pg_temp.ricevuto('Per tutti'), 'ada,bruno', 'senza_consenso_niente, indirizzo_non_confermato_niente, sotto_i_quattordici_niente, mai allo staff');
select is((select testo from public.avvisi_ricevuti where cliente_id = :'ada'), 'Ciao Ada, ti aspettiamo.', 'con il suo nome');
select is((select scade_il from public.avvisi_ricevuti where cliente_id = :'ada'), timestamptz '2030-03-04 12:00 Europe/Rome', 'vale tre giorni');
select is(pg_temp.alle('2030-03-01', '12:05'), 0, 'una volta sola');
select results_eq($$select stato::text, inviati, saltati, concluso_il is not null from public.avvisi$$, $$values ('inviato', 2, 0, true)$$, 'al giro dopo è inviato');
select pg_temp.scritto('Secondo', '2030-03-02', '12:00') \g /dev/null
select pg_temp.alle('2030-03-02', '12:00') \g /dev/null
select is(pg_temp.ricevuto('Secondo'), 'ada,bruno,gino', 'il giorno dei 14 anni si può');

-- terzo_in_trenta_giorni_saltato, trenta_giorni_esatti_si_puo
select pg_temp.scritto('Terzo', '2030-03-31', '11:59') as terzo \gset
select pg_temp.alle('2030-03-31', '11:59') \g /dev/null
select is(pg_temp.ricevuto('Terzo'), 'gino', 'terzo_in_trenta_giorni_saltato, anche con il cambio dell''ora in mezzo');
select results_eq(format('select inviati, saltati from public.avvisi where id = %L', :'terzo'), 'values (1, 2)', 'gli altri si contano tra i saltati');
select pg_temp.scritto('Quarto', '2030-03-31', '12:00') \g /dev/null
select pg_temp.alle('2030-03-31', '12:00') \g /dev/null
select is(pg_temp.ricevuto('Quarto'), 'ada,bruno', 'trenta_giorni_esatti_si_puo');
update public.impostazioni_salone set avvisi_per_cliente = 1;
select is((select count(*)::int from private.clienti_ammessi(false, timestamptz '2030-04-10 12:00 Europe/Rome') where al_limite), 3, 'con il limite a uno sono tutti pieni');
update public.impostazioni_salone set avvisi_per_cliente = 2;

-- ---------------------------------------------------------------------------------------------
-- Scelti in base agli appuntamenti

select pg_temp.pulito() \g /dev/null
select pg_temp.cliente(c) from unnest(array['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7']) c \g /dev/null
-- Oggi è il 15 maggio 2030; sei settimane fa è il 3 aprile.
-- esattamente sei settimane
select pg_temp.visita('ada', '2030-04-03') \g /dev/null
-- senza il secondo consenso
select pg_temp.visita('bruno', '2030-01-10') \g /dev/null
-- un giorno in meno
select pg_temp.visita('h1', '2030-04-04') \g /dev/null
-- più di 12 mesi
select pg_temp.visita('h2', '2029-05-10') \g /dev/null
-- con un appuntamento futuro
select pg_temp.visita('h3', '2030-01-10') \g /dev/null
select pg_temp.visita('h3', '2030-06-01', 'prenotato') \g /dev/null
-- ieri è venuto, ma non è ancora confermato
select pg_temp.visita('h4', '2030-01-10') \g /dev/null
select pg_temp.visita('h4', '2030-05-14', 'prenotato') \g /dev/null
-- mai venuto davvero
select pg_temp.visita('h5', '2030-01-10', 'annullato') \g /dev/null
select pg_temp.visita('h6', '2030-01-10', 'svolto', 'Andrea') \g /dev/null
-- la disdetta non è una visita
select pg_temp.visita('h6', '2030-05-01', 'annullato') \g /dev/null
-- mai confermato: serve almeno uno svolto
select pg_temp.visita('h7', '2030-01-10', 'prenotato') \g /dev/null
select pg_temp.scritto('Assenti', '2030-05-15', '10:00', 'assenti', 6) \g /dev/null
select pg_temp.alle('2030-05-15', '10:00') \g /dev/null
select is(pg_temp.ricevuto('Assenti'), 'ada,h6',
  'solo_il_primo_consenso_niente_assenza, ultima_visita_oltre_12_mesi_niente, appuntamento_futuro_escluso, visita_non_confermata_conta');
select pg_temp.scritto('Da Marco', '2030-05-15', '10:10', 'barbiere', null, :'marco') \g /dev/null
select pg_temp.alle('2030-05-15', '10:10') \g /dev/null
select is(pg_temp.ricevuto('Da Marco'), 'ada,h1,h3,h4', 'chi è venuto da Marco negli ultimi 12 mesi, con un appuntamento svolto');

-- Avviso pronto "non ti vediamo", cinque settimane: finestra_di_sette_giorni
select pg_temp.pulito() \g /dev/null
select pg_temp.accendi('assenza', '2030-01-01') \g /dev/null
select pg_temp.visita('ada', '2030-05-01') \g /dev/null
select pg_temp.visita('h1', '2030-04-25') \g /dev/null
select pg_temp.visita('h2', '2030-04-24') \g /dev/null
select pg_temp.visita('h3', '2030-05-02') \g /dev/null
select pg_temp.visita('bruno', '2030-05-01') \g /dev/null
select is(pg_temp.alle('2030-06-05', '10:59'), 0, 'prima della sua ora niente');
select is(pg_temp.alle('2030-06-05', '11:00'), 2, 'finestra_di_sette_giorni: da 35 a 41 giorni fa');
select results_eq('select p.chi, r.occorrenza from public.avvisi_ricevuti r join persone p on p.id = r.cliente_id order by 1', $$values ('ada', date '2030-05-01'), ('h1', date '2030-04-25')$$,
  'l''occorrenza è il giorno dell''ultima visita');
select is(pg_temp.alle('2030-06-06', '11:00'), 1, 'il giorno dopo tocca a chi compie le settimane; una visita, un avviso');

-- ---------------------------------------------------------------------------------------------
-- Compleanni

select pg_temp.pulito() \g /dev/null
select pg_temp.accendi('compleanno', '2028-01-01') \g /dev/null
select pg_temp.cliente('nata29', nascita => date '1992-02-29') \g /dev/null
select pg_temp.cliente('nato28', nascita => date '1990-02-28') as nato28 \gset
select is(pg_temp.alle('2029-02-27', '09:00'), 0, 'il giorno prima niente');
select is(pg_temp.alle('2029-02-28', '09:00'), 2, 'compleanno_del_29_febbraio: negli anni normali il 28');
select is(pg_temp.alle('2029-03-01', '09:00'), 0, 'e non anche il 1° marzo');
select results_eq($$select titolo, sconto_percento::int, sconto_fino_al, scade_il from public.avvisi_ricevuti r join persone p on p.id = r.cliente_id where p.chi = 'nato28'$$,
  $$values ('Tanti auguri, Nato28!', 15, date '2029-03-30', timestamptz '2029-02-28 21:00 Europe/Rome')$$, 'lo sconto vale trenta giorni, l''avviso fino a sera');
update public.profili set data_nascita = '1990-08-10' where id = :'nato28';
select is(pg_temp.alle('2029-08-10', '09:00'), 0, 'cambia_data_di_nascita_un_augurio_solo');
update public.profili set data_nascita = '1990-02-28' where id = :'nato28';
delete from public.avvisi_ricevuti; -- come dopo i 90 giorni
select is(pg_temp.alle('2030-02-28', '09:00'), 2, 'l''anno dopo di nuovo');
select is(pg_temp.alle('2032-02-28', '09:00'), 1, 'in un anno bisestile il 28 è solo di chi è nato il 28');
select is(pg_temp.alle('2032-02-29', '09:00'), 1, 'e il 29 di chi è nato il 29');

-- acceso_dopo_l_ora_parte_domani
select pg_temp.pulito() \g /dev/null
select pg_temp.accendi('compleanno', timestamptz '2030-02-28 09:01 Europe/Rome') \g /dev/null
select is(pg_temp.alle('2030-02-28', '18:00'), 0, 'acceso_dopo_l_ora_parte_domani');
select pg_temp.accendi('compleanno', timestamptz '2030-02-28 09:00 Europe/Rome') \g /dev/null
select is(pg_temp.alle('2030-02-28', '18:00'), 2, 'acceso in tempo parte, anche se il giro arriva tardi');

-- ---------------------------------------------------------------------------------------------
-- Feste e onomastici

select pg_temp.pulito() \g /dev/null
select pg_temp.accendi(t, '2028-01-01') from unnest(array['natale', 'pasqua', 'onomastico']) t \g /dev/null
delete from auth.users where id not in (select id from persone where chi in ('ada', 'ezio', 'fede'));
delete from persone where chi not in ('ada', 'ezio', 'fede');
select is(pg_temp.alle('2030-12-24', '12:00') + pg_temp.alle('2030-12-26', '12:00'), 0, 'né la vigilia né Santo Stefano');
select is(pg_temp.alle('2030-12-25', '09:00'), 1, 'Natale');
select is(pg_temp.alle('2031-04-12', '12:00') + pg_temp.alle('2031-04-14', '12:00'), 0, 'né il sabato santo né Pasquetta');
select is(pg_temp.alle('2031-04-13', '12:00'), 1, 'Pasqua 2031');
delete from private.onomastici;
insert into private.onomastici (nome, mese, giorno) values ('maria', 9, 12), ('maria teresa', 10, 15), ('nicolo', 12, 6), ('luca', 10, 18);
select pg_temp.cliente('m1', 'Maria') \g /dev/null
select pg_temp.cliente('m2', 'Maria Teresa') \g /dev/null
select pg_temp.cliente('m3', 'MARIA Pia') \g /dev/null
select pg_temp.cliente('m4', 'Nicolò') \g /dev/null
select pg_temp.cliente('m5', 'Mariano') \g /dev/null
select pg_temp.cliente('m6', '') \g /dev/null
select pg_temp.cliente('m7', 'Anna Maria') \g /dev/null
select pg_temp.alle('2031-09-12', '09:00') \g /dev/null
select is((select string_agg(p.chi, ',' order by p.chi) from public.avvisi_ricevuti r join persone p on p.id = r.cliente_id where r.occorrenza = '2031-09-12'), 'm1,m3',
  'maria_teresa_prima_di_maria: il nome intero, poi la prima parola, senza accenti né maiuscole');
select is(pg_temp.alle('2031-10-15', '09:00') || ',' || pg_temp.alle('2031-12-06', '09:00') || ',' || pg_temp.alle('2031-10-18', '09:00'), '1,1,0', 'Maria Teresa, Nicolò, e un giorno senza nessuno');
select is(pg_temp.errore($$insert into private.onomastici values ('Nicolò', 1, 1)$$), '23514', 'nell''elenco i nomi sono già senza accenti');
select ok(pg_temp.errore($$insert into private.onomastici values ('nessuno', 2, 30)$$) <> 'nessuno', 'e le date esistono');

-- ---------------------------------------------------------------------------------------------
-- Quando parte

select pg_temp.pulito() \g /dev/null
select pg_temp.scritto('Orari', '2030-03-04', '20:30') \g /dev/null
select is(pg_temp.alle('2030-03-04', '20:29'), 0, 'un minuto prima niente');
select is(pg_temp.alle('2030-03-04', '21:00'), 0, 'dalle 21 niente');
select is(pg_temp.alle('2030-03-05', '08:59'), 0, 'fino alle 9 niente');
select ok(pg_temp.alle('2030-03-05', '09:00') > 0, 'alle 9 riparte');
select pg_temp.scritto('Tardi', '2030-03-06', '12:00') as tardi \gset
select is(pg_temp.alle('2030-03-07', '12:00:01'), 0, 'oltre_24_ore_non_inviato');
select is((select stato::text from public.avvisi where id = :'tardi'), 'non_inviato', 'e il proprietario lo legge');
select pg_temp.scritto('Al limite', '2030-03-07', '12:00') \g /dev/null
select ok(pg_temp.alle('2030-03-08', '12:00') > 0, 'ventiquattro ore esatte parte');

-- I pronti passano davanti a quelli scritti a mano, anche con un posto solo.
select pg_temp.pulito() \g /dev/null
update public.impostazioni_salone set avvisi_per_cliente = 1;
select pg_temp.accendi('natale', '2028-01-01') \g /dev/null
select pg_temp.scritto('A mano', '2030-12-25', '09:00') as amano \gset
select pg_temp.alle('2030-12-25', '09:00', 1000) \g /dev/null
select results_eq(format('select inviati, saltati from public.avvisi where id = %L', :'amano'), 'values (0, 8)', 'gli auguri prima, l''avviso scritto a mano salta chi è pieno');
update public.impostazioni_salone set avvisi_per_cliente = 2;

-- ---------------------------------------------------------------------------------------------
-- 500_saltati_non_fermano_l_invio: a lotti di 3, con i primi tutti pieni

select pg_temp.pulito() \g /dev/null
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il, creato_il)
select x.id, 'natale', date '2030-01-01' + g, 'Prima', 'Un testo qualunque.', now(), timestamptz '2030-03-01 12:00 Europe/Rome'
from (select c.cliente_id as id from private.clienti_ammessi(false, now()) c order by 1 limit 6) x, generate_series(1, 2) g;
select pg_temp.scritto('A lotti', '2030-03-04', '12:00') as lotti \gset
select is((select string_agg(pg_temp.alle('2030-03-04', '12:00', 3)::text, ',') from generate_series(1, 4)), '3,3,2,0', '500_saltati_non_fermano_l_invio: i saltati contano come lavorati');
select results_eq(format('select inviati, saltati from public.avvisi where id = %L', :'lotti'), 'values (2, 6)', 'e ognuno è guardato una volta sola');
select is(private.accoda_avvisi_alle(q, timestamptz '2030-03-04 12:00 Europe/Rome'), 0, 'lotto assurdo') from unnest(array[0, -5, null]) q;

-- Un invio rimasto a metà per più di tre giorni si chiude con chi l'ha già.
select pg_temp.scritto('A metà', '2030-05-06', '12:00') as meta \gset
select pg_temp.alle('2030-05-06', '12:00', 3) \g /dev/null
select is(pg_temp.alle('2030-05-09', '12:00') + pg_temp.alle('2030-05-09', '12:05'), 0, 'dopo tre giorni non parte più per nessuno');
select results_eq(format('select stato::text, inviati from public.avvisi where id = %L', :'meta'), $$values ('inviato', 3)$$, 'e si chiude con chi l''ha ricevuto');

-- ---------------------------------------------------------------------------------------------
-- anteprima_uguale_al_motore

select pg_temp.pulito() \g /dev/null
select pg_temp.visita(c, current_date - 60) from unnest(array['ada', 'm1', 'm2', 'm3']) c \g /dev/null
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il)
select pg_temp.di('m1'), 'natale', current_date - g, 'Prima', 'Un testo qualunque.', now() from generate_series(1, 2) g;
insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values (pg_temp.di('m2'), 'ExponentPushToken[prova-avvisi]', 'android');
select pg_temp.cliente('senza', promozioni => false) \g /dev/null
select pg_temp.cliente('solouno', abitudini => false) \g /dev/null
update public.impostazioni_salone set email_promozionali_al_giorno = 10;
select tests.come(:'ezio');
select public.anteprima_avviso('tutti', null, null, true) as tutti, public.anteprima_avviso('assenti', 6, null, true) as assenti, public.anteprima_avviso('barbiere', null, :'marco', false) as barbiere \gset
select is(:'assenti'::jsonb, '{"destinatari": 3, "con_notifica": 1, "solo_email": 2, "email_in_tempo": 2, "gia_al_limite": 1, "senza_consenso": 2}'::jsonb, 'anteprima di chi manca');
select is(:'barbiere'::jsonb, '{"destinatari": 3, "con_notifica": 1, "solo_email": 0, "email_in_tempo": 0, "gia_al_limite": 1, "senza_consenso": 2}'::jsonb, 'con l''email spenta non ne promette');
select is((:'tutti'::jsonb) ->> 'senza_consenso', '1', 'per "tutti" basta il primo consenso');
select is(pg_temp.errore(c), atteso, 'anteprima: ' || c) from (values
  ('select public.anteprima_avviso(null, null, null, true)', 'parametri_non_validi'), ($$select public.anteprima_avviso('barbiere', null, null, true)$$, 'parametri_non_validi'),
  ($$select public.anteprima_avviso('assenti', 2, null, true)$$, 'settimane_non_valide'), ($$select public.anteprima_avviso('tutti', null, null, null)$$, 'parametri_non_validi')) x (c, atteso);
select tests.come(:'fede');
select is(pg_temp.errore($$select public.anteprima_avviso('tutti', null, null, true)$$), '42501', 'il barbiere non la vede');
select tests.come_amministratore();
select pg_temp.scritto('Tutti', current_date, '12:00') as a1, pg_temp.scritto('Manca', current_date, '12:00', 'assenti', 6) as a2 \gset
create function pg_temp.numeri(quale uuid) returns jsonb language sql as $$ select jsonb_build_object('destinatari', inviati, 'gia_al_limite', saltati) from public.avvisi where id = quale $$;
select pg_temp.alle(current_date, '12:00') \g /dev/null
select is(pg_temp.numeri(:'a1'), jsonb_build_object('destinatari', (:'tutti'::jsonb) -> 'destinatari', 'gia_al_limite', (:'tutti'::jsonb) -> 'gia_al_limite'), 'anteprima_uguale_al_motore: tutti');
select is(pg_temp.numeri(:'a2'), jsonb_build_object('destinatari', (:'assenti'::jsonb) -> 'destinatari', 'gia_al_limite', (:'assenti'::jsonb) -> 'gia_al_limite'), 'anteprima_uguale_al_motore: chi manca');

-- Nessuno dall'API.
select tests.come(:'ezio');
select is(pg_temp.errore(c), '42501', 'dall''API no: ' || c) from unnest(array['select private.accoda_avvisi()', 'select * from private.clienti_ammessi(false, now())', 'select 1 from private.onomastici']) c;

select * from finish();
rollback;
