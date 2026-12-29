-- Correzioni dalla revisione critica del database della tappa 5 (migrazione 0092): prima chi scade prima,
-- email contate anche se la riga sparisce, avviso fermato e mai arrivato, anteprima delle email, avvisi
-- scelti dagli appuntamenti solo dai 18 anni. L'account eliminato tra due lotti di auguri è una corsa tra
-- sessioni: sta in scripts/stress-avvisi-clienti.js.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.coda_notifiche;
delete from private.avvisi_inattivita;
delete from public.avvisi;
delete from public.ruoli_utente;
delete from auth.users;
delete from private.email_di_righe_tolte;
update public.impostazioni_salone set email_al_giorno = 60, email_promozionali_al_giorno = 10;
-- Gli appuntamenti del passato si scrivono senza le regole.
alter table public.appuntamenti disable trigger user;

select no_plan();
-- La difesa del motore e dell'invio da sola, senza il trigger della 0104 che spegne già il consenso.
alter table public.profili disable trigger avvisi_dai_18_anni;

create function pg_temp.sono_le(ore integer) returns void language plpgsql as $$
declare
  scarto integer := ore - extract(hour from now() at time zone 'UTC')::integer;
begin
  if scarto < -12 then scarto := scarto + 24; elsif scarto > 14 then scarto := scarto - 24; end if;
  update public.impostazioni_salone set fuso_orario = 'Etc/GMT' || case when scarto > 0 then '-' else '+' end || abs(scarto);
end;
$$;
create temp table persone (chi text primary key, id uuid);
grant select on persone to authenticated;
create function pg_temp.cliente(chi text, telefono boolean) returns uuid language plpgsql as $$
declare
  nuovo uuid := tests.crea_utente(chi || '@example.com', jsonb_build_object('nome', initcap(chi), 'consenso_promozioni', true));
begin
  update auth.users set email_confirmed_at = now() where auth.users.id = nuovo;
  -- La conferma spegne il consenso della registrazione (0090): come fa l'app, si riaccende dopo.
  perform tests.come(nuovo);
  perform public.cambia_consenso('promozioni', true);
  perform public.cambia_consenso('abitudini', true, 3::smallint);
  perform tests.come_amministratore();
  if telefono then
    insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values (nuovo, 'ExponentPushToken[' || chi || '-0086-aaaaaaaa]', 'ios');
  end if;
  insert into persone values (chi, nuovo);
  return nuovo;
end;
$$;
create function pg_temp.di(cercato text) returns uuid language sql stable as $$ select id from persone where chi = cercato $$;
create function pg_temp.oggi() returns date language sql stable as $$
  select (now() at time zone fuso_orario)::date from public.impostazioni_salone
$$;
create function pg_temp.nato(chi text, il date) returns void language sql as $$
  update public.profili set data_nascita = il where id = pg_temp.di(chi)
$$;
create function pg_temp.pulito() returns void language sql as $$
  delete from private.coda_notifiche; delete from public.avvisi; delete from public.avvisi_ricevuti;
  delete from private.auguri_compleanno; delete from private.email_di_righe_tolte;
  update public.avvisi_automatici set attivo = false, attivo_da = null, email = false;
$$;
create function pg_temp.scritto(titolo text, a_chi text default 'tutti', email boolean default true) returns uuid language sql as $$
  insert into public.avvisi (titolo, testo, azione, email, a_chi, settimane, barbiere_id, invia_il, richiesta)
  values (titolo, 'Ciao [nome], ti aspettiamo.', 'prenota', email, a_chi, case when a_chi = 'assenti' then 5 end,
          case when a_chi = 'barbiere' then (select id from public.barbieri) end, now(), gen_random_uuid()) returning id
$$;
create function pg_temp.motore(quanti integer default 500) returns integer language sql as $$ select private.accoda_avvisi_alle(quanti, now()) $$;
create function pg_temp.ricevuto(titolo text) returns text language sql as $$
  select coalesce(string_agg(p.chi, ',' order by p.chi), '') from public.avvisi_ricevuti r join persone p on p.id = r.cliente_id where r.titolo = ricevuto.titolo
$$;
create function pg_temp.conti() returns text language sql as $$
  select private.email_inviate_il(pg_temp.oggi()) || ' ' || private.email_di_servizio_il(pg_temp.oggi())
$$;

select pg_temp.sono_le(12);
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
select pg_temp.cliente('ada', false) as ada \gset
select pg_temp.cliente('bruno', false) as bruno \gset
select pg_temp.cliente('carla', false) as carla \gset

-- ---------------------------------------------------------------------------------------------
-- Prima chi scade prima

select pg_temp.scritto('A mano') \g /dev/null
select pg_temp.motore() \g /dev/null
update private.coda_notifiche set invia_dopo = now() - interval '1 hour';
update public.avvisi_automatici set attivo = true, attivo_da = now() where tipo = 'compleanno';
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il)
  values (:'carla', 'compleanno', pg_temp.oggi(), 'Auguri', 'Un testo qualunque.', now() + interval '3 hours');
select private.accoda_consegna((select array_agg(id) from public.avvisi_ricevuti where titolo = 'Auguri'), true, now());
create temp table lotto as select 0::bigint as n, l.* from private.prendi_lotto(1) l where false;
insert into lotto select row_number() over (), l.* from private.prendi_lotto(1) l;
select is((select string_agg(titolo, ',') from lotto), 'Auguri',
  'gli auguri, che valgono fino a stasera, passano davanti a un avviso arrivato un''ora prima che vale tre giorni');
update private.coda_notifiche set stato = 'in_attesa', presa = null, preso_il = null;
delete from lotto;
insert into lotto select row_number() over (), l.* from private.prendi_lotto(100) l;
select is((select string_agg(titolo, ',' order by n) from lotto), 'Auguri,A mano,A mano,A mano', 'e nel lotto vengono per primi: le email del giorno le prendono loro');
update private.coda_notifiche c set stato = 'in_attesa', presa = null, preso_il = null, invia_dopo = case when r.titolo = 'Auguri' then now() + interval '1 hour' else now() end
  from public.avvisi_ricevuti r where r.id = c.avviso_ricevuto_id;
select is((select count(*)::int from private.prendi_lotto(100) where titolo = 'Auguri'), 0, 'chi è rimandato aspetta la sua ora, anche se scade prima');

-- ---------------------------------------------------------------------------------------------
-- Le email rimaste da ieri aspettano gli avvisi pronti di oggi

create function pg_temp.dalle(giorno date) returns text language sql as $$
  select to_char(private.email_a_mano_dalle(giorno) at time zone fuso_orario, 'YYYY-MM-DD HH24:MI') from public.impostazioni_salone
$$;
create function pg_temp.acceso(quale text, alle time, email boolean default true) returns void language sql as $$
  update public.avvisi_automatici a set attivo = true, attivo_da = '2020-01-01', ora = alle, email = acceso.email where a.tipo = quale
$$;
-- L'esito di prenota_email per l'avviso con quel titolo: esito, ora, quanti giorni da oggi.
create function pg_temp.prenota(quale text) returns text language plpgsql as $$
declare
  mia uuid := gen_random_uuid();
  esito text;
begin
  update private.coda_notifiche c set stato = 'in_invio', preso_il = now(), presa = mia, email_inviata_il = null
  where c.id = (select min(x.id) from private.coda_notifiche x join public.avvisi_ricevuti r on r.id = x.avviso_ricevuto_id where r.titolo = quale);
  select concat_ws(' ', p.esito, to_char(p.riprova_il at time zone i.fuso_orario, 'HH24:MI'), (p.riprova_il at time zone i.fuso_orario)::date - pg_temp.oggi())
    into esito from private.coda_notifiche c, private.prenota_email(c.id, mia) p, public.impostazioni_salone i where c.presa = mia;
  update private.coda_notifiche c set stato = 'in_attesa', preso_il = null, presa = null, email_inviata_il = null where c.presa = mia;
  return esito;
end;
$$;
select pg_temp.pulito();
select is(pg_temp.dalle('2027-06-15'), '2027-06-15 09:00', 'nessun pronto acceso: dalle 9');
select pg_temp.acceso('assenza', '11:00', false);
select is(pg_temp.dalle('2027-06-15'), '2027-06-15 09:00', 'un pronto senza email non fa aspettare');
select pg_temp.acceso('assenza', '11:00');
select pg_temp.acceso('compleanno', '09:00');
select is(pg_temp.dalle('2027-06-15'), '2027-06-15 11:10', 'dieci minuti dopo l''ultimo pronto acceso: il motore passa ogni cinque');
select pg_temp.acceso('natale', '20:30');
select pg_temp.acceso('pasqua', '18:00');
select is(pg_temp.dalle('2027-06-15'), '2027-06-15 11:10', 'le feste contano solo nel loro giorno');
select is(pg_temp.dalle('2027-12-25') || ' ' || pg_temp.dalle('2027-03-28'), '2027-12-25 20:40 2027-03-28 18:10', 'a Natale e a Pasqua');
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';
select is(private.email_a_mano_dalle('2027-03-28'), timestamptz '2027-03-28 18:10+02', 'ora del salone, anche il giorno in cui cambia');

select pg_temp.sono_le(10);
select pg_temp.pulito();
select pg_temp.acceso('assenza', '11:00');
select pg_temp.scritto('Rimasto') \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.prenota('Rimasto'), 'invia', 'scritto oggi: parte quando ha deciso il proprietario');
update public.avvisi_ricevuti set creato_il = now() - interval '1 day';
select is(pg_temp.prenota('Rimasto'), 'domani 11:10 0', 'rimasto da ieri: aspetta che passino i pronti di oggi');
update public.avvisi_ricevuti set scade_il = now() + interval '5 minutes';
select is(pg_temp.prenota('Rimasto'), 'rinuncia', 'se intanto scade, si rinuncia');
update public.avvisi_ricevuti set scade_il = now() + interval '2 days';
select pg_temp.sono_le(12);
select is(pg_temp.prenota('Rimasto'), 'invia', 'passati i pronti, parte');
insert into private.email_di_righe_tolte (giorno, avviso) select pg_temp.oggi(), true from generate_series(1, 10);
select is(pg_temp.prenota('Rimasto'), 'domani 11:10 1', 'tetto pieno: domani, ma dopo i pronti');
update public.avvisi_ricevuti set scade_il = now() + interval '22 hours';
select is(pg_temp.prenota('Rimasto'), 'rinuncia', 'se domani a quell''ora sarà scaduto, si rinuncia');
select tests.come(:'bruno');
select throws_ok('select private.email_a_mano_dalle(current_date)', '42501', null, 'dall''app non si chiama');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Le email spedite restano nel conto

select pg_temp.pulito();
select pg_temp.cliente('dora', false) as dora \gset
select pg_temp.scritto('Conto') as conto \gset
select pg_temp.motore() \g /dev/null
insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, email_inviata_il, stato, chiuso_il)
  values (:'dora', 'fine_giornata', 'push_e_email', pg_temp.oggi(), now(), 'inviata', now());
update private.coda_notifiche set email_inviata_il = now() where destinatario_id in (:'dora', :'carla');
select is(pg_temp.conti(), '3 1', 'due email a chi si elimina, una di avviso e una di servizio');
delete from auth.users where id = :'dora';
select is(pg_temp.conti(), '3 1', 'account eliminato: il conto del giorno non scende');
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'dora'), 0, 'e le sue righe non ci sono più');
select columns_are('private', 'email_di_righe_tolte', array['id', 'giorno', 'avviso'], 'non resta di chi erano');
delete from public.avvisi where id = :'conto';
select is(pg_temp.conti(), '3 1', 'anche un avviso cancellato lascia il suo conto');
insert into private.avvisi_inattivita (utente_id, attivita_il, cancellazione_dal, email_inviata_il) values (:'bruno', now(), now() + interval '60 days', now());
select is(pg_temp.conti(), '4 2', 'l''avviso di inattività è di servizio');
delete from private.avvisi_inattivita;
select is(pg_temp.conti(), '4 2', 'e lo resta se la persona torna');
insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, email_inviata_il, stato, chiuso_il) values
  (:'bruno', 'fine_giornata', 'push_e_email', '2020-01-01', now() - interval '30 days', 'inviata', now()),
  (:'bruno', 'fine_giornata', 'push_e_email', '2020-01-02', null, 'inviata', now());
delete from private.coda_notifiche where destinatario_id = :'bruno';
select is((select count(*)::int from private.email_di_righe_tolte), 4, 'le righe vecchie, o mai spedite, non contano');
update private.email_di_righe_tolte set giorno = current_date - 8 where id in (select id from private.email_di_righe_tolte order by id limit 3);
select private.pulisci_avvisi_ricevuti() \g /dev/null
select is((select count(*)::int from private.email_di_righe_tolte), 1, 'dopo una settimana la pulizia di ogni notte le toglie');
select tests.come(:'bruno');
select throws_ok('select * from private.email_di_righe_tolte', '42501', null, 'dall''app non si leggono');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Fermato mentre partiva, e mai arrivato

select pg_temp.pulito();
select pg_temp.scritto('Fermato') as fermato \gset
select pg_temp.motore() \g /dev/null
update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid();
select tests.come(:'luigi');
select is((select public.annulla_avviso(:'fermato', (select (a ->> 'versione')::timestamptz from jsonb_array_elements(public.salone_avvisi() -> 'programmati') a)) ->> 'inviati'),
  '3', 'tre in mano al postino mentre il proprietario lo ferma');
select tests.come_amministratore();
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Fermato'), 'ada,bruno,carla', 'finché il postino li ha in mano restano');
-- ada non arriva, bruno non arriva ma l'ha letto dalla campanella, carla arriva.
update private.coda_notifiche set stato = 'fallita', chiuso_il = now(), preso_il = null, presa = null where destinatario_id in (:'ada', :'bruno');
update public.avvisi_ricevuti set letto_il = now() where cliente_id = :'bruno';
update private.coda_notifiche set stato = 'inviata', email_fatta = true, chiuso_il = now(), preso_il = null, presa = null where destinatario_id = :'carla';
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Fermato'), 'bruno,carla', 'mai arrivato: via dalla campanella e dal conto dei 30 giorni. Letto o arrivato: resta');
select is((select stato || ' ' || inviati from public.avvisi), 'annullato 2', 'e il numero per il proprietario è giusto');
select pg_temp.motore() \g /dev/null
select is((select inviati from public.avvisi), 2, 'ripassare non lo cambia');
-- Rimandato dal postino dopo lo stop: lo scarta la presa dopo, e anche lui non l'ha mai avuto.
select pg_temp.pulito();
select pg_temp.scritto('Rimandato') \g /dev/null
select pg_temp.motore() \g /dev/null
update public.avvisi set stato = 'annullato', concluso_il = now();
select is((select count(*)::int from private.prendi_lotto(100)), 0, 'fermato: la presa dopo non lo dà al postino');
select pg_temp.sono_le(22);
select private.accoda_avvisi_alle(500, now()) \g /dev/null
select is(pg_temp.ricevuto('Rimandato'), '', 'e si toglie dalla campanella, anche di sera');
select pg_temp.sono_le(12);
-- Un avviso non fermato, con la spedizione fallita, nella campanella resta.
select pg_temp.pulito();
select pg_temp.scritto('Non fermato') \g /dev/null
select pg_temp.motore() \g /dev/null
update private.coda_notifiche set stato = 'fallita', chiuso_il = now();
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Non fermato'), 'ada,bruno,carla', 'spedizione fallita di un avviso valido: resta nella campanella');

-- ---------------------------------------------------------------------------------------------
-- Anteprima: le email già in fila

create function pg_temp.in_tempo() returns text language plpgsql as $$
declare
  r jsonb;
begin
  perform tests.come((select id from auth.users where email = 'luigi@example.com'));
  r := public.anteprima_avviso('tutti', null, null, true);
  perform tests.come_amministratore();
  return (r ->> 'solo_email') || ' ' || (r ->> 'email_in_tempo');
end;
$$;
select pg_temp.pulito();
update public.impostazioni_salone set email_promozionali_al_giorno = 1, avvisi_per_cliente = 2;
select is(pg_temp.in_tempo(), '3 3', 'una al giorno per tre giorni: tutte e tre in tempo');
select pg_temp.scritto('In fila') \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.in_tempo(), '3 0', 'con tre già in fila non ce ne sta nessuna, prima ne prometteva tre');
update private.coda_notifiche set stato = 'inviata', email_fatta = true, chiuso_il = now() where destinatario_id = :'ada';
update public.avvisi_ricevuti set scade_il = now() where cliente_id = :'bruno';
select is(pg_temp.in_tempo(), '3 2', 'quelle già spedite o scadute non occupano posti');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values (:'carla', 'ExponentPushToken[carla-0092-aaaaaaaa]', 'ios');
select is(pg_temp.in_tempo(), '2 2', 'e chi ha il telefono non aspetta un''email');
delete from public.dispositivi_notifiche;
update public.impostazioni_salone set email_promozionali_al_giorno = 10;

-- ---------------------------------------------------------------------------------------------
-- Arrivato su un canale, e intanto l'appuntamento è cominciato

select pg_temp.pulito();
insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values (:'ada', 'ExponentPushToken[ada-0092-aaaaaaaaaa]', 'ios');
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
  values (:'ada', :'marco', :'taglio', tstzrange(now() - interval '2 hours', now() - interval '90 minutes'), 1800, 'prenotato'),
         (:'ada', :'marco', :'taglio', tstzrange(now() + interval '2 hours', now() + interval '150 minutes'), 1800, 'prenotato');
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, email_fatta)
  select :'ada', 'modificata_dal_salone', 'push_e_email', a.id, a.periodo, true from public.appuntamenti a;
select is((select string_agg((inizio > now())::text || ' ' || jsonb_array_length(dispositivi), ',') from private.prendi_lotto(100)), 'true 1', 'la notifica rimasta indietro parte solo per l''appuntamento che deve ancora cominciare');
select is((select stato || ' ' || errore from private.coda_notifiche where lower(periodo_previsto) < now()), 'inviata appuntamento passato', 'l''altra si chiude come inviata: l''email era arrivata');
delete from public.appuntamenti;
delete from public.dispositivi_notifiche;

-- ---------------------------------------------------------------------------------------------
-- Avvisi scelti guardando gli appuntamenti: dai 18 anni

select pg_temp.pulito();
-- Tutti e tre sono venuti 36 giorni fa da Marco e poi più.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
  select p.id, :'marco', :'taglio', tstzrange(x.da, x.da + interval '30 minutes'), 1800, 'svolto'
  from persone p, public.impostazioni_salone i,
    lateral (select (pg_temp.oggi() - 36 + case p.chi when 'ada' then time '09:00' when 'bruno' then time '10:00' else time '11:00' end) at time zone i.fuso_orario as da) x
  where p.chi <> 'dora';
-- ada compie 18 anni oggi, bruno domani, carla non ha detto quando è nata ma ha dichiarato di averli (0104).
select pg_temp.nato('ada', (pg_temp.oggi() - interval '18 years')::date);
select pg_temp.nato('bruno', (pg_temp.oggi() - interval '18 years')::date + 1);
create function pg_temp.anteprima(a_chi text) returns text language plpgsql as $$
declare
  r jsonb;
begin
  perform tests.come((select id from auth.users where email = 'luigi@example.com'));
  r := public.anteprima_avviso(a_chi, case when a_chi = 'assenti' then 5 end, case when a_chi = 'barbiere' then (select id from public.barbieri) end, false);
  perform tests.come_amministratore();
  return r ->> 'destinatari';
end;
$$;
select is(pg_temp.anteprima('assenti') || ' ' || pg_temp.anteprima('barbiere') || ' ' || pg_temp.anteprima('tutti'), '2 2 3', 'l''anteprima non conta chi ha meno di 18 anni, tranne che per "tutti"');
select pg_temp.scritto('Assenti', 'assenti') \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Assenti'), 'ada,carla', 'a chi manca: 18 anni compiuti oggi sì, domani no, senza data ma dichiarati sì');
select pg_temp.pulito();
select pg_temp.scritto('Di Marco', 'barbiere') \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Di Marco'), 'ada,carla', 'ai clienti di un barbiere: lo stesso');
select pg_temp.pulito();
select pg_temp.scritto('Tutti') \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Tutti'), 'ada,bruno,carla', 'a tutti: resta dai 14 anni');
select pg_temp.pulito();
update public.avvisi_automatici set attivo = true, attivo_da = '2020-01-01', settimane = 5, titolo = 'Assenza', ora = '09:00' where tipo = 'assenza';
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Assenza'), 'ada,carla', 'non ti vediamo: lo stesso');
select pg_temp.pulito();
update public.avvisi_automatici set attivo = true, attivo_da = '2020-01-01', titolo = 'Compleanno', ora = '09:00' where tipo = 'compleanno';
select pg_temp.nato('bruno', (pg_temp.oggi() - interval '15 years')::date);
select pg_temp.motore() \g /dev/null
select is(pg_temp.ricevuto('Compleanno'), 'ada,bruno', 'gli auguri arrivano anche a chi compie 15 anni');
-- La data corretta mentre l'avviso è in coda.
create function pg_temp.corretta(a_chi text) returns text language plpgsql as $$
declare
  presi integer;
begin
  perform pg_temp.pulito();
  perform pg_temp.nato('bruno', null);
  perform pg_temp.scritto('Coda', a_chi);
  perform pg_temp.motore();
  perform pg_temp.nato('bruno', (pg_temp.oggi() - interval '17 years')::date);
  select count(*) into presi from private.prendi_lotto(100);
  return presi || ' ' || coalesce((select string_agg(errore, ',') from private.coda_notifiche where stato = 'annullata'), '-');
end;
$$;
select is(pg_temp.corretta('assenti'), '2 età', 'minorenne scoperto mentre l''avviso è in coda: non parte');
select is(pg_temp.corretta('tutti'), '3 -', 'un avviso a tutti parte');
-- Lo stesso senza più né data né dichiarazione (0104).
create function pg_temp.senza_data(a_chi text) returns text language plpgsql as $$
declare
  presi integer;
begin
  perform pg_temp.pulito();
  perform pg_temp.nato('bruno', '1990-01-01');
  perform tests.come(pg_temp.di('bruno'));
  perform public.cambia_consenso('abitudini', false);
  perform public.cambia_consenso('abitudini', true, 2::smallint);
  perform tests.come_amministratore();
  perform pg_temp.scritto('Coda', a_chi);
  perform pg_temp.motore();
  perform pg_temp.nato('bruno', null);
  select count(*) into presi from private.prendi_lotto(100);
  return presi || ' ' || coalesce((select string_agg(errore, ',') from private.coda_notifiche where stato = 'annullata'), '-');
end;
$$;
select is(pg_temp.senza_data('assenti'), '2 età', 'data tolta mentre l''avviso è in coda, senza dichiarazione: non parte');
select is(pg_temp.senza_data('tutti'), '3 -', 'a tutti parte lo stesso');
-- Nato il 29 febbraio: 18 anni il primo marzo negli anni che il 29 non ce l'hanno.
select pg_temp.nato('bruno', '2008-02-29');
select results_eq(format($$select x.quando, exists (select 1 from private.clienti_ammessi(true, (x.quando + time '12:00') at time zone fuso_orario) c where c.cliente_id = %L)
    from public.impostazioni_salone, (values (date '2026-02-28'), (date '2026-03-01')) x (quando) order by 1$$, :'bruno'),
  $$values (date '2026-02-28', false), (date '2026-03-01', true)$$, 'nato il 29 febbraio');
-- I 18 anni cambiano a mezzanotte del salone, non di Greenwich.
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';
select pg_temp.nato('bruno', '2010-07-10');
select results_eq(format($$select exists (select 1 from private.clienti_ammessi(true, x.quando) c where c.cliente_id = %L)
    from (values (timestamptz '2028-07-09 23:59 Europe/Rome'), (timestamptz '2028-07-10 00:00 Europe/Rome')) x (quando) order by x.quando$$, :'bruno'),
  $$values (false), (true)$$, 'alla mezzanotte del salone');

select * from finish();
rollback;
