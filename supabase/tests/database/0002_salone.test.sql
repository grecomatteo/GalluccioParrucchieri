-- Dati del salone: chi legge e chi modifica impostazioni, barbieri, servizi, orari e chiusure.
begin;
\ir ../aiuti.psql
select tests.svuota_salone();

select plan(20);

select tests.crea_utente('anna@example.com') as anna \gset
select tests.crea_utente('luigi@example.com') as luigi \gset
select tests.crea_utente('marco@example.com') as marco_utente \gset
select tests.assegna_ruolo(:'luigi', 'proprietario');
select tests.assegna_ruolo(:'marco_utente', 'barbiere');

insert into public.barbieri (nome) values ('Marco') returning id as marco \gset
select tests.collega_barbiere(:'marco', :'marco_utente');
insert into public.barbieri (nome, attivo) values ('Ex barbiere', false);
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Taglio', 30, 1800) returning id as taglio \gset
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, attivo) values ('Vecchio', 30, 1000, false);
insert into public.chiusure (periodo, motivo) values (tstzrange(now() + interval '10 days', now() + interval '11 days'), 'Ferie');
insert into public.chiusure (barbiere_id, periodo, motivo) values (:'marco', tstzrange(now() + interval '3 days', now() + interval '4 days'), 'Visita');
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (:'marco', 2, '09:00', '13:00');

-- Vincoli
select throws_ok(
  format($$insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (%L, 2, '12:00', '15:00')$$, :'marco'),
  '23P01', null, 'due fasce orarie sovrapposte dello stesso barbiere sono rifiutate');
select lives_ok(
  format($$insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (%L, 2, '15:00', '19:00')$$, :'marco'),
  'una seconda fascia dopo la pausa è accettata');
select throws_ok($$update public.impostazioni_salone set fuso_orario = 'Marte/Base'$$, '23514', null,
  'un fuso orario inesistente è rifiutato');
select throws_ok($$insert into public.impostazioni_salone default values$$, '23505', null,
  'le impostazioni restano una sola riga');

-- Visitatore
select tests.come_anonimo();
select results_eq('select nome from public.barbieri', $$values ('Marco')$$, 'il visitatore vede solo i barbieri attivi');
select results_eq('select nome from public.servizi', $$values ('Taglio')$$, 'il visitatore vede solo i servizi attivi');
select is((select count(*)::int from public.orari_settimanali), 0, 'il visitatore non vede le fasce dei barbieri (0043)');
select is((select count(*)::int from public.impostazioni_salone), 1, 'il visitatore vede le impostazioni');
select lives_ok('select * from public.barbieri', 'il visitatore legge i barbieri con select *');
select throws_ok('select * from private.account_barbieri', '42501', null, 'l''account del barbiere non è esposto');
select throws_ok('select * from public.chiusure', '42501', null, 'il visitatore non vede le chiusure');
select tests.come_amministratore();

-- Cliente
select tests.come(:'anna');
select is_empty('select id from public.chiusure', 'il cliente non vede le chiusure (il motivo può essere personale)');
select throws_ok($$insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Gratis', 30, 0)$$,
  '42501', null, 'il cliente non crea servizi');
update public.servizi set prezzo_centesimi = 1 where id = :'taglio';
update public.impostazioni_salone set giorni_prenotabili = 365;
delete from public.barbieri where id = :'marco';
select tests.come_amministratore();
select results_eq(
  format('select s.prezzo_centesimi, i.giorni_prenotabili, (select count(*)::int from public.barbieri where id = %L) from public.servizi s, public.impostazioni_salone i where s.id = %L', :'marco', :'taglio'),
  $$values (1800, 60, 1)$$,
  'il cliente non cambia prezzi, impostazioni né barbieri');

-- Barbiere
select tests.come(:'marco_utente');
select results_eq('select barbiere_id is null from public.chiusure order by lower(periodo)', $$values (false), (true)$$,
  'il barbiere vede le proprie assenze e le chiusure del salone (senza motivo, 0035)');
select tests.come_amministratore();

-- Proprietario
select tests.come(:'luigi');
select is((select count(*)::int from public.barbieri), 2, 'il proprietario vede anche i barbieri disattivati');
select is((select count(*)::int from public.servizi), 2, 'il proprietario vede anche i servizi disattivati');
select lives_ok(format('update public.servizi set prezzo_centesimi = 2000 where id = %L', :'taglio'),
  'il proprietario cambia un prezzo');
select lives_ok($$update public.impostazioni_salone set ore_limite_modifica = 24$$,
  'il proprietario cambia il limite per disdire');
select tests.come_amministratore();
select results_eq(
  format('select s.prezzo_centesimi, i.ore_limite_modifica from public.servizi s, public.impostazioni_salone i where s.id = %L', :'taglio'),
  $$values (2000, 24)$$, 'le modifiche del proprietario sono salvate');

select * from finish();
rollback;
