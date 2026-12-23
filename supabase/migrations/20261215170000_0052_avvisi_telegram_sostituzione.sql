-- 0052 · Avvisi su Telegram: niente sostituzioni in silenzio (revisione finale della tappa 3)
-- Con la 0049 un codice inoltrato a un'altra persona (o rubato) spostava gli avvisi del
-- proprietario su un'altra chat senza che nessuno se ne accorgesse. Da qui:
--   - collega_chat_avvisi dice allo script quale chat è stata sostituita ('collegato:<chat>'),
--     così la chat di prima riceve un messaggio che lo dice;
--   - avvisi_telegram dà all'app le ultime quattro cifre della chat collegata, che il proprietario
--     confronta con quelle del messaggio "Fatto" sul suo Telegram.
-- Le ultime cifre non sono un dato nuovo: la chat è già nello scarico dei dati.

create or replace function public.avvisi_telegram()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d record;
begin
  perform private.solo_proprietario();
  select x.chat_id, x.collegato_il into d
  from private.destinatari_avvisi x where x.utente_id = (select auth.uid());
  return jsonb_build_object(
    'bot', (select b.nome_utente from private.bot_avvisi b),
    'collegato_il', d.collegato_il,
    'chat_finale', right(d.chat_id::text, 4)
  );
end;
$$;

-- "/start <codice>" arrivato dalla chat p_chat: 'collegato' (prima volta o stessa chat di prima),
-- 'collegato:<chat di prima>' (l'account era collegato a un'altra chat, che da adesso non riceve
-- più niente), 'codice_non_valido' (sconosciuto, scaduto o già usato) o 'non_proprietario'.
create or replace function private.collega_chat_avvisi(p_codice text, p_chat bigint)
returns text
language plpgsql
set search_path = ''
as $$
declare
  utente uuid;
  vecchia bigint;
begin
  if p_chat is null or p_chat <= 0 then
    perform private.pulisci_codici_avvisi();
    return 'codice_non_valido';
  end if;
  -- Di chi è il codice, senza toccarlo: il blocco della persona va preso prima di ogni riga sua.
  select c.utente_id into utente from private.codici_avvisi c where c.codice = p_codice;
  if utente is null then
    perform private.pulisci_codici_avvisi();
    return 'codice_non_valido';
  end if;
  perform private.blocca_avvisi(utente);
  -- Il codice si consuma subito: due "/start" uguali insieme ne collegano uno solo (il secondo,
  -- dopo il blocco, non lo trova più).
  delete from private.codici_avvisi c
  where c.codice = p_codice and c.utente_id = utente and c.scade_il >= now()
  returning c.utente_id into utente;
  if utente is null then
    perform private.pulisci_codici_avvisi();
    return 'codice_non_valido';
  end if;
  if not exists (select 1 from public.ruoli_utente r
                 where r.utente_id = utente and r.ruolo = 'proprietario') then
    return 'non_proprietario';
  end if;
  -- Sotto il blocco della persona nessun altro cambia la sua riga: la chat letta qui è quella che
  -- l'insert sotto sostituisce.
  select d.chat_id into vecchia from private.destinatari_avvisi d where d.utente_id = utente;
  -- La stessa chat collegata prima da un altro account passa a questo.
  delete from private.destinatari_avvisi d where d.chat_id = p_chat and d.utente_id <> utente;
  insert into private.destinatari_avvisi (utente_id, chat_id)
  values (utente, p_chat)
  on conflict (utente_id) do update set chat_id = excluded.chat_id, collegato_il = now();
  perform private.pulisci_codici_avvisi();
  return case when vecchia is null or vecchia = p_chat then 'collegato'
              else 'collegato:' || vecchia end;
end;
$$;

-- create or replace tiene i permessi della 0049; si ripetono per chiarezza.
revoke all on function private.collega_chat_avvisi(text, bigint)
  from public, anon, authenticated, service_role;
revoke all on function public.avvisi_telegram() from public, anon;
grant execute on function public.avvisi_telegram() to authenticated;
