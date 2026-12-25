-- 0067 · Via nome e telefono scritti negli appuntamenti (tappa 4, PR 8; T3-06).
--
-- Dalla 0031 chi non ha l'app ha una scheda, e le due colonne sono vuote per vincolo. Toglierle non
-- basta: Postgres non avvisa che quattro funzioni le nominano ancora, e la prima prenotazione di un
-- cliente fallirebbe. Si ridefiniscono tutte e quattro, dalle definizioni di oggi.

-- Il vincolo lo esclude già; se qualcuno lo avesse tolto a mano, ci si ferma prima di perdere dati.
do $$
begin
  if exists (select 1 from public.appuntamenti where nome_cliente is not null or telefono_cliente is not null) then
    raise exception 'Ci sono ancora nomi o telefoni scritti negli appuntamenti: vanno prima spostati nelle schede (0031)';
  end if;
end;
$$;

-- Dalla 0040: senza le due righe che le svuotavano.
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
  server boolean;
  staff boolean;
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
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => private.durata(new.barbiere_id, s.id)), '[)');
  end if;

  server := coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated';
  staff := not server and (select private.operazione_salone()) and (select private.e_staff());
  salone := server or staff or (select private.e_proprietario());
  if not salone then
    if utente is null then
      raise exception 'Accesso richiesto' using errcode = '42501';
    end if;
    -- Una scheda senza app, o un'operazione del salone, sono solo dello staff: chi non lo è più
    -- (account eliminato o collegamento tolto a metà operazione) riceve un errore chiaro, invece
    -- del vincolo un_cliente_solo o di un appuntamento intestato a sé al posto del cliente.
    if new.cliente_senza_app_id is not null or (select private.operazione_salone()) then
      raise exception 'Solo il salone' using errcode = '42501';
    end if;
    new.cliente_id := utente;
  end if;

  -- Lock prima di scrivere (prova di robustezza della tappa 2): profilo e cliente li ha già presi
  -- chi chiama (funzioni del salone, sposta_appuntamento), i lock sono rientranti. Ordine: cliente,
  -- poi barbiere.
  if new.cliente_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('barbiere:' || new.barbiere_id::text, 0));

  if server then
    return new;
  end if;

  -- Le chiusure valgono per ogni utente dell'API, proprietario compreso (B2). Per il cliente le
  -- controlla orario_prenotabile più sotto, con il suo messaggio.
  if salone and new.stato = 'prenotato' and private.in_chiusura(new.barbiere_id, new.periodo) then
    perform private.rifiuta_orario_salone('chiuso', new.barbiere_id);
  end if;

  if staff then
    -- Lo staff dentro una funzione: niente preavviso, giorni prenotabili, "un solo appuntamento
    -- per servizio" né limite contro gli abusi; le fasce sì, salvo conferma.
    -- fuori_orario_ok resta scritto solo se l'orario è davvero fuori dalla fascia: così "Tieni"
    -- (0037) non trova confermato un appuntamento che diventa fuori orario dopo.
    codice := private.orario_salone(new.barbiere_id, new.servizio_id, new.periodo, false, true);
    if codice is null then
      new.fuori_orario_ok := false;
    elsif not (codice = 'fuori_orario' and new.fuori_orario_ok) then
      perform private.rifiuta_orario_salone(codice, new.barbiere_id);
    end if;
    return new;
  end if;

  if salone then
    -- Il proprietario sulle policy dirette (Studio dell'app, interventi a mano): come prima.
    return new;
  end if;

  -- Da qui: prenotazione del cliente dall'app (anche di un barbiere per sé).
  if inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  new.stato := 'prenotato';
  new.motivo_annullamento := null;
  new.fuori_orario_ok := false;
  new.prezzo_centesimi := s.prezzo_centesimi;
  new.periodo := tstzrange(inizio, inizio + make_interval(mins => private.durata(new.barbiere_id, s.id)), '[)');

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

  -- Niente buchi inutilizzabili (0040): l'orario non lascia, prima o dopo, uno spazio libero più
  -- corto del servizio più breve del barbiere. Le stesse regole di orari_liberi, sotto il lock
  -- del barbiere: se nel frattempo è stato preso un orario vicino, il cliente lo sa qui.
  if private.lascia_buco(new.barbiere_id, new.periodo) then
    perform private.rifiuta('lascia_buco', 'Questo orario non è più disponibile: scegline un altro');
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
      -- Le date di un appuntamento fisso (0036) non contano: il cliente deve poterne spostare una
      -- dall'app (sposta_appuntamento inserisce il nuovo come una prenotazione sua).
      and a.serie_id is null
  ) then
    perform private.rifiuta('gia_prenotato', 'Hai già un appuntamento per questo servizio');
  end if;

  return new;
end;
$$;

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

  -- Poi l'account (0050), prima di ogni appuntamento: le funzioni del salone bloccano l'account di
  -- chi lavora (blocca_staff, for key share) e solo dopo la riga dell'appuntamento. Ora che qui si
  -- bloccano anche gli appuntamenti scritti dallo staff, prendere l'account solo alla fine (con la
  -- cancellazione) farebbe stallo con la stessa persona che annulla da un altro dispositivo.
  perform 1 from auth.users where id = utente for update;

  -- Poi i telefoni, prima di toccare appuntamenti e coda (D-01): il postino blocca i telefoni
  -- (segna_inviata) e poi la riga della coda; qui la riga della coda si blocca annullando gli
  -- appuntamenti, quindi i telefoni vanno presi prima.
  perform 1 from public.dispositivi_notifiche where utente_id = utente order by id for update;

  -- Poi tutti i suoi appuntamenti, senza tenerne nessuno mentre aspetta (0046), e ciò che ha
  -- scritto se è dello staff (0050): un update del salone su più righe le blocca in un ordine
  -- qualsiasi.
  perform private.blocca_appuntamenti_cliente(utente);

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'account_eliminato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  -- I collegamenti tra spostamenti: dopo l'eliminazione gli appuntamenti restano solo come storico
  -- anonimo del salone, non ricollegabili tra loro.
  update public.appuntamenti
  set sostituisce_id = null
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli, telefoni e
  -- coda (trigger togli_coda_del_profilo); negli appuntamenti cliente_id diventa vuoto. Il
  -- trigger della 0016 lo annota.
  delete from auth.users where id = utente;
end;
$$;

create or replace function private.annulla_prima_di_cancellare_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.dispositivi_notifiche where utente_id = old.id order by id for update;
  perform private.blocca_appuntamenti_cliente(old.id);

  update public.appuntamenti a
  set stato = case when a.stato = 'prenotato' and lower(a.periodo) > now()
                   then 'annullato'::public.stato_appuntamento else a.stato end,
      motivo_annullamento = case when a.stato = 'prenotato' and lower(a.periodo) > now()
                                 then 'account_eliminato'::public.motivo_annullamento
                                 else a.motivo_annullamento end,
      sostituisce_id = null,
      creato_da = case when a.creato_da = old.id then null else a.creato_da end
  where a.cliente_id = old.id
    and ((a.stato = 'prenotato' and lower(a.periodo) > now())
         or a.sostituisce_id is not null);

  return old;
end;
$$;

-- Le due chiavi dello scarico restano, vuote: chi confronta due scarichi trova la stessa forma.
create or replace function private.esporta_miei_dati_base()
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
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
    'versione', 3,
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
        'avvisi_staff_prenotazioni', p.avvisi_staff_prenotazioni,
        'avvisi_staff_modifiche', p.avvisi_staff_modifiche,
        'avviso_premio', p.avviso_premio,
        'avvisi_staff_fine_giornata', p.avvisi_staff_fine_giornata,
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
    -- Per chi è collegato a una scheda (un barbiere, o il proprietario che è anche barbiere): la
    -- scheda (nome, specialità, foto) e quando è stata collegata.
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
    -- Le modifiche agli appuntamenti fatte da questo account come staff (registro della 0032;
    -- art. 15: chi lavora nel salone ritrova le proprie azioni). Gli appuntamenti si indicano
    -- con giorno, barbiere e servizio, senza dati del cliente.
    'registro_modifiche', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'appuntamento_id', h.appuntamento_id,
          -- Come il resto del file: date nel fuso del salone, nomi di barbiere e servizio.
          'prima', case when h.prima is not null then jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.prima ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.prima ->> 'servizio_id')::uuid),
            'inizio', to_jsonb((h.prima ->> 'inizio')::timestamptz),
            'stato', h.prima -> 'stato',
            'motivo', h.prima -> 'motivo') end,
          'dopo', jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.dopo ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.dopo ->> 'servizio_id')::uuid),
            'inizio', to_jsonb((h.dopo ->> 'inizio')::timestamptz),
            'stato', h.dopo -> 'stato',
            'motivo', h.dopo -> 'motivo'))
        order by h.creato_il, h.id)
      from private.storico_appuntamenti h
      where h.utente_id = u.id), '[]'::jsonb),
    -- Il registro degli accessi dello staff (0037, T3-13), solo le righe che riguardano questo
    -- account: l'accesso dato o tolto a lui e quelli dati o tolti da lui. Niente id di altre
    -- persone: per le azioni fatte da lui basta sapere cosa e quando, come nel registro sopra.
    'registro_accessi_staff', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', g.il,
          'azione', g.azione,
          'riguarda_me', g.utente_id is not distinct from u.id,
          'fatto_da_me', g.fatto_da is not distinct from u.id,
          'prima', case when g.prima is not null then jsonb_build_object(
            'proprietario', g.prima -> 'proprietario',
            'barbiere', (select x.nome from public.barbieri x where x.id = (g.prima ->> 'barbiere_id')::uuid)) end,
          'dopo', case when g.dopo is not null then jsonb_build_object(
            'proprietario', g.dopo -> 'proprietario',
            'barbiere', (select x.nome from public.barbieri x where x.id = (g.dopo ->> 'barbiere_id')::uuid)) end)
        order by g.il, g.id)
      from private.storico_staff g
      where g.utente_id = u.id or g.fatto_da = u.id), '[]'::jsonb),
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
          'nome_scritto_dal_salone', null,
          'telefono_scritto_dal_salone', null,
          'creato_il', ap.creato_il,
          'aggiornato_il', ap.aggiornato_il
        ) order by lower(ap.periodo))
      from public.appuntamenti ap
      join public.servizi s on s.id = ap.servizio_id
      join public.barbieri b on b.id = ap.barbiere_id
      where ap.cliente_id = u.id
    ), '[]'::jsonb),
    -- Gli appuntamenti fissi del cliente (0036, T3-07): cadenza, ora, barbiere, servizio, fino a.
    'appuntamenti_fissi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'servizio', s.nome,
          'barbiere', b.nome,
          'giorno_settimana', sa.giorno_settimana,
          'ora', to_char(sa.ora, 'HH24:MI'),
          'ogni_settimane', sa.ogni_settimane,
          'dal', sa.dal,
          'fino_al', sa.fino_al,
          'fermata_il', sa.fermata_il,
          'creata_il', sa.creata_il
        ) order by sa.dal, sa.creata_il)
      from public.serie_appuntamenti sa
      join public.servizi s on s.id = sa.servizio_id
      join public.barbieri b on b.id = sa.barbiere_id
      where sa.cliente_id = u.id
    ), '[]'::jsonb),
    -- La carta fedeltà (0053): timbri, ogni movimento e i premi. Non dice chi dello staff li ha
    -- fatti: è un dato di un'altra persona.
    'carta', (
      select jsonb_build_object(
        'numero', c.numero,
        'timbri', c.timbri,
        'creata_il', c.creata_il,
        'movimenti', coalesce((
          select jsonb_agg(jsonb_build_object(
              'quando', m.creato_il, 'tipo', m.tipo, 'quantita', m.quantita,
              'annullato_il', m.annullato_il) order by m.id)
          from private.movimenti_carta m where m.carta_id = c.id), '[]'::jsonb),
        'premi', coalesce((
          select jsonb_agg(jsonb_build_object(
              'sconto_percento', r.sconto_percento, 'testo', r.testo, 'stato', r.stato,
              'pronto_il', r.pronto_il, 'usato_il', r.usato_il, 'modo', r.modo)
            order by r.pronto_il, r.id)
          from public.premi r where r.carta_id = c.id), '[]'::jsonb))
      from public.carte c
      where c.cliente_id = u.id
    ),
    -- Per chi è dello staff: le proprie operazioni sulle carte (art. 15), senza dire di chi sono.
    'registro_carte', coalesce((
      select jsonb_agg(jsonb_build_object('quando', x.quando, 'tipo', x.tipo, 'quantita', x.quantita)
        order by x.quando, x.tipo)
      from (
        select m.creato_il as quando, m.tipo, m.quantita::integer as quantita
        from private.movimenti_carta m where m.fatto_da = u.id
        union all
        select r.usato_il, 'premio_usato', null
        from public.premi r where r.usato_da = u.id
      ) x), '[]'::jsonb)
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

-- I vincoli delle colonne (senza_nomi_scritti compreso) se ne vanno con loro.
alter table public.appuntamenti
  drop constraint senza_nomi_scritti,
  drop column nome_cliente,
  drop column telefono_cliente;
