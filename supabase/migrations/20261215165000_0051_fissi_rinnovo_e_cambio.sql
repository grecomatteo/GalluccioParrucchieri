-- Appuntamenti fissi: rinnovo collegato, "Ferma" e "Questo e i successivi" su tutto il fisso,
-- cambio che non torna indietro oltre la data precedente (revisione finale della tappa 3, 0051).
--
-- Prima di questa migrazione il rinnovo (crea_serie dal dettaglio, dieci giorni prima della fine)
-- era una serie nuova senza legami con quella vecchia: "Ferma" o "Questo e i successivi" da una
-- data della serie vecchia toccavano solo quella, lasciando in agenda i sei mesi del rinnovo, e
-- "Rinnova" restava proposto anche dopo (due serie in parallelo).
--
-- Da qui:
-- - serie_appuntamenti.rinnova_id: la serie rinnovata (al più un rinnovo per serie). La scrive solo
--   crea_serie(…, rinnova), che controlla che la serie vecchia sia dello stesso cliente, non
--   fermata, non cambiata, non già rinnovata, e che la prima data nuova venga dopo la sua fine.
-- - La "famiglia" di una serie (private.famiglia_serie): le serie legate da rinnovi e cambi, in
--   tutte e due le direzioni. È un appuntamento fisso solo per il salone e per il cliente: "Ferma"
--   annulla da oggi le date da fare di tutta la famiglia, "Questo e i successivi" quelle dal giorno
--   del cambio, e l'anteprima del cambio conta come libere le date che il cambio annulla.
-- - cambia_serie: da_data è il giorno dell'appuntamento da cui si cambia; la prima data nuova può
--   venire prima, ma solo dopo l'ultima data della famiglia ancora in agenda prima di quel giorno
--   (errore prima_della_precedente). Prima il giorno del cambio era il minimo tra i due e annullava
--   senza dirlo anche le date in mezzo.
-- - crea_serie per un nome nuovo controlla i parametri della serie prima di scrivere la scheda (un
--   telefono già noto non apre più "È lui?" per una richiesta che sarebbe rifiutata) e prende il
--   lock dello staff una volta sola.
-- - appuntamento_salone: nella serie anche barbiere_id e servizio_id (il cambio e il rinnovo
--   partono dalla serie, non da una data spostata con "Solo questo"), rinnovata_da, prossimi di tutta
--   la famiglia (quelli che "Ferma" annulla) e precedente (la data prima di questo appuntamento).
--
-- Ordine dei lock come la 0036: cliente, account dello staff, barbieri in ordine di id, poi le
-- righe delle serie in ordine di id.

-- ---------------------------------------------------------------------------------------------
-- Il rinnovo

alter table public.serie_appuntamenti
  add column rinnova_id uuid references public.serie_appuntamenti (id) on delete set null;

-- Un rinnovo solo per serie: due "Rinnova" in corsa non creano due serie parallele.
create unique index serie_appuntamenti_rinnova_idx on public.serie_appuntamenti (rinnova_id)
  where rinnova_id is not null;

comment on column public.serie_appuntamenti.rinnova_id is
  'La serie che questa rinnova (0051): comincia dopo la sua fine e ne è la continuazione.';

-- ---------------------------------------------------------------------------------------------
-- La famiglia

-- Le serie legate a p_serie da rinnovi e cambi, in tutte e due le direzioni, compresa p_serie.
-- Ogni passo usa un indice (id, sostituisce_id, rinnova_id); union toglie i doppioni e ferma il
-- giro. Una serie che non c'è: nessuna riga.
create function private.famiglia_serie(p_serie uuid)
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive f(id) as (
    select s.id from public.serie_appuntamenti s where s.id = p_serie
    union
    select v.id
    from f
    cross join lateral (
      select c.sostituisce_id as id from public.serie_appuntamenti c where c.id = f.id
      union all
      select c.rinnova_id from public.serie_appuntamenti c where c.id = f.id
      union all
      select n.id from public.serie_appuntamenti n where n.sostituisce_id = f.id
      union all
      select n.id from public.serie_appuntamenti n where n.rinnova_id = f.id
    ) v
    where v.id is not null
  )
  select f.id from f
$$;
revoke all on function private.famiglia_serie(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Le date di una serie

-- Come la 0040, ma le date che il cambio annulla sono quelle di tutta la famiglia di
-- p_sostituisce (anche il rinnovo), non solo della serie.
create or replace function private.date_serie(
  p_cliente uuid,
  p_scheda uuid,
  p_servizio uuid,
  p_barbiere uuid,
  p_primo_giorno date,
  p_ora time,
  p_ogni integer,
  p_fino_al date,
  p_sostituisce uuid default null,
  p_da timestamptz default null
)
returns table (giorno date, periodo tstzrange, esito text, con text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
  durata integer := private.durata(p_barbiere, p_servizio);
  famiglia uuid[] := case when p_sostituisce is not null
                          then array(select f.id from private.famiglia_serie(p_sostituisce) f) end;
begin
  return query
  with date as (
    select g::date as giorno, (g::date + p_ora) as locale
    from generate_series(p_primo_giorno::timestamp, p_fino_al::timestamp,
                         make_interval(days => 7 * p_ogni)) g
  ), periodi as (
    select d.giorno, d.locale,
           tstzrange(d.locale at time zone fuso,
                     (d.locale at time zone fuso) + make_interval(mins => durata), '[)') as periodo
    from date d
  )
  select p.giorno, p.periodo,
    case
      when not private.ora_locale_valida(p.locale, fuso) then 'ora_non_valida'
      when exists (select 1 from public.chiusure c where c.barbiere_id is null and c.periodo && p.periodo)
        then 'chiuso'
      when exists (select 1 from public.chiusure c where c.barbiere_id = p_barbiere and c.periodo && p.periodo)
        then 'assente'
      when o.id is not null then 'occupato'
      else coalesce(
        case private.orario_salone(p_barbiere, p_servizio, p.periodo, false, true)
          when 'fuori_orario' then 'fuori_orario'
          when 'nel_passato' then 'passato'
          when 'servizio_non_disponibile' then 'servizio_non_disponibile'
          when 'orario_non_valido' then 'ora_non_valida'
        end, 'libero')
    end,
    case when o.id is not null then
      case when o.cliente_id is not null then private.nome_breve(pc.nome, pc.cognome)
           when o.cliente_senza_app_id is not null then private.nome_breve(k.nome, k.cognome)
           else 'Cliente' end
    end
  from periodi p
  left join lateral (
    select a.id, a.cliente_id, a.cliente_senza_app_id
    from public.appuntamenti a
    where a.stato <> 'annullato' and a.periodo && p.periodo
      and (a.barbiere_id = p_barbiere
           or (p_cliente is not null and a.cliente_id = p_cliente)
           or (p_scheda is not null and a.cliente_senza_app_id = p_scheda))
      and not (famiglia is not null and a.serie_id = any (famiglia)
               and a.stato = 'prenotato' and lower(a.periodo) >= p_da and lower(a.periodo) > now())
    order by lower(a.periodo), a.id
    limit 1
  ) o on true
  left join public.profili pc on pc.id = o.cliente_id
  left join public.clienti_senza_app k on k.id = o.cliente_senza_app_id
  order by p.giorno;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Bloccare e chiudere una famiglia

-- Come la 0036, ma blocca tutta la famiglia: i barbieri di ogni serie (e quello nuovo) nell'ordine
-- dei lock, poi le righe in ordine di id. Se nel frattempo la famiglia è cambiata (un rinnovo o un
-- cambio appena salvati da un altro) i lock presi non bastano: appuntamento_cambiato. La serie
-- non deve essere fermata né cambiata, e la famiglia deve avere date dal giorno indicato in poi.
create or replace function private.blocca_serie_esistente(p_serie uuid, p_da date, p_barbiere_nuovo uuid)
returns public.serie_appuntamenti
language plpgsql
security definer
set search_path = ''
as $$
declare
  letta public.serie_appuntamenti;
  s public.serie_appuntamenti;
  famiglia uuid[];
begin
  select * into letta from public.serie_appuntamenti x where x.id = p_serie;
  if letta.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
  end if;
  famiglia := array(select f.id from private.famiglia_serie(p_serie) f order by f.id);
  perform private.blocca_serie(letta.cliente_id,
    array(select x.barbiere_id from public.serie_appuntamenti x where x.id = any (famiglia)) || p_barbiere_nuovo);
  perform 1 from public.serie_appuntamenti x where x.id = any (famiglia) order by x.id for update;

  select * into s from public.serie_appuntamenti x where x.id = p_serie;
  if s.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
  end if;
  if s.cliente_id is distinct from letta.cliente_id or s.barbiere_id is distinct from letta.barbiere_id
     or famiglia is distinct from array(select f.id from private.famiglia_serie(p_serie) f order by f.id) then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento fisso è appena cambiato: riprova');
  end if;
  if s.fermata_il is not null or p_da > (
       select max(x.fino_al) from public.serie_appuntamenti x
       where x.id = any (famiglia) and x.fermata_il is null) then
    perform private.rifiuta('serie_finita', 'Questo appuntamento fisso è già finito');
  end if;
  -- Già cambiata ("questo e i successivi"): si lavora sulla serie nuova. Il dettaglio di una data
  -- vecchia non offre più le azioni.
  if exists (select 1 from public.serie_appuntamenti n where n.sostituisce_id = s.id) then
    perform private.rifiuta('serie_sostituita', 'Questo appuntamento fisso è stato cambiato: modifica quello nuovo');
  end if;
  return s;
end;
$$;

-- Annulla con motivo "serie" gli appuntamenti da fare di tutta la famiglia da p_da in poi (mai
-- quelli già iniziati) e chiude al giorno prima le serie che arrivano oltre: quelle che non sono
-- ancora cominciate restano fermate (fino_dopo_dal), e con p_ferma tutte. Sotto i lock di
-- blocca_serie_esistente. Restituisce quanti e il primo annullato (per il messaggio unico).
create function private.chiudi_famiglia(p_serie public.serie_appuntamenti, p_da date, p_ferma boolean,
  out annullati integer, out primo uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  da timestamptz := p_da::timestamp at time zone (select i.fuso_orario from public.impostazioni_salone i);
  famiglia uuid[] := array(select f.id from private.famiglia_serie(p_serie.id) f);
begin
  select x.id into primo
  from public.appuntamenti x
  where x.serie_id = any (famiglia) and x.stato = 'prenotato' and lower(x.periodo) >= da and lower(x.periodo) > now()
  order by lower(x.periodo), x.id
  limit 1;

  perform private.inizia_operazione_salone();
  update public.appuntamenti x
  set stato = 'annullato', motivo_annullamento = 'serie'
  where x.serie_id = any (famiglia) and x.stato = 'prenotato' and lower(x.periodo) >= da and lower(x.periodo) > now();
  get diagnostics annullati = row_count;
  perform private.finisci_operazione_salone();

  update public.serie_appuntamenti x
  set fino_al = p_da - 1,
      fermata_il = case when p_ferma or p_da - 1 < x.dal then now() end
  where x.id = any (famiglia) and x.fermata_il is null and x.fino_al >= p_da;
end;
$$;
revoke all on function private.chiudi_famiglia(public.serie_appuntamenti, date, boolean) from public, anon, authenticated;

-- Sostituita da chiudi_famiglia.
drop function private.chiudi_serie(public.serie_appuntamenti, date);

-- ---------------------------------------------------------------------------------------------
-- Cambiare e fermare

-- "Questo e i successivi": da_data è il giorno dell'appuntamento da cui si cambia. La prima data
-- nuova può venire prima, ma dopo l'ultima data della famiglia ancora in agenda prima di quel
-- giorno; si annulla dal primo dei due giorni. Stessa firma della 0036.
create or replace function public.cambia_serie(
  serie_id uuid,
  da_data date,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  fuori_orario_ok boolean default false
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.serie_appuntamenti;
  vecchi record;
  r record;
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
  giorno_nuovo date;
  precedente date;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if serie_id is null or da_data is null or inizio is null or not isfinite(da_data) or not isfinite(inizio) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  giorno_nuovo := (inizio at time zone fuso)::date;
  s := private.blocca_serie_esistente(cambia_serie.serie_id, least(da_data, giorno_nuovo), cambia_serie.barbiere_id);

  -- L'ultima data rimasta prima di quella da cui si cambia: la prima nuova viene dopo, così il
  -- cambio non annulla mai una data che sta prima di "questo".
  select (max(lower(x.periodo)) at time zone fuso)::date into precedente
  from public.appuntamenti x
  where x.serie_id in (select f.id from private.famiglia_serie(s.id) f)
    and x.stato <> 'annullato' and lower(x.periodo) < da_data::timestamp at time zone fuso;
  if giorno_nuovo <= precedente then
    perform private.rifiuta('prima_della_precedente',
      'La prima data nuova deve venire dopo quella prima di questo appuntamento');
  end if;

  select * into vecchi from private.chiudi_famiglia(s, least(da_data, giorno_nuovo), false);
  select * into r from private.scrivi_serie(s.cliente_id, s.cliente_senza_app_id, cambia_serie.servizio_id,
         cambia_serie.barbiere_id, inizio, ogni_settimane, fino_al, coalesce(fuori_orario_ok, false), s.id);
  perform private.avvisa_serie('serie_cambiata', r.primo);
  return json_build_object('serie_id', r.serie, 'creati', r.creati, 'annullati', vecchi.annullati,
                           'saltate', r.saltate, 'primo', r.primo,
                           'primo_inizio', (select lower(x.periodo) from public.appuntamenti x where x.id = r.primo));
end;
$$;

comment on function public.cambia_serie(uuid, date, uuid, uuid, timestamptz, integer, date, boolean) is
  'Staff (0036, 0051): "Questo e i successivi" dal giorno di un appuntamento. Annulla le date della famiglia '
  'da lì, ne nasce una serie nuova; un messaggio.';

-- "Ferma l'appuntamento fisso": da oggi (o dal giorno dato) annulla le date da fare di tutta la
-- famiglia, anche del rinnovo, e la ferma. Stessa firma della 0036.
create or replace function public.ferma_serie(serie_id uuid, da_data date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.serie_appuntamenti;
  r record;
  da date := coalesce(da_data, (now() at time zone (select i.fuso_orario from public.impostazioni_salone i))::date);
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if serie_id is null or not isfinite(da) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  s := private.blocca_serie_esistente(ferma_serie.serie_id, da, null);
  select * into r from private.chiudi_famiglia(s, da, true);
  update public.serie_appuntamenti x set fermata_il = coalesce(x.fermata_il, now()) where x.id = s.id;
  perform private.avvisa_serie('serie_fermata', r.primo);
  return r.annullati;
end;
$$;

comment on function public.ferma_serie(uuid, date) is
  'Staff (0036, 0051): annulla gli appuntamenti futuri di un appuntamento fisso, rinnovi compresi, con un messaggio.';

-- ---------------------------------------------------------------------------------------------
-- Creazione e rinnovo

drop function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb);
create function public.crea_serie(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  fuori_orario_ok boolean default false,
  nuovo_cliente jsonb default null,
  rinnova uuid default null
)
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

comment on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb, uuid) is
  'Staff (0036, 0048, 0051): crea un appuntamento fisso con le sole date libere e un messaggio al cliente; '
  'con nuovo_cliente anche la scheda del cliente senza app, con rinnova la continuazione di una serie.';
revoke all on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb, uuid) from public, anon;
grant execute on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il dettaglio

-- Come la 0036, con nella serie: barbiere_id e servizio_id, rinnovata_da, prossimi di tutta la
-- famiglia (quelli che "Ferma" annulla) e precedente (l'inizio dell'ultima data della famiglia
-- ancora in agenda in un giorno prima di questo appuntamento).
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
    'serie_id', a.serie_id,
    -- L'appuntamento fisso (0036, 0051): cadenza, fine, quanti ne restano, per "Finisce il …:
    -- rinnova", "Ferma" e "Questo e i successivi".
    'serie', (
      select jsonb_build_object(
        'id', sa.id, 'barbiere_id', sa.barbiere_id, 'servizio_id', sa.servizio_id,
        'giorno_settimana', sa.giorno_settimana, 'ora', to_char(sa.ora, 'HH24:MI'),
        'ogni_settimane', sa.ogni_settimane, 'dal', sa.dal, 'fino_al', sa.fino_al,
        'fermata_il', sa.fermata_il,
        'sostituita_da', (select n.id from public.serie_appuntamenti n where n.sostituisce_id = sa.id
                          order by n.creata_il desc, n.id limit 1),
        'rinnovata_da', (select n.id from public.serie_appuntamenti n where n.rinnova_id = sa.id),
        'prossimi', (select count(*) from public.appuntamenti x
                     where x.serie_id = any (fa.ids) and x.stato = 'prenotato' and lower(x.periodo) > now()),
        'ultimo', (select max(lower(x.periodo)) from public.appuntamenti x
                   where x.serie_id = sa.id and x.stato = 'prenotato'),
        'precedente', (select max(lower(x.periodo)) from public.appuntamenti x
                       where x.serie_id = any (fa.ids) and x.stato <> 'annullato'
                         and lower(x.periodo) < ((lower(a.periodo) at time zone fuso)::date)::timestamp at time zone fuso))
      from public.serie_appuntamenti sa
      cross join lateral (select array(select f.id from private.famiglia_serie(sa.id) f) as ids) fa
      where sa.id = a.serie_id),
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
