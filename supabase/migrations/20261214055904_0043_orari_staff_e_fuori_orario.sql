-- 0043 · Orari dei barbieri solo allo staff e fuori orario del barbiere (revisione critica delle
-- schermate del Salone, tappa 3)
--
-- 1. T3-21: la policy "orari: tutti leggono" della 0003 è nata quando c'era solo l'orario del
--    salone. Oggi in orari_settimanali ci sono anche le fasce di lavoro di ogni barbiere e quelle
--    dei periodi (Natale, ferie a ore): con la chiave pubblica chiunque le leggeva. Sono dati dello
--    staff (orario di lavoro di una persona riconoscibile): restano pubbliche solo le fasce base del
--    salone; quelle dei barbieri e dei periodi le legge lo staff, con la stessa regola dei periodi
--    (0026) e delle chiusure: il proprietario tutte, il barbiere le sue e quelle del salone.
--    Ai clienti non manca niente: gli orari liberi (orari_liberi, primi_posti_liberi) e l'orario
--    del salone (orari_salone) passano da funzioni security definer, e il trigger delle
--    prenotazioni (prepara_appuntamento) è security definer anche lui.
-- 2. appuntamenti_fuori_orario: il barbiere riceveva le righe di tutti i barbieri, tagliate a
--    `quanti` prima che l'app tenesse solo le sue. Con molti appuntamenti fuori orario di un
--    collega (sabato tolto per mesi) le sue sparivano dall'elenco. Ora per chi non è proprietario
--    il filtro è nella funzione, prima del taglio.

-- ---------------------------------------------------------------------------------------------
-- 1. Chi legge gli orari

drop policy "orari: tutti leggono" on public.orari_settimanali;

-- Una policy per ruolo (il linter di Supabase segnala due policy permissive sullo stesso ruolo:
-- ognuna si valuta per ogni riga).
create policy "orari: il visitatore legge quelli base del salone"
on public.orari_settimanali for select to anon
using (barbiere_id is null and periodo_id is null);

create policy "orari: base del salone a tutti, il resto allo staff"
on public.orari_settimanali for select to authenticated
using (
  (barbiere_id is null and periodo_id is null)
  or (select private.e_proprietario())
  or (barbiere_id is null and (select private.barbiere_corrente()) is not null)
  or barbiere_id = (select private.barbiere_corrente())
);

-- ---------------------------------------------------------------------------------------------
-- 2. Fuori orario: il barbiere riceve solo i suoi

create or replace function public.appuntamenti_fuori_orario(
  giorni integer default 60,
  dopo_inizio timestamptz default null,
  dopo_id uuid default null,
  quanti integer default 500
)
returns table (appuntamento_id uuid, barbiere_id uuid, inizio timestamptz, fine timestamptz,
               dal_salone boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
  -- Null per il proprietario (anche se è pure barbiere): vede tutti. Per il barbiere, lui solo.
  solo uuid;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if giorni is null or giorni not between 1 and 366
     or quanti is null or quanti not between 1 and 1000
     or (dopo_inizio is null) <> (dopo_id is null) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  if not (select private.e_proprietario()) then
    solo := private.barbiere_corrente();
    -- Staff senza scheda attiva (barbiere disattivato con il ruolo ancora dato): niente righe.
    if solo is null then
      return;
    end if;
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;

  return query
    with fasce as (
      select f.* from private.fasce_effettive(
        case when solo is null
             then (select coalesce(array_agg(b.id), '{}') from public.barbieri b)
             else array[solo] end,
        oggi, oggi + giorni) f
    )
    select a.id, a.barbiere_id, lower(a.periodo), upper(a.periodo),
           (a.cliente_id is null or a.creato_da is distinct from a.cliente_id)
    from public.appuntamenti a
    where a.stato = 'prenotato'
      and not a.fuori_orario_ok
      and (solo is null or a.barbiere_id = solo)
      and upper(a.periodo) > now()
      and lower(a.periodo) < (oggi + giorni)::timestamp at time zone fuso
      and (appuntamenti_fuori_orario.dopo_inizio is null
           or (lower(a.periodo), a.id) > (appuntamenti_fuori_orario.dopo_inizio, appuntamenti_fuori_orario.dopo_id))
      and not exists (
        select 1 from fasce f
        where f.barbiere_id = a.barbiere_id
          and f.giorno = (lower(a.periodo) at time zone fuso)::date
          and f.inizio <= (lower(a.periodo) at time zone fuso)::time
          and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
      )
    order by lower(a.periodo), a.id
    limit quanti;
end;
$$;

comment on function public.appuntamenti_fuori_orario(integer, timestamptz, uuid, integer) is
  'Appuntamenti da fare fuori dall''orario dei prossimi giorni, a pagine. Il proprietario li vede tutti, il barbiere solo i suoi. Solo staff.';

revoke all on function public.appuntamenti_fuori_orario(integer, timestamptz, uuid, integer) from public, anon;
grant execute on function public.appuntamenti_fuori_orario(integer, timestamptz, uuid, integer) to authenticated;
