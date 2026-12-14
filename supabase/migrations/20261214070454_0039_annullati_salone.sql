-- 0039 · Gli appuntamenti annullati per l'elenco dell'agenda (tappa 3, PR 13b).
--
-- L'elenco dell'agenda ha il filtro "Annullati" (specifica, "Agenda": "Annullati non si mostrano
-- nella griglia, si vedono nell'elenco con il filtro"). agenda_salone restituisce solo i non
-- annullati e lo staff non legge la tabella degli appuntamenti direttamente, quindi serve una
-- lettura a parte, chiamata solo quando il filtro è scelto: la lettura dell'agenda, che gira ogni
-- 60 secondi, non si appesantisce.
--
-- Stesse regole di agenda_salone: solo lo staff (42501 "Solo il salone" per gli altri), 1–7
-- giorni, date entro dieci anni da oggi, giorni locali del salone. Stessi campi minimi (T3-05):
-- nome breve del cliente ("Luca B."), mai telefono, email o cognome intero. In più il motivo
-- dell'annullamento come codice (disdetta del cliente, spostato, salone, chiusura, serie, account
-- eliminato) e quando è stato annullato; mai un testo libero.

-- Indice parziale: gli annullati sono pochi rispetto agli altri e i vincoli di sovrapposizione
-- (gist) valgono solo per i non annullati, quindi nessun indice esistente li trova per data.
create index appuntamenti_annullati_inizio_idx on public.appuntamenti (lower(periodo))
  where stato = 'annullato';

create function public.annullati_salone(dal date, giorni integer default 1)
returns json
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  fuso text;
  oggi date;
  da timestamptz;
  fino timestamptz;
  risultato json;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  if dal is null or giorni is null or giorni not between 1 and 7
     or dal not between oggi - 3660 and oggi + 3660 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  -- Giorni locali del salone: nei giorni del cambio dell'ora la finestra dura 23 o 25 ore.
  da := dal::timestamp at time zone fuso;
  fino := (dal + giorni)::timestamp at time zone fuso;

  with annullati as (
    -- Un annullato sta nel giorno in cui sarebbe cominciato, come nell'agenda. Al più 1000 righe
    -- (regola R6): una settimana di chiusura del salone ne annulla qualche centinaio.
    select a.id, a.barbiere_id, b.nome as barbiere, a.servizio_id, s.nome as servizio,
           lower(a.periodo) as inizio, upper(a.periodo) as fine,
           -- Lo stesso nome breve dell'agenda (agenda_salone, dalla 0031; uguale nella 0040).
           case when a.cliente_id is not null then
                  nullif(concat_ws(' ', nullif(btrim(p.nome), ''),
                    case when nullif(btrim(p.cognome), '') is not null
                         then upper(left(btrim(p.cognome), 1)) || '.' end), '')
                when k.cognome is not null then k.nome || ' ' || upper(left(k.cognome, 1)) || '.'
                when k.id is not null then
                  (select concat_ws(' ', m[1], upper(m[2]) || '.')
                   from regexp_match(k.nome, '^(\S+)(?:.*\s(\S))?') m)
                end as cliente,
           case when a.cliente_id is not null then 'app'
                when a.cliente_senza_app_id is not null then 'senza_app'
                else 'anonimo' end as tipo_cliente,
           a.motivo_annullamento as motivo,
           a.annullato_il
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    join public.barbieri b on b.id = a.barbiere_id
    left join public.profili p on p.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
    where a.stato = 'annullato'
      and lower(a.periodo) >= da
      and lower(a.periodo) < fino
    order by lower(a.periodo), b.ordine, a.id
    limit 1000
  )
  select json_build_object(
    'dal', dal,
    'giorni', giorni,
    'fuso_orario', fuso,
    'annullati', coalesce((select json_agg(x order by x.inizio, x.barbiere, x.id) from annullati x),
                          '[]'::json)
  )
  into risultato;

  return risultato;
end;
$$;

comment on function public.annullati_salone(date, integer) is
  'Staff: gli appuntamenti annullati che sarebbero cominciati nei giorni chiesti (1–7, giorni locali del salone), con il nome breve del cliente e il motivo come codice. Per il filtro "Annullati" dell''elenco dell''agenda.';

revoke all on function public.annullati_salone(date, integer) from public, anon;
grant execute on function public.annullati_salone(date, integer) to authenticated;
