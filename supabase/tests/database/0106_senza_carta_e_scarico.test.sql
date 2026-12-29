-- Migrazione 0106: chi non ha l'app può non volere la carta fedeltà (GDPR art. 21), e lo scarico dei
-- dati ha la storia dei propri appuntamenti. Le corse tra sessioni sono in scripts/stress-fedelta.js.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
delete from public.clienti_senza_app;
update public.impostazioni_salone set carta_timbri = 4, giorni_conferma = 7, fuso_orario = 'Europe/Rome';

select plan(47);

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
grant execute on all functions in schema pg_temp to authenticated, anon;

select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco"}') as marco_utente \gset
select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');
insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
select tests.crea_senza_app('Gino', 'Verdi', '+393330000001') as gino \gset
select tests.crea_senza_app('Piero', 'Neri', '+393330000002') as piero \gset

-- Gino ha già una storia: due timbri a mano, uno da un taglio.
select tests.come(:'luigi');
select public.salone_muovi_timbri(:'gino', 2, gen_random_uuid());
select tests.come_amministratore();
insert into public.appuntamenti (barbiere_id, cliente_senza_app_id, servizio_id, periodo, prezzo_centesimi, stato, confermato_il)
values (:'marco', :'gino', :'taglio', tstzrange(now() - interval '3 days', now() - interval '3 days' + interval '30 minutes'), 1800, 'svolto', now())
returning id as vecchio \gset
select is((select timbri::int from public.carte where cliente_senza_app_id = :'gino'), 3, 'Gino parte con 3 timbri');

-- ---------------------------------------------------------------------------------------------
-- Chi può

select tests.come_anonimo();
select is(pg_temp.errore(format('select public.salone_carta_senza_app(%L, false)', :'gino')), '42501', 'il visitatore no');
select tests.come(:'anna');
select is(pg_temp.errore(format('select public.salone_carta_senza_app(%L, false)', :'gino')), '42501', 'un cliente no');
select tests.come(:'luigi');
select is(pg_temp.errore('select public.salone_carta_senza_app(null, false)'), 'parametri_non_validi', 'serve la persona');
select is(pg_temp.errore(format('select public.salone_carta_senza_app(%L, null)', :'gino')), 'parametri_non_validi', 'serve la scelta');
select is(pg_temp.errore(format('select public.salone_carta_senza_app(%L, false)', gen_random_uuid())), 'non_trovato', 'persona inventata');
select is(pg_temp.errore(format('select public.salone_carta_senza_app(%L, false)', :'anna')), 'non_trovato',
  'chi ha l''app ha la carta con l''account: qui non si toglie');

-- ---------------------------------------------------------------------------------------------
-- Togliere la carta: può farlo ogni barbiere, basta che il cliente lo dica

select tests.come(:'marco_utente');
create temp table tolta as select public.salone_carta_senza_app(:'gino', false) as j;
select ok((select j -> 'carta' = 'null' and (j ->> 'senza_carta_dal')::timestamptz = now() from tolta), 'la risposta dice che non c''è più e da quando');
select tests.come_amministratore();
select is((select count(*)::int from public.carte where cliente_senza_app_id = :'gino'), 0, 'la carta è cancellata');
select is((select count(*)::int from private.movimenti_carta where appuntamento_id = :'vecchio'), 0, 'e anche i movimenti');
select is((select stato::text from public.appuntamenti where id = :'vecchio'), 'svolto', 'l''appuntamento resta');
select is((select count(*)::int from public.carte where cliente_senza_app_id = :'piero'), 1, 'la carta degli altri resta');

update public.clienti_senza_app set senza_carta_dal = now() - interval '5 days' where id = :'gino';
select tests.come(:'luigi');
select is((public.salone_carta_senza_app(:'gino', false) ->> 'senza_carta_dal')::timestamptz, now() - interval '5 days',
  'dirlo due volte non cambia la data');

-- ---------------------------------------------------------------------------------------------
-- La vita senza carta

select is((public.scheda_cliente(:'gino') -> 'carta'), 'null'::jsonb, 'la scheda si apre, senza carta');
select ok((public.scheda_cliente(:'gino') ->> 'senza_carta_dal') is not null, 'e dice da quando');
select ok((public.scheda_cliente(:'piero') -> 'carta') <> 'null' and (public.scheda_cliente(:'piero') -> 'senza_carta_dal') = 'null',
  'chi ha la carta resta com''era');
select ok((public.scheda_cliente(:'anna') -> 'carta') <> 'null' and (public.scheda_cliente(:'anna') -> 'senza_carta_dal') = 'null',
  'anche chi ha l''app');
select is(pg_temp.errore(format('select public.storico_cliente(%L)', :'gino')), null, 'lo storico si legge');
select is(pg_temp.errore(format('select public.storico_cliente(%L)', gen_random_uuid())), 'non_trovato', 'quello di nessuno no');
select is((select count(*)::int from jsonb_array_elements(public.elenco_clienti('gino', 'tutti', null) -> 'clienti')), 1, 'è ancora nell''elenco');
select is(pg_temp.errore(format('select public.salone_muovi_timbri(%L, 1, gen_random_uuid())', :'gino')), 'senza_carta',
  'niente timbri a mano, con il motivo');
select is(pg_temp.errore(format('select public.salone_muovi_timbri(%L, 1, gen_random_uuid())', gen_random_uuid())), 'non_trovato',
  'per una persona inventata il motivo resta quello di prima');
select tests.come_amministratore();

-- Un taglio di oggi: la fine giornata non promette il timbro e la conferma riesce.
insert into public.appuntamenti (barbiere_id, cliente_senza_app_id, servizio_id, periodo, prezzo_centesimi)
values (:'marco', :'gino', :'taglio', tstzrange(now() - interval '1 hour', now() - interval '30 minutes'), 1800) returning id as oggi \gset
insert into public.appuntamenti (barbiere_id, cliente_senza_app_id, servizio_id, periodo, prezzo_centesimi)
values (:'marco', :'piero', :'taglio', tstzrange(now() - interval '2 hours', now() - interval '90 minutes'), 1800) returning id as altro \gset
select (lower(periodo) at time zone 'Europe/Rome')::date as giorno from public.appuntamenti where id = :'oggi' \gset
select (lower(periodo) at time zone 'Europe/Rome')::date as giorno_altro from public.appuntamenti where id = :'altro' \gset
select tests.come(:'luigi');
select results_eq(
  format($$select r ->> 'cliente', (r ->> 'prende_timbro')::boolean, (r ->> 'carta_piena')::boolean
           from jsonb_array_elements(public.fine_giornata(%L) -> 'appuntamenti') r where r ->> 'id' = %L$$, :'giorno', :'oggi'),
  $$values ('Gino V.', false, false)$$, 'fine giornata: Gino non prende timbri');
select is((select (r ->> 'prende_timbro')::boolean from jsonb_array_elements(public.fine_giornata(:'giorno_altro') -> 'appuntamenti') r
           where r ->> 'id' = :'altro'), true, 'Piero sì');
select ok((select (j ->> 'venuti')::int = 1 and (j ->> 'timbri')::int = 0 and j -> 'saltati' = '[]'
           from public.conferma_giornata(:'giorno', array[:'oggi']::uuid[], '{}') j), 'la conferma riesce, senza timbri');
select tests.come_amministratore();
select is((select stato::text from public.appuntamenti where id = :'oggi'), 'svolto', 'il taglio è segnato');
select is((select count(*)::int from public.carte where cliente_senza_app_id = :'gino'), 0, 'e la carta non rinasce');
select is((select count(*)::int from private.movimenti_carta where appuntamento_id = :'oggi'), 0, 'nessun movimento');
select tests.come(:'luigi');
select is((select public.salone_correggi_presenza(:'oggi', false, (select aggiornato_il from public.appuntamenti where id = :'oggi')) ->> 'timbro'),
  'nessuno', 'si corregge come sempre');
select tests.come_amministratore();
select private.riempi_carte();
select is((select count(*)::int from public.carte where cliente_senza_app_id = :'gino'), 0, 'riempire le carte rispetta il no');

-- ---------------------------------------------------------------------------------------------
-- Ha cambiato idea: carta nuova, da zero

select tests.come(:'luigi');
select ok((select (j #>> '{carta,timbri}')::int = 0 and j -> 'senza_carta_dal' = 'null'
           from public.salone_carta_senza_app(:'gino', true) j), 'la carta riparte da zero');
select public.salone_muovi_timbri(:'gino', 1, gen_random_uuid());
select is((public.salone_carta_senza_app(:'gino', true) #>> '{carta,timbri}')::int, 1, 'dirlo due volte non la azzera');

-- Riempire le carte non ridà i tagli di prima a una carta ripartita da zero (la scheda è più vecchia
-- della carta), ma quelli mancanti di una carta normale sì.
select tests.come_amministratore();
update public.clienti_senza_app set creato_il = now() - interval '10 days' where id = :'gino';
insert into public.appuntamenti (barbiere_id, cliente_senza_app_id, servizio_id, periodo, prezzo_centesimi, stato, confermato_il)
values (:'marco', :'piero', :'taglio', tstzrange(now() - interval '4 days', now() - interval '4 days' + interval '30 minutes'), 1800, 'svolto', now())
returning id as di_piero \gset
delete from private.movimenti_carta where appuntamento_id = :'di_piero';
update public.carte set timbri = 0 where cliente_senza_app_id = :'piero';
select private.riempi_carte();
select is((select timbri::int from public.carte where cliente_senza_app_id = :'gino'), 1, 'riempire le carte non ridà i timbri di prima del no');
select is((select timbri::int from public.carte where cliente_senza_app_id = :'piero'), 1, 'e dà quelli che mancano agli altri');

-- Tre persone di tre anni fa, senza appuntamenti: chi ha appena detto di no resta, con il suo no.
insert into public.clienti_senza_app (nome, creato_il) values ('Detto di no', now() - interval '3 years') returning id as no_oggi \gset
insert into public.clienti_senza_app (nome, creato_il, senza_carta_dal)
values ('No vecchio', now() - interval '3 years', now() - interval '25 months') returning id as no_vecchio \gset
insert into public.clienti_senza_app (nome, creato_il) values ('Mai tornato', now() - interval '3 years') returning id as mai \gset
insert into public.clienti_senza_app (nome, creato_il) values ('Ripensato', now() - interval '3 years') returning id as ripensato \gset
insert into public.clienti_senza_app (nome, creato_il) values ('Ripensato tempo fa', now() - interval '3 years') returning id as ripensato_tempo_fa \gset
insert into public.clienti_senza_app (nome, creato_il) values ('Ripensato al limite', now() - interval '3 years') returning id as ripensato_limite \gset
-- La carta nasce con la scheda, quindi ha la sua età.
update public.carte c set creata_il = k.creato_il from public.clienti_senza_app k
where k.id = c.cliente_senza_app_id and k.creato_il < now() - interval '2 years';
select tests.come(:'luigi');
select public.salone_carta_senza_app(:'no_oggi', false);
select public.salone_carta_senza_app(k, si) from unnest(array[:'ripensato', :'ripensato_tempo_fa', :'ripensato_limite']::uuid[]) k, unnest(array[false, true]) with ordinality u (si, n) order by k, n;
select tests.come_amministratore();
update public.carte set creata_il = now() - interval '24 months 1 second' where cliente_senza_app_id = :'ripensato_tempo_fa';
update public.carte set creata_il = now() - interval '24 months' where cliente_senza_app_id = :'ripensato_limite';
select private.pulisci_clienti_senza_app();
select ok(exists (select 1 from public.carte where cliente_senza_app_id = :'ripensato'), 'resta anche chi ha appena rivoluto la carta, senza timbri');
select ok(not exists (select 1 from public.clienti_senza_app where id = :'ripensato_tempo_fa'), 'se la carta è ripartita da più di 24 mesi va via');
select ok(exists (select 1 from public.clienti_senza_app where id = :'ripensato_limite'), 'al giorno esatto resta');
select ok((select senza_carta_dal is not null from public.clienti_senza_app where id = :'no_oggi'), 'la pulizia tiene chi ha detto di no da poco');
select ok(not exists (select 1 from public.clienti_senza_app where id = :'no_vecchio'), 'dopo 24 mesi dal no va via');
select ok(not exists (select 1 from public.clienti_senza_app where id = :'mai'), 'gli altri vanno via come prima');
select tests.come(:'luigi');

-- Toglie la carta e poi arriva sull'app: il collegamento riesce, con la carta dell'account.
select public.salone_carta_senza_app(:'gino', false);
select is(pg_temp.errore(format('select public.salone_collega_cliente(%L, %L)', :'gino', :'anna')), null, 'si collega a un account');
select tests.come_amministratore();
select is((select count(*)::int from public.carte where cliente_id = :'anna'), 1, 'e resta la sola carta dell''account');
select is((select count(*)::int from public.appuntamenti where cliente_id = :'anna'), 2, 'con i suoi appuntamenti');

-- ---------------------------------------------------------------------------------------------
-- Lo scarico: la storia dei propri appuntamenti, senza dire chi del salone

insert into public.appuntamenti (barbiere_id, cliente_id, servizio_id, periodo, prezzo_centesimi)
values (:'marco', :'anna', :'taglio', tstzrange('2027-01-15 10:00+01', '2027-01-15 10:30+01'), 1800) returning id as di_anna \gset
insert into public.appuntamenti (barbiere_id, cliente_senza_app_id, servizio_id, periodo, prezzo_centesimi)
values (:'marco', :'piero', :'taglio', tstzrange('2027-01-16 10:00+01', '2027-01-16 10:30+01'), 1800) returning id as di_piero \gset
delete from private.storico_appuntamenti where appuntamento_id <> :'di_piero';
insert into private.storico_appuntamenti (appuntamento_id, creato_il, autore, utente_id, azione, prima, dopo) values
  (:'di_anna', now() - interval '2 hours', 'cliente', null, 'creato', null,
   jsonb_build_object('barbiere_id', :'marco', 'servizio_id', :'taglio', 'inizio', '2027-01-15T09:00:00+00:00', 'stato', 'prenotato', 'motivo', null)),
  (:'di_anna', now() - interval '1 hour', 'staff', :'luigi', 'spostato',
   jsonb_build_object('barbiere_id', :'marco', 'servizio_id', :'taglio', 'inizio', '2027-01-15T09:00:00+00:00', 'stato', 'prenotato', 'motivo', null),
   jsonb_build_object('barbiere_id', gen_random_uuid(), 'servizio_id', :'taglio', 'inizio', '2027-07-15T08:00:00+00:00', 'stato', 'prenotato', 'motivo', null));
select tests.come(:'anna');
create temp table scarico as select public.esporta_miei_dati() -> 'modifiche_ai_miei_appuntamenti' as j;
select tests.come_amministratore();
select results_eq(
  $$select r ->> 'azione', r ->> 'fatta_da', r #>> '{prima,inizio}', r #>> '{dopo,inizio}', r #>> '{dopo,barbiere}', r #>> '{dopo,servizio}'
    from scarico, jsonb_array_elements(j) with ordinality x (r, n) order by n$$,
  $$values ('creato', 'me', null, '2027-01-15T10:00:00+01:00', 'Marco', 'Taglio'),
           ('spostato', 'salone', '2027-01-15T10:00:00+01:00', '2027-07-15T10:00:00+02:00', null, 'Taglio')$$,
  'solo i suoi, in ordine, con le ore del salone; un barbiere cancellato resta vuoto');
select ok((select j::text !~ (:'luigi')::text and j::text !~ 'Luigi' and j::text !~ 'utente_id' from scarico), 'mai chi del salone');
select tests.come(:'luigi');
select is(public.esporta_miei_dati() -> 'modifiche_ai_miei_appuntamenti', '[]'::jsonb, 'chi non ha appuntamenti ha un elenco vuoto');
select tests.come_amministratore();
select is(has_function_privilege('authenticated', 'private.stato_per_lo_scarico(jsonb)', 'execute'), false, 'la funzione interna resta interna');

select * from finish();
rollback;
