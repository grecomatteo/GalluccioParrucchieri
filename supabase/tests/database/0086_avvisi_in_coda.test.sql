-- Avvisi nella coda (migrazione 0086, T5-04, T5-05): la spedizione che nasce dal motore, la corsia dopo
-- i messaggi di servizio, gli scarti all'invio, i due tetti delle email, l'avviso fermato a metà.
-- Il motore gira a un'ora scelta; la presa del postino usa l'orologio vero, e lì è il fuso del salone a
-- spostarsi (pg_temp.sono_le). Le corse tra sessioni sono in scripts/stress-avvisi-clienti.js.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();
delete from private.coda_notifiche;
delete from private.avvisi_inattivita;
delete from public.avvisi;
delete from public.ruoli_utente;
delete from auth.users;
update public.impostazioni_salone set email_al_giorno = 60, email_promozionali_al_giorno = 10;

select no_plan();

create function pg_temp.errore(comando text) returns text language plpgsql as $$
declare
  vincolo text;
begin
  execute comando;
  return 'nessuno';
exception when others then
  get stacked diagnostics vincolo = constraint_name;
  return coalesce(nullif(vincolo, ''), sqlstate);
end;
$$;
create function pg_temp.sono_le(ore integer) returns void language plpgsql as $$
declare
  scarto integer := ore - extract(hour from now() at time zone 'UTC')::integer;
begin
  if scarto < -12 then scarto := scarto + 24; elsif scarto > 14 then scarto := scarto - 24; end if;
  update public.impostazioni_salone set fuso_orario = 'Etc/GMT' || case when scarto > 0 then '-' else '+' end || abs(scarto);
end;
$$;
create temp table persone (chi text primary key, id uuid);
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
create function pg_temp.scritto(titolo text, email boolean default true, a_chi text default 'tutti') returns uuid language sql as $$
  insert into public.avvisi (titolo, testo, azione, email, a_chi, settimane, invia_il, richiesta)
  values (titolo, 'Ciao [nome], ti aspettiamo.', 'prenota', email, a_chi, case when a_chi = 'assenti' then 5 end, now(), gen_random_uuid()) returning id
$$;
create function pg_temp.motore(quanti integer default 500) returns integer language sql as $$ select private.accoda_avvisi_alle(quanti, now()) $$;
-- Le righe degli avvisi: "chi canale stato errore".
create function pg_temp.coda() returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', p.chi, c.canale, c.stato, c.errore), ', ' order by p.chi, c.id), '')
  from private.coda_notifiche c join persone p on p.id = c.destinatario_id where c.avviso_ricevuto_id is not null
$$;
-- Presa di tutto quello che è pronto: "chi:telefoni:email" di quello che arriva al postino.
create temp table lotto as select 0::bigint as n, l.* from private.prendi_lotto(1) l where false;
create function pg_temp.prendi(quanti integer default 100) returns text language plpgsql as $$
begin
  delete from lotto;
  insert into lotto select row_number() over (), l.* from private.prendi_lotto(quanti) l;
  return (select coalesce(string_agg(p.chi || ':' || jsonb_array_length(l.dispositivi) || ':' || coalesce(l.email, '-'), ', ' order by p.chi), '')
          from lotto l join private.coda_notifiche c on c.id = l.id join persone p on p.id = c.destinatario_id);
end;
$$;
create function pg_temp.pulito() returns void language sql as $$
  delete from private.coda_notifiche; delete from public.avvisi; delete from public.avvisi_ricevuti; delete from private.disiscrizioni;
  delete from private.email_di_righe_tolte;
$$;
create function pg_temp.campanella(chi text) returns integer language sql as $$
  select count(*)::integer from public.avvisi_ricevuti where cliente_id = pg_temp.di(chi)
$$;

select pg_temp.sono_le(12);
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario') \g /dev/null
select pg_temp.cliente('ada', true) as ada \gset
select pg_temp.cliente('bruno', false) as bruno \gset
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset

-- ---------------------------------------------------------------------------------------------
-- Permessi e vincoli

select is(array[has_function_privilege('postino', 'private.accoda_avvisi(integer)', 'execute'),
    has_function_privilege('postino', 'private.prendi_lotto(integer)', 'execute'),
    has_function_privilege('postino', 'private.accoda_avvisi_alle(integer, timestamptz)', 'execute')],
  array[true, true, false], 'il postino fa lavorare il motore, ma non sceglie che ora è');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale) values (%L, 'avviso', 'push')$$, :'ada')),
  'oggetto_del_messaggio', 'un avviso in coda dice quale');
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il)
  values (:'ada', 'pasqua', '2020-01-01', 'Prova', 'Un testo qualunque.', now()) returning id as prova \gset
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, avviso_ricevuto_id) values (%L, 'avviso', 'push_e_email', %L)$$, :'ada', :'prova')),
  'solo_push_promemoria_e_staff', 'mai lo stesso avviso su telefono ed email insieme');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, avviso_ricevuto_id) values (%L, 'fine_giornata', 'push_e_email', '2027-01-01', %L)$$, :'ada', :'prova')),
  'oggetto_del_messaggio', 'gli altri tipi non portano un avviso');
insert into private.coda_notifiche (destinatario_id, tipo, canale, avviso_ricevuto_id) values (:'ada', 'avviso', 'push', :'prova');
select is(pg_temp.errore(format($$insert into private.coda_notifiche (destinatario_id, tipo, canale, avviso_ricevuto_id) values (%L, 'avviso', 'push', %L)$$, :'ada', :'prova')),
  'coda_notifiche_un_avviso_idx', 'una spedizione sola per avviso');
delete from public.avvisi_ricevuti where id = :'prova';
select is(pg_temp.coda(), '', 'tolto l''avviso, via anche la spedizione');

-- ---------------------------------------------------------------------------------------------
-- Dal motore alla coda

select pg_temp.scritto('Con email') \g /dev/null
select is(pg_temp.motore(), 2, 'due clienti');
select is(pg_temp.coda(), 'ada push_o_email in_attesa, bruno push_o_email in_attesa', 'una riga a testa');
select is((select count(*)::int from private.disiscrizioni), 2, 'con il collegamento per smettere');
select is(pg_temp.prendi(), 'ada:1:-, bruno:0:bruno@example.com', 'notifica a chi ha il telefono, email a chi non ce l''ha');
select results_eq($$select l.tipo::text, l.titolo, l.testo, l.azione, l.avviso_ricevuto_id = r.id, l.scade_il = r.scade_il, l.gettone = d.gettone, l.appuntamento_id is null
    from lotto l join private.coda_notifiche c on c.id = l.id join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
    join private.disiscrizioni d on d.cliente_id = c.destinatario_id where l.email is not null$$,
  $$values ('avviso', 'Con email', 'Ciao Bruno, ti aspettiamo.', 'prenota', true, true, true, true)$$, 'con tutto quello che serve al postino');
-- in_invio_finche_la_coda_non_e_vuota
select pg_temp.motore() \g /dev/null
select is((select stato::text from public.avvisi), 'in_invio', 'in_invio_finche_la_coda_non_e_vuota: presi e non ancora spediti');
select private.segna_inviata(id, presa) from lotto where email is null \g /dev/null
select private.rimanda(id, presa, '[]', false, now() + interval '20 hours') from lotto where email is not null \g /dev/null
select pg_temp.motore() \g /dev/null
select is((select stato::text from public.avvisi), 'in_invio', 'un''email che aspetta domani lo tiene in invio');
update private.coda_notifiche set stato = 'fallita', chiuso_il = now() where stato = 'in_attesa';
select pg_temp.motore() \g /dev/null
select is((select stato || ' ' || inviati from public.avvisi), 'inviato 2', 'coda vuota: inviato, anche se una è fallita');

select pg_temp.pulito();
select pg_temp.scritto('Senza email', false) \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.coda() || '; ' || pg_temp.campanella('bruno'), 'ada push in_attesa; 1', 'senza email, chi non ha il telefono lo trova solo nella campanella');
select is((select count(*)::int from private.disiscrizioni), 0, 'e nessun gettone');
-- tetto_a_zero_nessuna_email
select pg_temp.pulito();
update public.impostazioni_salone set email_promozionali_al_giorno = 0;
select pg_temp.scritto('Tetto a zero') \g /dev/null
select pg_temp.motore() \g /dev/null
select is(pg_temp.coda(), 'ada push in_attesa', 'tetto_a_zero_nessuna_email');
update public.impostazioni_salone set email_promozionali_al_giorno = 10;
-- Un avviso pronto passa dalla stessa strada.
select pg_temp.pulito();
update public.avvisi_automatici set attivo = true, attivo_da = '2020-01-01', email = true where tipo = 'natale';
select private.accoda_avvisi_alle(500, (date '2026-12-25' + time '12:00') at time zone fuso_orario) from public.impostazioni_salone \g /dev/null
select is(pg_temp.coda(), 'ada push_o_email in_attesa, bruno push_o_email in_attesa', 'anche gli avvisi pronti');

-- ---------------------------------------------------------------------------------------------
-- Prima il servizio, poi gli avvisi

select pg_temp.pulito();
update public.avvisi_automatici set attivo = false, attivo_da = null, email = false;
select pg_temp.scritto('Tanti') \g /dev/null
select pg_temp.motore() \g /dev/null
update private.coda_notifiche set invia_dopo = now() - interval '1 hour';
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (:'ada', :'marco', :'taglio', tstzrange(date_trunc('day', now()) + interval '3 days 10 hours', date_trunc('day', now()) + interval '3 days 10 hours 30 minutes')) returning id as app \gset
select pg_temp.prendi(1) \g /dev/null
select is((select tipo::text from lotto), 'confermata', 'prima_il_servizio_poi_gli_avvisi: un avviso in attesa da un''ora non passa davanti');
update private.coda_notifiche set stato = 'in_attesa', presa = null, preso_il = null where stato = 'in_invio';
select pg_temp.prendi(2) \g /dev/null
select is((select string_agg(tipo::text, ',' order by n) from lotto), 'confermata,avviso', 'nel lotto gli avvisi prendono i posti che restano, e vengono dopo');
delete from public.appuntamenti where id = :'app';

-- ---------------------------------------------------------------------------------------------
-- Scarti all'invio

create function pg_temp.dopo(comando text, a_chi text default 'tutti') returns text language plpgsql as $$
declare
  esito text;
begin
  perform pg_temp.pulito();
  if a_chi = 'natale' then
    update public.avvisi_automatici set attivo = true, attivo_da = now() where tipo = 'natale';
    insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il)
      select id, 'natale', current_date, 'Buon Natale', 'Un testo qualunque.', now() + interval '1 hour' from persone where chi = 'ada';
    perform private.accoda_consegna((select array_agg(id) from public.avvisi_ricevuti), true, now());
  else
    -- "Chi manca" si scrive a mano: qui conta solo il consenso che chiede.
    perform pg_temp.scritto('Scarti', true, a_chi);
    insert into public.avvisi_ricevuti (cliente_id, avviso_id, titolo, testo, scade_il)
      select p.id, a.id, a.titolo, a.testo, now() + interval '3 days' from public.avvisi a, persone p where p.chi = 'ada';
    perform private.accoda_consegna((select array_agg(id) from public.avvisi_ricevuti), true, now());
  end if;
  execute comando;
  esito := pg_temp.prendi();
  return coalesce(nullif(esito, ''), (select stato || ' ' || errore from private.coda_notifiche));
end;
$$;
select is(pg_temp.dopo('select 1'), 'ada:1:-', 'niente di cambiato: parte');
select is(pg_temp.dopo(format('update public.profili set consenso_promozioni = false where id = %L', :'ada')), 'annullata consenso tolto', 'consenso_tolto_dopo_l_accodamento');
select tests.come(:'ada');
select public.cambia_consenso('promozioni', true) \g /dev/null
select tests.come_amministratore();
select is(pg_temp.dopo('select 1'), 'ada:1:-', 'un avviso a tutti non chiede il secondo consenso');
select is(pg_temp.dopo('select 1', 'assenti'), 'annullata consenso tolto', 'uno a chi manca sì');
select tests.come(:'ada');
select public.cambia_consenso('abitudini', true, 3::smallint) \g /dev/null
select tests.come_amministratore();
select is(pg_temp.dopo('select 1', 'assenti'), 'ada:1:-', 'con tutti e due parte');
select is(pg_temp.dopo(format('update auth.users set email_confirmed_at = null where id = %L', :'ada')), 'annullata indirizzo non confermato', 'indirizzo_non_confermato_scartato');
update auth.users set email_confirmed_at = now() where id = :'ada';
select tests.come(:'ada');
select public.cambia_consenso('promozioni', true) \g /dev/null
select public.cambia_consenso('abitudini', true, 3::smallint) \g /dev/null
select tests.come_amministratore();
select is(pg_temp.dopo('update public.avvisi_ricevuti set letto_il = now()'), 'annullata avviso già letto', 'gia_letto_non_si_spedisce');
select is(pg_temp.dopo('update public.avvisi_ricevuti set scade_il = now()'), 'annullata avviso scaduto', 'scaduto in quest''istante: no');
select is(pg_temp.dopo('update public.avvisi set stato = ''annullato'', concluso_il = now()'), 'annullata avviso annullato', 'fermato dal proprietario');
select is(pg_temp.dopo('select 1', 'natale'), 'ada:1:-', 'un avviso pronto acceso parte');
select is(pg_temp.dopo('update public.avvisi_automatici set attivo = false, attivo_da = null', 'natale'), 'annullata avviso spento', 'spento intanto: no');
select is(pg_temp.dopo('update public.dispositivi_notifiche set token = token; update private.coda_notifiche set canale = ''push''; delete from public.dispositivi_notifiche'),
  'annullata nessun modo di recapito', 'telefono tolto, e l''avviso non prevede l''email');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values (:'ada', 'ExponentPushToken[ada-0086-aaaaaaaa]', 'ios');
select is(pg_temp.dopo('delete from public.dispositivi_notifiche'), 'ada:0:ada@example.com', 'telefono tolto, con l''email: passa di lì, con il gettone');
select ok((select gettone is not null from lotto), 'che c''era già');
insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values (:'ada', 'ExponentPushToken[ada-0086-aaaaaaaa]', 'ios');
-- Una riga solo push già arrivata e rimasta in attesa: chiusa come inviata, non fallita.
select is(pg_temp.dopo('update private.coda_notifiche set canale = ''push'', push_fatta = true, errore = ''prima'''), 'inviata prima', 'solo push e già arrivata: si chiude come inviata');

-- oltre_le_21_slitta_o_scade
select pg_temp.sono_le(22);
select is(pg_temp.dopo('select 1'), null, 'oltre_le_21_slitta: niente al postino');
select is((select (c.invia_dopo at time zone i.fuso_orario)::time || ' ' || c.stato from private.coda_notifiche c, public.impostazioni_salone i),
  '09:00:00 in_attesa', 'riparte alle 9');
select is(pg_temp.dopo('select 1', 'natale'), null, 'anche uno che alle 9 sarà scaduto: di notte non suona niente');
select pg_temp.sono_le(12);

-- ---------------------------------------------------------------------------------------------
-- Tetti delle email

-- Righe già prese, come dopo prendi_lotto.
create function pg_temp.presa(quale text, spedite integer default 0) returns bigint language plpgsql as $$
declare
  n bigint;
  r uuid;
begin
  for i in 0..spedite loop
    if quale = 'avviso' then
      insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il)
        values (pg_temp.di('bruno'), 'natale', date '2000-01-01' + (select count(*)::int from public.avvisi_ricevuti), 'Tetto', 'Un testo qualunque.', now() + interval '3 days') returning id into r;
      insert into private.coda_notifiche (destinatario_id, tipo, canale, avviso_ricevuto_id, stato, preso_il, presa, email_inviata_il)
        values (pg_temp.di('bruno'), 'avviso', 'push_o_email', r, 'in_invio', now(), '00000000-0000-4000-8000-000000000086', case when i < spedite then now() end) returning id into n;
    else
      insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, stato, preso_il, presa, email_inviata_il)
        values (pg_temp.di('bruno'), 'fine_giornata', 'push_e_email', date '2000-01-01' + (select count(*)::int from private.coda_notifiche), 'in_invio', now(), '00000000-0000-4000-8000-000000000086', case when i < spedite then now() end) returning id into n;
    end if;
  end loop;
  return n;
end;
$$;
create function pg_temp.prenota(n bigint) returns text language sql as $$
  select concat_ws(' ', p.esito, (p.riprova_il at time zone i.fuso_orario)::time, (p.riprova_il at time zone i.fuso_orario)::date - (now() at time zone i.fuso_orario)::date)
  from private.prenota_email(n, '00000000-0000-4000-8000-000000000086') p, public.impostazioni_salone i
$$;
create function pg_temp.conti() returns text language sql as $$
  select private.email_inviate_il(x.g) || ' ' || private.email_di_servizio_il(x.g)
  from (select (now() at time zone fuso_orario)::date as g from public.impostazioni_salone) x
$$;
select pg_temp.pulito();
select pg_temp.presa('avviso', 9) as decima \gset
select is(pg_temp.prenota(:decima), 'invia', 'la decima email del giorno parte');
select is(pg_temp.prenota(:decima), 'invia', 'un nuovo tentativo non conta due volte');
select pg_temp.presa('avviso') as undicesima \gset
select is(pg_temp.prenota(:undicesima), 'domani 09:00:00 1', 'l''undicesima domani alle 9, non alle 8');
select is(pg_temp.conti(), '10 0', 'dieci in tutto, nessuna di servizio');
update public.avvisi_ricevuti set scade_il = ((now() at time zone i.fuso_orario)::date + 1 + time '09:00') at time zone i.fuso_orario from public.impostazioni_salone i;
select is(pg_temp.prenota(:undicesima), 'rinuncia', 'se domani alle 9 sarà scaduto, si rinuncia');
update public.avvisi_ricevuti set scade_il = now() + interval '3 days';
-- tetto_degli_avvisi_non_tocca_le_conferme
select pg_temp.presa('servizio', 59) as sessantesima \gset
select is(pg_temp.prenota(:sessantesima), 'invia', 'tetto_degli_avvisi_non_tocca_le_conferme: con dieci avvisi spediti ne partono ancora 60');
select is(pg_temp.conti(), '70 60', 'settanta in tutto');
select pg_temp.presa('servizio') as sessantunesima \gset
select is(pg_temp.prenota(:sessantunesima), 'rinuncia', 'la sessantunesima no');
update public.impostazioni_salone set email_promozionali_al_giorno = 30;
select is(pg_temp.prenota(:undicesima), 'domani 09:00:00 1', 'con il tetto di tutti pieno gli avvisi aspettano, anche se il loro ha posto');
update public.impostazioni_salone set email_promozionali_al_giorno = 0;
select is(pg_temp.prenota(:undicesima), 'rinuncia', 'tetto messo a zero intanto: si rinuncia subito');
update public.impostazioni_salone set email_promozionali_al_giorno = 10;
-- L'anteprima della chiusura e gli account inattivi guardano solo il servizio.
select pg_temp.pulito();
select pg_temp.presa('avviso', 10) \g /dev/null
update public.impostazioni_salone set email_al_giorno = 10;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (:'bruno', :'marco', :'taglio', tstzrange(date_trunc('day', now()) + interval '3 days 10 hours', date_trunc('day', now()) + interval '3 days 10 hours 30 minutes'));
select tests.come(:'luigi');
select is((select public.anteprima_chiusura(:'marco', date_trunc('day', now()) + interval '3 days', date_trunc('day', now()) + interval '4 days') ->> 'email_oggi'), '1', 'l''anteprima della chiusura non conta gli avvisi');
select tests.come_amministratore();
insert into private.avvisi_inattivita (utente_id, attivita_il, cancellazione_dal) values (:'bruno', now() + interval '10 days', now() + interval '60 days');
select is((select count(*)::int from private.prendi_avvisi_inattivita(5)), 1, 'e nemmeno gli avvisi di inattività');
update public.impostazioni_salone set email_al_giorno = 60;
delete from public.appuntamenti;

-- ---------------------------------------------------------------------------------------------
-- Fermare un avviso partito

select pg_temp.pulito();
select pg_temp.cliente('carla', true) as carla \gset
select pg_temp.cliente('dario', true) as dario \gset
select pg_temp.cliente('elsa', true) as elsa \gset
select pg_temp.cliente('fabio', false) as fabio \gset
select pg_temp.scritto('Da fermare', false) as fermo \gset
select pg_temp.motore() \g /dev/null
-- ada l'ha ricevuto, bruno e fabio solo in campanella, carla l'ha letto, dario è in mano al postino, elsa aspetta
-- l'altro canale con la notifica già arrivata, ivo non l'ha mai avuto: spedizione fallita.
update private.coda_notifiche set stato = 'inviata', chiuso_il = now() where destinatario_id = :'ada';
update public.avvisi_ricevuti set letto_il = now() where cliente_id = :'carla';
update private.coda_notifiche set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid() where destinatario_id = :'dario';
update private.coda_notifiche set push_fatta = true where destinatario_id = :'elsa';
select pg_temp.cliente('gaia', true) as gaia \gset
select pg_temp.cliente('ivo', true) as ivo \gset
insert into public.avvisi_ricevuti (cliente_id, avviso_id, titolo, testo, scade_il) values (:'gaia', :'fermo', 'Da fermare', 'Un testo qualunque.', now() + interval '3 days'), (:'ivo', :'fermo', 'Da fermare', 'Un testo qualunque.', now() + interval '3 days');
select private.accoda_consegna(array(select id from public.avvisi_ricevuti where cliente_id in (:'gaia', :'ivo')), false, now());
update private.coda_notifiche set stato = 'fallita', chiuso_il = now() where destinatario_id = :'ivo';
select tests.come(:'luigi');
select is((select public.annulla_avviso(:'fermo', (select (a ->> 'versione')::timestamptz from jsonb_array_elements(public.salone_avvisi() -> 'programmati') a)) ->> 'inviati'),
  '4', 'restano quelli che l''hanno avuto');
select tests.come_amministratore();
select is((select string_agg(p.chi, ',' order by p.chi) from public.avvisi_ricevuti r join persone p on p.id = r.cliente_id), 'ada,carla,dario,elsa',
  'fermato_a_meta_sparisce_dalla_campanella, notifica_gia_arrivata_resta');
select is(pg_temp.campanella('gaia'), 0, 'fermato_non_conta_nei_due');
select ok(pg_temp.coda() not like '%gaia%', 'e la sua spedizione non c''è più');
select is(pg_temp.prendi(), '', 'dopo non parte più niente');

-- Account eliminato con un avviso in coda.
select pg_temp.pulito();
select pg_temp.scritto('Addio') \g /dev/null
select pg_temp.motore() \g /dev/null
delete from auth.users where id = :'gaia';
select ok((select count(*) = 0 from private.coda_notifiche where destinatario_id = :'gaia') and pg_temp.campanella('gaia') = 0
  and not exists (select 1 from private.disiscrizioni where cliente_id = :'gaia'), 'account eliminato: via avviso, spedizione e gettone');
select tests.come(:'ada');
select ok((select public.esporta_miei_dati()::text) like '%"tipo": "avviso"%', 'lo scarico dei dati dice anche la spedizione');
select tests.come_amministratore();

select * from finish();
rollback;
