-- Priorità delle email oltre il tetto (migrazione 0042, revisione critica della PR 8): una chiusura
-- con cinque clienti e un tetto di due email. L'anteprima dice come arriva l'avviso a ognuno e chi
-- chiamare; il lotto del postino mette prima chi non ha telefoni e poi l'appuntamento più vicino;
-- prenota_email rinuncia all'email che domani alle 8 arriverebbe dopo l'inizio dell'appuntamento;
-- il riepilogo non conta "in invio" un messaggio che partirà dopo l'appuntamento.
begin;
set local timezone = 'Europe/Rome';
\ir ../aiuti.psql
delete from private.email_di_righe_tolte;
select tests.svuota_salone();

select plan(14);

-- Un appuntamento di Marco per un cliente, da adesso più alcune ore (sempre prima di domani alle 8)
-- o a un giorno lontano.
create function pg_temp.appuntamento(cliente uuid, barbiere uuid, servizio uuid, inizio timestamptz)
returns uuid
language sql
as $$
  insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
  values (cliente, barbiere, servizio, tstzrange(inizio, null))
  returning id
$$;

select tests.crea_utente('anna@example.com', '{"nome": "Anna", "cognome": "Rossi"}') as anna \gset
select tests.crea_utente('bruno@example.com', '{"nome": "Bruno", "cognome": "Verdi"}') as bruno \gset
select tests.crea_utente('carla@example.com', '{"nome": "Carla", "cognome": "Neri"}') as carla \gset
select tests.crea_utente('dario@example.com', '{"nome": "Dario", "cognome": "Gialli"}') as dario \gset
select tests.crea_utente('elena@example.com', '{"nome": "Elena", "cognome": "Blu"}') as elena \gset
select tests.crea_utente('luigi@example.com', '{"nome": "Luigi", "cognome": "Galluccio"}') as luigi \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
insert into public.barbieri (nome, ordine) values ('Marco', 1) returning id as marco \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (:'marco', :'taglio');
update public.impostazioni_salone set fuso_orario = 'Europe/Rome', email_al_giorno = 2;
-- Solo Anna ha un telefono: gli altri hanno solo l'email (il sito, o l'app senza notifiche).
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (:'anna', 'ExponentPushToken[anna-priorita]', 'ios');

select date_trunc('minute', now()) as adesso \gset
select pg_temp.appuntamento(:'anna', :'marco', :'taglio', (:'adesso')::timestamptz + interval '3 hours') as a_anna \gset
select pg_temp.appuntamento(:'carla', :'marco', :'taglio', (:'adesso')::timestamptz + interval '2 hours') as a_carla \gset
select pg_temp.appuntamento(:'dario', :'marco', :'taglio', (:'adesso')::timestamptz + interval '4 hours') as a_dario \gset
select pg_temp.appuntamento(:'elena', :'marco', :'taglio', (:'adesso')::timestamptz + interval '5 hours') as a_elena \gset
select pg_temp.appuntamento(:'bruno', :'marco', :'taglio', ((current_date + 5) + time '10:00') at time zone 'Europe/Rome') as a_bruno \gset
delete from private.coda_notifiche;

-- ---------------------------------------------------------------------------------------------
-- Anteprima: due email oggi (Carla e Dario, i più vicini senza telefono), Bruno domani alle 8,
-- Elena da chiamare (domani alle 8 il suo appuntamento è passato), Anna con la notifica.

select tests.come(:'luigi');
select public.anteprima_chiusura(null, (:'adesso')::timestamptz + interval '1 hour',
  (current_date + 7)::timestamp at time zone 'Europe/Rome') as ant \gset
select results_eq(format($$select e ->> 'cliente', e ->> 'avviso' from json_array_elements(%L::json -> 'appuntamenti') e$$, :'ant'),
  $$values ('Carla N.', 'email'), ('Anna R.', 'notifica'), ('Dario G.', 'email'), ('Elena B.', 'nessuno'), ('Bruno V.', 'email_domani')$$,
  'come arriva l''avviso a ognuno');
select results_eq(format($$select (j ->> 'email')::int, (j ->> 'email_oggi')::int, (j ->> 'email_domani')::int, (j ->> 'da_chiamare')::int
    from (select %L::json as j) x$$, :'ant'),
  $$values (5, 2, 1, 1)$$, 'cinque email: due oggi, una domani, l''email di Anna non serve più domani; una persona da chiamare');

select public.chiudi_e_annulla(null, (:'adesso')::timestamptz + interval '1 hour',
  (current_date + 7)::timestamp at time zone 'Europe/Rome', 'Lutto in famiglia') as ch \gset

-- ---------------------------------------------------------------------------------------------
-- Il lotto: prima chi non ha telefoni, per appuntamento più vicino; poi chi ha la notifica.

select tests.come_amministratore();
select is((select count(*)::int from private.coda_notifiche where tipo = 'annullata_per_chiusura'), 5, 'cinque messaggi');
create temp table lotto as
select l.* from private.prendi_lotto(100) with ordinality as l(id, presa, tipo, appuntamento_id, inizio, fine, servizio,
  barbiere, fuso_orario, tentativi, dispositivi, email, salone_indirizzo, salone_citta, salone_telefono, cliente, serie, n);
select is((select array_agg(appuntamento_id order by n) from lotto),
  array[:'a_carla', :'a_dario', :'a_elena', :'a_bruno', :'a_anna']::uuid[],
  'ordine del lotto: Carla, Dario, Elena, Bruno (senza telefono), poi Anna');
select ok((select bool_and(not (to_jsonb(l)::text ~* 'lutto')) from lotto l), 'mai il motivo');

-- Il postino prova le email in quest'ordine.
select is((select esito from lotto l, private.prenota_email(l.id, l.presa) where l.appuntamento_id = :'a_carla'), 'invia', 'Carla: parte');
select is((select esito from lotto l, private.prenota_email(l.id, l.presa) where l.appuntamento_id = :'a_dario'), 'invia', 'Dario: parte');
select is((select esito from lotto l, private.prenota_email(l.id, l.presa) where l.appuntamento_id = :'a_elena'), 'rinuncia',
  'Elena: tetto pieno e domani alle 8 sarebbe tardi, si rinuncia');
select results_eq(format($$select p.esito, p.riprova_il from lotto l, private.prenota_email(l.id, l.presa) p where l.appuntamento_id = %L$$, :'a_bruno'),
  $$values ('domani', ((current_date + 1) + time '08:00') at time zone 'Europe/Rome')$$, 'Bruno: domani alle 8');
select is((select esito from lotto l, private.prenota_email(l.id, l.presa) where l.appuntamento_id = :'a_anna'), 'rinuncia',
  'Anna: ha già la notifica, l''email domani sarebbe dopo l''appuntamento');
select is(private.email_inviate_il(current_date), 2, 'contate due email');

-- Gli esiti come li chiude il postino: Elena senza nessun canale (fallita), Bruno a domani, Anna
-- con la push, Dario ancora in invio. Carla rimandata a domani mattina, come faceva il postino
-- prima della revisione: il suo appuntamento è oggi.
select private.segna_fallita(l.id, l.presa, 'email oltre il tetto del giorno', false) from lotto l where l.appuntamento_id = :'a_elena';
select private.rimanda(l.id, l.presa, '[]'::jsonb, false, ((current_date + 1) + time '08:00') at time zone 'Europe/Rome')
from lotto l where l.appuntamento_id = :'a_bruno';
select private.segna_inviata(l.id, l.presa, '[]'::jsonb) from lotto l where l.appuntamento_id = :'a_anna';
select private.rimanda(l.id, l.presa, '[]'::jsonb, false, ((current_date + 1) + time '08:00') at time zone 'Europe/Rome')
from lotto l where l.appuntamento_id = :'a_carla';

-- ---------------------------------------------------------------------------------------------
-- Riepilogo: "in invio" solo chi riceverà il messaggio prima dell'appuntamento.

select tests.come(:'luigi');
select results_eq(format($$select e ->> 'nome', e ->> 'stato' from json_array_elements(public.riepilogo_chiusura(%L) -> 'appuntamenti') e$$, :'ch'),
  $$values ('Carla Neri', 'da_chiamare'), ('Anna Rossi', 'avvisato'), ('Dario Gialli', 'in_invio'),
           ('Elena Blu', 'da_chiamare'), ('Bruno Verdi', 'in_invio')$$,
  'Carla (email dopo l''appuntamento) ed Elena (nessun avviso) da chiamare, Bruno in invio per domani');
select is((public.riepilogo_chiusura(:'ch') -> 'conteggi')::jsonb,
  '{"avvisati": 3, "riprenotato": 0, "da_chiamare": 2, "anonimi": 0}'::jsonb, 'i conteggi');

-- Il tetto a zero: anche l'anteprima lo sa (nessuna email oggi).
select tests.come_amministratore();
update public.impostazioni_salone set email_al_giorno = 0;
select tests.come(:'luigi');
select is((public.anteprima_chiusura(null, (:'adesso')::timestamptz + interval '1 hour',
  (current_date + 8)::timestamp at time zone 'Europe/Rome') ->> 'totale')::int, 0,
  'dopo la chiusura non resta niente da annullare');

select * from finish();
rollback;
