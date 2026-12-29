-- Il registro della carta non perde niente (migrazione 0061): un premio usato e rimesso lascia le
-- due mosse, un collegamento lascia chi l'ha fatto anche senza appuntamenti, e la pulizia notturna
-- non toglie la scheda di chi viene senza prenotare.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();
update public.impostazioni_salone set carta_timbri = 4, carta_sconto_percento = 20, giorni_conferma = 7, fuso_orario = 'Europe/Rome';

select plan(26);

create function pg_temp.carta(persona uuid) returns uuid language sql stable security definer as $$
  select id from public.carte where cliente_id = persona or cliente_senza_app_id = persona
$$;
create function pg_temp.pronto(persona uuid) returns uuid language sql stable security definer as $$
  select id from public.premi where carta_id = pg_temp.carta(persona) and stato = 'pronto' order by pronto_il, id limit 1
$$;
create function pg_temp.dai(persona uuid, quanti integer) returns jsonb language sql as $$
  select public.salone_muovi_timbri(persona, quanti, gen_random_uuid())
$$;
-- Le righe di un tipo nello storico della scheda, dalla più vecchia, senza date né id.
create function pg_temp.storia(persona uuid, tipi text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(x - 'quando' - 'testo' - 'premio_id' - 'sconto_percento' order by n desc), '[]')
  from jsonb_array_elements(public.storico_cliente(persona) -> 'righe') with ordinality r (x, n)
  where x ->> 'tipo' = any (tipi)
$$;
-- Un uso di qualche giorno fa, come se il tempo fosse passato.
create function pg_temp.usato_da_tempo(premio uuid, quanto interval) returns void language sql security definer as $$
  update public.premi set usato_il = now() - quanto where id = premio
$$;
grant execute on all functions in schema pg_temp to authenticated;

select tests.crea_utente('anna@example.com', '{"nome": "Anna"}') as anna \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi"}') as luigi \gset
select tests.crea_utente('marco@example.com', '{"nome": "Marco", "cognome": "Neri"}') as marco \gset
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco_b \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco', 'barbiere');
select tests.collega_barbiere(:'marco_b', :'marco');

-- ---------------------------------------------------------------------------------------------
-- Usato, rimesso, usato di nuovo

select tests.come(:'marco');
select pg_temp.dai(:'anna', 4);
select pg_temp.pronto(:'anna') as p1 \gset
select public.salone_usa_premio(:'p1');
select tests.come_amministratore();
select pg_temp.usato_da_tempo(:'p1', interval '2 days');
select tests.come(:'luigi');
select public.salone_rimetti_premio(:'p1');
select is(pg_temp.storia(:'anna', array['premio_usato', 'premio_rimesso']),
  '[{"tipo": "premio_usato", "modo": "a_mano", "rimesso": true, "chi": "Marco N."}, {"tipo": "premio_rimesso", "chi": "Luigi"}]'::jsonb,
  'un premio rimesso lascia chi lo aveva usato e chi lo ha rimesso');
select is((select (x ->> 'quando')::timestamptz from jsonb_array_elements(public.storico_cliente(:'anna') -> 'righe') x where x ->> 'tipo' = 'premio_usato'),
  now() - interval '2 days', 'ognuno alla sua ora');
select is(public.scheda_cliente(:'anna') #>> '{carta,timbri}', '0', 'i timbri non cambiano');
select public.salone_rimetti_premio(:'p1');
select is(jsonb_array_length(pg_temp.storia(:'anna', array['premio_usato', 'premio_rimesso'])), 2, 'rimetterlo due volte scrive una volta sola');

select tests.come(:'marco');
select public.salone_usa_premio(:'p1');
select is(jsonb_array_length(pg_temp.storia(:'anna', array['premio_usato', 'premio_rimesso'])), 3, 'usarlo di nuovo è un''altra riga');
select public.salone_rimetti_premio(:'p1');
select public.salone_usa_premio(:'p1');
select is((select array_agg((x ->> 'rimesso')::boolean order by x ->> 'rimesso') from jsonb_array_elements(pg_temp.storia(:'anna', array['premio_usato'])) x),
  array[true, true, null], 'tre usi dello stesso premio: si vedono tutti, e uno solo vale adesso');
select is(public.storico_cliente(:'anna') -> 'prima_di', 'null'::jsonb, 'e stanno in una pagina sola');

-- Il codice QR: il modo resta quello.
select public.salone_rimetti_premio(:'p1');
select tests.come(:'anna');
select public.mio_codice_premio() ->> 'codice' as codice \gset
select tests.come(:'marco');
select public.salone_usa_codice(:'codice');
select public.salone_rimetti_premio(:'p1');
select is(pg_temp.storia(:'anna', array['premio_usato']) #>> '{-1,modo}', 'qr', 'usato con il QR: resta scritto');

-- Il registro spiega ancora ogni numero, e ognuno ritrova le proprie operazioni.
select tests.come_amministratore();
select is((select c.timbri::int from public.carte c where c.id = pg_temp.carta(:'anna')),
  (select sum(m.quantita)::int from private.movimenti_carta m where m.carta_id = pg_temp.carta(:'anna')), 'il totale è ancora la somma dei movimenti');
select tests.come(:'marco');
select is((select count(*)::int from jsonb_array_elements(public.esporta_miei_dati() -> 'registro_carte') x where x ->> 'tipo' = 'premio_usato'), 4,
  'nello scarico di chi lavora ci sono tutti gli usi, anche quelli rimessi');
select is((select count(*)::int from jsonb_array_elements(public.esporta_miei_dati() -> 'registro_carte') x where x ->> 'tipo' = 'premio_rimesso'), 3, 'e quello che ha rimesso');
select tests.come(:'anna');
select ok(public.esporta_miei_dati() #>> '{carta,movimenti}' not like '%Marco%', 'al cliente nessun nome dello staff');

-- Dopo 24 mesi il nome sparisce, le righe restano.
select tests.come_amministratore();
update private.movimenti_carta set creato_il = now() - interval '25 months' where carta_id = pg_temp.carta(:'anna') and tipo in ('premio_usato', 'premio_rimesso');
select private.pulisci_fedelta();
select is((select count(*)::int from private.movimenti_carta where carta_id = pg_temp.carta(:'anna') and tipo in ('premio_usato', 'premio_rimesso') and fatto_da is null), 8,
  'dopo 24 mesi restano le mosse, senza nomi');

-- Chi lo aveva usato non c'è più: si rimette lo stesso, senza nome.
select tests.come(:'marco');
select public.salone_usa_premio(:'p1');
select tests.come_amministratore();
delete from auth.users where id = :'marco';
select tests.come(:'luigi');
select lives_ok(format('select public.salone_rimetti_premio(%L)', :'p1'), 'usato da un account eliminato: si rimette');
select is(pg_temp.storia(:'anna', array['premio_usato']) #> '{-1,chi}', 'null'::jsonb, 'e resta senza nome');

-- Le regole della tabella: un tipo che non sposta timbri non ne sposta, il modo solo sugli usi.
select tests.come_amministratore();
select throws_ok(format($$insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id) values (%L, 'premio_rimesso', 1, %L)$$, pg_temp.carta(:'anna'), :'p1'),
  '23514', null, 'rimettere un premio non dà timbri');
select throws_ok(format($$insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id) values (%L, 'premio_usato', 0, %L)$$, pg_temp.carta(:'anna'), :'p1'),
  '23514', null, 'un uso dice sempre come');
select throws_ok(format($$insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id) values (%L, 'scheda_collegata', 0, %L)$$, pg_temp.carta(:'anna'), :'p1'),
  '23514', null, 'un collegamento non riguarda un premio');

-- ---------------------------------------------------------------------------------------------
-- Collegare una scheda senza appuntamenti

select tests.crea_senza_app('Franco Pace') as franco \gset
select tests.come(:'luigi');
select pg_temp.dai(:'franco', 2);
select is(public.salone_collega_cliente(:'franco', :'anna') ->> 'appuntamenti', '0', 'una scheda con soli timbri');
select is(pg_temp.storia(:'anna', array['scheda_collegata']), '[{"tipo": "scheda_collegata", "chi": "Luigi"}]'::jsonb, 'resta scritto chi l''ha collegata');

-- ---------------------------------------------------------------------------------------------
-- La pulizia notturna e chi viene senza prenotare

select tests.come_amministratore();
select tests.crea_senza_app('Con Timbri') as timbri \gset
select tests.crea_senza_app('Con Premio') as premio \gset
select tests.crea_senza_app('Con Uso Rimesso') as rimesso \gset
select tests.crea_senza_app('Ferma') as ferma \gset
select tests.crea_senza_app('Mai Venuta') as mai \gset
select tests.come(:'luigi');
select pg_temp.dai(:'timbri', 1), pg_temp.dai(:'premio', 4), pg_temp.dai(:'rimesso', 4), pg_temp.dai(:'ferma', 1);
select public.salone_usa_premio(pg_temp.pronto(:'premio')), public.salone_usa_premio(pg_temp.pronto(:'rimesso'));
select tests.come_amministratore();
select id as da_rimettere from public.premi where carta_id = pg_temp.carta(:'rimesso') \gset
select tests.come(:'luigi');
select public.salone_rimetti_premio(:'da_rimettere');
select tests.come_amministratore();
update public.clienti_senza_app set creato_il = now() - interval '30 months' where id in (:'timbri', :'premio', :'rimesso', :'ferma', :'mai');
update public.carte set creata_il = now() - interval '30 months' where cliente_senza_app_id in (:'timbri', :'premio', :'rimesso', :'ferma', :'mai');
-- Di tre schede resta un segno solo: i timbri di ieri, il premio usato, il premio usato e rimesso.
update private.movimenti_carta set creato_il = now() - interval '25 months'
where carta_id in (pg_temp.carta(:'premio'), pg_temp.carta(:'ferma'))
  or (carta_id = pg_temp.carta(:'rimesso') and tipo <> 'premio_usato');
update private.movimenti_carta set creato_il = now() - interval '24 months' where carta_id = pg_temp.carta(:'timbri');
select is(private.pulisci_clienti_senza_app(), 2, 'la notte toglie solo le schede ferme');
select is((select array_agg(nome order by nome) from public.clienti_senza_app where id in (:'timbri', :'premio', :'rimesso', :'ferma', :'mai')),
  array['Con Premio', 'Con Timbri', 'Con Uso Rimesso'], 'chi viene senza prenotare resta, con timbri e sconti');
select is((select count(*)::int from public.carte where id in (pg_temp.carta(:'timbri'), pg_temp.carta(:'premio'), pg_temp.carta(:'rimesso'))), 3, 'e le loro carte');
update private.movimenti_carta set creato_il = now() - interval '24 months 1 second' where carta_id = pg_temp.carta(:'timbri');
select is(private.pulisci_clienti_senza_app(), 1, 'un secondo oltre i 24 mesi la scheda sparisce');
-- Un timbro dato in automatico da un appuntamento staccato non tiene viva la scheda: conta l'appuntamento.
update public.premi set usato_il = now() - interval '25 months' where carta_id = pg_temp.carta(:'premio');
update private.movimenti_carta set creato_il = now() - interval '25 months' where carta_id = pg_temp.carta(:'rimesso');
insert into private.movimenti_carta (carta_id, tipo, quantita) values (pg_temp.carta(:'premio'), 'taglio', 0);
select is(private.pulisci_clienti_senza_app(), 2, 'un taglio senza appuntamento non allunga i 24 mesi');
select is((select count(*)::int from private.movimenti_carta m where not exists (select 1 from public.carte c where c.id = m.carta_id)), 0, 'nessun movimento orfano');

select * from finish();
rollback;
