-- 0054 · Conferma di fine giornata (tappa 4, PR 2; decisioni F1-14, T3-09).
--
-- Un appuntamento è da confermare se è "prenotato" e il suo orario di fine è passato. Lo staff
-- conferma una giornata intera: chi è venuto diventa "svolto" e prende il timbro (trigger della
-- 0053), chi non è venuto "mancato". Il barbiere conferma i propri, il proprietario quelli di
-- tutti, il giorno stesso e nei giorni_conferma successivi. Oltre, sistema solo il proprietario,
-- un appuntamento alla volta.
--
-- Ordine dei lock (guida del backend): profili e lock dei clienti (in ordine di id) -> account di
-- chi conferma -> barbieri -> schede senza app -> appuntamenti (in ordine di id) -> serratura del
-- numero di timbri -> carte (in ordine di id). Le carte si prendono tutte prima di cambiare gli
-- stati: se le prendesse il trigger, riga per riga, due barbieri con gli stessi clienti in ordine
-- diverso andrebbero in stallo.

-- ---------------------------------------------------------------------------------------------
-- Colonna e indice

-- Quando la presenza è stata confermata. Gli "svolto" di prima restano senza data e valgono come
-- confermati: riempirli cambierebbe aggiornato_il, la versione che l'agenda confronta. Chi l'ha
-- confermato lo dice il registro delle modifiche.
alter table public.appuntamenti
  add column confermato_il timestamptz,
  add constraint confermato_solo_se_chiuso
    check (confermato_il is null or stato in ('svolto', 'mancato'));

-- I pochi da confermare, dall'ultimo finito, senza leggere l'agenda.
create index appuntamenti_da_confermare_idx on public.appuntamenti (upper(periodo))
  where stato = 'prenotato';

-- ---------------------------------------------------------------------------------------------
-- Regole

-- Quanti giorni restano per confermare quel giorno: 0 è l'ultimo utile, negativo è oltre il
-- limite. Un giorno futuro ne ha più di giorni_conferma.
create function private.giorni_per_confermare(giorno date)
returns integer
language sql
stable
set search_path = ''
as $$
  select giorni_per_confermare.giorno + i.giorni_conferma - (now() at time zone i.fuso_orario)::date
  from public.impostazioni_salone i
$$;

-- Può questa persona cambiare la presenza di un appuntamento di quel barbiere, in quel giorno?
-- Null se sì, altrimenti il codice del rifiuto. La usano conferma, correzione e "Rimetti il
-- premio". Il proprietario non ha limiti qui; la conferma di una giornata intera ne ha anche per lui.
create function private.puo_confermare(barbiere uuid, giorno date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when private.e_proprietario() then null
    when private.barbiere_corrente() is distinct from barbiere then 'non_tuo'
    when private.giorni_per_confermare(giorno) < 0 then 'oltre_limite'
  end
$$;

create function private.rifiuta_conferma(codice text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if codice is not null then
    perform private.rifiuta(codice, case codice
      when 'non_tuo' then 'Puoi confermare solo i tuoi appuntamenti'
      when 'oltre_limite' then 'È passato troppo tempo per confermare questo giorno'
      when 'non_ancora_iniziato' then 'Un appuntamento non è ancora iniziato'
      else 'Richiesta non valida' end);
  end if;
end;
$$;

-- Nome e iniziale, come nell'agenda: le schede vecchie hanno nome e cognome insieme in nome
-- ("Franco Pace" -> "Franco P.").
create function private.nome_breve_scheda(nome text, cognome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when cognome is not null then private.nome_breve(nome, cognome)
    else (select concat_ws(' ', m[1], upper(m[2]) || '.') from regexp_match(nome, '^(\S+)(?:.*\s(\S))?') m) end
$$;

-- ---------------------------------------------------------------------------------------------
-- Letture

create function public.giornate_da_confermare()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  proprietario boolean := coalesce((select private.e_proprietario()), false);
  barbiere uuid := (select private.barbiere_corrente());
  fuso text;
  limite integer;
  oggi date;
  confine timestamptz;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario, i.giorni_conferma into fuso, limite from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  -- L'inizio del primo giorno ancora confermabile.
  confine := (oggi - limite)::timestamp at time zone fuso;

  return jsonb_build_object(
    'giornate', coalesce((
      select jsonb_agg(jsonb_build_object(
          'giorno', g.giorno, 'da_confermare', g.quanti, 'giorni_rimasti', g.giorno + limite - oggi)
        order by g.giorno)
      from (
        select (lower(a.periodo) at time zone fuso)::date as giorno, count(*) as quanti
        from public.appuntamenti a
        where a.stato = 'prenotato' and upper(a.periodo) <= now()
          and upper(a.periodo) > confine and lower(a.periodo) >= confine
          and (proprietario or a.barbiere_id = barbiere)
        group by 1
      ) g), '[]'::jsonb),
    -- I più recenti per primi: sono quelli che ci si ricorda ancora.
    'oltre_limite', case when proprietario then coalesce((
      select jsonb_agg(jsonb_build_object(
          'appuntamento_id', x.id, 'inizio', x.inizio, 'cliente', x.cliente, 'cliente_id', x.cliente_id)
        order by x.inizio desc, x.id)
      from (
        select a.id, lower(a.periodo) as inizio, coalesce(p.id, k.id) as cliente_id,
          case when p.id is not null then private.nome_breve(p.nome, p.cognome)
               when k.id is not null then private.nome_breve_scheda(k.nome, k.cognome) end as cliente
        from public.appuntamenti a
        left join public.profili p on p.id = a.cliente_id
        left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
        where a.stato = 'prenotato' and upper(a.periodo) <= now()
          -- Un appuntamento dura al massimo 12 ore: così l'indice parte già dal confine.
          and upper(a.periodo) < confine + interval '12 hours' and lower(a.periodo) < confine
        order by upper(a.periodo) desc
        limit 50
      ) x), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

create function public.fine_giornata(giorno date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  proprietario boolean := coalesce((select private.e_proprietario()), false);
  barbiere uuid := (select private.barbiere_corrente());
  fuso text;
  oggi date;
  finestra tstzrange;
  rimasti integer;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  -- Gli stessi confini dell'agenda.
  if giorno is null or giorno not between oggi - 3660 and oggi + 3660 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  finestra := tstzrange(giorno::timestamp at time zone fuso, (giorno + 1)::timestamp at time zone fuso);
  rimasti := private.giorni_per_confermare(giorno);

  return (
    with miei as (
      select a.*, lower(a.periodo) as inizio
      from public.appuntamenti a
      where a.stato <> 'annullato' and a.periodo && finestra and lower(a.periodo) <@ finestra
        and a.barbiere_id = any (case when proprietario then array(select b.id from public.barbieri b)
                                      else array[barbiere] end)
    )
    select jsonb_build_object(
      'giorno', giorno,
      'si_puo', giorno <= oggi and rimasti >= 0,
      'giorni_rimasti', rimasti,
      'non_iniziati', count(*) filter (where m.inizio > now()),
      'appuntamenti', coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id,
          'inizio', m.inizio,
          'fine', upper(m.periodo),
          'barbiere_id', m.barbiere_id,
          'barbiere', b.nome,
          'cliente_id', coalesce(p.id, k.id),
          'cliente', case when p.id is not null then private.nome_breve(p.nome, p.cognome)
                          when k.id is not null then private.nome_breve_scheda(k.nome, k.cognome) end,
          'servizio', s.nome,
          'stato', m.stato,
          'confermato', m.stato = 'svolto' or m.confermato_il is not null,
          -- Venuto, dà un timbro? No senza cliente, no a carta piena (T4-01), e no se il suo
          -- timbro è già stato consumato. Per chi è già svolto vale quello che è successo.
          'prende_timbro', coalesce(p.id, k.id) is not null
            and case when m.stato = 'svolto' then coalesce(t.quantita = 1, true)
                     else t.quantita is null and piena.si is null end,
          'carta_piena', case when m.stato = 'svolto' then coalesce(t.quantita = 0, false)
                              else t.quantita is null and piena.si is not null end,
          'versione', m.aggiornato_il)
        order by m.inizio, b.ordine, m.id) filter (where m.inizio <= now()), '[]'::jsonb))
    from miei m
    join public.barbieri b on b.id = m.barbiere_id
    join public.servizi s on s.id = m.servizio_id
    left join public.profili p on p.id = m.cliente_id
    left join public.clienti_senza_app k on k.id = m.cliente_senza_app_id
    -- Il movimento vivo di questo appuntamento, uno al più (indice unico).
    left join private.movimenti_carta t
      on t.appuntamento_id = m.id and t.tipo = 'taglio' and t.annullato_il is null
    left join public.carte cp on cp.cliente_id = p.id
    left join public.carte ck on ck.cliente_senza_app_id = k.id
    left join lateral (
      select true as si from public.premi r
      where r.carta_id = coalesce(cp.id, ck.id) and r.stato = 'pronto' limit 1
    ) piena on true
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Conferma

-- Conferma solo ciò che l'app ha mostrato: un appuntamento del giorno fuori dalle due liste resta
-- com'è e si conta in "restano". Chi nel frattempo è cambiato si salta senza fermare gli altri;
-- una lista sbagliata (di un altro barbiere, non iniziati, doppioni) si rifiuta tutta.
create function public.conferma_giornata(giorno date, venuti uuid[], non_venuti uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tutti uuid[] := coalesce(venuti, '{}') || coalesce(non_venuti, '{}');
  proprietario boolean;
  barbiere uuid;
  fuso text;
  finestra tstzrange;
  c uuid;
  prima jsonb;
  saltati jsonb;
  si uuid[];
  no uuid[];
  carte uuid[];
  ultimo_movimento bigint;
  esito jsonb;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if giorno is null or not isfinite(giorno) or cardinality(tutti) > 300
     or array_position(tutti, null) is not null
     or cardinality(tutti) <> (select count(distinct x) from unnest(tutti) x) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  -- Il limite vale anche per il proprietario: oltre, un appuntamento alla volta dalla scheda.
  if giorno > (now() at time zone fuso)::date or private.giorni_per_confermare(giorno) < 0 then
    perform private.rifiuta_conferma('oltre_limite');
  end if;
  finestra := tstzrange(giorno::timestamp at time zone fuso, (giorno + 1)::timestamp at time zone fuso);

  -- Come sono adesso, senza lock: serve a sapere quali prendere. Dopo i lock si rilegge, e chi
  -- ha cambiato cliente, barbiere o orario si salta.
  select coalesce(jsonb_object_agg(a.id, jsonb_build_array(a.cliente_id, a.cliente_senza_app_id, a.barbiere_id, a.periodo)), '{}')
  into prima from public.appuntamenti a where a.id = any (tutti);

  for c in
    select distinct (v.value ->> 0)::uuid from jsonb_each(prima) v where v.value ->> 0 is not null order by 1
  loop
    perform 1 from public.profili p where p.id = c for key share;
    perform pg_advisory_xact_lock(hashtextextended(c::text, 0));
  end loop;
  perform private.blocca_staff();
  -- Il ruolo si legge dopo il lock: chi l'ha perso mentre aspettava non conferma niente.
  proprietario := coalesce((select private.e_proprietario()), false);
  barbiere := (select private.barbiere_corrente());
  if exists (select 1 from jsonb_each(prima) v
             where not proprietario and (v.value ->> 2)::uuid is distinct from barbiere) then
    perform private.rifiuta_conferma('non_tuo');
  end if;
  perform private.blocca_barbieri(array(select (v.value ->> 2)::uuid from jsonb_each(prima) v));
  perform 1 from public.clienti_senza_app k
  where k.id in (select (v.value ->> 1)::uuid from jsonb_each(prima) v)
  order by k.id for key share;
  perform 1 from public.appuntamenti a where a.id = any (tutti) order by a.id for no key update;

  if exists (select 1 from public.appuntamenti a
             where a.id = any (tutti) and a.stato <> 'annullato' and lower(a.periodo) > now()
               and to_jsonb(a.periodo) = prima -> a.id::text -> 3) then
    perform private.rifiuta_conferma('non_ancora_iniziato');
  end if;

  with esame as (
    select x.id, x.id = any (coalesce(venuti, '{}')) as venuto,
      case
        when a.id is null then 'non_trovato'
        when a.stato = 'annullato' then 'annullato'
        when jsonb_build_array(a.cliente_id, a.cliente_senza_app_id, a.barbiere_id, a.periodo)
             is distinct from prima -> a.id::text or not lower(a.periodo) <@ finestra then 'cambiato'
        when a.stato = 'svolto' or a.confermato_il is not null then 'gia_confermato'
      end as motivo
    from unnest(tutti) x (id)
    left join public.appuntamenti a on a.id = x.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'motivo', e.motivo) order by e.id)
                    filter (where e.motivo is not null), '[]'::jsonb),
    coalesce(array_agg(e.id) filter (where e.motivo is null and e.venuto), '{}'),
    coalesce(array_agg(e.id) filter (where e.motivo is null and not e.venuto), '{}')
  into saltati, si, no
  from esame e;

  perform private.blocca_numero_timbri();
  select coalesce(array_agg(x.id), '{}') into carte from (
    select k.id from public.carte k
    where k.cliente_id in (select a.cliente_id from public.appuntamenti a where a.id = any (si))
       or k.cliente_senza_app_id in (select a.cliente_senza_app_id from public.appuntamenti a where a.id = any (si))
    order by k.id
    for no key update
  ) x;
  select coalesce(max(m.id), 0) into ultimo_movimento from private.movimenti_carta m;

  -- Un'istruzione sola: un segnale solo del tempo reale (T3-03).
  perform private.inizia_operazione_salone();
  update public.appuntamenti a
  set stato = case when a.id = any (si) then 'svolto' else 'mancato' end::public.stato_appuntamento,
      confermato_il = now()
  where a.id = any (si || no);
  perform private.finisci_operazione_salone();

  select jsonb_build_object(
    'venuti', cardinality(si),
    'non_venuti', cardinality(no),
    -- Le carte sono nostre fino alla fine: i movimenti nuovi su di loro li ha fatti questa conferma.
    'timbri', count(*) filter (where m.tipo = 'taglio' and m.quantita = 1),
    'carta_piena', count(*) filter (where m.tipo = 'taglio' and m.quantita = 0),
    'premi', count(*) filter (where m.tipo = 'carta_piena'),
    'restano', (
      select count(*) from public.appuntamenti a
      where a.stato in ('prenotato', 'mancato') and a.confermato_il is null
        and a.periodo && finestra and lower(a.periodo) <@ finestra and lower(a.periodo) <= now()
        and (proprietario or a.barbiere_id = barbiere)),
    'saltati', saltati)
  into esito
  from private.movimenti_carta m
  where m.carta_id = any (carte) and m.id > ultimo_movimento;
  return esito;
end;
$$;

-- Cambia idea su un appuntamento solo, già confermato o no.
create function public.salone_correggi_presenza(appuntamento_id uuid, venuto boolean, versione timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appuntamenti;
  verso public.stato_appuntamento := case when venuto then 'svolto' else 'mancato' end;
  prima smallint;
  dopo smallint;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if appuntamento_id is null or venuto is null or versione is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  a := private.blocca_appuntamento_salone(appuntamento_id);
  perform private.rifiuta_conferma(private.puo_confermare(a.barbiere_id,
    (lower(a.periodo) at time zone (select i.fuso_orario from public.impostazioni_salone i))::date));
  if a.aggiornato_il <> versione then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
  if a.stato = 'annullato' then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento è annullato');
  end if;
  if lower(a.periodo) > now() then
    perform private.rifiuta_conferma('non_ancora_iniziato');
  end if;

  -- Il movimento vivo di questo appuntamento, prima e dopo: dice cosa è successo alla carta. Vale 1,
  -- o 0 se il taglio è stato fatto a carta piena.
  select m.quantita into prima from private.movimenti_carta m
  where m.appuntamento_id = a.id and m.tipo = 'taglio' and m.annullato_il is null;
  if a.stato <> verso or a.confermato_il is null then
    perform private.inizia_operazione_salone();
    update public.appuntamenti x
    set stato = verso, confermato_il = now()
    where x.id = a.id
    returning x.aggiornato_il into a.aggiornato_il;
    perform private.finisci_operazione_salone();
  end if;
  select m.quantita into dopo from private.movimenti_carta m
  where m.appuntamento_id = a.id and m.tipo = 'taglio' and m.annullato_il is null;

  return jsonb_build_object(
    'timbro', case
      when a.stato = verso then 'nessuno'
      when prima is null and dopo = 0 then 'carta_piena'
      when prima is null and dopo = 1 then 'dato'
      when prima = 0 then 'nessuno'
      when prima is not null and dopo is null then 'tolto'
      when prima is not null then 'consumato'
      else 'nessuno' end,
    'versione', a.aggiornato_il);
end;
$$;

-- "Non venuto" durante il giorno resta com'era (0032), ma non tocca ciò che è confermato, e "Era
-- venuto" non riapre un giorno che nessuno può più confermare.
create or replace function public.salone_segna_mancato(appuntamento_id uuid, mancato boolean)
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
  if a.stato = 'svolto' or a.confermato_il is not null then
    perform private.rifiuta('gia_confermato', 'La giornata è già confermata: usa Correggi');
  elsif a.stato <> da and mancato then
    perform private.rifiuta('non_modificabile', 'Si può segnare come non venuto solo un appuntamento da fare');
  elsif a.stato <> da then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non è segnato come non venuto');
  end if;
  if not mancato and private.giorni_per_confermare(
       (lower(a.periodo) at time zone (select i.fuso_orario from public.impostazioni_salone i))::date) < 0 then
    perform private.rifiuta_conferma('oltre_limite');
  end if;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set stato = verso
  where x.id = a.id;
  perform private.finisci_operazione_salone();
end;
$$;

revoke all on function public.giornate_da_confermare(), public.fine_giornata(date),
  public.conferma_giornata(date, uuid[], uuid[]),
  public.salone_correggi_presenza(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.giornate_da_confermare(), public.fine_giornata(date),
  public.conferma_giornata(date, uuid[], uuid[]),
  public.salone_correggi_presenza(uuid, boolean, timestamptz) to authenticated;
revoke all on function private.giorni_per_confermare(date), private.puo_confermare(uuid, date),
  private.rifiuta_conferma(text), private.nome_breve_scheda(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Un appuntamento che esce da "svolto" e "mancato" (annullato o tornato prenotato) non è più
-- confermato: senza, l'annullamento di uno svolto fallirebbe sul vincolo. Il resto è la 0050.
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
  -- 0054: solo uno svolto o un non venuto può essere confermato.
  if new.stato not in ('svolto', 'mancato') then
    new.confermato_il := null;
  end if;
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
