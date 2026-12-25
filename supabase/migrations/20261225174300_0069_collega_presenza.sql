-- 0069 · Collegare una scheda mentre il cliente è in poltrona (tappa 4, corregge la 0057).
--
-- Un appuntamento della scheda insieme a uno dell'account non può passare: una persona non ne ha due
-- alla stessa ora (0050). La 0057 fermava solo quelli futuri; uno già iniziato restava senza cliente
-- anche se nessuno aveva ancora detto se era venuto, e la conferma di fine giornata non gli dava il
-- timbro. Aspettare la fine non basta: conta la presenza, non l'orario. Ora si ferma tutto anche per
-- questi (presenza_da_confermare). Il proprietario segna venuto o non venuto, cosa che può fare
-- dall'inizio dell'appuntamento e senza limite di giorni, e riprova: il timbro è già sulla carta e passa.
--
-- La funzione è l'ultima versione (0061); cambia solo il controllo dei sovrapposti.

create or replace function public.salone_collega_cliente(scheda uuid, cliente uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  barbieri uuid[];
  sovrapposti jsonb;
  da_confermare jsonb;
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
  -- uno e riprova. Nel passato non si sposta più niente: il doppione resta senza cliente, ma solo dopo
  -- che si sa se è venuto, o la conferma non troverebbe più la carta a cui dare il timbro (0069).
  select coalesce(jsonb_agg(jsonb_build_object('scheda', x.id, 'cliente', y.id, 'inizio', lower(x.periodo))
                            order by lower(x.periodo), y.id) filter (where lower(x.periodo) > now()), '[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object('scheda', x.id, 'cliente', y.id, 'inizio', lower(x.periodo))
                       order by lower(x.periodo), y.id) filter (where lower(x.periodo) <= now() and x.stato = 'prenotato'), '[]'::jsonb),
    count(distinct x.id)
  into sovrapposti, da_confermare, staccati
  from public.appuntamenti x
  join public.appuntamenti y on y.cliente_id = salone_collega_cliente.cliente
    and y.stato <> 'annullato' and y.periodo && x.periodo
  where x.cliente_senza_app_id = scheda and x.stato <> 'annullato';
  if sovrapposti <> '[]'::jsonb then
    raise exception 'Ha due appuntamenti alla stessa ora: spostane uno e riprova'
      using errcode = 'P0001', hint = 'appuntamenti_sovrapposti', detail = sovrapposti::text;
  end if;
  if da_confermare <> '[]'::jsonb then
    raise exception 'Segna prima se è venuto all''appuntamento già iniziato, poi riprova'
      using errcode = 'P0001', hint = 'presenza_da_confermare', detail = da_confermare::text;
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

  -- Movimenti e premi cambiano carta così come sono, o i timbri conterebbero due volte; di nuovo c'è
  -- solo la riga che dice chi ha collegato, da zero timbri. Poi le regole di sempre: se la somma riempie la carta nasce il premio, e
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
  insert into private.movimenti_carta (carta_id, tipo, quantita, fatto_da)
  values (carta_account, 'scheda_collegata', 0, (select auth.uid()));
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
