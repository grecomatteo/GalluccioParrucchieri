-- 0101 · Registro degli errori dell'app (T1-16, T6-03; tappa 6, PR 1).
--
-- L'app dice "qualcosa non ha funzionato" al cliente e, da qui, anche a noi: codice, schermata,
-- versione, sistema e minuto. Non scrive chi né da quale telefono, mai un testo libero: codice e schermata
-- sono elenchi chiusi, versione e sistema hanno un formato fisso, e un valore diverso è rifiutato.
-- È a perdere: se il registro è pieno o non risponde l'app non se ne accorge.
--
-- I tetti sono in tutto e per codice, non per telefono: contare per telefono vorrebbe dire riconoscerlo.

-- Elenchi chiusi. Sono tipi e non tabelle, così l'app li ha dai tipi generati e un codice sbagliato non
-- si compila. Un valore in più si aggiunge con "alter type … add value" in una migrazione.
create type public.codice_errore_app as enum (
  'rete', 'tempo_scaduto', 'server', 'risposta_illeggibile', 'permesso_negato', 'rifiuto_inatteso',
  'troppe_richieste', 'accesso', 'sessione', 'avvio', 'schermata_rotta', 'codice', 'archivio', 'foto',
  'fotocamera', 'calendario', 'notifiche', 'scarico_dati', 'collegamento', 'aggiornamento', 'sconosciuto');
comment on type public.codice_errore_app is
  '0101: che cosa si è rotto nell''app. Elenco chiuso: significato di ogni valore in docs/guida/backend.md.';

-- Le rotte dell'app senza i gruppi e con il nome del parametro al posto del valore: /lavori/[id], mai
-- l'identificativo. "altra" è una schermata nata dopo questa migrazione.
create type public.schermata_app as enum (
  'altra',
  '/', '/accesso', '/accesso/codice', '/accesso/email', '/accesso/password', '/accesso/registrazione',
  '/agenda', '/agenda/[id]', '/agenda/fine-giornata', '/agenda/nuovo', '/appuntamenti',
  '/appuntamenti/[id]', '/appuntamenti/sposta', '/appuntamenti/spostato', '/avvisi', '/avvisi/[id]',
  '/avvisi/nuovo', '/avvisi/pronti/[tipo]', '/carta', '/clienti', '/clienti/[id]', '/clienti/collega',
  '/clienti/leggi-qr', '/clienti/prenota', '/disiscrizione', '/i-tuoi-avvisi', '/i-tuoi-avvisi/[id]',
  '/i-tuoi-avvisi/scelte', '/informativa', '/lavori', '/lavori/[id]', '/notifiche', '/prenota',
  '/prenota/confermato', '/prenota/orario', '/profilo', '/profilo/dati', '/profilo/notifiche', '/salone',
  '/salone/accessi', '/salone/account', '/salone/avvisi', '/salone/barbieri', '/salone/barbieri/[id]',
  '/salone/barbieri/nuovo', '/salone/calendari', '/salone/carta', '/salone/chiusure',
  '/salone/chiusure/[id]', '/salone/chiusure/nuova', '/salone/contatti', '/salone/foto',
  '/salone/foto/[id]', '/salone/foto/nuova', '/salone/foto/tipi', '/salone/numeri', '/salone/orari',
  '/salone/orari/periodo', '/salone/orari/settimana', '/salone/persona', '/salone/regole',
  '/salone/servizi', '/salone/servizi/[id]', '/salone/servizi/nuovo', '/salone/vetrina',
  '/salone/vetrina/[id]', '/salone/vetrina/nuovo', '/salone/vetrina/ordine', '/salone/vetrina/reparti',
  '/termini', '/vetrina');
comment on type public.schermata_app is
  '0101: schermata su cui è successo l''errore, come rotta dell''app. "altra" se non è in elenco.';

create table private.errori_app (
  id bigint generated always as identity primary key,
  minuto timestamptz not null,
  codice public.codice_errore_app not null,
  schermata public.schermata_app not null,
  versione text not null,
  sistema text not null
);
create index errori_app_minuto_idx on private.errori_app (minuto, codice);
alter table private.errori_app enable row level security;
revoke all on table private.errori_app from public, anon, authenticated;
comment on table private.errori_app is
  'Errori dell''app (0101): che cosa, dove, con quale versione e sistema, in quale minuto. Non contiene dati che dicono chi è e non lo colleghiamo a nessuno. Dopo 24 ore resta solo il giorno, dopo 30 giorni si cancella (private.pulisci_errori_app).';
comment on column private.errori_app.minuto is
  'Arrotondata al minuto, e al giorno dopo le prime 24 ore: accostata al registro degli accessi, che ha email e indirizzo IP, potrebbe far capire di chi è un errore.';
comment on column private.errori_app.versione is
  'La versione del codice in esecuzione, che cresce anche con un aggiornamento rapido. La versione minima (0100) si confronta invece con quella nativa, scaricata dallo store.';

-- I tetti, in un posto solo: li usano chi scrive e l'allarme. Quello del giorno per codice lascia posto
-- agli altri quando uno solo si ripete per ore; quello in tutto tiene il registro sotto le 150.000 righe
-- anche se qualcuno prova a riempirlo per un mese intero.
create function private.tetti_errori_app(
  out minuto_codice integer, out minuto_tutti integer, out giorno_codice integer, out giorno_tutti integer)
language sql
immutable
set search_path = ''
as $$ select 20, 60, 1000, 5000 $$;
revoke all on function private.tetti_errori_app() from public, anon, authenticated;

create function public.registra_errore(
  codice public.codice_errore_app, schermata public.schermata_app, versione text, sistema text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  adesso constant timestamptz := date_trunc('minute', now());
  pieno boolean;
begin
  if codice is null or schermata is null
     or coalesce(versione !~ '^(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}$', true)
     -- Del sistema basta il primo numero: con quelli dopo si distinguerebbero meglio i telefoni.
     or coalesce(sistema !~ '^(web|(ios|android) [1-9][0-9]{0,2})$', true) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  -- Senza lock, di proposito: tante sessioni insieme possono superare il tetto di qualche riga, ma non
  -- si aspettano mai tra loro e non tengono occupate le connessioni che servono a prenotare.
  select count(*) filter (where e.minuto = adesso) >= t.minuto_tutti
      or count(*) filter (where e.minuto = adesso and e.codice = registra_errore.codice) >= t.minuto_codice
      or count(*) filter (where e.codice = registra_errore.codice) >= t.giorno_codice
      or count(*) >= t.giorno_tutti
    into pieno
  from private.tetti_errori_app() t
  left join private.errori_app e on e.minuto > adesso - interval '1 day'
  group by t.minuto_codice, t.minuto_tutti, t.giorno_codice, t.giorno_tutti;
  if pieno then
    return false;
  end if;

  -- Un errore perso in uno spegnimento non è un problema: non si aspetta il disco.
  perform set_config('synchronous_commit', 'off', true);
  insert into private.errori_app (minuto, codice, schermata, versione, sistema)
  values (adesso, registra_errore.codice, registra_errore.schermata, registra_errore.versione, registra_errore.sistema);
  return true;
end;
$$;
comment on function public.registra_errore(public.codice_errore_app, public.schermata_app, text, text) is
  '0101: annota un errore dell''app, senza scrivere chi. Vero se annotato, falso oltre i tetti di private.tetti_errori_app. Errore: parametri_non_validi.';
revoke all on function public.registra_errore(public.codice_errore_app, public.schermata_app, text, text) from public;
grant execute on function public.registra_errore(public.codice_errore_app, public.schermata_app, text, text) to anon, authenticated;

-- Per l'allarme. Tre domande diverse: un guasto di tanti adesso (15 minuti); un difetto nostro, che in
-- un salone solo può voler dire pochi errori al giorno (24 ore); il registro pieno, che da lì in poi non
-- vede più niente e quindi non può mai dire "tutto a posto".
create function private.picco_errori_app(
  adesso timestamptz, out quanti integer, out codice public.codice_errore_app, out quanti_codice integer,
  out difetti integer, out difetto public.codice_errore_app, out pieno text)
language sql
stable
security definer
set search_path = ''
as $$
  with gruppi as (
    select e.codice, count(*)::integer as giorno,
      (count(*) filter (where e.minuto > adesso - interval '15 minutes'))::integer as ora,
      e.codice in ('avvio', 'schermata_rotta', 'codice', 'risposta_illeggibile') as nostro
    from private.errori_app e
    where e.minuto > adesso - interval '1 day'
    group by e.codice
  )
  select
    coalesce(sum(g.ora) filter (where g.codice <> 'rete'), 0)::integer,
    (array_agg(g.codice order by g.ora desc, g.codice) filter (where g.codice <> 'rete' and g.ora > 0))[1],
    coalesce(max(g.ora) filter (where g.codice <> 'rete'), 0),
    coalesce(sum(g.giorno) filter (where g.nostro), 0)::integer,
    (array_agg(g.codice order by g.giorno desc, g.codice) filter (where g.nostro))[1],
    case when sum(g.giorno) >= max(t.giorno_tutti) then 'tutto'
      else (array_agg(g.codice::text order by g.giorno desc, g.codice)
        filter (where g.codice <> 'rete' and g.giorno >= t.giorno_codice))[1] end
  from private.tetti_errori_app() t left join gruppi g on true
$$;
comment on function private.picco_errori_app(timestamptz) is
  '0101: per l''allarme di controlli.sh. Errori degli ultimi 15 minuti con il più frequente ("rete" non conta: è il telefono di chi è in galleria); difetti sicuri dell''app in 24 ore; se il registro del giorno è pieno, "tutto" o il codice che ha finito il suo posto.';
revoke all on function private.picco_errori_app(timestamptz) from public, anon, authenticated;

create function private.pulisci_errori_app()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolti integer;
begin
  delete from private.errori_app where minuto < now() - interval '30 days';
  get diagnostics tolti = row_count;
  -- Il minuto serve ai tetti e all'allarme, che guardano 24 ore. Dopo resta solo il giorno: così non si
  -- accosta più al registro degli accessi.
  update private.errori_app e
  set minuto = date_trunc('day', e.minuto, i.fuso_orario)
  from public.impostazioni_salone i
  where e.minuto < now() - interval '1 day' and e.minuto <> date_trunc('day', e.minuto, i.fuso_orario);
  return tolti;
end;
$$;
comment on function private.pulisci_errori_app() is
  '0101: toglie gli errori dell''app più vecchi di 30 giorni e di quelli oltre le 24 ore tiene solo il giorno. La lancia ogni notte pulizia-registro.sh.';
revoke all on function private.pulisci_errori_app() from public, anon, authenticated;
