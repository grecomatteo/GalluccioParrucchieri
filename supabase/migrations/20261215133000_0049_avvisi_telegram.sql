-- 0049 · Avvisi su Telegram per il proprietario (T3-14, scelta di Matteo del 15/12)
-- Gli allarmi della VPS (infra/scripts/controlli.sh) arrivano al tecnico, nella chat del file dei
-- segreti. Da qui anche i proprietari possono riceverne una parte (notifiche ai clienti ferme o in
-- ritardo, email del giorno quasi finite), con parole semplici: collegano la loro chat dal
-- gestionale (Salone, "Avvisi su Telegram").
-- Collegamento: il proprietario chiede un codice (collega_avvisi_telegram), l'app apre
-- https://t.me/<bot>?start=<codice>, Telegram manda "/start <codice>" al bot, lo script lo legge
-- e chiama private.collega_chat_avvisi. Il codice vale 15 minuti e una volta sola.
-- Dati personali: solo il numero della chat di Telegram e quando è stato collegato. Via con
-- l'account (cascade), quando il ruolo di proprietario si toglie (trigger), con "Scollega" e quando
-- la persona blocca il bot (lo script chiama private.togli_chat_avvisi). Sono nello scarico dei dati.

-- ---------------------------------------------------------------------------------------------
-- Tabelle (schema private: l'API non le vede; si passa solo dalle funzioni)

create table private.destinatari_avvisi (
  utente_id uuid primary key references auth.users (id) on delete cascade,
  -- Numero della chat privata con il bot (positivo per una persona).
  chat_id bigint not null unique check (chat_id > 0),
  collegato_il timestamptz not null default now()
);

comment on table private.destinatari_avvisi is
  'Chat di Telegram dei proprietari che ricevono gli avvisi del salone (T3-14). Una per account.';

create table private.codici_avvisi (
  utente_id uuid primary key references auth.users (id) on delete cascade,
  codice text not null unique check (codice ~ '^[0-9a-f]{32}$'),
  scade_il timestamptz not null
);

comment on table private.codici_avvisi is
  'Codici di collegamento a Telegram: 15 minuti, una volta sola. Uno per account.';

-- Nome utente del bot (senza @), scritto dallo script con getMe: l'app lo usa per il link.
create table private.bot_avvisi (
  unico boolean primary key default true check (unico),
  nome_utente text not null check (nome_utente ~ '^[A-Za-z][A-Za-z0-9_]{3,30}[Bb][Oo][Tt]$'),
  aggiornato_il timestamptz not null default now()
);

alter table private.destinatari_avvisi enable row level security;
alter table private.codici_avvisi enable row level security;
alter table private.bot_avvisi enable row level security;
revoke all on table private.destinatari_avvisi, private.codici_avvisi, private.bot_avvisi
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Dall'app: solo il proprietario, e solo per sé

-- Stato per la schermata: il bot (null se gli avvisi non sono attivi sul server) e se la propria
-- chat è collegata.
create function public.avvisi_telegram()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  return jsonb_build_object(
    'bot', (select b.nome_utente from private.bot_avvisi b),
    'collegato_il', (select d.collegato_il from private.destinatari_avvisi d
                     where d.utente_id = (select auth.uid()))
  );
end;
$$;

-- Un solo cambiamento alla volta sugli avvisi della stessa persona. Chi collega la chat e chi le
-- toglie il ruolo toccano le stesse righe (codice, destinatario) in ordine opposto: senza questo
-- blocco le due transazioni si aspettano a vicenda (deadlock), trovato dallo stress. Ordine fisso:
-- prima la riga di ruoli_utente (se la si tocca), poi questo blocco, poi codici e destinatari.
create function private.blocca_avvisi(p_utente uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('avvisi:' || p_utente::text, 0));
$$;

revoke all on function private.blocca_avvisi(uuid) from public, anon, authenticated, service_role;

-- Codice nuovo per collegare la propria chat; quello vecchio non vale più.
create function public.collega_avvisi_telegram()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  bot text;
  nuovo text := replace(gen_random_uuid()::text, '-', '') ;
  scade timestamptz := now() + interval '15 minutes';
begin
  perform private.solo_proprietario();
  select b.nome_utente into bot from private.bot_avvisi b;
  if bot is null then
    perform private.rifiuta('avvisi_non_attivi', 'Gli avvisi su Telegram non sono ancora attivi sul server');
  end if;
  perform private.blocca_avvisi((select auth.uid()));
  -- gen_random_uuid: 122 bit casuali, abbastanza per un codice che vale 15 minuti.
  insert into private.codici_avvisi (utente_id, codice, scade_il)
  values ((select auth.uid()), nuovo, scade)
  on conflict (utente_id) do update set codice = excluded.codice, scade_il = excluded.scade_il;
  return jsonb_build_object('bot', bot, 'codice', nuovo, 'scade_il', scade);
end;
$$;

-- Toglie la propria chat e un codice ancora aperto. Senza niente da togliere non è un errore.
create function public.scollega_avvisi_telegram()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  perform private.blocca_avvisi((select auth.uid()));
  delete from private.destinatari_avvisi d where d.utente_id = (select auth.uid());
  delete from private.codici_avvisi c where c.utente_id = (select auth.uid());
end;
$$;

revoke all on function public.avvisi_telegram(), public.collega_avvisi_telegram(),
  public.scollega_avvisi_telegram() from public, anon;
grant execute on function public.avvisi_telegram(), public.collega_avvisi_telegram(),
  public.scollega_avvisi_telegram() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Dallo script della VPS (utente postgres): nessun ruolo dell'app le chiama

-- Pulizia di passaggio: i codici scaduti non servono a niente. Salta quelli che un'altra
-- transazione sta già toccando, così non resta mai ad aspettare righe di altre persone.
create function private.pulisci_codici_avvisi()
returns void
language sql
set search_path = ''
as $$
  delete from private.codici_avvisi c
  where c.utente_id in (select v.utente_id from private.codici_avvisi v
                        where v.scade_il < now() for update skip locked);
$$;

revoke all on function private.pulisci_codici_avvisi() from public, anon, authenticated, service_role;

-- "/start <codice>" arrivato dalla chat p_chat: 'collegato', 'codice_non_valido' (sconosciuto,
-- scaduto o già usato) o 'non_proprietario' (il ruolo è stato tolto dopo aver chiesto il codice).
create function private.collega_chat_avvisi(p_codice text, p_chat bigint)
returns text
language plpgsql
set search_path = ''
as $$
declare
  utente uuid;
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
  -- La stessa chat collegata prima da un altro account passa a questo.
  delete from private.destinatari_avvisi d where d.chat_id = p_chat and d.utente_id <> utente;
  insert into private.destinatari_avvisi (utente_id, chat_id)
  values (utente, p_chat)
  on conflict (utente_id) do update set chat_id = excluded.chat_id, collegato_il = now();
  perform private.pulisci_codici_avvisi();
  return 'collegato';
end;
$$;

-- Le chat a cui mandare gli avvisi del salone: solo di chi è ancora proprietario.
create function private.chat_avvisi_salone()
returns setof bigint
language sql
stable
set search_path = ''
as $$
  select d.chat_id
  from private.destinatari_avvisi d
  where exists (select 1 from public.ruoli_utente r
                where r.utente_id = d.utente_id and r.ruolo = 'proprietario')
  order by d.chat_id;
$$;

-- La persona ha bloccato il bot o cancellato la chat (Telegram risponde 403): la si toglie.
create function private.togli_chat_avvisi(p_chat bigint)
returns integer
language sql
set search_path = ''
as $$
  with via as (delete from private.destinatari_avvisi d where d.chat_id = p_chat returning 1)
  select count(*)::integer from via;
$$;

-- Nome utente del bot, da getMe. Non cambia niente se è lo stesso.
create function private.imposta_bot_avvisi(p_nome text)
returns void
language sql
set search_path = ''
as $$
  insert into private.bot_avvisi (nome_utente) values (p_nome)
  on conflict (unico) do update set nome_utente = excluded.nome_utente, aggiornato_il = now()
  where private.bot_avvisi.nome_utente is distinct from excluded.nome_utente;
$$;

revoke all on function private.collega_chat_avvisi(text, bigint), private.chat_avvisi_salone(),
  private.togli_chat_avvisi(bigint), private.imposta_bot_avvisi(text)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Ruolo tolto o cambiato: niente più avvisi né codici aperti

create function private.togli_avvisi_senza_ruolo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.ruolo = 'proprietario' and (tg_op = 'DELETE' or new.ruolo is distinct from 'proprietario') then
    perform private.blocca_avvisi(old.utente_id);
    delete from private.destinatari_avvisi d where d.utente_id = old.utente_id;
    delete from private.codici_avvisi c where c.utente_id = old.utente_id;
  end if;
  return null;
end;
$$;

revoke all on function private.togli_avvisi_senza_ruolo() from public, anon, authenticated, service_role;

create trigger togli_avvisi_senza_ruolo
after delete or update of ruolo on public.ruoli_utente
for each row execute function private.togli_avvisi_senza_ruolo();

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: la chat collegata, accanto al resto. La funzione di prima resta com'è con un
-- nome interno, chiamabile solo da qui: così una migrazione successiva che la ridefinisce non deve
-- ricopiare questa parte.

alter function public.esporta_miei_dati() rename to esporta_miei_dati_base;
alter function public.esporta_miei_dati_base() set schema private;
revoke all on function private.esporta_miei_dati_base() from public, anon, authenticated, service_role;

create function public.esporta_miei_dati()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  dati jsonb := private.esporta_miei_dati_base();
begin
  return dati || jsonb_build_object('avvisi_telegram', (
    select jsonb_build_object('chat', d.chat_id, 'collegato_il', d.collegato_il)
    from private.destinatari_avvisi d
    where d.utente_id = (select auth.uid())
  ));
end;
$$;

revoke all on function public.esporta_miei_dati() from public, anon;
grant execute on function public.esporta_miei_dati() to authenticated;
