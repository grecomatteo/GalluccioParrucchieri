-- Appuntamento fisso per un nome nuovo (tappa 3, PR 17; T3-07).
--
-- Nel nuovo appuntamento del gestionale "Chi viene?" accetta anche un nome nuovo (cliente senza
-- app mai segnato): salone_nuovo_appuntamento crea la scheda e l'appuntamento insieme. La 0036
-- invece accettava solo un cliente già esistente, quindi dalla riga "Si ripete" non si poteva
-- fare un fisso per chi non era ancora nel salone: proprio il caso dei clienti abituali senza app
-- che il salone segna nei primi giorni.
--
-- Da qui:
-- - anteprima_serie accetta anche nessun cliente (il nome nuovo, che non ha ancora appuntamenti):
--   contano solo le chiusure, l'orario e gli appuntamenti del barbiere;
-- - crea_serie ha in fondo nuovo_cliente (lo stesso JSON di salone_nuovo_appuntamento: nome,
--   cognome, telefono, crea_comunque): la scheda nasce nella stessa transazione della serie, con
--   gli stessi controlli (telefono_esistente con l'elenco, nome e telefono validi). Nessuna data
--   libera: non nasce né la serie né la scheda.
--
-- Ordine dei lock come salone_nuovo_appuntamento: account dello staff, telefono (dentro
-- crea_cliente_senza_app), poi i barbieri. Prendere il barbiere prima del telefono porterebbe
-- allo stallo con un nuovo appuntamento singolo per lo stesso telefono.

-- ---------------------------------------------------------------------------------------------
-- Il nome nuovo

-- Il JSON del nome nuovo è fatto bene: oggetto con nome (testo) e, facoltativi, cognome e
-- telefono (testo o null) e crea_comunque (booleano o null); nessuna altra chiave. Nome, cognome e
-- telefono li controlla poi crea_cliente_senza_app.
create function private.nuovo_cliente_valido(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and jsonb_typeof(p -> 'nome') is not distinct from 'string'
     and (not p ? 'cognome' or jsonb_typeof(p -> 'cognome') in ('string', 'null'))
     and (not p ? 'telefono' or jsonb_typeof(p -> 'telefono') in ('string', 'null'))
     and (not p ? 'crea_comunque' or jsonb_typeof(p -> 'crea_comunque') in ('boolean', 'null'))
     and not exists (select 1 from jsonb_object_keys(p) k
                     where k not in ('nome', 'cognome', 'telefono', 'crea_comunque'))
$$;
revoke all on function private.nuovo_cliente_valido(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- I controlli comuni

-- Come la 0036, più p_senza_cliente: solo l'anteprima di un nome nuovo, che non ha ancora né
-- account né scheda. Creazione e cambio continuano a volere uno dei due.
drop function private.controlla_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date);
create function private.controlla_serie(
  p_cliente uuid,
  p_scheda uuid,
  p_servizio uuid,
  p_barbiere uuid,
  p_inizio timestamptz,
  p_ogni integer,
  p_fino_al date,
  p_senza_cliente boolean default false,
  out primo_giorno date,
  out ora time
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text := (select i.fuso_orario from public.impostazioni_salone i);
begin
  -- Un cliente solo; nessuno solo per l'anteprima di un nome nuovo.
  if num_nonnulls(p_cliente, p_scheda) <> 1 - coalesce(p_senza_cliente, false)::int
     or p_servizio is null or p_barbiere is null or p_inizio is null or p_ogni is null or p_fino_al is null
     or not isfinite(p_inizio) or not isfinite(p_fino_al)
     or p_ogni not between 1 and 4
     or p_inizio <> date_trunc('minute', p_inizio) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  primo_giorno := (p_inizio at time zone fuso)::date;
  ora := (p_inizio at time zone fuso)::time;
  if p_fino_al < primo_giorno or p_fino_al > (primo_giorno + interval '12 months')::date then
    perform private.rifiuta('parametri_non_validi', 'La serie arriva al massimo a 12 mesi dalla prima data');
  end if;
  if p_inizio <= now() then
    perform private.rifiuta('nel_passato', 'La prima data è già passata');
  end if;
  if not exists (
    select 1 from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    join public.servizi s on s.id = bs.servizio_id
    where b.id = p_barbiere and b.attivo and s.id = p_servizio and s.attivo
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;
  if p_cliente is not null and not exists (select 1 from public.profili p where p.id = p_cliente) then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  if p_scheda is not null and not exists (select 1 from public.clienti_senza_app k where k.id = p_scheda) then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
end;
$$;
revoke all on function private.controlla_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Anteprima

-- Come la 0036: con cliente_id e cliente_senza_app_id tutti e due vuoti è l'anteprima di un nome
-- nuovo (nessun appuntamento suo da contare).
create or replace function public.anteprima_serie(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  sostituisce uuid default null
)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c record;
  da timestamptz;
  righe json;
  conti json;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select * into c from private.controlla_serie(anteprima_serie.cliente_id, anteprima_serie.cliente_senza_app_id,
         anteprima_serie.servizio_id, anteprima_serie.barbiere_id, inizio, ogni_settimane, fino_al,
         anteprima_serie.cliente_id is null and anteprima_serie.cliente_senza_app_id is null);
  if sostituisce is not null then
    if not exists (select 1 from public.serie_appuntamenti s where s.id = sostituisce) then
      perform private.rifiuta('non_trovato', 'Appuntamento fisso non trovato');
    end if;
    da := c.primo_giorno::timestamp at time zone (select i.fuso_orario from public.impostazioni_salone i);
  end if;

  select coalesce(json_agg(json_build_object(
           'giorno', d.giorno, 'inizio', lower(d.periodo), 'fine', upper(d.periodo),
           'esito', d.esito, 'con', d.con) order by d.giorno), '[]'::json),
         json_build_object(
           'libero', count(*) filter (where d.esito = 'libero'),
           'fuori_orario', count(*) filter (where d.esito = 'fuori_orario'),
           'saltate', count(*) filter (where d.esito not in ('libero', 'fuori_orario')))
  into righe, conti
  from private.date_serie(anteprima_serie.cliente_id, anteprima_serie.cliente_senza_app_id,
         anteprima_serie.servizio_id, anteprima_serie.barbiere_id, c.primo_giorno, c.ora,
         ogni_settimane, fino_al, sostituisce, da) d;

  return json_build_object(
    'giorno_settimana', extract(isodow from c.primo_giorno)::int,
    'ora', to_char(c.ora, 'HH24:MI'),
    'ogni_settimane', ogni_settimane,
    'dal', c.primo_giorno,
    'fino_al', fino_al,
    'conteggi', conti,
    'date', righe);
end;
$$;

comment on function public.anteprima_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, uuid) is
  'Staff (0036, 0048): le date di un appuntamento fisso con l''esito di ciascuna, prima di salvarlo. '
  'Senza cliente: un nome nuovo.';

-- ---------------------------------------------------------------------------------------------
-- Creazione

drop function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean);
create function public.crea_serie(
  cliente_id uuid,
  cliente_senza_app_id uuid,
  servizio_id uuid,
  barbiere_id uuid,
  inizio timestamptz,
  ogni_settimane integer,
  fino_al date,
  fuori_orario_ok boolean default false,
  nuovo_cliente jsonb default null
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  scheda uuid := crea_serie.cliente_senza_app_id;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if nuovo_cliente is not null then
    if crea_serie.cliente_id is not null or scheda is not null
       or not private.nuovo_cliente_valido(nuovo_cliente) then
      perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
    end if;
    -- Account dello staff, poi la scheda sotto il lock del telefono, poi (blocca_serie) i barbieri.
    perform private.blocca_staff();
    scheda := private.crea_cliente_senza_app(
      nuovo_cliente ->> 'nome',
      nuovo_cliente ->> 'cognome',
      nuovo_cliente ->> 'telefono',
      coalesce((nuovo_cliente ->> 'crea_comunque')::boolean, false));
  end if;
  perform private.blocca_serie(crea_serie.cliente_id, array[crea_serie.barbiere_id]);
  select * into r from private.scrivi_serie(crea_serie.cliente_id, scheda, crea_serie.servizio_id,
         crea_serie.barbiere_id, inizio, ogni_settimane, fino_al, coalesce(fuori_orario_ok, false), null);
  perform private.avvisa_serie('serie_creata', r.primo);
  return json_build_object('serie_id', r.serie, 'creati', r.creati, 'saltate', r.saltate,
                           'primo', r.primo);
end;
$$;

comment on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb) is
  'Staff (0036, 0048): crea un appuntamento fisso con le sole date libere e un messaggio al cliente; '
  'con nuovo_cliente anche la scheda del cliente senza app.';
revoke all on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb) from public, anon;
grant execute on function public.crea_serie(uuid, uuid, uuid, uuid, timestamptz, integer, date, boolean, jsonb) to authenticated;
