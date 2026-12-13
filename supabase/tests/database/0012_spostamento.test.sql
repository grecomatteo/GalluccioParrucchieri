-- Spostamento, disdetta e appuntamenti del cliente (migrazione 0021): sposta_appuntamento
-- atomico (il vecchio resta se il nuovo non passa), motivo dell'annullamento, sostituisce_id,
-- limite contro gli abusi, miei_appuntamenti, eliminazione dell'account e scarico dei dati.
-- Le corse tra sessioni (spostamenti contro disdette ed eliminazioni) sono in npm run db:stress.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(67);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('bruno@example.com') as bruno \gset
select tests.crea_utente('eva@example.com') as eva \gset
select tests.crea_utente('ugo@example.com') as ugo \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');

update public.impostazioni_salone
set fuso_orario = 'Europe/Rome', passo_minuti = 15, giorni_prenotabili = 60, minuti_preavviso = 30,
    ore_limite_modifica = 3, max_modifiche_giornaliere = 10;

insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.barbieri (nome, ordine) values ('Paolo', 2) returning id as paolo \gset
insert into public.barbieri (nome, ordine) values ('Gino', 3) returning id as gino \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Barba', 15, 1000) returning id as barba \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Colore', 60, 4000) returning id as colore \gset
-- Marco e Paolo fanno tutto, Gino solo la barba. Tutti i giorni 9–13 e 15–19.
insert into public.barbieri_servizi
select b, s from unnest(array[:'marco', :'paolo']::uuid[]) b,
                 unnest(array[:'taglio', :'barba', :'colore']::uuid[]) s;
insert into public.barbieri_servizi values (:'gino', :'barba');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[:'marco', :'paolo', :'gino']::uuid[]) b, generate_series(1, 7) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);

-- Un giorno di riferimento fra almeno tre giorni, ben oltre il limite di 3 ore.
create temp table rif as select current_date + 4 as giorno;
grant select on rif to authenticated;
create function pg_temp.alle(ore text, giorni int default 0) returns timestamptz language sql as
  $$ select ((giorno + giorni)::timestamp + ore::time) at time zone 'Europe/Rome' from rif $$;
create function pg_temp.prenota(barbiere uuid, servizio uuid, inizio timestamptz) returns uuid language sql as $$
  insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
  values (barbiere, servizio, tstzrange(inizio, null, '[)')) returning id;
$$;
-- Il dettaglio di un errore (vuoto se non c'è).
create function pg_temp.dettaglio_di(sql text) returns text language plpgsql as $$
declare d text;
begin
  execute sql;
  return 'nessun errore';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return coalesce(d, '');
end;
$$;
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

-- ---------------------------------------------------------------------------------------------
-- Chi può chiamare le funzioni.
select tests.come_anonimo();
select throws_ok(format('select public.sposta_appuntamento(%L, now())', gen_random_uuid()), '42501',
  null, 'il visitatore non sposta');
select throws_ok('select * from public.miei_appuntamenti()', '42501', null,
  'il visitatore non elenca appuntamenti');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Spostamento riuscito: il vecchio annullato con motivo, il nuovo collegato, prezzo di adesso.
select tests.come(:'anna');
select pg_temp.prenota(:'marco', :'taglio', pg_temp.alle('10:00')) as primo \gset
select tests.come_amministratore();
update public.servizi set prezzo_centesimi = 2000 where id = :'taglio';
select tests.come(:'anna');
select public.sposta_appuntamento(:'primo', pg_temp.alle('11:00')) as secondo \gset
select tests.come_amministratore();
select is((select stato || '/' || motivo_annullamento from public.appuntamenti where id = :'primo'),
  'annullato/spostato', 'il vecchio è annullato con motivo spostato');
select is((select stato::text from public.appuntamenti where id = :'secondo'), 'prenotato', 'il nuovo è prenotato');
select is((select sostituisce_id from public.appuntamenti where id = :'secondo'), :'primo'::uuid,
  'il nuovo punta al vecchio');
select is((select (barbiere_id, servizio_id, cliente_id, creato_da)::text from public.appuntamenti where id = :'secondo'),
  (:'marco'::uuid, :'taglio'::uuid, :'anna'::uuid, :'anna'::uuid)::text,
  'stesso barbiere, stesso servizio, della cliente, creato da lei');
select is((select prezzo_centesimi from public.appuntamenti where id = :'secondo'), 2000,
  'il prezzo è quello del listino al momento dello spostamento (R-22)');
select is((select upper(periodo) from public.appuntamenti where id = :'secondo'), pg_temp.alle('11:30'),
  'la durata viene dal servizio');

-- Il nuovo orario può sovrapporsi al vecchio (spostare di un quarto d'ora) e cambiare barbiere.
select tests.come(:'anna');
select lives_ok(format('select public.sposta_appuntamento(%L, %L)', :'secondo', pg_temp.alle('11:15')),
  'spostare di un quarto d''ora, sovrapposto al vecchio');
select id as terzo from public.appuntamenti where sostituisce_id = :'secondo' \gset
select public.sposta_appuntamento(:'terzo', pg_temp.alle('11:15'), :'paolo') as quarto \gset
select is((select barbiere_id from public.appuntamenti where id = :'quarto'), :'paolo'::uuid,
  'stesso orario con un altro barbiere: si sposta (T2-04)');
select is((select count(*)::int from public.appuntamenti where cliente_id = :'anna' and stato = 'prenotato'), 1,
  'dopo tre spostamenti la cliente ha un solo appuntamento attivo');

-- ---------------------------------------------------------------------------------------------
-- Spostamenti rifiutati: il vecchio resta com'era.
select tests.come(:'bruno');
select pg_temp.prenota(:'marco', :'taglio', pg_temp.alle('15:00')) as di_bruno \gset
select throws_ok(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('16:00')),
  'P0001', 'Appuntamento non trovato', 'l''appuntamento di un altro cliente non si sposta');
select tests.come(:'anna');
select throws_ok(format('select public.sposta_appuntamento(%L, %L)', gen_random_uuid(), pg_temp.alle('16:00')),
  'P0001', 'Appuntamento non trovato', 'un appuntamento inesistente nemmeno');
select throws_ok(format('select public.sposta_appuntamento(%L, %L)', :'primo', pg_temp.alle('16:00')),
  'P0001', 'Questo appuntamento non si può più spostare', 'un appuntamento già annullato nemmeno');
select throws_ok(format('select public.sposta_appuntamento(%L, %L, %L)', :'quarto', pg_temp.alle('15:15'), :'marco'),
  '23P01', 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
  'verso un orario preso da un altro: 23P01 con il vincolo del barbiere');
select is((select pg_temp.dettaglio_di(format('select public.sposta_appuntamento(%L, %L, %L)', :'quarto', pg_temp.alle('15:15'), :'marco'))),
  '', 'senza il dettaglio di Postgres, che mostrerebbe l''appuntamento dell''altro cliente');
select throws_ok(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('13:30')),
  'P0001', 'Il barbiere non lavora in questo orario', 'fuori dalle fasce');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L, %L)', :'quarto', pg_temp.alle('16:00'), :'gino')),
  'servizio_non_disponibile', 'verso un barbiere che non fa il servizio');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('16:07'))),
  'orario_non_valido', 'fuori dal passo');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('16:00') + interval '30 seconds')),
  'orario_non_valido', 'con i secondi');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L, %L)', :'quarto', pg_temp.alle('16:00'), gen_random_uuid())),
  'servizio_non_disponibile', 'verso un barbiere che non esiste');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 10080;
select tests.come(:'anna');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('16:00'))),
  'troppo_presto', 'dentro il preavviso (qui di 7 giorni)');
select tests.come_amministratore();
update public.impostazioni_salone set minuti_preavviso = 30;
select tests.come(:'anna');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('11:15'))),
  'stesso_orario', 'stesso orario e stesso barbiere: niente da spostare');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, null)', :'quarto')),
  'orario_non_valido', 'senza orario');
select is((select (stato, lower(periodo), barbiere_id)::text from public.appuntamenti where id = :'quarto'),
  ('prenotato'::public.stato_appuntamento, pg_temp.alle('11:15'), :'paolo'::uuid)::text,
  'dopo tutti i rifiuti il vecchio è ancora prenotato, alla stessa ora');
select is((select count(*)::int from public.appuntamenti where sostituisce_id = :'quarto'), 0,
  'e nessun nuovo appuntamento è rimasto');

-- Con un altro appuntamento della cliente a quell'ora: 23P01 sul vincolo del cliente.
select pg_temp.prenota(:'marco', :'barba', pg_temp.alle('16:30')) as barba_anna \gset
select throws_ok(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('16:30')),
  '23P01', 'conflicting key value violates exclusion constraint "niente_sovrapposizioni_cliente"',
  'sovrapposto a un altro suo appuntamento: 23P01 con il vincolo del cliente');
select tests.come_amministratore();

-- Servizio disattivato nel frattempo: non si sposta (si disdice e basta).
update public.servizi set attivo = false where id = :'barba';
select tests.come(:'anna');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'barba_anna', pg_temp.alle('17:00'))),
  'servizio_non_disponibile', 'con il servizio disattivato lo spostamento è rifiutato');
select tests.come_amministratore();
update public.servizi set attivo = true where id = :'barba';

-- Barbiere disattivato nel frattempo, senza sceglierne un altro: rifiutato; con un altro sì.
update public.barbieri set attivo = false where id = :'paolo';
select tests.come(:'anna');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'quarto', pg_temp.alle('17:00'))),
  'servizio_non_disponibile', 'con il barbiere disattivato e senza sceglierne un altro');
select tests.come_amministratore();
update public.barbieri set attivo = true where id = :'paolo';

-- Oltre il limite di 3 ore (appuntamento messo dal salone fra un'ora): né spostare né disdire.
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'ugo', :'gino', :'barba', tstzrange(date_trunc('minute', now()) + interval '1 hour', null))
returning id as vicino \gset
select tests.come(:'ugo');
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'vicino', pg_temp.alle('10:00'))),
  'oltre_limite', 'oltre il limite non si sposta');
select is(pg_temp.hint_di(format('select public.annulla_appuntamento(%L)', :'vicino')),
  'oltre_limite', 'e non si disdice');
select tests.come_amministratore();
-- Senza limite di ore (vuoto) si sposta fino all'ultimo.
update public.impostazioni_salone set ore_limite_modifica = null;
select tests.come(:'ugo');
select lives_ok(format('select public.sposta_appuntamento(%L, %L)', :'vicino', pg_temp.alle('10:00')),
  'senza limite di ore lo stesso appuntamento si sposta');
select is((select modificabile_fino from public.miei_appuntamenti() where stato = 'prenotato'), pg_temp.alle('10:00'),
  'e modificabile_fino è l''inizio');
select tests.come_amministratore();
update public.impostazioni_salone set ore_limite_modifica = 3;

-- ---------------------------------------------------------------------------------------------
-- Colonne scritte solo dalle funzioni (R-19).
select tests.come(:'anna');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, sostituisce_id)
                          values (%L, %L, tstzrange(%L, null), %L)$$, :'marco', :'colore', pg_temp.alle('9:00', 1), :'primo'),
  '42501', null, 'il cliente non scrive sostituisce_id');
select throws_ok(format($$insert into public.appuntamenti (barbiere_id, servizio_id, periodo, motivo_annullamento)
                          values (%L, %L, tstzrange(%L, null), 'salone')$$, :'marco', :'colore', pg_temp.alle('9:00', 1)),
  '42501', null, 'né il motivo');
select tests.come_amministratore();
select throws_ok(format('insert into public.appuntamenti (barbiere_id, servizio_id, periodo, sostituisce_id) values (%L, %L, tstzrange(%L, null), %L)',
                        :'gino', :'barba', pg_temp.alle('9:00', 2), :'primo'),
  '23505', null, 'un appuntamento ha al massimo un sostituto');
select throws_ok(format('update public.appuntamenti set sostituisce_id = id where id = %L', :'quarto'),
  '23514', null, 'un appuntamento non sostituisce se stesso');

-- ---------------------------------------------------------------------------------------------
-- Disdetta e annullamenti del salone: il motivo.
select tests.come(:'anna');
select public.annulla_appuntamento(:'barba_anna');
select throws_ok(format('select public.annulla_appuntamento(%L)', :'di_bruno'),
  'P0001', 'Appuntamento non trovato', 'non si disdice l''appuntamento di un altro');
select throws_ok(format('select public.annulla_appuntamento(%L)', :'barba_anna'),
  'P0001', 'Questo appuntamento non si può più disdire', 'né due volte lo stesso');
select tests.come_amministratore();
select is((select motivo_annullamento::text from public.appuntamenti where id = :'barba_anna'), 'disdetta_cliente',
  'la disdetta del cliente scrive il motivo');
select tests.come(:'luigi');
update public.appuntamenti set stato = 'annullato' where id = :'di_bruno';
select tests.come_amministratore();
select is((select motivo_annullamento::text from public.appuntamenti where id = :'di_bruno'), 'salone',
  'un annullamento del proprietario senza motivo diventa salone');
select tests.come(:'luigi');
update public.appuntamenti set stato = 'prenotato' where id = :'di_bruno';
select tests.come_amministratore();
select is((select motivo_annullamento from public.appuntamenti where id = :'di_bruno'), null,
  'un appuntamento che torna attivo perde il motivo');
select tests.come(:'luigi');
select throws_ok(format('update public.appuntamenti set stato = %L where id = %L', 'prenotato', :'primo'),
  'P0001', 'Questo appuntamento è stato spostato: modifica quello nuovo',
  'uno spostato non torna attivo: il suo sostituto esiste già');
select throws_ok(format('update public.appuntamenti set stato = %L where id = %L', 'svolto', :'primo'),
  'P0001', 'Questo appuntamento è stato spostato: modifica quello nuovo', 'né svolto');
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
values (tests.crea_senza_app('Storico'), :'gino', :'barba', tstzrange(pg_temp.alle('9:00', 3), null), 'annullato')
returning id as storico \gset
select tests.come_amministratore();
select is((select motivo_annullamento::text from public.appuntamenti where id = :'storico'), 'salone',
  'il salone inserisce un appuntamento già annullato: motivo salone');
select throws_ok(format('update public.appuntamenti set motivo_annullamento = null where id = %L', :'storico'),
  '23514', null, 'un annullato ha sempre un motivo');

-- Il proprietario che sposta un suo appuntamento: il nuovo resta suo (non senza cliente).
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (:'luigi', :'gino', :'barba', tstzrange(pg_temp.alle('10:00', 3), null)) returning id as di_luigi \gset
select tests.come(:'luigi');
select public.sposta_appuntamento(:'di_luigi', pg_temp.alle('10:15', 3)) as di_luigi_nuovo \gset
select tests.come_amministratore();
select is((select cliente_id from public.appuntamenti where id = :'di_luigi_nuovo'), :'luigi'::uuid,
  'il proprietario sposta un suo appuntamento: il nuovo resta suo');
select tests.come(:'luigi');
select is((select count(*)::int from public.miei_appuntamenti()), 2,
  'e il proprietario in miei_appuntamenti vede solo i suoi, non quelli del salone');
select tests.come_amministratore();

-- ---------------------------------------------------------------------------------------------
-- Limite contro gli abusi (T2-06): 3 modifiche in 24 ore.
update public.impostazioni_salone set max_modifiche_giornaliere = 3;
select tests.come(:'eva');
select pg_temp.prenota(:'marco', :'barba', pg_temp.alle('9:00', 1)) as e1 \gset
select public.annulla_appuntamento(:'e1');
select pg_temp.prenota(:'marco', :'barba', pg_temp.alle('9:15', 1)) as e2 \gset
select is(pg_temp.hint_di(format('select public.sposta_appuntamento(%L, %L)', :'e2', pg_temp.alle('9:30', 1))),
  'troppe_modifiche', 'prenota, disdice, prenota: il quarto passo (spostare) è fermato');
select is(pg_temp.hint_di(format('select pg_temp.prenota(%L, %L, %L)', :'paolo', :'taglio', pg_temp.alle('10:00', 1))),
  'troppe_modifiche', 'anche una prenotazione nuova');
select throws_ok(format('select public.sposta_appuntamento(%L, %L)', :'e2', pg_temp.alle('9:30', 1)),
  'P0001', 'Hai fatto troppe modifiche nelle ultime 24 ore: chiama o scrivi al salone', 'con un messaggio in italiano');
select lives_ok(format('select public.annulla_appuntamento(%L)', :'e2'), 'la disdetta non si ferma mai (R-07)');
select tests.come_amministratore();
select lives_ok(format('insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo) values (%L, %L, %L, tstzrange(%L, null))',
                       :'eva', :'paolo', :'taglio', pg_temp.alle('10:00', 1)),
  'il salone prenota per lei senza limite');
select is(private.modifiche_recenti(:'eva'), 4, 'contate: due prenotazioni e due disdette sue, non quella del salone');
-- Uno spostamento conta una volta sola (il nuovo appuntamento), non due.
select is(private.modifiche_recenti(:'anna'), 6,
  'anna: due prenotazioni, tre spostamenti e una disdetta');
-- Confini delle 24 ore, con il limite a 1: una prenotazione di 24 ore fa esatte non conta più,
-- una di 24 ore meno un secondo sì.
update public.impostazioni_salone set max_modifiche_giornaliere = 1;
update public.appuntamenti set creato_il = now() - interval '24 hours' where cliente_id = :'eva';
update public.appuntamenti set annullato_il = now() - interval '24 hours' where cliente_id = :'eva' and stato = 'annullato';
select tests.come(:'eva');
select lives_ok(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'colore', pg_temp.alle('15:00', 1)),
  'limite 1: quello che è successo 24 ore fa esatte non conta più');
select tests.come_amministratore();
update public.appuntamenti set creato_il = now() - interval '24 hours' + interval '1 second'
where cliente_id = :'eva' and servizio_id = :'colore';
select tests.come(:'eva');
select is(pg_temp.hint_di(format('select pg_temp.prenota(%L, %L, %L)', :'marco', :'taglio', pg_temp.alle('17:00', 1))),
  'troppe_modifiche', 'limite 1: una prenotazione di 24 ore meno un secondo fa conta ancora');
select tests.come_amministratore();
update public.impostazioni_salone set max_modifiche_giornaliere = 10;

-- ---------------------------------------------------------------------------------------------
-- Appuntamenti del cliente.
update public.barbieri set attivo = false where id = :'paolo';
select tests.come(:'anna');
select is((select count(*)::int from public.miei_appuntamenti()),
  (select count(*)::int from public.appuntamenti where cliente_id = :'anna'),
  'miei_appuntamenti: tutti quelli della cliente, annullati compresi');
select is((select count(*)::int from public.miei_appuntamenti() m join public.appuntamenti a using (id)
           where a.cliente_id is distinct from :'anna'), 0, 'e nessuno di altri');
select is((select barbiere_nome || ' ' || barbiere_attivo from public.miei_appuntamenti() where id = :'quarto'),
  'Paolo false', 'con il nome del barbiere anche se disattivato');
select is((select modificabile_fino from public.miei_appuntamenti() where id = :'quarto'),
  pg_temp.alle('08:15'), 'modificabile fino a 3 ore prima');
select is((select modificabile_fino from public.miei_appuntamenti() where id = :'primo'), null,
  'un annullato non è modificabile');
select is((select motivo_annullamento::text || ' ' || sostituisce_id::text from public.miei_appuntamenti() where id = :'secondo'),
  'spostato ' || :'primo', 'con il motivo e l''appuntamento sostituito, per lo storico');
select results_eq('select id from public.miei_appuntamenti()',
  format('select id from public.appuntamenti where cliente_id = %L order by lower(periodo) desc, id', :'anna'),
  'dal più recente al più vecchio');
select tests.come_amministratore();
update public.barbieri set attivo = true where id = :'paolo';

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati ed eliminazione dell'account.
select tests.come(:'anna');
select is((select e -> 'motivo_annullamento' from jsonb_array_elements(public.esporta_miei_dati() -> 'appuntamenti') e
           where e ->> 'stato' = 'annullato' and e ->> 'motivo_annullamento' = 'disdetta_cliente'),
  '"disdetta_cliente"'::jsonb, 'lo scarico dei dati contiene il motivo dell''annullamento');
select public.elimina_account();
select tests.come_amministratore();
select is((select motivo_annullamento::text from public.appuntamenti where id = :'quarto'), 'account_eliminato',
  'eliminando l''account, i futuri si annullano con motivo account_eliminato');
select is((select motivo_annullamento::text from public.appuntamenti where id = :'barba_anna'), 'disdetta_cliente',
  'e i motivi già scritti restano');

select * from finish();
rollback;
