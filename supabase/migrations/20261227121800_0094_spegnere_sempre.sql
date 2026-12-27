-- 0094 · Spegnere un consenso passa con qualunque versione del testo, anche zero o negativa.
--
-- La 0093 lasciava la richiesta "versione minore di 1" anche per spegnere: l'app non la manda mai, ma
-- la revoca deve essere facile quanto il consenso (GDPR art. 7.3) da qualunque strada arrivi. La
-- versione resta non dichiarata. Per accendere non cambia niente: zero e negative non sono tra
-- quelle pubblicate.

create or replace function public.cambia_consenso(quale text, valore boolean, testo smallint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  risposta jsonb;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if quale is null or quale not in ('promozioni', 'abitudini') or valore is null
     or (valore and testo is not null and private.testo_pubblicato(quale, testo) is null) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  perform set_config('galluccio.origine_consenso', 'app', true);
  perform set_config('galluccio.testo_consenso', coalesce(testo::text, ''), true);
  update public.profili p
  set consenso_promozioni = case when quale = 'promozioni' then valore else p.consenso_promozioni end,
      consenso_abitudini = case when quale = 'abitudini' then valore else p.consenso_abitudini end
  where p.id = utente
  returning jsonb_build_object(
    'promozioni', p.consenso_promozioni, 'promozioni_il', p.consenso_promozioni_il,
    'abitudini', p.consenso_abitudini, 'abitudini_il', p.consenso_abitudini_il)
  into risposta;
  perform set_config('galluccio.origine_consenso', '', true);
  perform set_config('galluccio.testo_consenso', '', true);

  -- Token valido ma account che non c'è più (eliminato nel frattempo).
  if risposta is null then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;
  return risposta;
end;
$$;

comment on function public.cambia_consenso(text, boolean, smallint) is
  '0094: accende o spegne un proprio consenso (promozioni, abitudini) con la versione del testo mostrato, tra quelle pubblicate; spegnere passa con qualunque versione. Errori: parametri_non_validi, serve_il_primo_consenso.';
