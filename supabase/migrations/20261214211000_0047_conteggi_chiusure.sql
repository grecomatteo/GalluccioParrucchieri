-- Conteggi degli avvisi nell'elenco delle chiusure (tappa 3, PR 18).
--
-- L'elenco delle chiusure del gestionale dice per ognuna "9 clienti avvisati, 2 da chiamare"
-- (specifica della tappa 3, "Chiusure e assenze"). Chiamare riepilogo_chiusura per ogni riga
-- vorrebbe dire una richiesta per chiusura (con le festività dell'anno sono più di dieci): qui
-- chiusure_salone li restituisce insieme, nello stesso JSON, solo al proprietario. Il barbiere
-- continua a ricevere le chiusure di tutti senza motivo e senza conteggi (F1-07, minimizzazione:
-- i conteggi dicono quanti clienti sono coinvolti e chi va chiamato, dato del proprietario).
--
-- I conteggi sono quelli del riepilogo (stessa funzione, stessa regola per "da chiamare"), così
-- elenco e riepilogo non possono dire due cose diverse. Per le chiusure senza appuntamenti
-- annullati (le festività, le assenze di un'ora) il riepilogo non si calcola: zero diretto,
-- con l'indice appuntamenti_chiusura_idx. Come la 0035, più il campo "conteggi".

create or replace function public.chiusure_salone(dal date, al date)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
  proprietario boolean := coalesce((select private.e_proprietario()), false);
  zero constant json := json_build_object('avvisati', 0, 'riprenotato', 0, 'da_chiamare', 0, 'anonimi', 0);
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
           'motivo', case when proprietario then c.motivo end,
           'conteggi', case
             when not proprietario then null
             when not exists (select 1 from public.appuntamenti a where a.chiusura_id = c.id) then zero
             else public.riepilogo_chiusura(c.id) -> 'conteggi'
           end) order by lower(c.periodo), c.id), '[]'::json)
  into risultato
  from public.chiusure c
  where c.periodo && tstzrange(dal::timestamp at time zone fuso, (al + 1)::timestamp at time zone fuso, '[)');
  return risultato;
end;
$$;

comment on function public.chiusure_salone(date, date) is
  'Chiusure tra due giorni locali per lo staff, come JSON (0035, 0047); motivo e conteggi degli avvisi solo al proprietario.';
revoke all on function public.chiusure_salone(date, date) from public, anon;
grant execute on function public.chiusure_salone(date, date) to authenticated;
