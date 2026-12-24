-- Notifiche della fedeltà (migrazione 0065): la carta piena al cliente e la giornata da confermare
-- al proprietario. Chi le riceve, quando partono, quando si scartano, i casi rari (silenzio,
-- cambio dell'ora, mezzanotte, tetto delle email, account e ruoli cambiati intanto). Le corse tra
-- sessioni sono in npm run db:stress (scripts/stress-notifiche.js).
--
-- "adesso" è un argomento di accoda_promemoria_conferma_alle: i giorni della prova sono fissi. La
-- presa del postino usa l'orologio vero: lì è il fuso del salone a spostarsi (pg_temp.sono_le).
begin;
set local timezone = 'UTC';
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.coda_notifiche;
delete from public.ruoli_utente;
update public.impostazioni_salone set carta_timbri = 4, giorni_conferma = 7, fuso_orario = 'Europe/Rome',
  ora_promemoria_conferma = '19:30', email_al_giorno = 100;

select plan(62);

create function pg_temp.errore(comando text)
returns text
language plpgsql
as $$
declare
  vincolo text;
begin
  execute comando;
  return null;
exception when others then
  get stacked diagnostics vincolo = constraint_name;
  return coalesce(nullif(vincolo, ''), sqlstate);
end;
$$;
create function pg_temp.app(persona uuid, inizio timestamptz, minuti integer default 30, barbiere uuid default null) returns uuid
language sql as $$
  insert into public.appuntamenti (barbiere_id, cliente_id, servizio_id, periodo)
  select coalesce(barbiere, (select id from public.barbieri order by ordine limit 1)), persona, s.id,
         tstzrange(inizio, inizio + make_interval(mins => minuti), '[)')
  from public.servizi s limit 1
  returning id
$$;
-- L'istante "ore di Roma" di un giorno.
create function pg_temp.roma(quando timestamp) returns timestamptz language sql as $$
  select quando at time zone 'Europe/Rome'
$$;
create function pg_temp.accoda(quando timestamp) returns integer language sql as $$
  select private.accoda_promemoria_conferma_alle(pg_temp.roma(quando))
$$;
create function pg_temp.dai(persona uuid, quanti integer) returns void language plpgsql as $$
begin
  perform tests.come((select utente_id from public.ruoli_utente where ruolo = 'proprietario' limit 1));
  perform public.salone_muovi_timbri(persona, quanti, gen_random_uuid());
  perform tests.come_amministratore();
end;
$$;
-- Cambia il fuso del salone perché adesso lì siano le "ore" indicate (9–23), e qualche minuto.
create function pg_temp.sono_le(ore integer) returns void language plpgsql as $$
declare
  scarto integer := ore - extract(hour from now())::integer;
begin
  if scarto < -12 then scarto := scarto + 24; elsif scarto > 14 then scarto := scarto - 24; end if;
  update public.impostazioni_salone set fuso_orario = 'Etc/GMT' || case when scarto > 0 then '-' else '+' end || abs(scarto);
end;
$$;
-- Prende tutto quello che è pronto: "tipo stato errore" di ogni riga chiusa o presa.
create function pg_temp.premio_scade() returns void language sql as $$
  update private.coda_notifiche set invia_dopo = now(), previsto_il = now() where premio_id is not null and stato = 'in_attesa'
$$;
create function pg_temp.esito(persona uuid) returns text language sql as $$
  select concat_ws(' ', stato, errore) from private.coda_notifiche where destinatario_id = persona and appuntamento_id is null
  order by id desc limit 1
$$;

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno"}') as bruno \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla"}') as carla \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('paola@example.com', '{"nome": "Paola"}') as paola \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco \gset
select tests.crea_senza_app('Franco Pace') as franco \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco_b \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800);
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values
  (:'anna', 'ExponentPushToken[anna-0065-aaaaaa]', 'ios'),
  (:'bruno', 'ExponentPushToken[bruno-0065-bbbbb]', 'android');

-- ---------------------------------------------------------------------------------------------
-- Permessi e vincoli

select is(array[has_function_privilege('postino', 'private.accoda_promemoria_conferma()', 'execute'),
    has_function_privilege('postino', 'private.prendi_lotto(integer)', 'execute'),
    has_function_privilege('postino', 'private.accoda_promemoria_conferma_alle(timestamptz)', 'execute')],
  array[true, true, false], 'il postino accoda e prende, ma non sceglie che ora è');
select is_empty($$
  select r.rolname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
    (values ('anon'), ('authenticated')) r (rolname)
  where n.nspname = 'private' and has_function_privilege(r.rolname, p.oid, 'execute')
    and p.proname in ('accoda_promemoria_conferma', 'accoda_promemoria_conferma_alle', 'accoda_premio_pronto',
                      'da_confermare', 'fuori_silenzio', 'prendi_lotto', 'prenota_email')$$,
  'nessuna funzione nuova o rifatta si chiama dall''API');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale) values (%L, 'premio_pronto', 'push')$$, :'anna')),
  'oggetto_del_messaggio', 'una carta piena senza premio non entra');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale) values (%L, 'confermata', 'push_o_email')$$, :'anna')),
  'oggetto_del_messaggio', 'una conferma senza appuntamento nemmeno');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata) values (%L, 'fine_giornata', 'push', '2026-12-01')$$, :'luigi')),
  'solo_push_promemoria_e_staff', 'la giornata va anche per email');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale) values (%L, 'fine_giornata', 'push_e_email')$$, :'luigi')),
  'oggetto_del_messaggio', 'una giornata senza giorno non entra');

select tests.come(:'anna');
update public.profili set avviso_premio = false where id = :'anna';
select is((select avviso_premio from public.profili where id = :'anna'), false, 'il cliente spegne l''avviso della carta');
update public.profili set avviso_premio = true where id = :'anna';
update public.profili set avviso_premio = false where id = :'bruno';
select tests.come_amministratore();
select is((select avviso_premio from public.profili where id = :'bruno'), true, 'ma solo il suo');
select tests.come(:'anna');
select ok((select public.esporta_miei_dati()::text) like '%avviso_premio%avvisi_staff_fine_giornata%'
       or (select public.esporta_miei_dati()::text) like '%avvisi_staff_fine_giornata%avviso_premio%',
  'le due preferenze sono nello scarico dei dati');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Le ore di silenzio: mai tra le 21 e le 9, ora del salone

select is(private.fuori_silenzio(pg_temp.roma(q)), pg_temp.roma(a), n)
from (values
  ('2026-12-01 20:59:59'::timestamp, '2026-12-01 20:59:59'::timestamp, 'un attimo prima delle 21 parte'),
  ('2026-12-01 21:00', '2026-12-02 09:00', 'di_sera_slitta_alle_nove'),
  ('2026-12-31 23:59', '2027-01-01 09:00', 'anche a fine anno'),
  ('2026-12-02 00:00', '2026-12-02 09:00', 'a mezzanotte: le nove dello stesso giorno'),
  ('2026-12-02 08:59:59', '2026-12-02 09:00', 'fino all''ultimo secondo'),
  ('2026-12-02 09:00', '2026-12-02 09:00', 'alle nove in punto parte'),
  ('2027-03-27 22:00', '2027-03-28 09:00', 'nella notte che perde un''ora, le nove vere'),
  ('2026-10-24 22:00', '2026-10-25 09:00', 'e in quella che ne guadagna una')) v (q, a, n);

-- ---------------------------------------------------------------------------------------------
-- La carta piena

select pg_temp.sono_le(12);
select pg_temp.dai(:'anna', 3);
select is((select count(*)::int from private.coda_notifiche), 0, 'tre timbri su quattro: niente');
select pg_temp.dai(:'anna', 1);
select is((select row(tipo::text, canale::text, invia_dopo - now(), premio_id = (select id from public.premi)) from private.coda_notifiche),
  row('premio_pronto'::text, 'push'::text, interval '10 minutes', true), 'la carta si riempie: notifica fra dieci minuti');
select pg_temp.dai(:'franco', 4);
select is((select count(*)::int from private.coda_notifiche), 1, 'chi non ha l''app non riceve niente');
select is((select count(*)::int from private.prendi_lotto(10)), 0, 'prima dei dieci minuti non parte');

select pg_temp.dai(:'anna', -1);
select pg_temp.premio_scade();
select is((select count(*)::int from private.prendi_lotto(10)), 0, 'corretto_entro_dieci_minuti_non_parte');
select is(pg_temp.esito(:'anna'), 'annullata premio non più pronto', 'e la riga dice perché');

select pg_temp.dai(:'anna', 1);
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'anna'), 2, 'un premio nuovo ha il suo messaggio');
select pg_temp.app(:'anna', now() - interval '1 day') as taglio_in_piu \gset
update public.appuntamenti set stato = 'svolto', confermato_il = now() where id = :'taglio_in_piu';
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'anna' and premio_id is not null), 2, 'un taglio a carta piena non ne crea altri');
select pg_temp.premio_scade();
select pg_temp.sono_le(22);
select is((select count(*)::int from private.prendi_lotto(10)), 0, 'postino in ritardo fino a sera: aspetta');
select is((select stato || ' ' || (invia_dopo > now() + interval '10 hours')::text from private.coda_notifiche where destinatario_id = :'anna' order by id desc limit 1),
  'in_attesa true', 'fino alle nove, senza sembrare un postino bloccato');
select pg_temp.sono_le(12);
select pg_temp.premio_scade();
create temp table preso as select * from private.prendi_lotto(10);
select is((select row(tipo::text, premio_timbri::int, appuntamento_id, inizio, servizio, email, jsonb_array_length(dispositivi), giornata, da_confermare) from preso),
  row('premio_pronto'::text, 4, null::uuid, null::timestamptz, null::text, null::text, 1, null::date, null::int),
  'al postino arriva con i timbri e il telefono, mai con l''email');
select is((select private.segna_inviata(id, presa, jsonb_build_array(jsonb_build_object('dispositivo_id', dispositivi -> 0 ->> 'dispositivo_id', 'ticket', 'ticket-0065'))) from preso),
  true, 'si chiude come le altre');
select is((select count(*)::int from private.ricevute_push where ticket = 'ticket-0065'), 1, 'con la sua ricevuta');
select lives_ok($$select private.chiudi_ricevuta('ticket-0065', true)$$, 'ricevuta_non_valida_senza_appuntamento: il telefono si toglie');
select is((select count(*)::int from public.dispositivi_notifiche where utente_id = :'anna'), 0, 'davvero');

-- Chi non ha telefoni, chi ha spento l'avviso.
select pg_temp.dai(:'carla', 4);
select pg_temp.dai(:'bruno', 4);
update public.profili set avviso_premio = false where id = :'bruno';
select pg_temp.premio_scade();
select is((select count(*)::int from private.prendi_lotto(10)), 0, 'senza telefono o con l''avviso spento non parte');
select is(pg_temp.esito(:'carla'), 'annullata nessun modo di recapito', 'nessun telefono: mai per email');
select is(pg_temp.esito(:'bruno'), 'annullata avviso spento', 'avviso_spento');
-- Un premio rimesso non si annuncia di nuovo.
select id as premio_anna from public.premi where carta_id = (select id from public.carte where cliente_id = :'anna') and stato = 'pronto' \gset
select tests.come(:'luigi');
select public.salone_usa_premio(:'premio_anna');
select public.salone_rimetti_premio(:'premio_anna');
select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'anna' and premio_id is not null), 2, 'un premio rimesso non si annuncia di nuovo');
-- L'account eliminato porta via i suoi messaggi.
delete from auth.users where id = :'carla';
select is((select count(*)::int from private.coda_notifiche where destinatario_id = :'carla'), 0, 'chi elimina l''account non lascia messaggi');

-- ---------------------------------------------------------------------------------------------
-- La giornata da confermare

delete from private.coda_notifiche;
update public.impostazioni_salone set fuso_orario = 'Europe/Rome';
select is(pg_temp.accoda('2026-12-01 20:00'), 0, 'niente_da_confermare_niente_messaggio');
select pg_temp.app(:'anna', pg_temp.roma('2026-12-01 10:00')) as mattina \gset
select pg_temp.app(:'bruno', pg_temp.roma('2026-12-01 19:45')) as sera \gset
delete from private.coda_notifiche;
select is(pg_temp.accoda('2026-12-01 19:29'), 0, 'prima dell''ora scelta no');
select is(pg_temp.accoda('2026-12-01 19:30'), 0, 'all''ora scelta c''è ancora un appuntamento da fare');
select is(pg_temp.accoda('2026-12-01 20:14'), 0, 'finché non finisce');
select is(pg_temp.accoda('2026-12-01 20:15'), 1, 'finito l''ultimo parte: solo al proprietario');
select is((select row(destinatario_id, tipo::text, canale::text, giornata, previsto_il) from private.coda_notifiche),
  row(:'luigi'::uuid, 'fine_giornata'::text, 'push_e_email'::text, '2026-12-01'::date, pg_temp.roma('2026-12-01 20:15')), 'telefono ed email, per quel giorno');
select is(pg_temp.accoda('2026-12-01 20:20') + pg_temp.accoda('2026-12-01 23:14') + pg_temp.accoda('2026-12-02 19:30'), 0, 'un_promemoria_al_giorno');

delete from private.coda_notifiche;
select is(pg_temp.accoda('2026-12-01 23:16'), 0, 'dopo tre ore è tardi');
update public.appuntamenti set stato = 'annullato' where id = :'sera';
delete from private.coda_notifiche;
select is(pg_temp.accoda('2026-12-01 19:30'), 1, 'l''ultimo annullato non fa aspettare');

-- Preferenza, ruolo, più proprietari.
delete from private.coda_notifiche;
select tests.assegna_ruolo(:'paola', 'proprietario');
update public.profili set avvisi_staff_fine_giornata = false where id = :'luigi';
select is(pg_temp.accoda('2026-12-01 19:30'), 1, 'due proprietari, uno con l''avviso spento');
select is((select destinatario_id from private.coda_notifiche), :'paola'::uuid, 'va all''altra');
update public.profili set avvisi_staff_fine_giornata = true where id = :'luigi';
select is(pg_temp.accoda('2026-12-01 19:35'), 1, 'riaccesa in tempo: arriva anche a lui, e non due volte a lei');

-- Mezzanotte e cambio dell'ora.
delete from private.coda_notifiche;
delete from public.ruoli_utente where utente_id = :'paola';
delete from public.appuntamenti;
select pg_temp.app(:'anna', pg_temp.roma('2026-12-04 23:40'), 45);
delete from private.coda_notifiche;
select is(pg_temp.accoda('2026-12-04 23:59'), 0, 'un appuntamento a cavallo di mezzanotte non è finito');
select is(pg_temp.accoda('2026-12-05 00:25'), 1, 'ultimo_appuntamento_oltre_mezzanotte');
select is((select giornata from private.coda_notifiche), '2026-12-04'::date, 'e vale per il giorno in cui è cominciato');
select pg_temp.app(:'anna', pg_temp.roma('2027-03-28 10:00'));
select pg_temp.app(:'anna', pg_temp.roma('2026-10-25 10:00'));
delete from private.coda_notifiche;
select is(pg_temp.accoda('2027-03-28 19:29') * 10 + pg_temp.accoda('2027-03-28 19:30'), 1, 'giorno di 23 ore: stessa ora di orologio');
select is(pg_temp.accoda('2026-10-25 19:29') * 10 + pg_temp.accoda('2026-10-25 19:30'), 1, 'giorno di 25 ore: anche');
update public.impostazioni_salone set ora_promemoria_conferma = '23:59';
delete from private.coda_notifiche;
select is(pg_temp.accoda('2027-03-29 00:01'), 1, 'ora scelta a fine giornata: un giro in ritardo dopo mezzanotte non la perde');

-- All'invio: oggi per davvero, a mezzogiorno del salone.
delete from private.coda_notifiche;
delete from public.appuntamenti;
select pg_temp.sono_le(12);
select pg_temp.app(:'anna', date_trunc('hour', now()) - interval '3 hours') as uno \gset
select pg_temp.app(:'bruno', date_trunc('hour', now()) - interval '2 hours') as due \gset
delete from private.coda_notifiche;
create function pg_temp.promemoria(da interval default '0') returns void language sql as $$
  delete from private.coda_notifiche;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, previsto_il, invia_dopo)
  select r.utente_id, 'fine_giornata', 'push_e_email', (now() at time zone i.fuso_orario)::date, now() - da, now() - da
  from public.ruoli_utente r, public.impostazioni_salone i where r.ruolo = 'proprietario'
$$;
select pg_temp.promemoria();
drop table preso;
create temp table preso as select * from private.prendi_lotto(10);
select is((select row(tipo::text, da_confermare, email, appuntamento_id) from preso),
  row('fine_giornata'::text, 2, 'luigi@example.com'::text, null::uuid), 'al postino arriva con quanti sono e l''email');
select is((select e.esito from preso p, private.prenota_email(p.id, p.presa) e), 'invia', 'l''email si conta nel tetto');
update private.coda_notifiche set email_inviata_il = null;
update public.impostazioni_salone set email_al_giorno = 0;
select is((select e.esito from preso p, private.prenota_email(p.id, p.presa) e), 'rinuncia', 'tetto_pieno_rinuncia_all_email');
select pg_temp.promemoria(interval '2 hours 59 minutes');
select is((select count(*)::int from private.prendi_lotto(10)), 1, 'in ritardo di quasi tre ore parte');
select pg_temp.promemoria(interval '3 hours 1 minute');
select is((select count(*) || pg_temp.esito(:'luigi') from private.prendi_lotto(10)), '0annullata promemoria in ritardo', 'oltre no');
select pg_temp.promemoria();
update public.appuntamenti set stato = 'mancato' where id in (:'uno', :'due');
select is((select count(*) || pg_temp.esito(:'luigi') from private.prendi_lotto(10)), '0annullata giornata già confermata', 'confermata intanto: non parte');
select pg_temp.promemoria();
delete from public.ruoli_utente where utente_id = :'luigi';
select is((select count(*) || pg_temp.esito(:'luigi') from private.prendi_lotto(10)), '0annullata non più dello staff', 'chi non è più proprietario non lo riceve');

select * from finish();
rollback;
