-- 0032 · Operazioni del salone: nuovo, annulla, non venuto (tappa 3, PR 3)
--
-- Lo staff (barbieri e proprietario) segna, annulla e segna "non venuto" solo con le funzioni
-- salone_* (T3-04). Il trigger delle prenotazioni riconosce queste funzioni da un marcatore che
-- solo loro scrivono, così un barbiere che scrive da sé dall'API resta un cliente come gli altri
-- (revisione del piano, B1). Le chiusure valgono su ogni strada dell'API, proprietario compreso
-- (B2). Il registro delle modifiche dice chi ha fatto cosa a un appuntamento (T3-08).
--
-- Contenuto:
-- - private.operazioni_salone e private.operazione_salone() (il marcatore);
-- - private.in_chiusura e private.orario_salone (i controlli dell'orario per lo staff);
-- - appuntamenti.fuori_orario_ok (scritta solo dalle funzioni; la 0037 aggiunge "Tieni");
-- - trigger di inserimento e di aggiornamento: chiusure per tutti, regole dello staff solo dentro
--   le funzioni, fuori_orario_ok tolto quando l'orario cambia fuori dalle funzioni;
-- - registro private.storico_appuntamenti, scritto da trigger, pulito dopo 24 mesi;
-- - coda: "Era venuto" non manda una seconda conferma (revisione del piano, I3b);
-- - orari_liberi_salone, salone_nuovo_appuntamento, salone_annulla_appuntamento,
--   salone_segna_mancato;
-- - appuntamento_salone con il registro; esporta_miei_dati con le proprie voci del registro.
--
-- Ordine dei lock (uguale a sposta_appuntamento ed elimina_account): profilo del cliente
-- for key share, lock del cliente, account dello staff for key share, lock del telefono (scheda
-- nuova), lock dei barbieri in ordine di id, poi le righe. L'account dello staff si blocca prima
-- delle righe perché il registro lo indica (chiave esterna): preso dopo, contro l'eliminazione
-- dell'account della stessa persona (che aspetta la riga dell'appuntamento per togliere creato_da)
-- sarebbe uno stallo (revisione della PR 3). La riga dei barbieri non si blocca mai (né for share né for update): il
-- trigger della 0037 che disattiva un barbiere tiene la riga e aspetta il lock del barbiere, e un
-- for share preso dopo quel lock chiuderebbe un ciclo (40P01). Il lock del barbiere basta.

-- ---------------------------------------------------------------------------------------------
-- Il marcatore delle operazioni del salone

-- Una riga per transazione, scritta all'inizio di una funzione salone_* e tolta alla fine (se la
-- funzione fallisce sparisce con la transazione). Nessun ruolo dell'API la può scrivere né
-- leggere: in SQL chiunque può impostare una variabile di sessione, non una riga di questa
-- tabella (revisione del piano, I1).
create table private.operazioni_salone (
  transazione bigint primary key,
  iniziata_il timestamptz not null default now()
);

comment on table private.operazioni_salone is
  'Marcatore delle funzioni salone_* (0032): il trigger delle prenotazioni tratta da salone lo '
  'staff solo dentro queste funzioni.';

alter table private.operazioni_salone enable row level security;
revoke all on private.operazioni_salone from public, anon, authenticated;

create function private.operazione_salone()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.operazioni_salone where transazione = txid_current_if_assigned())
$$;

create function private.inizia_operazione_salone()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.operazioni_salone (transazione) values (txid_current())
  on conflict (transazione) do nothing
$$;

create function private.finisci_operazione_salone()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.operazioni_salone where transazione = txid_current_if_assigned()
$$;

revoke all on function private.operazione_salone() from public, anon, authenticated;
revoke all on function private.inizia_operazione_salone() from public, anon, authenticated;
revoke all on function private.finisci_operazione_salone() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Controlli dell'orario per lo staff

-- C'è una chiusura del salone o del barbiere che tocca il periodo?
create function private.in_chiusura(p_barbiere uuid, p_periodo tstzrange)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.chiusure c
    where (c.barbiere_id is null or c.barbiere_id = p_barbiere)
      and c.periodo && p_periodo
  )
$$;

-- Le regole dell'orario per lo staff dentro le funzioni del salone: niente preavviso, niente
-- limite dei giorni prenotabili, niente passo della fascia (l'ora a mano va ogni 5 minuti), ma
-- servizio e barbiere attivi e abbinati, un orario locale che esiste davvero, non più indietro di
-- 15 minuti (chi arriva al banco e si siede subito), dentro una fascia salvo conferma.
-- Restituisce il codice del problema o null. Le chiusure si controllano a parte, per tutti.
create function private.orario_salone(
  p_barbiere uuid,
  p_servizio uuid,
  p_periodo tstzrange,
  p_fuori_orario_ok boolean,
  p_nuovo boolean
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  inizio_locale timestamp;
  fine_locale timestamp;
begin
  if not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    join public.servizi s on s.id = bs.servizio_id
    where b.id = p_barbiere and b.attivo and s.id = p_servizio and s.attivo
  ) then
    return 'servizio_non_disponibile';
  end if;
  if lower(p_periodo) is null or upper(p_periodo) is null then
    return 'orario_non_valido';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  inizio_locale := lower(p_periodo) at time zone fuso;
  fine_locale := upper(p_periodo) at time zone fuso;
  if lower(p_periodo) <> date_trunc('minute', lower(p_periodo))
     or extract(minute from inizio_locale)::integer % 5 <> 0
     or not private.ora_locale_valida(inizio_locale, fuso) then
    return 'orario_non_valido';
  end if;
  if p_nuovo and lower(p_periodo) < now() - interval '15 minutes' then
    return 'nel_passato';
  end if;
  if not coalesce(p_fuori_orario_ok, false) and not exists (
    select 1
    from private.fasce_effettive(array[p_barbiere], inizio_locale::date, inizio_locale::date) f
    where f.inizio <= inizio_locale::time
      and fine_locale <= f.giorno + f.fine
  ) then
    return 'fuori_orario';
  end if;
  return null;
end;
$$;

revoke all on function private.in_chiusura(uuid, tstzrange) from public, anon, authenticated;
revoke all on function private.orario_salone(uuid, uuid, tstzrange, boolean, boolean)
  from public, anon, authenticated;

-- Il rifiuto con il nome del barbiere nel messaggio ("È fuori dall'orario di Luigi").
create function private.rifiuta_orario_salone(p_codice text, p_barbiere uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nome text := (select b.nome from public.barbieri b where b.id = p_barbiere);
begin
  perform private.rifiuta(p_codice, case p_codice
    when 'servizio_non_disponibile' then 'Questo barbiere non fa questo servizio'
    when 'orario_non_valido' then 'Orario non valido: scegli un''ora che esiste, ogni 5 minuti'
    when 'nel_passato' then 'L''orario è già passato'
    when 'fuori_orario' then format('È fuori dall''orario di %s: conferma per segnarlo lo stesso', nome)
    when 'chiuso' then format('%s è assente in quell''orario', nome)
    else 'Orario non previsto'
  end);
end;
$$;

revoke all on function private.rifiuta_orario_salone(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- fuori_orario_ok

alter table public.appuntamenti
  add column fuori_orario_ok boolean not null default false;

comment on column public.appuntamenti.fuori_orario_ok is
  'Segnato fuori dall''orario del barbiere con la conferma dello staff (0032). La scrivono solo le '
  'funzioni del salone (nessun grant): un cambio di orario o di barbiere fatto altrove la toglie.';

-- ---------------------------------------------------------------------------------------------
-- Trigger di inserimento

-- Come la versione della 0021, con tre strade:
-- - server (chi non passa dall'API come utente: Studio, postino, pulizie): nessun controllo;
-- - salone: il proprietario sulle sue policy dirette (solo le chiusure) e lo staff dentro una
--   funzione salone_* (chiusure, servizio, orario che esiste, fasce salvo fuori_orario_ok);
-- - cliente: tutti gli altri, compreso un barbiere che scrive da sé dall'API (B1).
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
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');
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
  new.nome_cliente := null;
  new.telefono_cliente := null;
  new.stato := 'prenotato';
  new.motivo_annullamento := null;
  new.fuori_orario_ok := false;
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
-- Trigger di aggiornamento

-- Come la versione della 0030, più:
-- - security definer (legge le chiusure, che la RLS nasconde in parte al barbiere);
-- - chiusure per ogni utente dell'API quando cambiano orario o barbiere di un appuntamento
--   prenotato, o un annullato torna prenotato (B2);
-- - dentro una funzione del salone, le regole dell'orario dello staff (0033: spostamenti);
-- - fuori da una funzione del salone, un cambio di orario o di barbiere toglie fuori_orario_ok.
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
  -- eccezione: "era venuto" dalle funzioni del salone (da mancato a prenotato, stesso orario), che
  -- non è una prenotazione nuova. Un mancato o svolto rimesso a prenotato a mano si controlla
  -- (revisione della PR 3: altrimenti si entrava in una chiusura passando da mancato).
  if (sposta or old.stato <> 'prenotato')
     and not (old.stato = 'mancato' and salone and not sposta)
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
-- Registro delle modifiche (T3-08)

-- Chi ha fatto cosa a un appuntamento: lo legge il dettaglio in agenda, mai un elenco per persona
-- (art. 4 dello Statuto dei lavoratori). Dell'autore si tiene l'account solo se è dello staff: per
-- il cliente basta "il cliente" (l'appuntamento è suo), per postino e pulizie "sistema". Così
-- l'eliminazione dell'account di un cliente non lascia niente da togliere (I11); quella di un
-- barbiere lascia le voci senza nome (on delete set null).
create table private.storico_appuntamenti (
  id bigint generated always as identity primary key,
  appuntamento_id uuid not null references public.appuntamenti (id) on delete cascade,
  creato_il timestamptz not null default now(),
  autore text not null check (autore in ('cliente', 'staff', 'sistema')),
  utente_id uuid references auth.users (id) on delete set null,
  azione text not null check (azione in (
    'creato', 'spostato', 'modificato', 'annullato', 'mancato', 'svolto', 'era_venuto',
    'riattivato'
  )),
  prima jsonb,
  dopo jsonb not null,
  check (utente_id is null or autore = 'staff')
);

comment on table private.storico_appuntamenti is
  'Registro delle modifiche agli appuntamenti (T3-08, 0032): barbiere, servizio, inizio e stato '
  'prima e dopo, con l''autore. Si cancella con l''appuntamento e dopo 24 mesi.';

alter table private.storico_appuntamenti enable row level security;
revoke all on private.storico_appuntamenti from public, anon, authenticated;

create index storico_appuntamenti_appuntamento on private.storico_appuntamenti (appuntamento_id, creato_il);
create index storico_appuntamenti_utente on private.storico_appuntamenti (utente_id)
  where utente_id is not null;
create index storico_appuntamenti_creato_il on private.storico_appuntamenti (creato_il);

create function private.scrivi_storico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  autore text;
  azione text;
begin
  autore := case
    when coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated' or utente is null then 'sistema'
    when utente = coalesce(new.cliente_id, old.cliente_id) then 'cliente'
    else 'staff'
  end;
  if tg_op = 'INSERT' then
    azione := 'creato';
  elsif new.stato is distinct from old.stato then
    azione := case
      when new.stato = 'annullato' then 'annullato'
      when new.stato = 'mancato' then 'mancato'
      when new.stato = 'svolto' then 'svolto'
      when old.stato = 'mancato' then 'era_venuto'
      else 'riattivato'
    end;
  elsif new.servizio_id is distinct from old.servizio_id then
    azione := 'modificato';
  else
    azione := 'spostato';
  end if;

  insert into private.storico_appuntamenti (appuntamento_id, autore, utente_id, azione, prima, dopo)
  values (
    new.id,
    autore,
    -- L'account solo se esiste ancora: durante l'eliminazione di un account (anche dello staff)
    -- la riga di auth.users è già andata e la chiave esterna fallirebbe.
    case when autore = 'staff' then (select u.id from auth.users u where u.id = utente) end,
    azione,
    case when tg_op = 'UPDATE' then jsonb_build_object(
      'barbiere_id', old.barbiere_id, 'servizio_id', old.servizio_id,
      'inizio', lower(old.periodo), 'stato', old.stato, 'motivo', old.motivo_annullamento) end,
    jsonb_build_object(
      'barbiere_id', new.barbiere_id, 'servizio_id', new.servizio_id,
      'inizio', lower(new.periodo), 'stato', new.stato, 'motivo', new.motivo_annullamento)
  );
  return null;
end;
$$;

revoke all on function private.scrivi_storico() from public, anon, authenticated;

create trigger scrivi_storico_inserimento
after insert on public.appuntamenti
for each row
execute function private.scrivi_storico();

create trigger scrivi_storico_aggiornamento
after update of stato, periodo, barbiere_id, servizio_id on public.appuntamenti
for each row
when (old.stato is distinct from new.stato
      or old.periodo is distinct from new.periodo
      or old.barbiere_id is distinct from new.barbiere_id
      or old.servizio_id is distinct from new.servizio_id)
execute function private.scrivi_storico();

-- Pulizia notturna: voci più vecchie di 24 mesi (T3-08). Restituisce quante.
create function private.pulisci_storico_appuntamenti()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolte integer;
begin
  delete from private.storico_appuntamenti where creato_il < now() - interval '24 months';
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;

revoke all on function private.pulisci_storico_appuntamenti() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Coda: "Era venuto" non è una prenotazione nuova (I3b)

-- Come la versione della 0028; cambia solo il ramo "torna prenotato": da mancato a prenotato
-- nessun messaggio, solo i promemoria (se l'appuntamento è ancora futuro, condizione già sopra).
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
    tipo := case when new.sostituisce_id is not null then 'spostata' else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      when new.motivo_annullamento in ('spostato', 'account_eliminato') then
        return null;
      else
        tipo := 'annullata_dal_salone';
        canale := 'push_e_email';
    end case;
  elsif new.stato = 'prenotato' then
    if old.stato = 'mancato' and new.cliente_id is not distinct from old.cliente_id
       and new.periodo is not distinct from old.periodo
       and new.barbiere_id is not distinct from old.barbiere_id then
      -- "Era venuto": il cliente l'aveva già, nessun messaggio; tornano solo i promemoria.
      tipo := null;
    elsif old.stato <> 'prenotato' or new.cliente_id is distinct from old.cliente_id then
      tipo := 'confermata';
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
-- Orari liberi per lo staff

-- Come orari_liberi per un giorno, senza preavviso, limite dei giorni prenotabili e regole del
-- cliente; ignora (qualunque appuntamento) libera il suo orario, per lo spostamento (0033).
create function public.orari_liberi_salone(
  servizio uuid,
  barbiere uuid,
  giorno date,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  oggi date;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  oggi := (now() at time zone (select i.fuso_orario from public.impostazioni_salone i))::date;
  if giorno is null or giorno < oggi or giorno > oggi + 366 or barbiere is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  if not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    join public.servizi s on s.id = bs.servizio_id
    where b.id = orari_liberi_salone.barbiere and b.attivo
      and s.id = orari_liberi_salone.servizio and s.attivo
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;
  if ignora is not null and not exists (select 1 from public.appuntamenti a where a.id = ignora) then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;

  return query
    select x.barbiere_id, x.inizio
    from private.orari_liberi_periodo(servizio, barbiere, giorno, giorno, null, ignora, '{}', true) x;
end;
$$;

comment on function public.orari_liberi_salone(uuid, uuid, date, uuid) is
  'Orari liberi di un barbiere in un giorno per lo staff (0032): senza preavviso né limite.';
revoke all on function public.orari_liberi_salone(uuid, uuid, date, uuid) from public, anon;
grant execute on function public.orari_liberi_salone(uuid, uuid, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Funzioni del salone

-- L'account di chi dello staff sta lavorando, for key share: da qui la sua eliminazione aspetta
-- la fine dell'operazione (vedi l'ordine dei lock in cima).
create function private.blocca_staff()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from auth.users u where u.id = (select auth.uid()) for key share;
  -- Se l'account è stato eliminato mentre aspettavamo il lock, la riga non c'è più: il controllo
  -- e_staff fatto all'inizio non vale più. Lo rifacciamo in un'istruzione nuova, che vede anche
  -- il collegamento al barbiere tolto nel frattempo.
  if not found or not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.blocca_staff() from public, anon, authenticated;

-- Blocca un appuntamento esistente nell'ordine dei lock e lo restituisce. Se tra la lettura e i
-- lock il cliente o il barbiere sono cambiati, i lock presi non sono quelli giusti: errore
-- appuntamento_cambiato (l'app rilegge), come sposta_appuntamento.
create function private.blocca_appuntamento_salone(p_id uuid, p_barbiere_nuovo uuid default null)
returns public.appuntamenti
language plpgsql
security definer
set search_path = ''
as $$
declare
  letto public.appuntamenti;
  a public.appuntamenti;
  b uuid;
begin
  select * into letto from public.appuntamenti where id = p_id;
  if letto.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  if letto.cliente_id is not null then
    perform 1 from public.profili where id = letto.cliente_id for key share;
    perform pg_advisory_xact_lock(hashtextextended(letto.cliente_id::text, 0));
  end if;
  perform private.blocca_staff();
  for b in
    select distinct x from unnest(array[letto.barbiere_id, p_barbiere_nuovo]) x
    where x is not null order by x
  loop
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || b::text, 0));
  end loop;
  select * into a from public.appuntamenti where id = p_id for update;
  if a.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  if a.cliente_id is distinct from letto.cliente_id or a.barbiere_id is distinct from letto.barbiere_id then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
  return a;
end;
$$;

revoke all on function private.blocca_appuntamento_salone(uuid, uuid) from public, anon, authenticated;

-- Un appuntamento nuovo segnato dallo staff. Chi viene si dice in uno solo dei tre modi: un
-- cliente dell'app (cliente_id), una scheda già segnata (cliente_senza_app_id) o una persona
-- nuova senza app (nuovo_cliente: {"nome", "cognome", "telefono", "crea_comunque"}; con un
-- telefono già noto si ferma con telefono_esistente, come nella 0031). Prezzo e durata dal
-- listino di adesso. Il cliente dell'app riceve la conferma (trigger della coda).
create function public.salone_nuovo_appuntamento(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  nuovo_cliente jsonb,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  fuori_orario_ok boolean default false
)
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
    if not exists (select 1 from public.clienti_senza_app k where k.id = scheda) then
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
    tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)'), 'prenotato',
    s.prezzo_centesimi, salone_nuovo_appuntamento.fuori_orario_ok
  )
  returning id into id_nuovo;
  perform private.finisci_operazione_salone();
  return id_nuovo;
end;
$$;

comment on function public.salone_nuovo_appuntamento(uuid, uuid, jsonb, uuid, uuid, timestamptz, boolean) is
  'Lo staff segna un appuntamento (0032): cliente dell''app, scheda senza app o persona nuova.';
revoke all on function public.salone_nuovo_appuntamento(uuid, uuid, jsonb, uuid, uuid, timestamptz, boolean)
  from public, anon;
grant execute on function public.salone_nuovo_appuntamento(uuid, uuid, jsonb, uuid, uuid, timestamptz, boolean)
  to authenticated;

-- Lo staff annulla un appuntamento non ancora iniziato. versione è aggiornato_il letto dall'app:
-- se nel frattempo qualcuno l'ha cambiato, appuntamento_cambiato. Il cliente dell'app riceve
-- "Il salone ha annullato" (trigger della coda).
create function public.salone_annulla_appuntamento(appuntamento_id uuid, versione timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if appuntamento_id is null or versione is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  a := private.blocca_appuntamento_salone(appuntamento_id);
  if a.aggiornato_il <> versione then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
  if a.stato <> 'prenotato' then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non è più da fare');
  end if;
  if lower(a.periodo) <= now() then
    perform private.rifiuta('gia_iniziato', 'È già iniziato: se non è venuto, segnalo come non venuto');
  end if;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set stato = 'annullato', motivo_annullamento = 'salone'
  where x.id = a.id;
  perform private.finisci_operazione_salone();
end;
$$;

comment on function public.salone_annulla_appuntamento(uuid, timestamptz) is
  'Lo staff annulla un appuntamento non ancora iniziato (0032), con la versione letta.';
revoke all on function public.salone_annulla_appuntamento(uuid, timestamptz) from public, anon;
grant execute on function public.salone_annulla_appuntamento(uuid, timestamptz) to authenticated;

-- "Non è venuto" (mancato = true, da un'ora prima dell'inizio, regola della 0028) e "Era venuto"
-- (mancato = false: torna prenotato). Nessun messaggio al cliente in tutti e due i casi (T3-09).
create function public.salone_segna_mancato(appuntamento_id uuid, mancato boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
  da public.stato_appuntamento;
  verso public.stato_appuntamento;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if appuntamento_id is null or mancato is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  if mancato then
    da := 'prenotato';
    verso := 'mancato';
  else
    da := 'mancato';
    verso := 'prenotato';
  end if;
  a := private.blocca_appuntamento_salone(appuntamento_id);
  if a.stato <> da and mancato then
    perform private.rifiuta('non_modificabile', 'Si può segnare come non venuto solo un appuntamento da fare');
  elsif a.stato <> da then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non è segnato come non venuto');
  end if;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set stato = verso
  where x.id = a.id;
  perform private.finisci_operazione_salone();
end;
$$;

comment on function public.salone_segna_mancato(uuid, boolean) is
  'Lo staff segna "non venuto" o "era venuto" (0032), senza messaggi al cliente.';
revoke all on function public.salone_segna_mancato(uuid, boolean) from public, anon;
grant execute on function public.salone_segna_mancato(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Dettaglio con il registro

-- Come la versione della 0031, con fuori_orario_ok e il registro: per ogni voce quando, cosa,
-- chi (il cliente, il salone con nome e iniziale di chi l'ha fatto, il sistema) e i nomi di
-- barbiere e servizio prima e dopo.
create or replace function public.appuntamento_salone(appuntamento_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  risultato jsonb;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;

  select jsonb_build_object(
    'id', a.id,
    'barbiere_id', a.barbiere_id,
    'barbiere', b.nome,
    'servizio_id', a.servizio_id,
    'servizio', s.nome,
    'prezzo_centesimi', a.prezzo_centesimi,
    'inizio', lower(a.periodo),
    'fine', upper(a.periodo),
    'stato', a.stato,
    'motivo_annullamento', a.motivo_annullamento,
    'annullato_il', a.annullato_il,
    'creato_il', a.creato_il,
    'aggiornato_il', a.aggiornato_il,
    'serie_id', null,
    'fuori_orario', not exists (
      select 1
      from private.fasce_effettive(array[a.barbiere_id],
             (lower(a.periodo) at time zone fuso)::date,
             (lower(a.periodo) at time zone fuso)::date) f
      where f.inizio <= (lower(a.periodo) at time zone fuso)::time
        and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine),
    'fuori_orario_ok', a.fuori_orario_ok,
    'cliente', case
      when a.cliente_id is not null then jsonb_build_object(
        'tipo', 'app',
        'id', p.id,
        'nome', p.nome,
        'cognome', p.cognome,
        'telefono', p.telefono,
        'cliente_dal', p.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_id = a.cliente_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_id = a.cliente_id and x.stato = 'mancato'))
      when a.cliente_senza_app_id is not null then jsonb_build_object(
        'tipo', 'senza_app',
        'id', k.id,
        'nome', k.nome,
        'cognome', k.cognome,
        'telefono', k.telefono,
        'cliente_dal', k.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'mancato'))
      else jsonb_build_object('tipo', 'anonimo')
    end,
    'storico', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'autore', h.autore,
          -- Nome e iniziale di chi dello staff l'ha fatto; null se l'account non c'è più.
          'chi', case when h.autore = 'staff' then (
            select btrim(coalesce(pr.nome, '') || ' ' || coalesce(left(pr.cognome, 1) || '.', ''))
            from public.profili pr where pr.id = h.utente_id) end,
          'prima', case when h.prima is not null then h.prima || jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.prima ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.prima ->> 'servizio_id')::uuid)) end,
          'dopo', h.dopo || jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.dopo ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.dopo ->> 'servizio_id')::uuid)))
        order by h.creato_il, h.id)
      from private.storico_appuntamenti h
      where h.appuntamento_id = a.id), '[]'::jsonb)
  )
  into risultato
  from public.appuntamenti a
  join public.barbieri b on b.id = a.barbiere_id
  join public.servizi s on s.id = a.servizio_id
  left join public.profili p on p.id = a.cliente_id
  left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
  where a.id = appuntamento_salone.appuntamento_id;

  if risultato is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  return risultato;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: le proprie voci del registro

-- Come la versione della 0030 (sempre versione 3): registro_modifiche ora ha le voci scritte da
-- questo account come staff.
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
