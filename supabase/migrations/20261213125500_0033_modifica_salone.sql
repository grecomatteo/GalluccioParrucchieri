-- Numero 0033, ma con l'ora dopo la 0037 (unita prima): le migrazioni si applicano in ordine di
-- ora, e una più vecchia dell'ultima applicata in produzione verrebbe rifiutata.
-- Operazioni del salone, seconda parte (tappa 3, PR 3b): lo staff sposta un appuntamento (ora,
-- giorno, barbiere) e ne cambia il servizio, in place con la versione letta dall'app. Il cliente
-- dell'app riceve un solo messaggio: "spostata" per ora o barbiere, "modificata_dal_salone" se
-- cambia il servizio. Il trigger della coda ora scatta anche sul servizio (revisione del piano,
-- I3: prima un cambio di servizio con la stessa durata non mandava niente).

-- ---------------------------------------------------------------------------------------------
-- Tipo di messaggio nuovo

-- Il valore si usa solo dentro corpi plpgsql (letti all'esecuzione): si può aggiungere nella stessa
-- transazione della migrazione.
alter type private.tipo_notifica add value if not exists 'modificata_dal_salone' after 'annullata_dal_salone';

-- ---------------------------------------------------------------------------------------------
-- Coda: il cambio di servizio

-- Come la 0032, più il ramo del servizio cambiato.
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

-- Il trigger scatta anche sul servizio.
drop trigger accoda_notifiche_aggiornamento on public.appuntamenti;
create trigger accoda_notifiche_aggiornamento
after update of stato, periodo, barbiere_id, cliente_id, servizio_id on public.appuntamenti
for each row
when (old.stato is distinct from new.stato
      or old.periodo is distinct from new.periodo
      or old.barbiere_id is distinct from new.barbiere_id
      or old.cliente_id is distinct from new.cliente_id
      or old.servizio_id is distinct from new.servizio_id)
execute function private.accoda_notifiche();

-- Per lo scarto dei messaggi superati: i messaggi più nuovi dello stesso appuntamento si leggono
-- dall'indice partendo dall'id, anche con tante righe sullo stesso appuntamento. Prende il posto
-- di quello sul solo appuntamento (stessa colonna in testa). Senza filtro sul tipo: il valore
-- nuovo dell'enum non si può usare nella transazione che lo aggiunge.
create index coda_notifiche_appuntamento_id_idx on private.coda_notifiche (appuntamento_id, id);
drop index private.coda_notifiche_appuntamento_idx;

-- Il lotto del postino: come la 0028, e "modificata_dal_salone" si scarta come conferme e
-- spostamenti se nel frattempo l'appuntamento è cambiato (il messaggio giusto è già in coda).
-- Novità: conferme, spostamenti e modifiche si scartano anche quando per lo stesso appuntamento
-- c'è un messaggio più nuovo di questi tipi, così un cambio del solo servizio (stesso orario)
-- non fa arrivare due messaggi uguali.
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
        -- Conferme, spostamenti e modifiche del salone (0033) raccontano un orario: se l'appuntamento è stato annullato,
        -- spostato o è passato a un altro cliente, il messaggio giusto è un altro (già in coda).
        when c2.tipo in ('confermata', 'spostata', 'modificata_dal_salone')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id
                  -- Un cambio del solo servizio lascia uguale l'orario: lo dice il messaggio più
                  -- nuovo dello stesso appuntamento, che legge già il servizio di adesso (0033).
                  or exists (select 1 from private.coda_notifiche n
                             where n.appuntamento_id = c2.appuntamento_id
                               and n.destinatario_id = c2.destinatario_id
                               and n.tipo in ('confermata', 'spostata', 'modificata_dal_salone')
                               and n.id > c2.id))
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

-- ---------------------------------------------------------------------------------------------
-- Sposta e cambia servizio

-- Lo staff sposta un appuntamento non ancora iniziato e/o ne cambia il servizio. Aggiorna la
-- stessa riga (il cliente vede lo stesso appuntamento). versione è aggiornato_il letto dall'app,
-- confrontato dopo il for update: se un altro l'ha cambiato nel frattempo, appuntamento_cambiato.
-- Con il servizio nuovo durata e prezzo diventano quelli del listino di adesso; con lo stesso
-- servizio restano la durata e il prezzo dell'appuntamento. Chiusure, sovrapposizioni, servizio
-- del barbiere e fasce (salvo fuori_orario_ok) li controlla il trigger di aggiornamento.
create function public.salone_modifica_appuntamento(
  appuntamento_id uuid,
  inizio timestamptz,
  barbiere_id uuid,
  servizio_id uuid,
  fuori_orario_ok boolean,
  versione timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
  s public.servizi;
  durata interval;
  prezzo integer;
  nuovo_periodo tstzrange;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if appuntamento_id is null or inizio is null or barbiere_id is null or servizio_id is null
     or fuori_orario_ok is null or versione is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  a := private.blocca_appuntamento_salone(appuntamento_id, salone_modifica_appuntamento.barbiere_id);
  if a.aggiornato_il <> versione then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
  if a.stato <> 'prenotato' then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non è più da fare');
  end if;
  if lower(a.periodo) <= now() then
    perform private.rifiuta('gia_iniziato', 'È già iniziato: non si può più spostare');
  end if;

  if salone_modifica_appuntamento.servizio_id = a.servizio_id then
    durata := upper(a.periodo) - lower(a.periodo);
    prezzo := a.prezzo_centesimi;
  else
    select * into s from public.servizi x where x.id = salone_modifica_appuntamento.servizio_id;
    if s.id is null then
      perform private.rifiuta('servizio_non_disponibile', 'Servizio non disponibile');
    end if;
    durata := make_interval(mins => s.durata_minuti);
    prezzo := s.prezzo_centesimi;
  end if;
  nuovo_periodo := tstzrange(inizio, inizio + durata, '[)');

  if nuovo_periodo = a.periodo and salone_modifica_appuntamento.barbiere_id = a.barbiere_id
     and salone_modifica_appuntamento.servizio_id = a.servizio_id then
    -- Niente da cambiare: nessuna scrittura, nessun messaggio.
    return;
  end if;
  -- Come per un appuntamento nuovo: non più indietro di 15 minuti.
  if nuovo_periodo <> a.periodo and inizio < now() - interval '15 minutes' then
    perform private.rifiuta_orario_salone('nel_passato', salone_modifica_appuntamento.barbiere_id);
  end if;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set periodo = nuovo_periodo,
      barbiere_id = salone_modifica_appuntamento.barbiere_id,
      servizio_id = salone_modifica_appuntamento.servizio_id,
      prezzo_centesimi = prezzo,
      fuori_orario_ok = salone_modifica_appuntamento.fuori_orario_ok
  where x.id = a.id;
  perform private.finisci_operazione_salone();
end;
$$;

comment on function public.salone_modifica_appuntamento(uuid, timestamptz, uuid, uuid, boolean, timestamptz) is
  'Lo staff sposta un appuntamento o ne cambia il servizio (0033), con la versione letta.';
revoke all on function public.salone_modifica_appuntamento(uuid, timestamptz, uuid, uuid, boolean, timestamptz)
  from public, anon;
grant execute on function public.salone_modifica_appuntamento(uuid, timestamptz, uuid, uuid, boolean, timestamptz)
  to authenticated;
