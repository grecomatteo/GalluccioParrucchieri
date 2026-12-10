-- Tappa 2, PR 2: spostare un appuntamento, elencare gli appuntamenti del cliente, limite contro
-- gli abusi (decisioni T2-04, T2-06; revisione del piano R-06, R-07, R-19, R-22).
--
-- Ordine dei lock, per ogni funzione che scrive appuntamenti (vedi la 0020): prima le righe di
-- profili (for key share, contro elimina_account che le blocca for update), poi il lock del
-- cliente, poi quelli dei barbieri in ordine di id, e solo dopo si leggono for update e si
-- scrivono le righe di appuntamenti. Così spostamenti, disdette, prenotazioni ed eliminazione
-- dell'account si aspettano in fila invece di finire in stallo (40P01).

-- ---------------------------------------------------------------------------------------------
-- Colonne nuove.
create type public.motivo_annullamento as enum
  ('disdetta_cliente', 'spostato', 'salone', 'account_eliminato');

alter table public.appuntamenti
  add column motivo_annullamento public.motivo_annullamento,
  add column sostituisce_id uuid references public.appuntamenti (id) on delete set null,
  add constraint non_sostituisce_se_stesso check (sostituisce_id <> id);

-- Gli annullati di prima della 0021 non hanno motivo: li ha annullati il salone o il cliente, non
-- si sa più; "salone" è il valore neutro. Da qui ogni annullato ha un motivo e solo gli annullati.
update public.appuntamenti set motivo_annullamento = 'salone'
where stato = 'annullato' and motivo_annullamento is null;

alter table public.appuntamenti
  add constraint motivo_se_e_solo_se_annullato
    check ((stato = 'annullato') = (motivo_annullamento is not null));

-- Ogni appuntamento ne sostituisce al massimo uno e da uno nasce al massimo un sostituto.
create unique index appuntamenti_sostituisce_idx on public.appuntamenti (sostituisce_id)
  where sostituisce_id is not null;

-- Le colonne nuove non entrano nei grant di insert e update: le scrivono solo le funzioni e i
-- trigger (R-19). I grant esistenti sono per colonna, quindi restano fuori da soli.

-- Limite contro gli abusi (T2-06): prenotazioni e spostamenti del cliente nelle ultime 24 ore.
alter table public.impostazioni_salone
  add column max_modifiche_giornaliere integer not null default 10
    check (max_modifiche_giornaliere between 1 and 100);
grant update (max_modifiche_giornaliere) on table public.impostazioni_salone to authenticated;

-- Per contare in fretta le prenotazioni e le disdette recenti del cliente.
create index appuntamenti_creato_da_il_idx on public.appuntamenti (creato_da, creato_il);
create index appuntamenti_cliente_annullato_idx on public.appuntamenti (cliente_id, annullato_il)
  where annullato_il is not null;

-- ---------------------------------------------------------------------------------------------
-- Aggiornamenti: il motivo segue lo stato. Un annullamento senza motivo (il proprietario dal
-- gestionale) diventa "salone"; un appuntamento che torna attivo perde il motivo. Uno spostato
-- non torna attivo: il suo sostituto esiste già (due appuntamenti attivi collegati), quindi il
-- salone riattiva o modifica il sostituto, oppure crea un appuntamento nuovo.
create or replace function private.appuntamento_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.aggiornato_il := now();
  if new.stato = 'annullato' and old.stato <> 'annullato' then
    new.annullato_il := now();
    new.motivo_annullamento := coalesce(new.motivo_annullamento, 'salone');
  elsif new.stato <> 'annullato' then
    if old.motivo_annullamento = 'spostato' then
      -- raise diretto: il trigger gira con i permessi di chi aggiorna, che non esegue
      -- private.rifiuta.
      raise exception 'Questo appuntamento è stato spostato: modifica quello nuovo'
        using errcode = 'P0001', hint = 'spostato_non_riattivabile';
    end if;
    new.annullato_il := null;
    new.motivo_annullamento := null;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Quante modifiche ha fatto il cliente nelle ultime 24 ore: appuntamenti che ha creato lui
-- (prenotazioni e spostamenti) e disdette sue. Le righe ci sono già, niente tabelle nuove.
-- Va chiamata con il lock del cliente preso, così due sessioni non contano insieme.
create function private.modifiche_recenti(p_cliente uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    select count(*) from public.appuntamenti a
    where a.creato_da = p_cliente and a.cliente_id = p_cliente
      and a.creato_il > now() - interval '24 hours'
  )::integer + (
    select count(*) from public.appuntamenti a
    where a.cliente_id = p_cliente
      and a.annullato_il > now() - interval '24 hours'
      and a.motivo_annullamento = 'disdetta_cliente'
  )::integer;
$$;

revoke all on function private.modifiche_recenti(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Nuovo appuntamento (sostituisce la versione della 0020): in più il motivo sempre vuoto e il
-- limite contro gli abusi per le prenotazioni del cliente (troppe_modifiche). Il salone non ha
-- limite. sostituisce_id non è nel grant di insert: lo scrive solo sposta_appuntamento.
create or replace function private.prepara_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  utente uuid := (select auth.uid());
  inizio timestamptz := lower(new.periodo);
  codice text;
  salone boolean;
begin
  select * into s from public.servizi where id = new.servizio_id;

  if not exists (select 1 from public.impostazioni_salone) then
    raise exception 'Impostazioni del salone mancanti' using errcode = 'P0001';
  end if;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio inesistente');
  end if;

  new.creato_da := utente;
  new.creato_il := now();
  new.aggiornato_il := now();
  new.annullato_il := null;
  -- Il salone può inserire un appuntamento già annullato (per lo storico): motivo "salone".
  new.motivo_annullamento := case when new.stato = 'annullato' then 'salone'::public.motivo_annullamento end;
  if new.prezzo_centesimi is null then
    new.prezzo_centesimi := s.prezzo_centesimi;
  end if;
  if upper(new.periodo) is null and inizio is not null then
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');
  end if;

  -- Il salone (proprietario, o chi agisce lato server senza passare dall'API come utente)
  -- inserisce liberamente: niente controlli di orario, così può gestire eccezioni.
  -- I vincoli sulle sovrapposizioni valgono comunque.
  salone := coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated'
            or (select private.e_proprietario());
  if not salone then
    if utente is null then
      raise exception 'Accesso richiesto' using errcode = '42501';
    end if;
    new.cliente_id := utente;
  end if;

  -- Lock prima di scrivere (trovato dalla prova di robustezza): due inserimenti simultanei che si
  -- sovrappongono in parte controllavano il vincolo di esclusione aspettandosi a vicenda, e
  -- Postgres ne annullava uno con 40P01 (stallo) invece di 23P01. Con i lock il secondo aspetta
  -- che il primo finisca e poi riceve 23P01 come deve. Vale anche per il salone.
  -- Regola per ogni funzione che scrive appuntamenti: prima le righe di profili da bloccare
  -- (elimina_account, sposta_appuntamento, annulla_appuntamento), poi i lock del cliente, poi
  -- quelli dei barbieri in ordine di id, e solo dopo si scrivono le righe. I lock sono rientranti:
  -- sposta_appuntamento li ha già presi quando inserisce il nuovo appuntamento.
  if new.cliente_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('barbiere:' || new.barbiere_id::text, 0));

  if salone then
    return new;
  end if;

  -- Da qui: prenotazione del cliente dall'app.
  if inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  new.nome_cliente := null;
  new.telefono_cliente := null;
  new.stato := 'prenotato';
  new.motivo_annullamento := null;
  new.prezzo_centesimi := s.prezzo_centesimi;
  new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');

  -- Limite contro gli abusi (T2-06), contato sotto il lock del cliente preso sopra.
  if private.modifiche_recenti(new.cliente_id)
     >= (select max_modifiche_giornaliere from public.impostazioni_salone) then
    perform private.rifiuta('troppe_modifiche',
      'Hai fatto troppe modifiche nelle ultime 24 ore: chiama o scrivi al salone');
  end if;

  codice := private.orario_prenotabile(new.barbiere_id, new.servizio_id, inizio);
  if codice is not null then
    perform private.rifiuta(codice, case codice
      when 'servizio_non_disponibile' then 'Questo barbiere non fa questo servizio'
      when 'nel_passato' then 'L''orario è già passato'
      when 'troppo_presto' then 'Questo orario è troppo vicino: scegline uno più avanti'
      when 'troppo_avanti' then 'Non si può ancora prenotare così avanti'
      when 'fuori_orario' then 'Il barbiere non lavora in questo orario'
      when 'chiuso' then 'Il salone o il barbiere è chiuso in questo orario'
      else 'Orario non previsto'
    end);
  end if;

  -- Un solo appuntamento futuro per servizio (proposta dei requisiti): evita i doppioni.
  -- È una regola sul cliente, non sull'orario: orari_liberi non la applica (R-02).
  -- Il lock del cliente, preso sopra, serializza le prenotazioni dello stesso cliente.
  if exists (
    select 1
    from public.appuntamenti a
    where a.cliente_id = new.cliente_id
      and a.servizio_id = new.servizio_id
      and a.stato = 'prenotato'
      and upper(a.periodo) > now()
  ) then
    perform private.rifiuta('gia_prenotato', 'Hai già un appuntamento per questo servizio');
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Controlli comuni a disdetta e spostamento, sull'appuntamento già bloccato.
create function private.controlla_modificabile(a public.appuntamenti, verbo text)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  limite integer := (select ore_limite_modifica from public.impostazioni_salone);
begin
  if a.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  if a.stato <> 'prenotato' or lower(a.periodo) <= now() then
    perform private.rifiuta('non_annullabile', format('Questo appuntamento non si può più %s', verbo));
  end if;
  if limite is not null and lower(a.periodo) - now() < make_interval(hours => limite) then
    perform private.rifiuta('oltre_limite', 'Manca troppo poco: chiama o scrivi al salone');
  end if;
end;
$$;

revoke all on function private.controlla_modificabile(public.appuntamenti, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Disdetta del cliente (sostituisce la versione della 0004): blocca per primo il profilo e
-- scrive il motivo. Conta nel limite contro gli abusi ma non si blocca mai: fermarla terrebbe
-- occupato un orario che il cliente vuole liberare (R-07). Stessi codici e messaggi di prima.
create or replace function public.annulla_appuntamento(appuntamento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  a public.appuntamenti;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  perform 1 from public.profili where id = utente for key share;
  perform pg_advisory_xact_lock(hashtextextended(utente::text, 0));

  select * into a from public.appuntamenti
  where id = appuntamento_id and cliente_id = utente
  for update;
  perform private.controlla_modificabile(a, 'disdire');

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'disdetta_cliente'
  where id = a.id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Spostamento del cliente, atomico: il vecchio si libera solo se il nuovo è confermato.
-- Il servizio resta lo stesso, il barbiere si può cambiare (T2-04); null = lo stesso barbiere.
-- Il nuovo passa dal trigger come una prenotazione del cliente (stesse regole, prezzo del
-- listino di adesso, limite contro gli abusi) e punta al vecchio con sostituisce_id. Se un
-- controllo fallisce, l'errore annulla tutta la transazione e il vecchio resta com'era.
-- Restituisce l'id del nuovo appuntamento.
create function public.sposta_appuntamento(
  appuntamento_id uuid,
  nuovo_inizio timestamptz,
  nuovo_barbiere uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  a public.appuntamenti;
  barbiere uuid;
  barbiere_letto uuid;
  b uuid;
  nuovo uuid;
  vincolo text;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  -- 1. Profilo, poi cliente: nello stesso ordine di elimina_account (R-06).
  perform 1 from public.profili where id = utente for key share;
  perform pg_advisory_xact_lock(hashtextextended(utente::text, 0));

  -- 2. I barbieri coinvolti (il vecchio e il nuovo) in ordine di id, prima di toccare righe.
  select * into a from public.appuntamenti where id = appuntamento_id and cliente_id = utente;
  if a.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  barbiere_letto := a.barbiere_id;
  barbiere := coalesce(nuovo_barbiere, a.barbiere_id);
  for b in select distinct x from unnest(array[a.barbiere_id, barbiere]) x order by x loop
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || b::text, 0));
  end loop;

  -- 3. Solo ora la riga, bloccata, e i controlli sulla sua versione attuale. Se nel frattempo il
  -- salone ha cambiato barbiere all'appuntamento, i lock presi non sono più quelli giusti: meglio
  -- fermarsi e far riprovare (l'app rilegge l'appuntamento) che spostare sul barbiere sbagliato.
  select * into a from public.appuntamenti
  where id = appuntamento_id and cliente_id = utente
  for update;
  perform private.controlla_modificabile(a, 'spostare');
  if a.barbiere_id is distinct from barbiere_letto then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
  if nuovo_inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  if nuovo_inizio = lower(a.periodo) and barbiere = a.barbiere_id then
    perform private.rifiuta('stesso_orario', 'L''appuntamento è già a quest''ora');
  end if;

  -- 4. Annulla il vecchio e inserisce il nuovo. I vincoli di esclusione e la regola "un solo
  -- appuntamento futuro per servizio" ignorano gli annullati: il nuovo può sovrapporsi al vecchio.
  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'spostato'
  where id = a.id;

  -- cliente_id esplicito: per il cliente il trigger lo scrive comunque; per il proprietario che
  -- sposta un suo appuntamento (il trigger lo tratta come salone, senza controlli di orario)
  -- il nuovo resta suo e non diventa un appuntamento senza cliente.
  begin
    insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, sostituisce_id)
    values (utente, barbiere, a.servizio_id, tstzrange(nuovo_inizio, null, '[)'), a.id)
    returning id into nuovo;
  exception when exclusion_violation then
    -- Lo stesso 23P01 con il nome del vincolo (l'app li distingue così, R-01) ma senza il
    -- dettaglio di Postgres, che conterrebbe inizio e fine dell'appuntamento di un altro.
    get stacked diagnostics vincolo = constraint_name;
    raise exception 'conflicting key value violates exclusion constraint "%"', vincolo
      using errcode = '23P01', constraint = vincolo;
  end;

  return nuovo;
end;
$$;

revoke all on function public.sposta_appuntamento(uuid, timestamptz, uuid) from public, anon;
grant execute on function public.sposta_appuntamento(uuid, timestamptz, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Gli appuntamenti del cliente collegato, con i nomi di servizio e barbiere anche se disattivati
-- (la RLS li nasconde al cliente) e fin quando si possono spostare o disdire dall'app
-- (modificabile_fino, vuoto se non è più prenotato). Solo righe con cliente_id = auth.uid().
create function public.miei_appuntamenti()
returns table (
  id uuid,
  inizio timestamptz,
  fine timestamptz,
  stato public.stato_appuntamento,
  motivo_annullamento public.motivo_annullamento,
  sostituisce_id uuid,
  prezzo_centesimi integer,
  servizio_id uuid,
  servizio_nome text,
  servizio_attivo boolean,
  barbiere_id uuid,
  barbiere_nome text,
  barbiere_attivo boolean,
  modificabile_fino timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  return query
  select a.id, lower(a.periodo), upper(a.periodo), a.stato, a.motivo_annullamento,
         a.sostituisce_id, a.prezzo_centesimi,
         s.id, s.nome, s.attivo, b.id, b.nome, b.attivo,
         case when a.stato = 'prenotato'
              then lower(a.periodo) - make_interval(hours => coalesce(i.ore_limite_modifica, 0)) end
  from public.appuntamenti a
  join public.servizi s on s.id = a.servizio_id
  join public.barbieri b on b.id = a.barbiere_id
  left join public.impostazioni_salone i on true
  where a.cliente_id = utente
  order by lower(a.periodo) desc, a.id;
end;
$$;

revoke all on function public.miei_appuntamenti() from public, anon;
grant execute on function public.miei_appuntamenti() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Eliminazione dell'account (sostituisce la versione della 0016): gli appuntamenti futuri si
-- annullano con il motivo account_eliminato. Il resto è uguale.
create or replace function private.cancella_account(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ogni nuovo appuntamento per questo cliente controlla il profilo (chiave esterna) e quindi
  -- aspetta questo lock: da qui in poi nessuna prenotazione sua può arrivare di nascosto.
  -- Spostamenti e disdette bloccano il profilo per primi (for key share) e aspettano anche loro.
  perform 1 from public.profili where id = utente for update;

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'account_eliminato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  -- Nome e telefono scritti dal salone e i collegamenti tra spostamenti: dopo l'eliminazione gli
  -- appuntamenti restano solo come storico anonimo del salone, non ricollegabili tra loro.
  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, sostituisce_id = null
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli;
  -- negli appuntamenti cliente_id diventa vuoto. Il trigger della 0016 lo annota.
  delete from auth.users where id = utente;
end;
$$;

revoke all on function private.cancella_account(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati (sostituisce la versione della 0014): negli appuntamenti anche il motivo
-- dell'annullamento, che è un dato sulla persona. Stesso formato, una chiave in più.
create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
-- Volatile (il predefinito): imposta il fuso orario per la durata della chiamata.
-- security definer: deve leggere auth.users, le identità, le sessioni e i nomi di barbieri e
-- servizi disattivati, che la RLS nasconde al cliente. Ogni lettura è filtrata su auth.uid().
security definer
set search_path = ''
-- Le date escono nel fuso del salone (impostato più sotto); questo valore e quello impostato
-- dentro valgono solo per la durata della funzione.
set "TimeZone" = 'UTC'
as $$
declare
  utente uuid := (select auth.uid());
  fuso text;
  risultato jsonb;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  select fuso_orario into fuso from public.impostazioni_salone;
  perform pg_catalog.set_config('TimeZone', coalesce(fuso, 'UTC'), true);

  -- Una sola istruzione: tutte le parti vedono lo stesso istante del database, anche se in
  -- parallelo l'account si sta eliminando.
  select jsonb_build_object(
    'versione', 1,
    'generato_il', now(),
    'fuso_orario', coalesce(fuso, 'UTC'),
    'account', jsonb_build_object(
      'email', u.email,
      'email_confermata_il', u.email_confirmed_at,
      'telefono', u.phone,
      -- Cambi di email o telefono chiesti e non ancora confermati.
      'nuova_email_da_confermare', nullif(u.email_change, ''),
      'nuovo_telefono_da_confermare', nullif(u.phone_change, ''),
      'creato_il', u.created_at,
      'ultimo_accesso_il', u.last_sign_in_at,
      -- Quello che l'app ha mandato alla registrazione (nome, cognome, data di nascita,
      -- consenso) o che ha dato Google o Apple (nome, foto del profilo).
      'dati_di_registrazione', coalesce(u.raw_user_meta_data, '{}'::jsonb)
    ),
    'modi_di_accesso', coalesce((
      select jsonb_agg(jsonb_build_object(
          'modo', i.provider,
          'email', i.email,
          'collegato_il', i.created_at,
          'ultimo_accesso_il', i.last_sign_in_at,
          'dati_del_fornitore', coalesce(i.identity_data, '{}'::jsonb)
        ) order by i.created_at)
      from auth.identities i
      where i.user_id = u.id
    ), '[]'::jsonb),
    'sessioni_aperte', coalesce((
      select jsonb_agg(jsonb_build_object(
          'aperta_il', s.created_at,
          'ultimo_uso_il', coalesce(s.refreshed_at at time zone 'UTC', s.updated_at),
          'dispositivo', s.user_agent,
          'indirizzo_ip', host(s.ip)
        ) order by s.created_at)
      from auth.sessions s
      where s.user_id = u.id
    ), '[]'::jsonb),
    'registro_accessi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'il', a.created_at,
          'azione', a.payload ->> 'action',
          'indirizzo_ip', nullif(a.ip_address, '')
        ) order by a.created_at)
      from auth.audit_log_entries a
      where a.payload ->> 'actor_id' = u.id::text
    ), '[]'::jsonb),
    'profilo', (
      select jsonb_build_object(
        'nome', p.nome,
        'cognome', p.cognome,
        'data_nascita', p.data_nascita,
        'telefono', p.telefono,
        'consenso_promozioni', p.consenso_promozioni,
        'consenso_promozioni_il', p.consenso_promozioni_il,
        'creato_il', p.creato_il,
        'aggiornato_il', p.aggiornato_il
      )
      from public.profili p
      where p.id = u.id
    ),
    'ruoli_nel_salone', coalesce((
      select jsonb_agg(r.ruolo order by r.ruolo)
      from public.ruoli_utente r
      where r.utente_id = u.id
    ), '[]'::jsonb),
    -- Per un barbiere: la sua scheda (nome, specialità, foto) e quando è stata collegata.
    'scheda_barbiere', (
      select jsonb_build_object(
        'nome', b.nome,
        'specialita', b.specialita,
        'foto_percorso', b.foto_percorso,
        'attivo', b.attivo,
        'collegata_il', ab.collegato_il
      )
      from private.account_barbieri ab
      join public.barbieri b on b.id = ab.barbiere_id
      where ab.utente_id = u.id
    ),
    -- Gli appuntamenti in cui la persona è il cliente, con i nomi di barbiere e servizio anche
    -- se disattivati. Nome e telefono scritti dal salone sono dati sulla persona.
    'appuntamenti', coalesce((
      select jsonb_agg(jsonb_build_object(
          'servizio', s.nome,
          'barbiere', b.nome,
          'inizio', lower(ap.periodo),
          'fine', upper(ap.periodo),
          'stato', ap.stato,
          'prezzo_centesimi', ap.prezzo_centesimi,
          'annullato_il', ap.annullato_il,
          'motivo_annullamento', ap.motivo_annullamento,
          'nome_scritto_dal_salone', ap.nome_cliente,
          'telefono_scritto_dal_salone', ap.telefono_cliente,
          'creato_il', ap.creato_il,
          'aggiornato_il', ap.aggiornato_il
        ) order by lower(ap.periodo))
      from public.appuntamenti ap
      join public.servizi s on s.id = ap.servizio_id
      join public.barbieri b on b.id = ap.barbiere_id
      where ap.cliente_id = u.id
    ), '[]'::jsonb)
  )
  into risultato
  from auth.users u
  where u.id = utente;

  -- Token valido ma account che non c'è più (eliminato nel frattempo).
  if risultato is null then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;

  return risultato;
end;
$$;

comment on function public.esporta_miei_dati() is
  'Tutti i dati personali dell''account collegato in un JSON (GDPR, articoli 15 e 20). Formato: versione 1.';
