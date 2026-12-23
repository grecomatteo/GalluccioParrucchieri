-- 0050 · Correzioni della revisione critica di fine tappa 3 (handoff/tappa-3/REVISIONE-finale.md).
--
-- 1. Stallo tra l'eliminazione dell'account di una persona dello staff e chiudi_e_annulla (o
--    ferma_serie, cambia_serie). Eliminato l'account, la cascata "on delete set null" scrive
--    creato_da / creata_da su tutti gli appuntamenti, le schede e le serie che quella persona ha
--    inserito, nell'ordine del suo piano; la chiusura annulla gli stessi appuntamenti nel proprio.
--    Se gli ordini sono diversi e le corse si incrociano: 40P01. Correzione: prima della cascata,
--    chi elimina l'account blocca anche quelle righe, con la stessa tecnica della 0046 (nowait con
--    riprova: mentre aspetta non tiene niente, quindi nessuno resta in cerchio), e prima ancora
--    blocca la riga dell'account, come le funzioni del salone. Ordine dei lock dell'eliminazione:
--    profilo → account → telefoni → schede, serie e appuntamenti (nowait) → coda e il resto.
-- 2. "Era venuto" su un appuntamento segnato "non venuto" in anticipo (si può da un'ora prima
--    dell'inizio) e poi finito dentro una chiusura lo rimetteva "prenotato" senza nessun avviso:
--    il trigger saltava il controllo della chiusura per tutti gli "era venuto". Ora lo salta solo
--    se l'appuntamento è già iniziato (lì "era venuto" corregge il passato).
-- 3. Due appuntamenti sovrapposti della stessa scheda (cliente senza app): una persona non sta su
--    due poltrone, come per i clienti dell'app (R-02 della 0010). Le funzioni del salone lo
--    controllavano solo prima di scrivere; ora lo regge anche il database, con 23P01 e il nome del
--    vincolo (l'app lo tratta come niente_sovrapposizioni_cliente).
-- 4. I messaggi di una serie cambiata o fermata sono avvisi decisi dal salone: per notifica ed
--    email (T2-11), come annullata_dal_salone e spostata dal salone. Prima solo push_o_email.
-- 5. Minori: RLS sulla tabella delle festività (in private, nessun grant, ma ogni tabella ha la
--    RLS accesa) e indici sulle chiavi esterne di serie_appuntamenti.

-- ---------------------------------------------------------------------------------------------
-- 1. Le righe da bloccare prima dell'eliminazione: del cliente e scritte da lui

-- Come la 0046, più le righe che l'account ha creato (staff): schede, serie, appuntamenti. Le
-- schede e le serie prima degli appuntamenti, come le funzioni delle serie (serie, poi le sue
-- date); con il nowait l'ordine conta solo per il tentativo finale, che aspetta.
create or replace function private.blocca_appuntamenti_cliente(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tentativo integer := 0;
begin
  loop
    begin
      perform 1 from public.clienti_senza_app k
      where k.creato_da = utente
      order by k.id
      for no key update nowait;
      perform 1 from public.serie_appuntamenti s
      where s.creata_da = utente
      order by s.id
      for no key update nowait;
      perform 1 from public.appuntamenti a
      where a.cliente_id = utente or a.creato_da = utente
      order by a.id
      for no key update nowait;
      return;
    exception when lock_not_available then
      tentativo := tentativo + 1;
      -- 5, 10, 15 … ms: circa un secondo in tutto con 19 attese.
      exit when tentativo >= 20;
      perform pg_sleep(0.005 * tentativo);
    end;
  end loop;
  perform 1 from public.clienti_senza_app k
  where k.creato_da = utente
  order by k.id
  for no key update;
  perform 1 from public.serie_appuntamenti s
  where s.creata_da = utente
  order by s.id
  for no key update;
  perform 1 from public.appuntamenti a
  where a.cliente_id = utente or a.creato_da = utente
  order by a.id
  for no key update;
end;
$$;

comment on function private.blocca_appuntamenti_cliente(uuid) is
  '0046, 0050: blocca gli appuntamenti di un cliente e le schede, le serie e gli appuntamenti che '
  'ha creato (staff), senza tenerne nessuno mentre aspetta (nowait con riprova). Solo dopo il '
  'profilo bloccato.';
revoke all on function private.blocca_appuntamenti_cliente(uuid) from public, anon, authenticated;

-- Come la 0046, con l'account bloccato subito dopo il profilo. Dal pannello di Supabase è già così:
-- la cancellazione blocca prima la riga di auth.users.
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

  -- Nome e telefono scritti dal salone e i collegamenti tra spostamenti: dopo l'eliminazione gli
  -- appuntamenti restano solo come storico anonimo del salone, non ricollegabili tra loro.
  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, sostituisce_id = null
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli, telefoni e
  -- coda (trigger togli_coda_del_profilo); negli appuntamenti cliente_id diventa vuoto. Il
  -- trigger della 0016 lo annota.
  delete from auth.users where id = utente;
end;
$$;

revoke all on function private.cancella_account(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. "Era venuto" dentro una chiusura: solo per un appuntamento già iniziato

-- Come la 0035, con l'eccezione di "era venuto" limitata al passato.
create or replace function private.appuntamento_prima_di_aggiornare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  server boolean;
  salone boolean;
  sposta boolean;
  codice text;
begin
  if new.creato_da is distinct from old.creato_da
     and (to_jsonb(new) - 'creato_da') = (to_jsonb(old) - 'creato_da') then
    return new;
  end if;
  new.aggiornato_il := now();
  if new.stato in ('svolto', 'mancato') and old.stato = 'prenotato'
     and lower(new.periodo) > now() + interval '1 hour' then
    raise exception 'Non è ancora il momento: per toglierlo annullalo, così il cliente lo sa'
      using errcode = 'P0001', hint = 'non_ancora_iniziato';
  end if;
  if new.stato = 'annullato' and old.stato <> 'annullato' then
    new.annullato_il := now();
    new.motivo_annullamento := coalesce(new.motivo_annullamento, 'salone');
  elsif new.stato <> 'annullato' then
    if old.motivo_annullamento = 'spostato' then
      raise exception 'Questo appuntamento è stato spostato: modifica quello nuovo'
        using errcode = 'P0001', hint = 'spostato_non_riattivabile';
    end if;
    new.annullato_il := null;
    new.motivo_annullamento := null;
    -- 0035: riattivato (dal salone), non è più annullato da quella chiusura.
    new.chiusura_id := null;
  end if;

  sposta := new.periodo is distinct from old.periodo or new.barbiere_id is distinct from old.barbiere_id;
  salone := (select private.operazione_salone());
  if sposta and not salone then
    new.fuori_orario_ok := false;
  end if;

  server := coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated';
  if server or new.stato <> 'prenotato' then
    return new;
  end if;
  -- Ogni appuntamento che diventa o resta prenotato con un orario nuovo si controlla. Unica
  -- eccezione: "era venuto" dalle funzioni del salone (da mancato a prenotato, stesso orario) su un
  -- appuntamento già iniziato, che corregge il passato e non è una prenotazione nuova. Uno segnato
  -- "non venuto" in anticipo e finito poi in una chiusura si controlla come gli altri (0050):
  -- prima tornava prenotato dentro la chiusura, senza avviso al cliente.
  if (sposta or old.stato <> 'prenotato')
     and not (old.stato = 'mancato' and salone and not sposta and lower(new.periodo) <= now())
     and private.in_chiusura(new.barbiere_id, new.periodo) then
    perform private.rifiuta_orario_salone('chiuso', new.barbiere_id);
  end if;
  if salone and (sposta or new.servizio_id is distinct from old.servizio_id) then
    codice := private.orario_salone(new.barbiere_id, new.servizio_id, new.periodo, false, false);
    if codice is null then
      new.fuori_orario_ok := false;
    elsif not (codice = 'fuori_orario' and new.fuori_orario_ok) then
      perform private.rifiuta_orario_salone(codice, new.barbiere_id);
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Una scheda non ha due appuntamenti sovrapposti

alter table public.appuntamenti
  add constraint niente_sovrapposizioni_scheda exclude using gist (
    cliente_senza_app_id with =,
    periodo with &&
  ) where (stato <> 'annullato' and cliente_senza_app_id is not null);

-- ---------------------------------------------------------------------------------------------
-- 4. Serie cambiata o fermata: notifica ed email (T2-11)

-- Come la 0036: serie_creata resta come una conferma (email solo a chi non ha telefoni), gli
-- altri due sono avvisi del salone.
create or replace function private.avvisa_serie(p_tipo private.tipo_notifica, p_appuntamento uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
begin
  select * into a from public.appuntamenti x where x.id = p_appuntamento;
  if a.id is null or a.cliente_id is null or lower(a.periodo) <= now() then
    return;
  end if;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
  values (a.cliente_id, p_tipo,
          case when p_tipo = 'serie_creata' then 'push_o_email' else 'push_e_email' end::private.canale_notifica,
          a.id, a.periodo);
  perform pg_notify('coda_notifiche', '');
end;
$$;
revoke all on function private.avvisa_serie(private.tipo_notifica, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Minori

alter table private.festivita_nazionali enable row level security;
revoke all on table private.festivita_nazionali from public, anon, authenticated, service_role;

-- Le chiavi esterne senza indice: l'eliminazione dell'account dello staff (creata_da), di un
-- servizio o di un barbiere (il controllo della chiave) leggevano tutta la tabella.
create index serie_appuntamenti_creata_da_idx on public.serie_appuntamenti (creata_da)
  where creata_da is not null;
create index serie_appuntamenti_servizio_idx on public.serie_appuntamenti (servizio_id);
create index serie_appuntamenti_barbiere_idx on public.serie_appuntamenti (barbiere_id);

-- L'app sceglie l'id di un barbiere nuovo (src/lib/gestionale/barbieri.ts): se la risposta
-- dell'inserimento si perde per la rete, il nuovo invio trova la stessa riga (23505) e la aggiorna
-- invece di crearne una seconda. Chi può inserire resta solo il proprietario (policy).
grant insert (id) on table public.barbieri to authenticated;
