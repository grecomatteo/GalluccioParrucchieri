-- 0042 · Il tetto giornaliero delle email delle notifiche (tappa 3, PR 8; revisione del piano B6).
--
-- Sweego gratuito spedisce 100 email al giorno, condivise con i codici di Auth. Il postino ne usa
-- al più impostazioni_salone.email_al_giorno (60) per giorno locale del salone: oltre, la push
-- parte subito e l'email il mattino dopo alle 8. Così una chiusura grande non lascia i clienti
-- nuovi senza il codice di registrazione.
--
-- Il conteggio è uno solo, private.email_inviate_il (0035), lo stesso dell'anteprima della
-- chiusura: conta le righe della coda con email_inviata_il nel giorno. Il postino "prenota" la
-- spedizione con prenota_email subito prima di provarla, sotto un lock consultivo: due postini in
-- parallelo (durante un aggiornamento) non sforano il tetto. Una prenotazione resta anche se
-- l'invio poi fallisce: l'email può essere partita comunque (tempo scaduto dopo DATA) e contarla
-- in più tiene la quota di Auth al sicuro. Un nuovo tentativo dello stesso messaggio nello stesso
-- giorno riusa la sua prenotazione.

create function private.prenota_email(notifica_id bigint, presa uuid)
returns table (esito text, riprova_il timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  oggi date;
  inizio_oggi timestamptz;
  riga record;
begin
  -- Un postino per volta conta e prenota: il conteggio e la scrittura stanno sotto lo stesso lock.
  -- Nessun'altra funzione prende questo lock, e qui si blocca solo la riga della coda: niente stalli
  -- con l'ordine telefoni → coda di segna_inviata e simili.
  perform pg_advisory_xact_lock(hashtext('private.prenota_email'));

  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;
  inizio_oggi := oggi::timestamp at time zone imp.fuso_orario;

  select c.email_inviata_il, c.previsto_il into riga
  from private.coda_notifiche c
  where c.id = prenota_email.notifica_id and c.stato = 'in_invio' and c.presa = prenota_email.presa
    and not c.email_fatta
  for update;
  if not found then
    return query select 'presa_non_valida'::text, null::timestamptz;
    return;
  end if;

  -- Nuovo tentativo dello stesso messaggio oggi: è già contato.
  if riga.email_inviata_il >= inizio_oggi then
    return query select 'invia'::text, null::timestamptz;
    return;
  end if;

  if private.email_inviate_il(oggi) >= imp.email_al_giorno then
    -- Un messaggio che aspetta da tre giorni (tetto a zero, coda enorme) non aspetta per sempre:
    -- il postino chiude l'email come non spedita e la riga per quello che è riuscito.
    if riga.previsto_il < now() - interval '3 days' then
      return query select 'rinuncia'::text, null::timestamptz;
      return;
    end if;
    -- Domani alle 8, ora del salone (le 8 esistono anche nei giorni del cambio dell'ora).
    return query select 'domani'::text, ((oggi + 1)::timestamp + time '08:00') at time zone imp.fuso_orario;
    return;
  end if;

  update private.coda_notifiche c set email_inviata_il = now() where c.id = prenota_email.notifica_id;
  return query select 'invia'::text, null::timestamptz;
end;
$$;

comment on function private.prenota_email(bigint, uuid) is
  'Postino (0042): conta l''email nel tetto del giorno prima di spedirla, o dice quando riprovare.';
revoke all on function private.prenota_email(bigint, uuid) from public, anon, authenticated;
grant execute on function private.prenota_email(bigint, uuid) to postino;

-- Rimanda l'email con l'ora a cui riprovare (domani mattina per il tetto). Come la 0028: la riga
-- torna in attesa senza contare un tentativo, i ticket della push riuscita si salvano. Senza ora,
-- fra un minuto come prima. Mai prima di un minuto, anche con un'ora passata o assurda.
create function private.rimanda(
  notifica_id bigint,
  presa uuid,
  ricevute jsonb,
  push_riuscita boolean,
  dopo timestamptz
)
returns private.stato_notifica
language plpgsql
security definer
set search_path = ''
as $$
declare
  bloccati uuid[];
  nuovo private.stato_notifica;
begin
  if ricevute is null or jsonb_typeof(ricevute) <> 'array' then
    raise exception 'Ricevute non valide: serve un array' using errcode = '22023';
  end if;
  if dopo > now() + interval '2 days' then
    raise exception 'Ora di ripartenza troppo lontana' using errcode = '22023';
  end if;

  select coalesce(array_agg(d.id), '{}') into bloccati
  from (
    select dn.id from public.dispositivi_notifiche dn
    where dn.id in (
      select r.dispositivo_id from jsonb_to_recordset(ricevute) as r (dispositivo_id uuid, ticket text)
    )
    order by dn.id
    for key share
  ) d;

  update private.coda_notifiche c
  set push_fatta = c.push_fatta or coalesce(push_riuscita, false),
      stato = 'in_attesa',
      invia_dopo = greatest(now() + interval '1 minute', coalesce(rimanda.dopo, now())),
      preso_il = null,
      presa = null,
      errore = case when rimanda.dopo is null then 'email rimandata' else 'email rimandata: tetto del giorno' end
  where c.id = rimanda.notifica_id and c.stato = 'in_invio' and c.presa = rimanda.presa
  returning c.stato into nuovo;
  if nuovo is null then
    return null;
  end if;

  insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
  select r.ticket, rimanda.notifica_id, r.dispositivo_id
  from jsonb_to_recordset(ricevute) as r (dispositivo_id uuid, ticket text)
  where r.dispositivo_id = any (bloccati)
    and r.ticket ~ '^[A-Za-z0-9-]{1,100}$'
  on conflict (ticket) do nothing;
  return nuovo;
end;
$$;

revoke all on function private.rimanda(bigint, uuid, jsonb, boolean, timestamptz) from public, anon, authenticated;
grant execute on function private.rimanda(bigint, uuid, jsonb, boolean, timestamptz) to postino;

-- La versione a quattro argomenti resta per il postino di prima (fra la migrazione e l'immagine
-- nuova): chiama quella nuova senza ora.
create or replace function private.rimanda(notifica_id bigint, presa uuid, ricevute jsonb, push_riuscita boolean)
returns private.stato_notifica
language sql
security definer
set search_path = ''
as $$
  select private.rimanda(notifica_id, presa, ricevute, push_riuscita, null::timestamptz)
$$;
