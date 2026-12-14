-- Chiusure con avviso ai clienti (tappa 3, PR 5; T3-02, F1-13, OR-03).
--
-- Una chiusura (un barbiere assente, o tutto il salone) si crea solo con chiudi_e_annulla: in una
-- transazione inserisce la chiusura e annulla con motivo "chiusura" gli appuntamenti da fare che
-- la toccano; il trigger della coda manda a ognuno "annullata_per_chiusura" (notifica ed email,
-- mai il motivo). Il proprietario vede prima l'anteprima (chi è coinvolto, quante email partono
-- oggi e quante domani per il budget del postino), poi il riepilogo (avvisati, hanno riprenotato,
-- da chiamare), e può riaprire. Le scritture dirette sulla tabella chiusure non ci sono più: una
-- chiusura inserita a mano lasciava gli appuntamenti dentro senza avviso.
-- Festività: tabella delle feste fisse e proposte per anno (Pasqua e Pasquetta calcolate, patrono
-- dalle impostazioni). Pulizia: chiusure e periodi finiti da più di 12 mesi.
--
-- Ordine dei lock di chiudi_e_annulla (come le prenotazioni e l'eliminazione dell'account):
-- profili dei clienti coinvolti (for key share) e lock dei clienti in ordine di id, poi l'account
-- di chi chiude, poi i lock dei barbieri in ordine di id (tutti, per il salone), poi rilettura. Se
-- nel frattempo è comparso un cliente nuovo, la funzione ricomincia (al più tre volte) dentro un
-- blocco con eccezione: i lock del tentativo fallito si rilasciano con lui.

-- ---------------------------------------------------------------------------------------------
-- Tipi e colonne

alter type public.motivo_annullamento add value if not exists 'chiusura';
alter type private.tipo_notifica add value if not exists 'annullata_per_chiusura';

alter table public.appuntamenti
  add column chiusura_id uuid references public.chiusure (id) on delete set null;
-- Solo gli annullati per chiusura la portano (confronto sul testo: il valore nuovo del tipo non
-- si può usare come costante nella stessa transazione, 55P04).
alter table public.appuntamenti
  add constraint chiusura_solo_se_annullato check (chiusura_id is null or motivo_annullamento::text = 'chiusura');
create index appuntamenti_chiusura_idx on public.appuntamenti (chiusura_id) where chiusura_id is not null;

comment on column public.appuntamenti.chiusura_id is
  'La chiusura che ha annullato l''appuntamento (0035). La scrive solo chiudi_e_annulla.';

-- Santo patrono (OR-03): proposto ogni anno con le festività nazionali. Tutto o niente.
alter table public.impostazioni_salone
  add column patrono_giorno smallint,
  add column patrono_mese smallint,
  add column patrono_nome text,
  -- Budget giornaliero delle email delle notifiche (revisione del piano, B6): Sweego gratuito ne
  -- ha 100 al giorno condivise con i codici di Auth. Lo legge il postino (PR 8) e lo usa
  -- l'anteprima della chiusura. Non è nel grant del proprietario: dipende dal piano di Sweego.
  add column email_al_giorno integer not null default 60 check (email_al_giorno between 0 and 1000),
  add constraint patrono_completo check (
    (patrono_giorno is null) = (patrono_mese is null) and (patrono_giorno is null) = (patrono_nome is null)),
  add constraint patrono_data_valida check (
    case
      when patrono_giorno is null then true
      when patrono_mese not between 1 and 12 or patrono_giorno not between 1 and 31 then false
      -- Il 2024 è bisestile: il 29 febbraio è valido.
      else patrono_giorno <= extract(day from (make_date(2024, patrono_mese, 1) + interval '1 month' - interval '1 day'))
    end),
  add constraint patrono_nome_valido check (patrono_nome is null or char_length(btrim(patrono_nome)) between 1 and 60);

grant update (patrono_giorno, patrono_mese, patrono_nome) on table public.impostazioni_salone to authenticated;

comment on column public.impostazioni_salone.email_al_giorno is
  'Email delle notifiche al giorno (B6, 0035): oltre, la push parte subito e l''email il mattino dopo.';

-- L'ora in cui l'email di un messaggio è partita: la scrive il postino (PR 8). Serve a contare le
-- email del giorno per il budget, la stessa regola per postino e anteprima della chiusura.
alter table private.coda_notifiche add column email_inviata_il timestamptz;
create index coda_notifiche_email_inviata_idx on private.coda_notifiche (email_inviata_il)
  where email_inviata_il is not null;

-- Le email delle notifiche partite in un giorno locale del salone.
create function private.email_inviate_il(giorno date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from private.coda_notifiche c, public.impostazioni_salone i
  where c.email_inviata_il >= giorno::timestamp at time zone i.fuso_orario
    and c.email_inviata_il < (giorno + 1)::timestamp at time zone i.fuso_orario
$$;

revoke all on function private.email_inviate_il(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Le chiusure si scrivono solo con le funzioni

drop policy if exists "chiusure: il proprietario inserisce" on public.chiusure;
drop policy if exists "chiusure: il proprietario modifica" on public.chiusure;
drop policy if exists "chiusure: il proprietario cancella" on public.chiusure;
revoke insert, update, delete on table public.chiusure from authenticated;
-- Il motivo può essere personale (una malattia): dalla tabella nessuno lo legge più, nemmeno il
-- barbiere sulle proprie chiusure; il proprietario lo vede da chiusure_salone e riepilogo_chiusura.
revoke select on table public.chiusure from authenticated;
grant select (id, barbiere_id, periodo, creato_il) on table public.chiusure to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il trigger prima dell'aggiornamento: un appuntamento riattivato perde la chiusura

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
-- Il trigger della coda: il motivo "chiusura" diventa "annullata_per_chiusura" (regola 3 della
-- specifica: i messaggi in blocco si riconoscono dai dati, mai da variabili di sessione).
-- Come la 0034, più il ramo della chiusura.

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
    tipo := case when new.sostituisce_id is not null then 'spostata' else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      when new.motivo_annullamento in ('spostato', 'account_eliminato') then
        return null;
      when new.motivo_annullamento = 'chiusura' then
        tipo := 'annullata_per_chiusura';
        canale := 'push_e_email';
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
-- Chiusure: controlli comuni

-- private.solo_proprietario() è della 0037; qui si richiama anche dopo il lock dell'account.

-- Un periodo da chiudere: al minuto, inizio prima della fine, fine nel futuro, inizio non oltre 7
-- giorni fa (un barbiere malato da ieri) e non oltre due anni da oggi, al massimo 366 giorni; il
-- barbiere, se c'è, deve esistere. Restituisce il periodo come tstzrange.
create function private.periodo_chiusura(p_barbiere uuid, p_inizio timestamptz, p_fine timestamptz)
returns tstzrange
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_inizio is null or p_fine is null or not isfinite(p_inizio) or not isfinite(p_fine)
     or p_inizio >= p_fine
     or date_trunc('minute', p_inizio) <> p_inizio or date_trunc('minute', p_fine) <> p_fine
     or p_fine <= now()
     or p_inizio < now() - interval '7 days' or p_inizio > now() + interval '2 years'
     or p_fine - p_inizio > interval '366 days' then
    perform private.rifiuta('parametri_non_validi', 'Periodo non valido');
  end if;
  if p_barbiere is not null and not exists (select 1 from public.barbieri b where b.id = p_barbiere) then
    perform private.rifiuta('non_trovato', 'Barbiere non trovato');
  end if;
  return tstzrange(p_inizio, p_fine, '[)');
end;
$$;

revoke all on function private.periodo_chiusura(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Nome breve di chi viene: "Anna R." per un cliente dell'app, lo stesso per una scheda.
create function private.nome_breve(nome text, cognome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(concat_ws(' ', nullif(btrim(nome), ''),
                                   upper(left(nullif(btrim(cognome), ''), 1)) || '.'), ''),
                  'Cliente')
$$;

revoke all on function private.nome_breve(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Anteprima: chi è coinvolto e quante email partono oggi e quante domani

create function public.anteprima_chiusura(barbiere_id uuid, inizio timestamptz, fine timestamptz)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  intervallo tstzrange;
  imp public.impostazioni_salone;
  oggi date;
  righe json;
  totale integer;
  con_app integer;
  email integer;
  restano integer;
begin
  perform private.solo_proprietario();
  intervallo := private.periodo_chiusura(anteprima_chiusura.barbiere_id, inizio, fine);
  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;

  with coinvolti as (
    select a.id, a.barbiere_id, lower(a.periodo) as da, upper(a.periodo) as a_ora, s.nome as servizio,
           b.nome as barbiere, a.cliente_id is not null as app,
           case when a.cliente_id is not null then private.nome_breve(p.nome, p.cognome)
                else private.nome_breve(k.nome, k.cognome) end as cliente,
           a.cliente_id is not null and nullif(u.email, '') is not null as con_email
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    join public.barbieri b on b.id = a.barbiere_id
    left join public.profili p on p.id = a.cliente_id
    left join auth.users u on u.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
    where a.stato = 'prenotato' and lower(a.periodo) > now() and a.periodo && intervallo
      and (anteprima_chiusura.barbiere_id is null or a.barbiere_id = anteprima_chiusura.barbiere_id)
  )
  select coalesce(json_agg(json_build_object(
           'id', c.id, 'barbiere_id', c.barbiere_id, 'barbiere', c.barbiere, 'inizio', c.da, 'fine', c.a_ora,
           'servizio', c.servizio, 'cliente', c.cliente, 'con_app', c.app) order by c.da, c.id), '[]'::json),
         count(*)::integer, count(*) filter (where c.app)::integer, count(*) filter (where c.con_email)::integer
  into righe, totale, con_app, email
  from coinvolti c;

  restano := greatest(0, imp.email_al_giorno - private.email_inviate_il(oggi));
  return json_build_object(
    'appuntamenti', righe,
    'totale', totale,
    'con_app', con_app,
    'senza_app', totale - con_app,
    'email', email,
    'email_oggi', least(email, restano),
    'email_domani', email - least(email, restano));
end;
$$;

comment on function public.anteprima_chiusura(uuid, timestamptz, timestamptz) is
  'Proprietario (0035): appuntamenti da fare che una chiusura annullerebbe, ed email di oggi e di domani.';
revoke all on function public.anteprima_chiusura(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.anteprima_chiusura(uuid, timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Chiudere: inserisce la chiusura e annulla con avviso, in una transazione

create function public.chiudi_e_annulla(barbiere_id uuid, inizio timestamptz, fine timestamptz, motivo text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  intervallo tstzrange;
  testo text := btrim(coalesce(motivo, ''));
  tentativo integer := 0;
  clienti uuid[];
  ancora uuid[];
  c uuid;
  b uuid;
  id_nuovo uuid;
begin
  perform private.solo_proprietario();
  intervallo := private.periodo_chiusura(chiudi_e_annulla.barbiere_id, inizio, fine);
  if char_length(testo) > 200 then
    perform private.rifiuta('parametri_non_validi', 'Il motivo è troppo lungo');
  end if;

  loop
    tentativo := tentativo + 1;
    begin
      -- 1. I clienti dell'app coinvolti: profilo e lock, in ordine di id.
      select coalesce(array_agg(distinct a.cliente_id order by a.cliente_id), '{}') into clienti
      from public.appuntamenti a
      where a.stato = 'prenotato' and lower(a.periodo) > now() and a.periodo && intervallo
        and a.cliente_id is not null
        and (chiudi_e_annulla.barbiere_id is null or a.barbiere_id = chiudi_e_annulla.barbiere_id);
      foreach c in array clienti loop
        perform 1 from public.profili p where p.id = c for key share;
        perform pg_advisory_xact_lock(hashtextextended(c::text, 0));
      end loop;
      -- 2. L'account di chi chiude.
      perform private.blocca_staff();
      perform private.solo_proprietario();
      -- 3. I barbieri: quello assente, o tutti per il salone. Da qui nessuno prenota più con loro
      --    finché la transazione non finisce, e dopo trova la chiusura.
      for b in
        select x.id from public.barbieri x
        where chiudi_e_annulla.barbiere_id is null or x.id = chiudi_e_annulla.barbiere_id
        order by x.id
      loop
        perform pg_advisory_xact_lock(hashtextextended('barbiere:' || b::text, 0));
      end loop;
      -- 4. Rilettura: un cliente nuovo (prenotazione arrivata tra 1 e 3) non ha il suo lock.
      select coalesce(array_agg(distinct a.cliente_id), '{}') into ancora
      from public.appuntamenti a
      where a.stato = 'prenotato' and lower(a.periodo) > now() and a.periodo && intervallo
        and a.cliente_id is not null
        and (chiudi_e_annulla.barbiere_id is null or a.barbiere_id = chiudi_e_annulla.barbiere_id);
      if not (ancora <@ clienti) then
        raise exception 'clienti cambiati' using errcode = 'PG035';
      end if;

      perform private.inizia_operazione_salone();
      insert into public.chiusure (barbiere_id, periodo, motivo)
      values (chiudi_e_annulla.barbiere_id, intervallo, testo)
      returning id into id_nuovo;
      update public.appuntamenti a
      set stato = 'annullato', motivo_annullamento = 'chiusura', chiusura_id = id_nuovo
      where a.stato = 'prenotato' and lower(a.periodo) > now() and a.periodo && intervallo
        and (chiudi_e_annulla.barbiere_id is null or a.barbiere_id = chiudi_e_annulla.barbiere_id);
      perform private.finisci_operazione_salone();
      return id_nuovo;
    exception when sqlstate 'PG035' then
      -- Il blocco annullato rilascia anche i lock presi (compresi quelli consultivi).
      if tentativo > 3 then
        perform private.rifiuta('riprova', 'Stanno arrivando prenotazioni in quei giorni: riprova tra poco');
      end if;
    end;
  end loop;
end;
$$;

comment on function public.chiudi_e_annulla(uuid, timestamptz, timestamptz, text) is
  'Proprietario (0035): chiude un barbiere (o il salone, barbiere vuoto) e annulla con avviso gli appuntamenti dentro.';
revoke all on function public.chiudi_e_annulla(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.chiudi_e_annulla(uuid, timestamptz, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Riepilogo: chi è stato avvisato, chi ha riprenotato, chi è da chiamare

create function public.riepilogo_chiusura(chiusura_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ch public.chiusure;
  righe json;
  conti json;
begin
  perform private.solo_proprietario();
  select * into ch from public.chiusure x where x.id = riepilogo_chiusura.chiusura_id;
  if ch.id is null then
    perform private.rifiuta('non_trovato', 'Chiusura non trovata');
  end if;

  with annullati as (
    select a.id, lower(a.periodo) as da, a.cliente_id, a.cliente_senza_app_id, s.nome as servizio,
           b.nome as barbiere,
           case when a.cliente_id is not null then concat_ws(' ', p.nome, p.cognome)
                else concat_ws(' ', k.nome, k.cognome) end as nome,
           case when a.cliente_id is not null then p.telefono else k.telefono end as telefono,
           (select m.stato from private.coda_notifiche m
            where m.appuntamento_id = a.id and m.tipo = 'annullata_per_chiusura'
            order by m.id desc limit 1) as messaggio,
           (select m.push_fatta or m.email_fatta from private.coda_notifiche m
            where m.appuntamento_id = a.id and m.tipo = 'annullata_per_chiusura'
            order by m.id desc limit 1) as in_parte,
           exists (
             select 1 from public.appuntamenti n
             where n.creato_il >= ch.creato_il and n.stato in ('prenotato', 'svolto')
               and ((a.cliente_id is not null and n.cliente_id = a.cliente_id)
                    or (a.cliente_senza_app_id is not null and n.cliente_senza_app_id = a.cliente_senza_app_id))
           ) as riprenotato
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    join public.barbieri b on b.id = a.barbiere_id
    left join public.profili p on p.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
    where a.chiusura_id = ch.id
  ), con_stato as (
    select x.*,
      case
        when x.riprenotato then 'riprenotato'
        -- Account eliminato dopo la chiusura: nessuno da chiamare.
        when x.cliente_id is null and x.cliente_senza_app_id is null then 'anonimo'
        when x.cliente_id is null then 'da_chiamare'
        when x.messaggio = 'inviata' or x.in_parte then
          case when now() > ch.creato_il + interval '24 hours' then 'da_chiamare' else 'avvisato' end
        when x.messaggio in ('in_attesa', 'in_invio') then 'in_invio'
        else 'da_chiamare'
      end as stato
    from annullati x
  )
  select coalesce(json_agg(json_build_object(
           'appuntamento_id', y.id, 'inizio', y.da, 'barbiere', y.barbiere, 'servizio', y.servizio,
           'nome', nullif(btrim(y.nome), ''), 'telefono', y.telefono, 'con_app', y.cliente_id is not null,
           'stato', y.stato) order by y.da, y.id), '[]'::json),
         json_build_object(
           'avvisati', count(*) filter (where y.stato in ('avvisato', 'in_invio')),
           'riprenotato', count(*) filter (where y.stato = 'riprenotato'),
           'da_chiamare', count(*) filter (where y.stato = 'da_chiamare'),
           'anonimi', count(*) filter (where y.stato = 'anonimo'))
  into righe, conti
  from con_stato y;

  return json_build_object(
    'id', ch.id, 'barbiere_id', ch.barbiere_id, 'inizio', lower(ch.periodo), 'fine', upper(ch.periodo),
    'motivo', ch.motivo, 'creata_il', ch.creato_il, 'conteggi', conti, 'appuntamenti', righe);
end;
$$;

comment on function public.riepilogo_chiusura(uuid) is
  'Proprietario (0035): gli appuntamenti annullati da una chiusura, con chi ha riprenotato e chi è da chiamare.';
revoke all on function public.riepilogo_chiusura(uuid) from public, anon;
grant execute on function public.riepilogo_chiusura(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Riaprire: cancella la chiusura (o la accorcia fino ad adesso se è in corso)

create function public.riapri_chiusura(chiusura_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch public.chiusure;
  b uuid;
begin
  perform private.solo_proprietario();
  if chiusura_id is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  perform private.blocca_staff();
  perform private.solo_proprietario();
  select * into ch from public.chiusure x where x.id = riapri_chiusura.chiusura_id;
  if ch.id is null then
    perform private.rifiuta('non_trovato', 'Chiusura non trovata');
  end if;
  -- I barbieri della chiusura, come chi chiude: una prenotazione in corso la vede o no per intero.
  for b in
    select x.id from public.barbieri x
    where ch.barbiere_id is null or x.id = ch.barbiere_id
    order by x.id
  loop
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || b::text, 0));
  end loop;
  select * into ch from public.chiusure x where x.id = riapri_chiusura.chiusura_id for update;
  if ch.id is null then
    perform private.rifiuta('non_trovato', 'Chiusura non trovata');
  end if;
  if upper(ch.periodo) <= now() then
    perform private.rifiuta('gia_finita', 'Questa chiusura è già finita');
  end if;
  if lower(ch.periodo) >= now() then
    delete from public.chiusure x where x.id = ch.id;
    return 'cancellata';
  end if;
  update public.chiusure x set periodo = tstzrange(lower(ch.periodo), now(), '[)') where x.id = ch.id;
  return 'accorciata';
end;
$$;

comment on function public.riapri_chiusura(uuid) is
  'Proprietario (0035): riapre una chiusura (la cancella, o la accorcia fino ad adesso se è in corso).';
revoke all on function public.riapri_chiusura(uuid) from public, anon;
grant execute on function public.riapri_chiusura(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Chiusure per lo staff: un JSON invece di righe (regola R6: PostgREST taglia oltre 1000 righe
-- senza errore; con le assenze di un'ora un anno intero ci si può avvicinare).

drop function public.chiusure_salone(date, date);

create function public.chiusure_salone(dal date, al date)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
  proprietario boolean := (select private.e_proprietario());
  risultato json;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  if dal is null or al is null or not isfinite(dal) or not isfinite(al)
     or al < dal or al - dal > 400 or dal not between oggi - 3660 and oggi + 3660 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  select coalesce(json_agg(json_build_object(
           'id', c.id, 'barbiere_id', c.barbiere_id, 'inizio', lower(c.periodo), 'fine', upper(c.periodo),
           'motivo', case when proprietario then c.motivo end) order by lower(c.periodo), c.id), '[]'::json)
  into risultato
  from public.chiusure c
  where c.periodo && tstzrange(dal::timestamp at time zone fuso, (al + 1)::timestamp at time zone fuso, '[)');
  return risultato;
end;
$$;

comment on function public.chiusure_salone(date, date) is
  'Chiusure tra due giorni locali per lo staff, come JSON (0035); il motivo solo al proprietario.';
revoke all on function public.chiusure_salone(date, date) from public, anon;
grant execute on function public.chiusure_salone(date, date) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Festività (OR-03)

-- Le feste nazionali a data fissa. Pasqua e Pasquetta si calcolano. dal_anno: il 4 ottobre (San
-- Francesco) è festa nazionale dal 2026 (legge 151/2025).
create table private.festivita_nazionali (
  mese smallint not null check (mese between 1 and 12),
  giorno smallint not null check (giorno between 1 and 31),
  nome text not null check (char_length(nome) between 1 and 60),
  dal_anno integer not null default 1949,
  primary key (mese, giorno)
);

insert into private.festivita_nazionali (mese, giorno, nome, dal_anno) values
  (1, 1, 'Capodanno', 1949),
  (1, 6, 'Epifania', 1949),
  (4, 25, 'Festa della Liberazione', 1949),
  (5, 1, 'Festa del Lavoro', 1949),
  (6, 2, 'Festa della Repubblica', 1949),
  (8, 15, 'Ferragosto', 1949),
  (10, 4, 'San Francesco d''Assisi', 2026),
  (11, 1, 'Ognissanti', 1949),
  (12, 8, 'Immacolata Concezione', 1949),
  (12, 25, 'Natale', 1949),
  (12, 26, 'Santo Stefano', 1949);

-- La domenica di Pasqua (calendario gregoriano, algoritmo anonimo di Meeus/Jones/Butcher).
create function private.pasqua(anno integer)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  a integer := anno % 19;
  b integer := anno / 100;
  c integer := anno % 100;
  d integer := b / 4;
  e integer := b % 4;
  f integer := (b + 8) / 25;
  g integer := (b - f + 1) / 3;
  h integer := (19 * a + b - d - g + 15) % 30;
  i integer := c / 4;
  k integer := c % 4;
  l integer := (32 + 2 * e + 2 * i - h - k) % 7;
  m integer := (a + 11 * h + 22 * l) / 451;
  mese integer := (h + l - 7 * m + 114) / 31;
  giorno integer := ((h + l - 7 * m + 114) % 31) + 1;
begin
  return make_date(anno, mese, giorno);
end;
$$;

revoke all on function private.pasqua(integer) from public, anon, authenticated;

-- Le festività di un anno da proporre come chiusure del salone: feste nazionali, Pasqua e
-- Pasquetta, il patrono (se impostato; il 29 febbraio solo negli anni bisestili), senza i giorni
-- già passati e quelli già chiusi per intero per tutto il salone. Un JSON: poche righe.
create function public.festivita_proposte(anno integer)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  oggi date;
  risultato json;
begin
  perform private.solo_proprietario();
  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;
  if anno is null or anno < extract(year from oggi) or anno > extract(year from oggi) + 2 then
    perform private.rifiuta('parametri_non_validi', 'Anno non valido');
  end if;

  with feste as (
    select make_date(anno, f.mese, f.giorno) as giorno, f.nome, 1 as ordine
    from private.festivita_nazionali f
    where f.dal_anno <= anno
    union all
    select private.pasqua(anno), 'Pasqua', 1
    union all
    select private.pasqua(anno) + 1, 'Lunedì dell''Angelo (Pasquetta)', 1
    union all
    -- Il case evita make_date su un 29 febbraio che quell'anno non c'è (errore, non riga vuota).
    select case when imp.patrono_mese <> 2 or imp.patrono_giorno <> 29
                     or (anno % 4 = 0 and (anno % 100 <> 0 or anno % 400 = 0))
                then make_date(anno, imp.patrono_mese, imp.patrono_giorno) end,
           imp.patrono_nome, 2
    where imp.patrono_giorno is not null
  ), uniche as (
    -- Il patrono nello stesso giorno di una festa nazionale: una riga sola, quella nazionale.
    select distinct on (f.giorno) f.giorno, f.nome from feste f where f.giorno is not null order by f.giorno, f.ordine
  )
  select coalesce(json_agg(json_build_object('giorno', u.giorno, 'nome', u.nome) order by u.giorno), '[]'::json)
  into risultato
  from uniche u
  where u.giorno >= oggi
    and not exists (
      select 1 from public.chiusure c
      where c.barbiere_id is null
        and c.periodo @> tstzrange(u.giorno::timestamp at time zone imp.fuso_orario,
                                   (u.giorno + 1)::timestamp at time zone imp.fuso_orario, '[)'));
  return risultato;
end;
$$;

comment on function public.festivita_proposte(integer) is
  'Proprietario (0035): le festività di un anno da proporre come chiusure del salone, senza quelle già chiuse.';
revoke all on function public.festivita_proposte(integer) from public, anon;
grant execute on function public.festivita_proposte(integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Pulizia notturna: chiusure e periodi finiti da più di 12 mesi (OR-01: il motivo di una
-- chiusura può essere personale). Gli appuntamenti restano: perdono solo il collegamento.

create function private.pulisci_chiusure_e_periodi()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_chiusure integer;
  n_periodi integer;
begin
  delete from public.chiusure c where upper(c.periodo) < now() - interval '12 months';
  get diagnostics n_chiusure = row_count;
  delete from public.periodi_orario p
  where upper(p.validita) < ((now() at time zone (select i.fuso_orario from public.impostazioni_salone i))
                              - interval '12 months')::date;
  get diagnostics n_periodi = row_count;
  return json_build_object('chiusure', n_chiusure, 'periodi', n_periodi);
end;
$$;

revoke all on function private.pulisci_chiusure_e_periodi() from public, anon, authenticated;
