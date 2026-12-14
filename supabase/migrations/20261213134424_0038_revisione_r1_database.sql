-- 0038 · Correzioni della revisione critica R1 del database dell'agenda (tappa 3)
-- Report: handoff/tappa-3/REVISIONE-database.md nella cartella del progetto.
--
-- - "Tieni" (0037) segnava fuori_orario_ok anche su un appuntamento dentro l'orario: un cambio
--   d'orario successivo lo lasciava fuori senza che salva_orario lo contasse e senza che comparisse
--   tra i fuori orario. Ora la colonna si scrive solo se l'appuntamento è davvero fuori, come fanno
--   già i trigger della 0032 per le funzioni del salone (R1-I1).
-- - appuntamento_salone: il telefono del cliente al barbiere solo per gli appuntamenti futuri o
--   finiti da al più 30 giorni; il proprietario lo vede sempre (minimizzazione, T3-05, R1-I2).

-- ---------------------------------------------------------------------------------------------
-- "Tieni" solo se è fuori orario

-- Come la 0037; in più, sotto i lock, il controllo delle fasce (non di servizio o passo): dentro
-- una fascia la funzione non scrive niente (l'appuntamento non è fuori orario, quindi non c'è
-- niente da tenere: può capitare se l'orario è cambiato mentre l'elenco era aperto).
create or replace function public.tieni_fuori_orario(appuntamento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.appuntamenti;
begin
  if not coalesce((select private.e_staff()), false) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;

  b := private.blocca_appuntamento_salone(tieni_fuori_orario.appuntamento_id);
  if b.stato <> 'prenotato' or upper(b.periodo) <= now() then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non si può più cambiare');
  end if;
  -- Lo stesso criterio di appuntamenti_fuori_orario: nessuna fascia del suo giorno lo contiene.
  if not b.fuori_orario_ok and not exists (
    select 1
    from public.impostazioni_salone i
    cross join lateral private.fasce_effettive(array[b.barbiere_id],
      (lower(b.periodo) at time zone i.fuso_orario)::date,
      (lower(b.periodo) at time zone i.fuso_orario)::date) f
    where f.inizio <= (lower(b.periodo) at time zone i.fuso_orario)::time
      and (upper(b.periodo) at time zone i.fuso_orario) <= f.giorno + f.fine
  ) then
    update public.appuntamenti x set fuori_orario_ok = true where x.id = b.id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Dettaglio: il telefono al barbiere solo per gli appuntamenti recenti

-- Come la 0032, con il telefono filtrato come detto in cima.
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
  -- Il telefono del cliente: al proprietario sempre, al barbiere solo per gli appuntamenti futuri
  -- o finiti da al più 30 giorni (chiamare chi è in ritardo, chi non è venuto, chi va spostato).
  -- Per quelli più vecchi al barbiere non serve, e l'agenda di dieci anni non diventa una rubrica.
  proprietario boolean := coalesce((select private.e_proprietario()), false);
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
        'telefono', case when proprietario or upper(a.periodo) > now() - interval '30 days' then p.telefono end,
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
        'telefono', case when proprietario or upper(a.periodo) > now() - interval '30 days' then k.telefono end,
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
