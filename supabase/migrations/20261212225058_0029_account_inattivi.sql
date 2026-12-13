-- 0029 · Account dei clienti inattivi (T2-13, decisione di Matteo del 12/12/2026)
--
-- GDPR art. 5.1.e (limitazione della conservazione): un account che nessuno usa più non resta per
-- sempre. Dopo quasi 24 mesi senza attività il cliente riceve un'email di avviso; se non torna
-- entro la data scritta nell'email (almeno 30 giorni dopo l'invio), l'account si elimina come se
-- lo facesse lui dall'app (private.cancella_account): profilo, accessi e telefoni spariscono, gli
-- appuntamenti restano al salone come storico anonimo.
--
-- Chi lavora:
-- - private.gestisci_account_inattivi(elimina): la pulizia notturna della VPS (infra/scripts/
--   pulizia-registro.sh), come postgres. Toglie gli avvisi di chi è tornato, crea quelli nuovi,
--   elimina gli account con l'avviso chiuso e la data passata. Con elimina = false (variabile
--   ACCOUNT_INATTIVI_ELIMINA=no dello script) crea gli avvisi ma non elimina nessuno.
-- - private.prendi_avvisi_inattivita() e private.segna_avviso_inattivita(): il postino, che spedisce
--   le email di avviso.
--
-- Quando un account si elimina: solo se l'avviso è chiuso in uno di questi modi.
-- - 'inviato': il server email ha accettato il messaggio.
-- - 'rifiutato': il server ha rifiutato l'indirizzo (5xx su RCPT TO) tre volte, in giorni diversi.
-- - 'senza_email': l'indirizzo manca o non è mai stato confermato (potrebbe essere di un'altra
--   persona): non si scrive, e l'account si elimina 30 giorni dopo, anche con le email spente.
-- Un guasto dalla nostra parte (server email giù, credenziali, rete, postino spento) non chiude
-- mai l'avviso: si riprova con attese crescenti fino a una al giorno, e la data scritta
-- nell'email si sposta ad almeno 30 giorni dopo l'invio vero.
--
-- Attività (private.ultima_attivita): la più recente tra creazione dell'account, ultimo accesso,
-- ultimo aggiornamento della sessione (l'app che si apre rinnova il token), ultimo cambio
-- dell'account in Auth, ultimo uso di un telefono registrato e inizio dell'appuntamento più
-- recente (anche futuro, anche preso al banco). Un cambio al profilo no: lo può fare anche il
-- salone, e il cliente che lo cambia dall'app ha già rinnovato la sessione. Lo staff (ruoli o
-- barbiere collegato) non si tocca mai.

create table private.avvisi_inattivita (
  utente_id uuid primary key references auth.users (id) on delete cascade,
  -- L'ultima attività vista quando l'avviso è nato: un'attività più recente lo toglie.
  attivita_il timestamptz not null,
  -- Da quando si può eliminare. Il postino la sposta ad almeno 30 giorni dopo l'invio vero, e la
  -- scrive nell'email.
  cancellazione_dal timestamptz not null,
  stato text not null default 'in_attesa'
    check (stato in ('in_attesa', 'in_invio', 'inviato', 'rifiutato', 'senza_email')),
  -- Tutte le prese, anche quelle finite con un guasto nostro: decidono l'attesa prima della
  -- successiva, non chiudono mai l'avviso.
  tentativi integer not null default 0 check (tentativi >= 0),
  -- Quante volte il server ha rifiutato l'indirizzo: alla terza l'avviso si chiude.
  rifiuti smallint not null default 0 check (rifiuti between 0 and 3),
  invia_dopo timestamptz not null default now(),
  preso_il timestamptz,
  presa uuid,
  chiuso_il timestamptz,
  errore text check (char_length(errore) <= 300),
  creato_il timestamptz not null default now(),
  constraint avviso_preso_se_in_invio
    check ((stato = 'in_invio') = (preso_il is not null and presa is not null)),
  constraint avviso_chiuso_se_finito
    check ((stato in ('inviato', 'rifiutato', 'senza_email')) = (chiuso_il is not null)),
  constraint cancellazione_dopo_attivita check (cancellazione_dal > attivita_il)
);

comment on table private.avvisi_inattivita is
  'Account dei clienti inattivi da 24 mesi: avviso via email e data dalla quale si eliminano (T2-13). Nessun accesso dall''API.';

alter table private.avvisi_inattivita enable row level security;
revoke all on private.avvisi_inattivita from public, anon, authenticated;

create index avvisi_inattivita_da_spedire_idx on private.avvisi_inattivita (invia_dopo)
  where stato in ('in_attesa', 'in_invio');

-- ---------------------------------------------------------------------------------------------
-- I tempi della decisione T2-13, in un posto solo: si cambiano qui, con una migrazione, e
-- nell'informativa (src/app/informativa.tsx) e nel testo dell'email (servizi/postino/src/testi.ts).
create function private.tempi_inattivita(out inattivita interval, out preavviso interval)
language sql
immutable
set search_path = ''
as $$
  select interval '24 months', interval '30 days';
$$;

revoke all on function private.tempi_inattivita() from public, anon, authenticated;

-- Ultima attività di un account (null se l'account non c'è).
create function private.ultima_attivita(utente uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    u.created_at,
    u.last_sign_in_at,
    u.updated_at,
    (select max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC'))
       from auth.sessions s where s.user_id = u.id),
    (select max(d.ultimo_uso) from public.dispositivi_notifiche d where d.utente_id = u.id),
    (select max(lower(a.periodo)) from public.appuntamenti a where a.cliente_id = u.id)
  )
  from auth.users u
  where u.id = utente;
$$;

revoke all on function private.ultima_attivita(uuid) from public, anon, authenticated;

-- Lo staff non si elimina mai da qui: proprietario e barbieri si tolgono dal salone.
create function private.account_staff(utente uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.ruoli_utente r where r.utente_id = utente)
      or exists (select 1 from private.account_barbieri b where b.utente_id = utente);
$$;

revoke all on function private.account_staff(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- La pulizia notturna. Restituisce i conteggi per il registro della VPS.
create function private.gestisci_account_inattivi(elimina boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  -- Tetto per notte, ad avvisi nuovi e a eliminazioni: un orologio sbagliato o un'importazione
  -- con date vecchie non svuota il salone in una notte. Il resto passa le notti dopo.
  massimo_per_notte constant integer := 200;
  r record;
  tolti integer;
  nuovi integer;
  da_spedire integer;
  eliminati integer := 0;
  non_eliminati integer := 0;
  in_ritardo integer;
begin
  select * into t from private.tempi_inattivita();

  -- 1. Chi è tornato (o è diventato staff) non riceve più nulla: l'avviso si toglie, anche se
  --    l'email è già partita. Se torna inattivo, tra 24 mesi riceve un avviso nuovo.
  with via as (
    delete from private.avvisi_inattivita v
    where coalesce(private.ultima_attivita(v.utente_id) > v.attivita_il, true)
       or private.account_staff(v.utente_id)
    returning 1
  )
  select count(*) into tolti from via;

  -- 2. Avvisi nuovi, 30 giorni prima dei 24 mesi, dai più vecchi. Un indirizzo mai confermato
  --    non riceve email (potrebbe essere di un'altra persona): l'avviso nasce già chiuso.
  with candidati as (
    select u.id, x.il,
      nullif(u.email, '') is not null and u.email_confirmed_at is not null as spedibile
    from auth.users u
    cross join lateral (select private.ultima_attivita(u.id) as il) x
    where x.il < now() - t.inattivita + t.preavviso
      and not private.account_staff(u.id)
      and not exists (select 1 from private.avvisi_inattivita v where v.utente_id = u.id)
    order by x.il, u.id
    limit massimo_per_notte
  ),
  nuovi_avvisi as (
    insert into private.avvisi_inattivita
      (utente_id, attivita_il, cancellazione_dal, stato, chiuso_il, errore)
    select c.id, c.il, now() + t.preavviso,
      case when c.spedibile then 'in_attesa' else 'senza_email' end,
      case when c.spedibile then null else now() end,
      case when c.spedibile then null else 'email assente o mai confermata' end
    from candidati c
    on conflict (utente_id) do nothing
    returning stato
  )
  select count(*), count(*) filter (where stato = 'in_attesa') into nuovi, da_spedire
  from nuovi_avvisi;
  if da_spedire > 0 then
    perform pg_notify('coda_notifiche', '');
  end if;

  -- 3. Eliminazioni: avviso chiuso (vedi in cima) e data passata. Ogni account nella sua
  --    sottotransazione: un errore (anche uno stallo con un accesso in quell'istante) lo lascia
  --    alla notte dopo senza fermare gli altri.
  if elimina then
    for r in
      select v.utente_id from private.avvisi_inattivita v
      where v.stato in ('inviato', 'rifiutato', 'senza_email') and v.cancellazione_dal <= now()
      order by v.cancellazione_dal, v.utente_id
      limit massimo_per_notte
    loop
      begin
        -- Stesso ordine di elimina_account: prima il profilo, poi l'account. Il controllo si
        -- ripete sotto i lock: un accesso arrivato nel frattempo salva l'account.
        perform 1 from public.profili where id = r.utente_id for update;
        perform 1 from auth.users where id = r.utente_id for update;
        if exists (
          select 1 from private.avvisi_inattivita v
          where v.utente_id = r.utente_id
            and v.stato in ('inviato', 'rifiutato', 'senza_email')
            and v.cancellazione_dal <= now()
            and private.ultima_attivita(r.utente_id) <= v.attivita_il
        ) and not private.account_staff(r.utente_id) then
          perform private.cancella_account(r.utente_id);
          eliminati := eliminati + 1;
        end if;
      exception when others then
        non_eliminati := non_eliminati + 1;
        raise warning 'account inattivo non eliminato (%), si riprova la notte dopo', sqlstate;
      end;
    end loop;
  end if;

  -- Avvisi che non partono da più di un giorno: quasi sempre un guasto nostro (Sweego,
  -- credenziali, postino spento). Lo script lo segnala.
  select count(*) into in_ritardo from private.avvisi_inattivita v
  where v.stato in ('in_attesa', 'in_invio') and v.creato_il < now() - interval '1 day';

  return jsonb_build_object(
    'avvisi_tolti', tolti,
    'avvisi_nuovi', nuovi,
    'eliminati', eliminati,
    'non_eliminati', non_eliminati,
    'eliminazioni_sospese', not coalesce(elimina, false),
    'avvisi_in_ritardo', in_ritardo
  );
end;
$$;

revoke all on function private.gestisci_account_inattivi(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il postino prende gli avvisi da spedire (al massimo 20 per volta). Una presa rimasta in invio
-- da più di 10 minuti (postino caduto a metà) torna prendibile. Chi nel frattempo è tornato (o
-- è diventato staff) non riceve l'email: il suo avviso si toglie qui, senza aspettare la notte.
-- La data di cancellazione si sposta ad almeno 30 giorni da adesso: è quella che l'email scrive.
create function private.prendi_avvisi_inattivita(quanti integer)
returns table (
  utente_id uuid,
  presa uuid,
  email text,
  nome text,
  cancellazione_dal timestamptz,
  tentativi integer,
  fuso_orario text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with pronti as (
    -- skip locked: due postini non si aspettano e non prendono la stessa riga.
    select v.utente_id, v.attivita_il from private.avvisi_inattivita v
    where (v.stato = 'in_attesa' and v.invia_dopo <= now())
       or (v.stato = 'in_invio' and v.preso_il < now() - interval '10 minutes')
    order by v.invia_dopo, v.utente_id
    limit least(greatest(coalesce(quanti, 0), 0), 20)
    for update skip locked
  ),
  controllati as (
    select p.utente_id,
      coalesce(private.ultima_attivita(p.utente_id) > p.attivita_il, true)
        or private.account_staff(p.utente_id) as tornato
    from pronti p
  ),
  tolti as (
    delete from private.avvisi_inattivita v
    using controllati c
    where v.utente_id = c.utente_id and c.tornato
  ),
  presi as (
    update private.avvisi_inattivita v
    set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid(),
        tentativi = v.tentativi + 1,
        cancellazione_dal = greatest(v.cancellazione_dal,
          now() + (select x.preavviso from private.tempi_inattivita() x))
    from controllati c
    where v.utente_id = c.utente_id and not c.tornato
    returning v.utente_id, v.presa, v.cancellazione_dal, v.tentativi
  )
  select p.utente_id, p.presa,
    case when u.email_confirmed_at is not null then nullif(u.email, '') end,
    coalesce(pr.nome, ''), p.cancellazione_dal, p.tentativi,
    s.fuso_orario, s.indirizzo, s.citta, s.telefono
  from presi p
  join auth.users u on u.id = p.utente_id
  left join public.profili pr on pr.id = p.utente_id
  cross join public.impostazioni_salone s;
end;
$$;

revoke all on function private.prendi_avvisi_inattivita(integer) from public, anon, authenticated;
grant execute on function private.prendi_avvisi_inattivita(integer) to postino;

-- Chiude una presa. Esiti:
-- - 'inviato': il server email ha accettato il messaggio.
-- - 'temporaneo': qualsiasi altro errore (server giù, credenziali, rete, messaggio rifiutato):
--   si riprova dopo 1, 5, 15, 60 minuti, 6 ore e poi una volta al giorno, senza fine.
-- - 'rifiutato': il server ha rifiutato l'indirizzo (5xx su RCPT TO). Si riprova il giorno dopo;
--   al terzo rifiuto l'avviso si chiude.
-- - 'senza_email': l'indirizzo non c'è più o non è confermato.
-- Restituisce il nuovo stato, o null se la presa non vale più (scaduta e ripresa, avviso tolto
-- perché il cliente è tornato o l'account è stato eliminato).
create function private.segna_avviso_inattivita(
  utente uuid,
  presa uuid,
  esito text,
  errore text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuovo text;
begin
  if esito is null or esito not in ('inviato', 'temporaneo', 'rifiutato', 'senza_email') then
    raise exception 'Esito non valido' using errcode = 'P0001', hint = 'parametri_non_validi';
  end if;

  update private.avvisi_inattivita v
  set stato = case
        when esito = 'rifiutato' and v.rifiuti < 2 then 'in_attesa'
        when esito = 'temporaneo' then 'in_attesa'
        else esito
      end,
      rifiuti = case when esito = 'rifiutato' then v.rifiuti + 1 else v.rifiuti end,
      invia_dopo = case
        when esito = 'temporaneo' then now() + make_interval(
          mins => (array[1, 5, 15, 60, 360, 1440])[least(greatest(v.tentativi, 1), 6)])
        when esito = 'rifiutato' and v.rifiuti < 2 then now() + interval '1 day'
        else v.invia_dopo
      end,
      chiuso_il = case
        when esito in ('inviato', 'senza_email') or (esito = 'rifiutato' and v.rifiuti >= 2)
          then now()
      end,
      preso_il = null,
      presa = null,
      errore = case when esito = 'inviato' then null
                    else private.pulisci_errore(coalesce(segna_avviso_inattivita.errore, esito)) end
  where v.utente_id = utente
    and v.stato = 'in_invio'
    and v.presa = segna_avviso_inattivita.presa
  returning v.stato into nuovo;
  return nuovo;
end;
$$;

revoke all on function private.segna_avviso_inattivita(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function private.segna_avviso_inattivita(uuid, uuid, text, text) to postino;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati (sostituisce quello della 0023): aggiunge l'avviso di inattività, che è un
-- dato sulla persona (GDPR art. 15) finché esiste. Una chiave aggiunta: resta la versione 2.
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
    'versione', 2,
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
        'promemoria_giorno_prima', p.promemoria_giorno_prima,
        'promemoria_ora_prima', p.promemoria_ora_prima,
        'creato_il', p.creato_il,
        'aggiornato_il', p.aggiornato_il
      )
      from public.profili p
      where p.id = u.id
    ),
    -- I telefoni registrati per le notifiche, senza il token: alla persona non serve ed è una
    -- credenziale per mandarle notifiche.
    'dispositivi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'piattaforma', d.piattaforma,
          'registrato_il', d.creato_il,
          'ultimo_uso', d.ultimo_uso
        ) order by d.creato_il, d.id)
      from public.dispositivi_notifiche d
      where d.utente_id = u.id
    ), '[]'::jsonb),
    -- Tutti i messaggi conservati (i chiusi si cancellano dopo 30 giorni, T2-08), anche i
    -- promemoria in attesa: tipo, canale, stato e quando. Niente testo dell'errore, che riguarda
    -- il servizio e non la persona.
    'messaggi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tipo', q.tipo,
          'canale', q.canale,
          'stato', q.stato,
          'previsto_il', q.previsto_il,
          'chiuso_il', q.chiuso_il,
          'creato_il', q.creato_il
        ) order by q.creato_il, q.id)
      from private.coda_notifiche q
      where q.destinatario_id = u.id
    ), '[]'::jsonb),
    -- L'avviso di inattività, se c'è (0029): da quando l'account si elimina e se l'email è
    -- partita. Niente testo dell'errore, che riguarda il servizio e non la persona.
    'avviso_inattivita', (
      select jsonb_build_object(
        'ultima_attivita_il', v.attivita_il,
        'eliminazione_dal', v.cancellazione_dal,
        'stato', v.stato,
        'creato_il', v.creato_il,
        'chiuso_il', v.chiuso_il
      )
      from private.avvisi_inattivita v
      where v.utente_id = u.id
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
  'Tutti i dati personali dell''account collegato in un JSON (GDPR, articoli 15 e 20). Formato: versione 2.';
