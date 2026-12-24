-- 0057 · Collegare un cliente senza app al suo account (tappa 4, PR 5; decisioni F1-16, T4-04).
--
-- Chi veniva già in salone si registra nell'app: il proprietario passa sul suo account
-- appuntamenti, appuntamenti fissi, timbri e premi della scheda, che poi sparisce. Sposta dati
-- personali su un altro account e non si annulla: solo il proprietario, con la persona davanti, mai
-- in automatico per uguaglianza del telefono (che nel profilo non è verificato).
--
-- Ordine dei lock (guida del backend): profilo e lock del cliente -> account di chi lavora ->
-- barbieri della scheda -> scheda (for update) -> serie -> appuntamenti -> serratura del numero di
-- timbri -> le due carte.

alter table private.storico_appuntamenti drop constraint storico_appuntamenti_azione_check;
alter table private.storico_appuntamenti add constraint storico_appuntamenti_azione_check
  check (azione in ('creato', 'spostato', 'modificato', 'annullato', 'mancato', 'svolto', 'era_venuto',
                    'riattivato', 'collegato'));

create function public.salone_collega_cliente(scheda uuid, cliente uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  barbieri uuid[];
  sovrapposti jsonb;
  passati uuid[];
  staccati integer;
  carta_scheda uuid;
  carta_account uuid;
  timbri_insieme integer;
  ultimo_movimento bigint;
begin
  if not (select private.e_proprietario()) then
    raise exception 'Solo il proprietario' using errcode = '42501';
  end if;
  if scheda is null or cliente is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  perform 1 from public.profili p where p.id = cliente for key share;
  if not found then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(cliente::text, 0));
  perform private.blocca_staff();
  -- Riletto dopo il lock: chi ha perso il ruolo mentre aspettava non collega niente.
  if not (select private.e_proprietario()) then
    raise exception 'Solo il proprietario' using errcode = '42501';
  end if;
  barbieri := private.barbieri_della_scheda(scheda);
  perform private.blocca_barbieri(barbieri);
  perform 1 from public.clienti_senza_app k where k.id = scheda for update;
  if not found then
    -- Anche al secondo tentativo dopo una risposta persa: la scheda è già passata.
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  -- Da qui nessuno aggiunge più niente alla scheda. Se è successo mentre aspettavamo, con un
  -- barbiere che non abbiamo bloccato, si ricomincia.
  if not private.barbieri_della_scheda(scheda) <@ barbieri then
    perform private.rifiuta('appuntamento_cambiato', 'La scheda è appena cambiata: riprova');
  end if;
  perform 1 from public.serie_appuntamenti s where s.cliente_senza_app_id = scheda order by s.id for update;
  perform 1 from public.appuntamenti a where a.cliente_senza_app_id = scheda order by a.id for update;

  -- Una persona non ha due appuntamenti insieme (0050). Nel futuro decide il proprietario: ne sposta
  -- uno e riprova. Nel passato non si sposta più niente, e il doppione bloccherebbe per sempre.
  select coalesce(jsonb_agg(jsonb_build_object('scheda', x.id, 'cliente', y.id, 'inizio', lower(x.periodo))
                            order by lower(x.periodo), y.id) filter (where lower(x.periodo) > now()), '[]'::jsonb),
    count(distinct x.id)
  into sovrapposti, staccati
  from public.appuntamenti x
  join public.appuntamenti y on y.cliente_id = salone_collega_cliente.cliente
    and y.stato <> 'annullato' and y.periodo && x.periodo
  where x.cliente_senza_app_id = scheda and x.stato <> 'annullato';
  if sovrapposti <> '[]'::jsonb then
    raise exception 'Ha due appuntamenti alla stessa ora: spostane uno e riprova'
      using errcode = 'P0001', hint = 'appuntamenti_sovrapposti', detail = sovrapposti::text;
  end if;

  update public.serie_appuntamenti s
  set cliente_id = salone_collega_cliente.cliente, cliente_senza_app_id = null
  where s.cliente_senza_app_id = scheda;

  -- Chi resta fuori perde la scheda quando sparisce, qui sotto (chiave esterna, set null).
  perform private.inizia_operazione_salone();
  with cambiati as (
    update public.appuntamenti a
    set cliente_id = salone_collega_cliente.cliente, cliente_senza_app_id = null
    where a.cliente_senza_app_id = scheda
      and (a.stato = 'annullato' or not exists (
        select 1 from public.appuntamenti y
        where y.cliente_id = salone_collega_cliente.cliente and y.stato <> 'annullato' and y.periodo && a.periodo))
    returning a.*
  ), scritti as (
    -- Il trigger del registro non guarda il cambio di cliente.
    insert into private.storico_appuntamenti (appuntamento_id, autore, utente_id, azione, prima, dopo)
    select c.id, 'staff', (select auth.uid()), 'collegato', null, jsonb_build_object(
      'barbiere_id', c.barbiere_id, 'servizio_id', c.servizio_id,
      'inizio', lower(c.periodo), 'stato', c.stato, 'motivo', c.motivo_annullamento)
    from cambiati c order by c.id
    returning appuntamento_id
  )
  select coalesce(array_agg(s.appuntamento_id), '{}') into passati from scritti s;
  perform private.finisci_operazione_salone();

  -- Movimenti e premi cambiano carta così come sono: nessun movimento nuovo, o i timbri
  -- conterebbero due volte. Poi le regole di sempre: se la somma riempie la carta nasce il premio, e
  -- i timbri oltre il numero, o accanto a un premio pronto, si perdono. Due premi pronti restano.
  perform private.blocca_numero_timbri();
  perform 1 from public.carte c
  where c.cliente_id = salone_collega_cliente.cliente or c.cliente_senza_app_id = scheda
  order by c.id for no key update;
  select sum(c.timbri) into timbri_insieme from public.carte c
  where c.cliente_id = salone_collega_cliente.cliente or c.cliente_senza_app_id = scheda;
  select c.id into carta_scheda from public.carte c where c.cliente_senza_app_id = scheda;
  select c.id into carta_account from public.carte c where c.cliente_id = salone_collega_cliente.cliente;
  update public.premi r set carta_id = carta_account where r.carta_id = carta_scheda;
  update private.movimenti_carta m set carta_id = carta_account where m.carta_id = carta_scheda;
  select coalesce(max(m.id), 0) into ultimo_movimento from private.movimenti_carta m where m.carta_id = carta_account;
  perform private.regola_premi(carta_account, timbri_insieme);

  delete from public.clienti_senza_app k where k.id = scheda;

  return (select jsonb_build_object(
      'appuntamenti', cardinality(passati),
      'staccati', staccati,
      'timbri', c.timbri,
      'premi', (select count(*) from public.premi r where r.carta_id = c.id and r.stato = 'pronto'),
      -- La carta è nostra: i movimenti nuovi li ha scritti regola_premi.
      'persi', (select coalesce(-sum(m.quantita), 0) from private.movimenti_carta m
                where m.carta_id = c.id and m.id > ultimo_movimento and m.tipo = 'persi'))
    from public.carte c where c.id = carta_account);
end;
$$;

-- I barbieri con un appuntamento o un appuntamento fisso della scheda.
create function private.barbieri_della_scheda(scheda uuid)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.barbiere_id), '{}') from (
    select a.barbiere_id from public.appuntamenti a where a.cliente_senza_app_id = scheda
    union all
    select s.barbiere_id from public.serie_appuntamenti s where s.cliente_senza_app_id = scheda
  ) x
$$;

revoke all on function public.salone_collega_cliente(uuid, uuid) from public, anon;
grant execute on function public.salone_collega_cliente(uuid, uuid) to authenticated;
revoke all on function private.barbieri_della_scheda(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Messaggi: chi viene collegato i suoi appuntamenti li conosce già. Nessuna "Prenotazione
-- confermata": nascono solo i promemoria ancora futuri. Il resto è la 0036.

create or replace function private.accoda_notifiche()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tipo private.tipo_notifica;
  canale private.canale_notifica := 'push_o_email';
  promemoria boolean := false;
begin
  -- Le notifiche ai barbieri (0034), prima dei ritorni anticipati dei messaggi al cliente.
  perform private.accoda_avvisi_staff(case when tg_op = 'UPDATE' then old end, new);

  if tg_op = 'UPDATE' then
    perform private.togli_promemoria(new.id, 'appuntamento cambiato');

    if old.stato = 'prenotato' and old.cliente_id is not null
       and new.cliente_id is distinct from old.cliente_id and lower(old.periodo) > now() then
      insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
      values (old.cliente_id, 'annullata_dal_salone', 'push_e_email', old.id, old.periodo);
      perform pg_notify('coda_notifiche', '');
    end if;
  end if;

  if new.cliente_id is null or lower(new.periodo) <= now() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.stato <> 'prenotato' then
      return null;
    end if;
    tipo := case when new.serie_id is not null then null
                 when new.sostituisce_id is not null then 'spostata'
                 else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      when new.motivo_annullamento in ('spostato', 'account_eliminato', 'serie') then
        return null;
      when new.motivo_annullamento = 'chiusura' then
        tipo := 'annullata_per_chiusura';
        canale := 'push_e_email';
      else
        tipo := 'annullata_dal_salone';
        canale := 'push_e_email';
    end case;
  elsif new.stato = 'prenotato' then
    if old.cliente_senza_app_id is not null and new.cliente_senza_app_id is null and old.cliente_id is null
       and old.stato = 'prenotato' and new.periodo = old.periodo and (select private.operazione_salone()) then
      -- 0057: la scheda è passata a un account.
      tipo := null;
    elsif old.stato = 'mancato' and new.cliente_id is not distinct from old.cliente_id
       and new.periodo is not distinct from old.periodo
       and new.barbiere_id is not distinct from old.barbiere_id then
      -- "Era venuto": il cliente l'aveva già, nessun messaggio; tornano solo i promemoria.
      tipo := null;
    elsif old.stato <> 'prenotato' or new.cliente_id is distinct from old.cliente_id then
      tipo := 'confermata';
    elsif new.servizio_id is distinct from old.servizio_id then
      -- Il salone ha cambiato il servizio (con o senza orario): un solo messaggio, col servizio.
      tipo := 'modificata_dal_salone';
      canale := 'push_e_email';
    else
      tipo := 'spostata';
      canale := 'push_e_email';
    end if;
    promemoria := true;
  else
    return null;
  end if;

  if tipo is not null then
    insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
    values (new.cliente_id, tipo, canale, new.id, new.periodo);
  end if;
  if promemoria then
    perform private.crea_promemoria(new);
  end if;
  perform pg_notify('coda_notifiche', '');
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Un appuntamento nuovo su una scheda che si sta collegando (0032 e 0051, con il lock della scheda)

create or replace function public.salone_nuovo_appuntamento(cliente_id uuid, cliente_senza_app_id uuid, nuovo_cliente jsonb, servizio_id uuid, barbiere_id uuid, inizio timestamp with time zone, fuori_orario_ok boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  scheda uuid := salone_nuovo_appuntamento.cliente_senza_app_id;
  cliente uuid := salone_nuovo_appuntamento.cliente_id;
  id_nuovo uuid;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if (cliente is not null)::int + (scheda is not null)::int + (nuovo_cliente is not null)::int <> 1
     or servizio_id is null or barbiere_id is null or inizio is null
     or fuori_orario_ok is null
     or (nuovo_cliente is not null and (
          jsonb_typeof(nuovo_cliente) <> 'object'
          or jsonb_typeof(nuovo_cliente -> 'nome') is distinct from 'string'
          or (nuovo_cliente ? 'cognome' and jsonb_typeof(nuovo_cliente -> 'cognome') not in ('string', 'null'))
          or (nuovo_cliente ? 'telefono' and jsonb_typeof(nuovo_cliente -> 'telefono') not in ('string', 'null'))
          or (nuovo_cliente ? 'crea_comunque' and jsonb_typeof(nuovo_cliente -> 'crea_comunque') not in ('boolean', 'null'))
          or exists (select 1 from jsonb_object_keys(nuovo_cliente) k
                     where k not in ('nome', 'cognome', 'telefono', 'crea_comunque')))) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  select * into s from public.servizi x where x.id = salone_nuovo_appuntamento.servizio_id;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio non disponibile');
  end if;

  -- 1. Il cliente: profilo e lock, come sposta_appuntamento ed elimina_account.
  if cliente is not null then
    perform 1 from public.profili p where p.id = cliente for key share;
    if not found then
      perform private.rifiuta('non_trovato', 'Cliente non trovato');
    end if;
    perform pg_advisory_xact_lock(hashtextextended(cliente::text, 0));
  end if;
  -- 2. L'account dello staff, prima delle righe.
  perform private.blocca_staff();
  if scheda is not null then
    -- 0057: il barbiere e poi la scheda, bloccata. Se la stanno collegando a un account si aspetta, e
    -- dopo non c'è più: senza il lock l'inserimento fallirebbe con un errore della chiave esterna.
    perform private.blocca_barbieri(array[salone_nuovo_appuntamento.barbiere_id]);
    perform 1 from public.clienti_senza_app k where k.id = scheda for key share;
    if not found then
      perform private.rifiuta('non_trovato', 'Cliente non trovato');
    end if;
  elsif cliente is null then
    -- 3. La scheda nuova, sotto il lock del telefono.
    scheda := private.crea_cliente_senza_app(
      nuovo_cliente ->> 'nome',
      nuovo_cliente ->> 'cognome',
      nuovo_cliente ->> 'telefono',
      coalesce((nuovo_cliente ->> 'crea_comunque')::boolean, false));
  end if;

  -- 4. Il barbiere: il trigger prende il suo lock; il marcatore dice che è il salone.
  perform private.inizia_operazione_salone();
  insert into public.appuntamenti (
    cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato,
    prezzo_centesimi, fuori_orario_ok
  )
  values (
    cliente, scheda, salone_nuovo_appuntamento.barbiere_id, s.id,
    tstzrange(inizio, inizio + make_interval(mins => private.durata(salone_nuovo_appuntamento.barbiere_id, s.id)), '[)'), 'prenotato',
    s.prezzo_centesimi, salone_nuovo_appuntamento.fuori_orario_ok
  )
  returning id into id_nuovo;
  perform private.finisci_operazione_salone();
  return id_nuovo;
end;
$$;

create or replace function public.crea_serie(cliente_id uuid, cliente_senza_app_id uuid, servizio_id uuid, barbiere_id uuid, inizio timestamp with time zone, ogni_settimane integer, fino_al date, fuori_orario_ok boolean default false, nuovo_cliente jsonb default null::jsonb, rinnova uuid default null::uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  scheda uuid := crea_serie.cliente_senza_app_id;
  vecchia public.serie_appuntamenti;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if nuovo_cliente is not null then
    if crea_serie.cliente_id is not null or scheda is not null or rinnova is not null
       or not private.nuovo_cliente_valido(nuovo_cliente) then
      perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
    end if;
    -- Prima i parametri della serie, poi la scheda: un telefono già noto non chiede "È lui?" per
    -- una richiesta che verrebbe rifiutata (scrivi_serie li ricontrolla con la scheda).
    perform private.controlla_serie(null, null, crea_serie.servizio_id, crea_serie.barbiere_id, inizio,
      ogni_settimane, fino_al, true);
    -- Account dello staff, poi la scheda sotto il lock del telefono, poi il barbiere.
    perform private.blocca_staff();
    scheda := private.crea_cliente_senza_app(
      nuovo_cliente ->> 'nome',
      nuovo_cliente ->> 'cognome',
      nuovo_cliente ->> 'telefono',
      coalesce((nuovo_cliente ->> 'crea_comunque')::boolean, false));
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || crea_serie.barbiere_id::text, 0));
  elsif rinnova is not null then
    select * into vecchia from public.serie_appuntamenti x where x.id = rinnova;
    if vecchia.id is null then
      perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
    end if;
    if vecchia.cliente_id is distinct from crea_serie.cliente_id
       or vecchia.cliente_senza_app_id is distinct from scheda then
      perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
    end if;
    perform private.blocca_serie(crea_serie.cliente_id, array[vecchia.barbiere_id, crea_serie.barbiere_id]);
    select * into vecchia from public.serie_appuntamenti x where x.id = rinnova for update;
    if vecchia.id is null then
      perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
    end if;
    if vecchia.cliente_id is distinct from crea_serie.cliente_id
       or vecchia.cliente_senza_app_id is distinct from scheda then
      perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento fisso è appena cambiato: riprova');
    end if;
    if vecchia.fermata_il is not null then
      perform private.rifiuta('serie_finita', 'Questo appuntamento fisso è stato fermato');
    end if;
    if exists (select 1 from public.serie_appuntamenti n where n.sostituisce_id = vecchia.id) then
      perform private.rifiuta('serie_sostituita', 'Questo appuntamento fisso è stato cambiato: rinnova quello nuovo');
    end if;
    if exists (select 1 from public.serie_appuntamenti n where n.rinnova_id = vecchia.id) then
      perform private.rifiuta('serie_rinnovata', 'Questo appuntamento fisso è già stato rinnovato');
    end if;
    if inizio is null or not isfinite(inizio)
       or (inizio at time zone (select i.fuso_orario from public.impostazioni_salone i))::date <= vecchia.fino_al then
      perform private.rifiuta('parametri_non_validi', 'Il rinnovo comincia dopo l''ultima data');
    end if;
  else
    perform private.blocca_serie(crea_serie.cliente_id, array[crea_serie.barbiere_id]);
  end if;
  -- 0057: se la scheda si sta collegando a un account si aspetta, e dopo non c'è più.
  if scheda is not null and nuovo_cliente is null then
    perform 1 from public.clienti_senza_app k where k.id = scheda for key share;
    if not found then
      perform private.rifiuta('non_trovato', 'Cliente non trovato');
    end if;
  end if;
  select * into r from private.scrivi_serie(crea_serie.cliente_id, scheda, crea_serie.servizio_id,
         crea_serie.barbiere_id, inizio, ogni_settimane, fino_al, coalesce(fuori_orario_ok, false), null);
  if rinnova is not null then
    update public.serie_appuntamenti x set rinnova_id = rinnova where x.id = r.serie;
  end if;
  perform private.avvisa_serie('serie_creata', r.primo);
  -- primo_inizio: l'app torna all'agenda del giorno del primo appuntamento creato.
  return json_build_object('serie_id', r.serie, 'creati', r.creati, 'saltate', r.saltate,
                           'primo', r.primo,
                           'primo_inizio', (select lower(x.periodo) from public.appuntamenti x where x.id = r.primo));
end;
$$;
