-- 0028 · Correzioni della revisione critica di fine tappa 2
-- (report: handoff/tappa-2/REVISIONE-finale.md nella cartella del progetto).
--
-- R1 · Il salone non toglie in silenzio un appuntamento futuro al cliente: niente "svolto" o
--      "mancato" più di un'ora prima dell'inizio, avviso al cliente che perde l'appuntamento
--      (passato a un altro cliente o senza cliente), niente cancellazione finché un avviso è da
--      spedire.
-- R2 · L'eliminazione dell'account dal pannello di Supabase (o dall'API di amministrazione di
--      Auth) annulla gli appuntamenti futuri come quella dall'app.
-- R3 · Coda: stato per canale (push ed email) per gli avvisi che vanno su tutti e due, con lo
--      stato finale "inviata" se un canale è arrivato; email rimandate senza consumare
--      tentativi; ripiego sull'email per tutti i messaggi di un telefono non più registrato;
--      niente conferme per appuntamenti già iniziati, annullati, spostati o passati a un altro
--      cliente.
-- R4 · Il postino non esegue più la pulizia notturna (la lancia la VPS come postgres).
-- R5 · Fusi orari che Postgres conosce ma che non sono fusi veri (posix/…, right/…, Factory).
--
-- Ordine dei lock: invariato (profilo, telefoni, appuntamenti, coda; vedi 0021 e 0025).

-- ---------------------------------------------------------------------------------------------
-- R1a · "Svolto" e "mancato" solo da un'ora prima dell'inizio in poi.
-- Segnare svolto un appuntamento fra sei giorni lo toglieva al cliente senza nessun messaggio
-- (svolto e mancato non avvisano, e i promemoria si tolgono). Per toglierlo c'è l'annullamento,
-- che avvisa. L'ora di margine copre il cliente arrivato in anticipo. Il resto è uguale alla 0021.
create or replace function private.appuntamento_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.aggiornato_il := now();
  if new.stato in ('svolto', 'mancato') and old.stato = 'prenotato'
     and lower(new.periodo) > now() + interval '1 hour' then
    -- raise diretto: il trigger gira con i permessi di chi aggiorna, che non esegue
    -- private.rifiuta.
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
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- R1b · Chi perde un appuntamento futuro perché passa a un altro cliente (o a nessuno) riceve
-- l'avviso del salone. Prima solo il nuovo cliente riceveva "confermata", e il vecchio andava in
-- salone per niente. L'eliminazione dell'account annulla prima (cancella_account e, da questa
-- migrazione, il trigger sul profilo), quindi qui non arriva con lo stato "prenotato". Il resto è
-- uguale alla 0023.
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
    -- Ogni cambiamento che conta (stato, orario, barbiere, cliente) toglie i promemoria in
    -- attesa; se l'appuntamento resta prenotato si ricreano sotto.
    perform private.togli_promemoria(new.id, 'appuntamento cambiato');

    if old.stato = 'prenotato' and old.cliente_id is not null
       and new.cliente_id is distinct from old.cliente_id and lower(old.periodo) > now() then
      insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
      values (old.cliente_id, 'annullata_dal_salone', 'push_e_email', old.id, old.periodo);
      perform pg_notify('coda_notifiche', '');
    end if;
  end if;

  -- Nessun messaggio per chi non ha account (o non l'ha più) e per appuntamenti già iniziati
  -- (il salone che registra a posteriori).
  if new.cliente_id is null or lower(new.periodo) <= now() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.stato <> 'prenotato' then
      return null;
    end if;
    -- Lo spostamento del cliente annulla il vecchio (senza messaggio) e inserisce il nuovo con
    -- sostituisce_id: un solo messaggio, "spostata".
    tipo := case when new.sostituisce_id is not null then 'spostata' else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      -- spostato: il messaggio lo manda il nuovo appuntamento; account_eliminato: nessuno.
      when new.motivo_annullamento in ('spostato', 'account_eliminato') then
        return null;
      else
        -- salone, e ogni motivo futuro (chiusura, tappa 3): avviso sul telefono e per email.
        tipo := 'annullata_dal_salone';
        canale := 'push_e_email';
    end case;
  elsif new.stato = 'prenotato' then
    if old.stato <> 'prenotato' or new.cliente_id is distinct from old.cliente_id then
      -- Riattivato dal salone, o passato a un altro cliente: per lui è una prenotazione nuova.
      tipo := 'confermata';
    else
      -- Cambio di orario o di barbiere deciso dal salone (tappa 3).
      tipo := 'spostata';
      canale := 'push_e_email';
    end if;
    promemoria := true;
  else
    -- svolto, mancato, o cambi su un appuntamento già annullato: nessun messaggio.
    return null;
  end if;

  insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
  values (new.cliente_id, tipo, canale, new.id, new.periodo);
  if promemoria then
    perform private.crea_promemoria(new);
  end if;
  perform pg_notify('coda_notifiche', '');
  return null;
end;
$$;

revoke all on function private.accoda_notifiche() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- R1c · Il proprietario cancella un appuntamento solo quando nessun avviso è ancora da spedire.
-- Annullare e poi cancellare subito (due passi, "togli dall'agenda") portava via a cascata
-- l'avviso appena accodato: il cliente non sapeva niente. I promemoria non contano (con
-- l'annullamento sono già tolti). Dopo l'invio, o se il messaggio è fallito, si cancella come prima.
create function private.avvisi_da_spedire(appuntamento uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.coda_notifiche c
    where c.appuntamento_id = avvisi_da_spedire.appuntamento
      and c.stato in ('in_attesa', 'in_invio')
      and c.tipo not in ('promemoria_giorno_prima', 'promemoria_ora_prima')
  );
$$;

revoke all on function private.avvisi_da_spedire(uuid) from public, anon;
-- La policy gira con i permessi di chi cancella; risponde solo sì o no, e solo il proprietario
-- arriva a chiederlo (la policy controlla prima il ruolo).
grant execute on function private.avvisi_da_spedire(uuid) to authenticated;

drop policy "appuntamenti: il proprietario cancella" on public.appuntamenti;

create policy "appuntamenti: il proprietario cancella"
on public.appuntamenti for delete to authenticated
using (
  (select private.e_proprietario())
  and (stato <> 'prenotato' or lower(periodo) <= now())
  and not private.avvisi_da_spedire(id)
);

-- ---------------------------------------------------------------------------------------------
-- R2 · Eliminazione dal pannello: gli appuntamenti futuri si annullano anche qui.
-- Solo private.cancella_account (l'app) li annullava; cancellando l'utente dal pannello di
-- Supabase la chiave esterna svuotava cliente_id e l'appuntamento restava "prenotato", senza
-- cliente, a occupare l'orario. Il trigger rifà i passi di cancella_account nello stesso ordine
-- dei lock: il profilo è già bloccato dalla cancellazione, poi i telefoni, poi gli appuntamenti
-- (e con loro i promemoria in coda). Dall'app non cambia niente: trova tutto già fatto.
create function private.annulla_prima_di_cancellare_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.dispositivi_notifiche where utente_id = old.id order by id for update;

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'account_eliminato'
  where cliente_id = old.id
    and stato = 'prenotato'
    and lower(periodo) > now();

  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, sostituisce_id = null
  where cliente_id = old.id
    and (nome_cliente is not null or telefono_cliente is not null or sostituisce_id is not null);

  return old;
end;
$$;

revoke all on function private.annulla_prima_di_cancellare_profilo() from public, anon, authenticated;

create trigger annulla_prima_di_cancellare_profilo
before delete on public.profili
for each row execute function private.annulla_prima_di_cancellare_profilo();

-- ---------------------------------------------------------------------------------------------
-- R3a · Stato per canale. Un avviso del salone va sul telefono e per email (R-09, T2-11): se uno
-- dei due riesce e l'altro ha un errore temporaneo, il postino segna il canale riuscito e
-- riprova solo l'altro (segna_parziale). Prima la riga diventava "inviata" e l'email persa.
alter table private.coda_notifiche
  add column push_fatta boolean not null default false,
  add column email_fatta boolean not null default false;

comment on column private.coda_notifiche.push_fatta is
  'Il servizio push ha già accettato il messaggio: i nuovi tentativi riguardano solo l''email.';
comment on column private.coda_notifiche.email_fatta is
  'L''email è già partita: i nuovi tentativi riguardano solo il telefono.';

-- Segna riuscito un canale e rimette la riga in attesa per l'altro (1, 5, 15 minuti, come
-- segna_fallita). Al quarto tentativo la riga si chiude come inviata (un canale è arrivato), con
-- l'errore dell'altro. Telefoni bloccati prima della riga, come segna_inviata.
create function private.segna_parziale(
  notifica_id bigint,
  presa uuid,
  ricevute jsonb,
  push_riuscita boolean,
  email_riuscita boolean,
  errore text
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
  if coalesce(push_riuscita, false) = coalesce(email_riuscita, false) then
    raise exception 'Parziale vuol dire un canale sì e uno no' using errcode = '22023';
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
      email_fatta = c.email_fatta or coalesce(email_riuscita, false),
      tentativi = c.tentativi + 1,
      stato = case when c.tentativi + 1 < 4 then 'in_attesa'::private.stato_notifica else 'inviata' end,
      invia_dopo = case when c.tentativi + 1 < 4
                        then now() + make_interval(mins => (array[1, 5, 15])[c.tentativi + 1])
                        else c.invia_dopo end,
      preso_il = null,
      presa = null,
      chiuso_il = case when c.tentativi + 1 < 4 then null else now() end,
      errore = private.pulisci_errore(segna_parziale.errore)
  where c.id = segna_parziale.notifica_id and c.stato = 'in_invio' and c.presa = segna_parziale.presa
  returning c.stato into nuovo;
  if nuovo is null then
    return null;
  end if;

  insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
  select r.ticket, segna_parziale.notifica_id, r.dispositivo_id
  from jsonb_to_recordset(ricevute) as r (dispositivo_id uuid, ticket text)
  where r.dispositivo_id = any (bloccati)
    and r.ticket ~ '^[A-Za-z0-9-]{1,100}$'
  on conflict (ticket) do nothing;
  return nuovo;
end;
$$;

revoke all on function private.segna_parziale(bigint, uuid, jsonb, boolean, boolean, text)
  from public, anon, authenticated;
grant execute on function private.segna_parziale(bigint, uuid, jsonb, boolean, boolean, text) to postino;

-- Fallito dopo un invio a metà: se un canale è già arrivato, alla fine dei tentativi la riga è
-- "inviata" (con l'errore dell'altro), non "fallita". Il resto è uguale alla 0023.
create or replace function private.segna_fallita(notifica_id bigint, presa uuid, errore text, riprova boolean default true)
returns private.stato_notifica
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuovo private.stato_notifica;
begin
  update private.coda_notifiche c
  set tentativi = c.tentativi + 1,
      stato = case when coalesce(riprova, false) and c.tentativi + 1 < 4
                   then 'in_attesa'::private.stato_notifica
                   when c.push_fatta or c.email_fatta then 'inviata'
                   else 'fallita' end,
      invia_dopo = case when coalesce(riprova, false) and c.tentativi + 1 < 4
                        then now() + make_interval(mins => (array[1, 5, 15])[c.tentativi + 1])
                        else c.invia_dopo end,
      preso_il = null,
      presa = null,
      chiuso_il = case when coalesce(riprova, false) and c.tentativi + 1 < 4 then null else now() end,
      errore = private.pulisci_errore(segna_fallita.errore)
  where c.id = segna_fallita.notifica_id and c.stato = 'in_invio' and c.presa = segna_fallita.presa
  returning c.stato into nuovo;
  return nuovo;
end;
$$;

-- Email rimandata senza provarla (giro troppo lungo, server email in difficoltà, chiusura): la
-- riga torna in attesa fra un minuto **senza contare un tentativo**, che altrimenti si
-- consumerebbe senza che l'email sia mai partita. Con push_riuscita il telefono è già fatto:
-- si salvano i ticket e al giro dopo parte solo l'email. Telefoni bloccati prima della riga.
create function private.rimanda(notifica_id bigint, presa uuid, ricevute jsonb, push_riuscita boolean)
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
      invia_dopo = now() + interval '1 minute',
      preso_il = null,
      presa = null,
      errore = 'email rimandata'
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

revoke all on function private.rimanda(bigint, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function private.rimanda(bigint, uuid, jsonb, boolean) to postino;

-- R3b · Il lotto: canali già fatti saltati, conferme scartate se l'appuntamento è già iniziato o
-- è passato a un altro cliente, righe parziali senza più niente da spedire chiuse come inviate.
-- Il resto è uguale alla 0027.
create or replace function private.prendi_lotto(quanti integer default 100)
returns table (
  id bigint,
  presa uuid,
  tipo private.tipo_notifica,
  appuntamento_id uuid,
  inizio timestamptz,
  fine timestamptz,
  servizio text,
  barbiere text,
  fuso_orario text,
  tentativi smallint,
  dispositivi jsonb,
  email text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  questa_presa uuid := gen_random_uuid();
  presi bigint[];
begin
  quanti := least(greatest(coalesce(quanti, 100), 1), 500);

  update private.coda_notifiche c
  set stato = case when c.tentativi + 1 < 4 then 'in_attesa'::private.stato_notifica
                   when c.push_fatta or c.email_fatta then 'inviata'
                   else 'fallita' end,
      tentativi = c.tentativi + 1,
      preso_il = null,
      presa = null,
      chiuso_il = case when c.tentativi + 1 >= 4 then now() end,
      errore = 'presa scaduta'
  where c.id in (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_invio' and x.preso_il < now() - interval '10 minutes'
    for update skip locked
  );

  with scelti as (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now()
    order by x.invia_dopo, x.id
    limit quanti
    for update skip locked
  ), aggiornati as (
    update private.coda_notifiche c
    set stato = 'in_invio', preso_il = now(), presa = questa_presa
    from scelti
    where c.id = scelti.id
    returning c.id
  )
  select coalesce(array_agg(aggiornati.id), '{}') into presi from aggiornati;

  if cardinality(presi) = 0 then
    return;
  end if;

  update private.coda_notifiche c
  set stato = 'annullata', preso_il = null, presa = null, chiuso_il = now(), errore = v.scarto
  from (
    select c2.id,
      case
        when p.id is null then 'destinatario assente'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id)
          then 'appuntamento cambiato'
        -- Conferme e spostamenti raccontano un orario: se l'appuntamento è stato annullato,
        -- spostato o è passato a un altro cliente, il messaggio giusto è un altro (già in coda).
        when c2.tipo in ('confermata', 'spostata')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id)
          then 'appuntamento cambiato'
        when c2.tipo = 'promemoria_giorno_prima' and not p.promemoria_giorno_prima then 'promemoria spento'
        when c2.tipo = 'promemoria_ora_prima' and not p.promemoria_ora_prima then 'promemoria spento'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (now() > c2.previsto_il + interval '30 minutes' or now() >= lower(c2.periodo_previsto))
          then 'promemoria in ritardo'
        -- Un postino rimasto fermo per ore non manda "confermata" per un appuntamento già iniziato.
        when not c2.push_fatta and not c2.email_fatta and now() >= lower(c2.periodo_previsto)
          then 'appuntamento passato'
        when not c2.push_fatta and not c2.email_fatta
             and not exists (select 1 from public.dispositivi_notifiche d where d.utente_id = c2.destinatario_id)
             and (c2.canale = 'push' or nullif(u.email, '') is null)
          then 'nessun modo di recapito'
      end as scarto
    from private.coda_notifiche c2
    left join public.profili p on p.id = c2.destinatario_id
    left join public.appuntamenti a on a.id = c2.appuntamento_id
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi)
  ) v
  where c.id = v.id and v.scarto is not null;

  -- Un canale già fatto e l'altro non più possibile (telefoni tolti, email assente): la riga è
  -- arrivata per la parte che poteva, si chiude come inviata con l'errore che aveva.
  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now()
  from (
    select c2.id from private.coda_notifiche c2
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi) and c2.stato = 'in_invio' and c2.presa = questa_presa
      and (c2.push_fatta or c2.email_fatta)
      and (c2.push_fatta or not exists (select 1 from public.dispositivi_notifiche d
                                        where d.utente_id = c2.destinatario_id))
      and (c2.email_fatta or nullif(u.email, '') is null)
  ) v
  where c.id = v.id;

  return query
  select c.id, c.presa, c.tipo, c.appuntamento_id, lower(c.periodo_previsto), upper(c.periodo_previsto),
         s.nome, b.nome, imp.fuso_orario, c.tentativi,
         case when c.push_fatta then '[]'::jsonb else coalesce(d.lista, '[]'::jsonb) end,
         case when c.email_fatta then null
              when c.canale = 'push_e_email' or (c.canale = 'push_o_email' and d.lista is null)
              then nullif(u.email, '') end,
         imp.indirizzo, imp.citta, imp.telefono
  from private.coda_notifiche c
  join public.appuntamenti a on a.id = c.appuntamento_id
  join public.servizi s on s.id = a.servizio_id
  join public.barbieri b on b.id = a.barbiere_id
  cross join public.impostazioni_salone imp
  left join auth.users u on u.id = c.destinatario_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('dispositivo_id', dn.id, 'token', dn.token) order by dn.ultimo_uso desc, dn.id) as lista
    from public.dispositivi_notifiche dn
    where dn.utente_id = c.destinatario_id
  ) d on true
  where c.id = any (presi) and c.stato = 'in_invio' and c.presa = questa_presa
  order by c.invia_dopo, c.id;
end;
$$;

revoke all on function private.prendi_lotto(integer) from public, anon, authenticated;
grant execute on function private.prendi_lotto(integer) to postino;

-- R3c · Telefono non più registrato (l'app è stata disinstallata): Expo lo dice di solito nella
-- ricevuta, 15 minuti dopo, a volte subito all'invio (togli_token). Se era l'ultimo telefono del
-- cliente, **ogni** messaggio spedito a quel telefono che poteva andare per email (conferme,
-- spostamenti, disdette: push_o_email) torna in coda e parte per email (T2-11: email a chi non ha
-- un telefono attivo), purché racconti ancora il vero: appuntamento futuro e, per conferme e
-- spostamenti, ancora prenotato a quell'orario e per quel cliente. I messaggi si raccolgono prima
-- di togliere il telefono, perché la cascata cancella le sue ricevute. Ordine dei lock (0025):
-- prima il telefono, poi le righe della coda.
create function private.togli_telefono_non_registrato(dispositivo uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid;
  notifiche bigint[];
begin
  select d.utente_id into utente from public.dispositivi_notifiche d
  where d.id = dispositivo
  for update;
  if utente is null then
    return false;
  end if;

  select array_agg(distinct r.notifica_id) into notifiche
  from private.ricevute_push r where r.dispositivo_id = dispositivo;

  delete from public.dispositivi_notifiche d where d.id = dispositivo;

  if notifiche is not null
     and not exists (select 1 from public.dispositivi_notifiche d where d.utente_id = utente) then
    update private.coda_notifiche c
    set stato = 'in_attesa', invia_dopo = now(), chiuso_il = null,
        errore = 'telefono non più registrato: si prova l''email'
    from public.appuntamenti a
    where c.id = any (notifiche)
      and a.id = c.appuntamento_id
      and c.stato = 'inviata'
      and c.canale = 'push_o_email'
      and not c.email_fatta
      and lower(c.periodo_previsto) > now()
      and (c.tipo = 'disdetta'
           or (a.stato = 'prenotato' and a.periodo = c.periodo_previsto
               and a.cliente_id = c.destinatario_id));
    if found then
      perform pg_notify('coda_notifiche', '');
    end if;
  end if;
  return true;
end;
$$;

revoke all on function private.togli_telefono_non_registrato(uuid) from public, anon, authenticated;

create or replace function private.chiudi_ricevuta(ticket text, togli_dispositivo boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispositivo uuid;
begin
  if coalesce(togli_dispositivo, false) then
    select r.dispositivo_id into dispositivo
    from private.ricevute_push r where r.ticket = chiudi_ricevuta.ticket;
    if dispositivo is not null then
      perform private.togli_telefono_non_registrato(dispositivo);
    end if;
  end if;
  delete from private.ricevute_push r where r.ticket = chiudi_ricevuta.ticket;
end;
$$;

revoke all on function private.chiudi_ricevuta(text, boolean) from public, anon, authenticated;
grant execute on function private.chiudi_ricevuta(text, boolean) to postino;

-- Token rifiutato subito all'invio: stesso percorso (ripiego sull'email compreso). Restituisce
-- se il telefono c'era.
create or replace function private.togli_token(token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispositivo uuid;
begin
  select d.id into dispositivo from public.dispositivi_notifiche d where d.token = togli_token.token;
  if dispositivo is null then
    return false;
  end if;
  return private.togli_telefono_non_registrato(dispositivo);
end;
$$;

revoke all on function private.togli_token(text) from public, anon, authenticated;
grant execute on function private.togli_token(text) to postino;

-- ---------------------------------------------------------------------------------------------
-- R4 · La pulizia notturna la lancia la VPS come postgres (infra/scripts/pulizia-registro.sh): il
-- postino non ne ha bisogno, e un permesso in meno è un rischio in meno.
revoke execute on function private.pulisci_notifiche() from postino;

-- ---------------------------------------------------------------------------------------------
-- R5 · Fuso orario: solo nomi veri. pg_timezone_names contiene anche posix/…, right/… (secondi
-- intercalari), Factory e localtime, che Node (Intl) rifiuta: i testi del postino fallivano per
-- tutto il lotto. Il resto è uguale alla 0013.
create or replace function private.controlla_impostazioni()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.fuso_orario)
     or new.fuso_orario ~ '^(posix|right)/'
     or new.fuso_orario in ('Factory', 'localtime', 'posixrules') then
    raise exception 'Fuso orario sconosciuto: %', new.fuso_orario using errcode = 'check_violation';
  end if;
  new.indirizzo := nullif(btrim(new.indirizzo, ' ' || chr(160)), '');
  new.citta := nullif(btrim(new.citta, ' ' || chr(160)), '');
  new.telefono := nullif(btrim(new.telefono, ' ' || chr(160)), '');
  new.whatsapp := nullif(btrim(new.whatsapp, ' ' || chr(160)), '');
  new.instagram := nullif(btrim(new.instagram, ' ' || chr(160)), '');
  new.aggiornato_il := now();
  return new;
end;
$$;

revoke all on function private.controlla_impostazioni() from public;
