-- Revoca dell'accesso Apple quando si elimina l'account (tappa 6, PR 3; T6-05, BE-04).
-- App Store 5.1.1(v) e TN3194: chi elimina l'account entrato con Apple deve anche sparire dalle
-- app collegate al suo account Apple. Per revocare serve una "chiave di rinnovo" di Apple.
--
-- Il giro:
-- 1. L'app consegna con public.consegna_accesso_apple() quello che ha: su iPhone il codice della
--    finestra di Apple (dura cinque minuti e vale una volta), dal browser la chiave di rinnovo.
-- 2. Il postino la prende (private.prendi_consegne_apple), la controlla presso Apple e la rimette
--    cifrata (private.chiudi_consegna_apple). La chiave che cifra ce l'ha solo il postino: chi
--    legge il database, o una sua copia, non può usare quelle dei clienti.
-- 3. Quando l'account sparisce, da qualunque strada, un trigger mette la chiave cifrata in
--    private.revoche_apple, senza dire di chi era. Il postino revoca e riprova finché Apple non
--    risponde. L'eliminazione non aspetta mai Apple.
--
-- Nessuna di queste tabelle si legge dall'API, e il postino vede solo le sue funzioni.

-- ---------------------------------------------------------------------------------------------
-- Consegne: codici e chiavi appena arrivati, in chiaro per il tempo dello scambio

-- Unlogged: il valore in chiaro non entra nel registro delle transazioni, e backup.sh non copia le
-- righe delle tabelle così. Se il database cade si perdono consegne di pochi minuti: per quei
-- clienti valgono le istruzioni a mano.
create unlogged table private.consegne_apple (
  utente_id uuid not null references auth.users (id) on delete cascade,
  origine text not null check (origine in ('iphone', 'browser')),
  -- Vuoto quando il postino ha finito: la riga resta solo per contare i tentativi del cliente.
  valore text check (char_length(valore) between 1 and 2000),
  consegnata_il timestamptz not null default now(),
  -- Consegne di questo cliente da `conta_dal`: oltre cinque in dieci minuti si rifiutano, così
  -- nessuno usa il postino per tempestare Apple.
  quante smallint not null default 1,
  conta_dal timestamptz not null default now(),
  prossima_il timestamptz not null default now(),
  presa uuid,
  presa_il timestamptz,
  primary key (utente_id, origine),
  constraint consegna_apple_presa check ((presa is null) = (presa_il is null))
);

comment on table private.consegne_apple is
  'Codici e chiavi di Apple appena consegnati dall''app, per pochi minuti (T6-05). Nessun accesso dall''API.';

create index consegne_apple_da_scambiare_idx on private.consegne_apple (prossima_il)
  where valore is not null;

-- ---------------------------------------------------------------------------------------------
-- Chiavi: una per strada, cifrate dal postino

create table private.chiavi_apple (
  utente_id uuid not null references auth.users (id) on delete cascade,
  -- Apple vuole per la revoca lo stesso client_id con cui la chiave è nata: il bundle dell'app
  -- (iphone) o il Services ID (browser).
  origine text not null check (origine in ('iphone', 'browser')),
  -- Il formato lo decide servizi/postino/src/apple.ts. Il vincolo rifiuta una chiave in chiaro.
  chiave_cifrata text not null
    check (chiave_cifrata ~ '^v1(\.[A-Za-z0-9_-]+){3}$' and char_length(chiave_cifrata) <= 4000),
  salvata_il timestamptz not null default now(),
  primary key (utente_id, origine)
);

comment on table private.chiavi_apple is
  'Chiavi di rinnovo di Apple, cifrate: servono solo a revocare l''accesso (T6-05). Nessun accesso dall''API.';

-- ---------------------------------------------------------------------------------------------
-- Revoche da fare: nessun dato che dica di chi erano

create table private.revoche_apple (
  id bigint generated always as identity primary key,
  origine text not null check (origine in ('iphone', 'browser')),
  chiave_cifrata text not null
    check (chiave_cifrata ~ '^v1(\.[A-Za-z0-9_-]+){3}$' and char_length(chiave_cifrata) <= 4000),
  creata_il timestamptz not null default now(),
  tentativi integer not null default 0 check (tentativi >= 0),
  prossima_il timestamptz not null default now(),
  presa uuid,
  presa_il timestamptz,
  constraint revoca_apple_presa check ((presa is null) = (presa_il is null))
);

comment on table private.revoche_apple is
  'Accessi Apple da revocare dopo un''eliminazione, senza dati del cliente (T6-05). Nessun accesso dall''API.';

create index revoche_apple_da_fare_idx on private.revoche_apple (prossima_il, id);

alter table private.consegne_apple enable row level security;
alter table private.chiavi_apple enable row level security;
alter table private.revoche_apple enable row level security;
revoke all on private.consegne_apple, private.chiavi_apple, private.revoche_apple
  from public, anon, authenticated;

-- Con un trigger sulla cascata la revoca parte da ogni strada che elimina un account: l'app, la
-- pulizia degli inattivi (0029), Studio, l'API di amministrazione di Auth.
create function private.accoda_revoca_apple()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.revoche_apple (origine, chiave_cifrata) values (old.origine, old.chiave_cifrata);
  perform pg_notify('coda_notifiche', '');
  return null;
end;
$$;

revoke all on function private.accoda_revoca_apple() from public, anon, authenticated;

create trigger accoda_revoca_apple after delete on private.chiavi_apple
  for each row execute function private.accoda_revoca_apple();

-- ---------------------------------------------------------------------------------------------
-- L'app consegna

-- true se la consegna è stata presa in carico. false, senza errore, se l'account non entra con
-- Apple, se il valore non ha senso o se ne sono arrivate troppe: l'accesso è già riuscito e non
-- deve mai fallire per questo.
create function public.consegna_accesso_apple(origine text, valore text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  utente uuid := (select auth.uid());
  accettata boolean;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if consegna_accesso_apple.origine is null
     or consegna_accesso_apple.origine not in ('iphone', 'browser')
     -- I codici e le chiavi di Apple sono di soli caratteri visibili ASCII.
     or consegna_accesso_apple.valore is null
     or length(consegna_accesso_apple.valore) > 2000
     or consegna_accesso_apple.valore !~ '^[!-~]+$'
     or not exists (select 1 from auth.identities i
                    where i.user_id = utente and i.provider = 'apple') then
    return false;
  end if;

  insert into private.consegne_apple as c (utente_id, origine, valore)
  values (utente, consegna_accesso_apple.origine, consegna_accesso_apple.valore)
  on conflict (utente_id, origine) do update
  set valore = excluded.valore,
      consegnata_il = now(),
      prossima_il = now(),
      presa = null,
      presa_il = null,
      quante = case when c.conta_dal < now() - interval '10 minutes' then 1 else c.quante + 1 end,
      conta_dal = case when c.conta_dal < now() - interval '10 minutes' then now() else c.conta_dal end
  where c.conta_dal < now() - interval '10 minutes' or c.quante < 5
  returning true into accettata;

  if accettata then perform pg_notify('coda_notifiche', ''); end if;
  return coalesce(accettata, false);
end;
$$;

revoke all on function public.consegna_accesso_apple(text, text) from public, anon;
grant execute on function public.consegna_accesso_apple(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il postino scambia

-- Toglie i valori in chiaro scaduti e le righe che non servono più a contare. Lo chiamano il
-- postino a ogni giro e, per quando è fermo o Apple è spento, controlli.sh ogni cinque minuti:
-- un valore in chiaro resta quindi al massimo dieci minuti.
create function private.pulisci_consegne_apple()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolte integer;
begin
  delete from private.consegne_apple c
  using (
    select x.utente_id, x.origine from private.consegne_apple x
    where x.consegnata_il < now() - interval '10 minutes'
       or (x.valore is not null and x.consegnata_il < now() - interval '5 minutes')
    for update skip locked
  ) v
  where c.utente_id = v.utente_id and c.origine = v.origine;
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;

-- Prende le consegne fresche. `soggetti` sono i codici Apple delle identità di quel cliente: la
-- chiave vale solo se Apple risponde con uno di questi, così il codice di un altro non serve.
create function private.prendi_consegne_apple(quante integer)
returns table (utente_id uuid, origine text, presa uuid, valore text, soggetti text[])
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.pulisci_consegne_apple();
  return query
  with pronte as (
    select c.utente_id, c.origine from private.consegne_apple c
    where c.valore is not null and c.prossima_il <= now()
      -- Un postino caduto a metà: si riprova dopo un minuto.
      and (c.presa is null or c.presa_il < now() - interval '1 minute')
    order by c.prossima_il, c.utente_id, c.origine
    limit least(greatest(coalesce(prendi_consegne_apple.quante, 0), 0), 20)
    for update skip locked
  ),
  prese as (
    update private.consegne_apple c
    set presa = gen_random_uuid(), presa_il = now()
    from pronte p
    where c.utente_id = p.utente_id and c.origine = p.origine
    returning c.utente_id, c.origine, c.presa, c.valore
  )
  select p.utente_id, p.origine, p.presa, p.valore,
    array(select i.provider_id from auth.identities i
          where i.user_id = p.utente_id and i.provider = 'apple' order by i.provider_id)
  from prese p;
end;
$$;

-- Chiude una consegna. Con una chiave: la salva, oppure, se intanto l'account è stato eliminato,
-- la mette subito tra le revoche. Senza: la scarta, o la rimanda di venti secondi (Apple non
-- risponde; dopo cinque minuti dalla consegna la toglie la pulizia).
-- La chiave si salva anche se la presa non vale più: è già stata controllata per questo cliente, e
-- buttarla vorrebbe dire non poter più revocare.
create function private.chiudi_consegna_apple(
  utente uuid, da text, presa_mia uuid, chiave text, riprova boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if chiave is not null then
    -- Aspetta un'eliminazione in corso: dopo, l'account o c'è o non c'è più.
    perform 1 from auth.users u where u.id = utente for key share;
    if not found then
      insert into private.revoche_apple (origine, chiave_cifrata) values (da, chiave);
      return 'da_revocare';
    end if;
    insert into private.chiavi_apple as k (utente_id, origine, chiave_cifrata)
    values (utente, da, chiave)
    on conflict (utente_id, origine) do update
    set chiave_cifrata = excluded.chiave_cifrata, salvata_il = now();
  end if;

  update private.consegne_apple c
  set valore = case when chiave is null and riprova then c.valore end,
      prossima_il = now() + interval '20 seconds',
      presa = null, presa_il = null
  where c.utente_id = utente and c.origine = da and c.presa = presa_mia;
  if chiave is not null then return 'salvata'; end if;
  if not found then return null; end if;
  return case when riprova then 'rimandata' else 'scartata' end;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Il postino revoca

create function private.prendi_revoche_apple(quante integer)
returns table (id bigint, presa uuid, origine text, chiave_cifrata text, tentativi integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with pronte as (
    select r.id from private.revoche_apple r
    where r.prossima_il <= now()
      and (r.presa is null or r.presa_il < now() - interval '10 minutes')
    order by r.prossima_il, r.id
    limit least(greatest(coalesce(prendi_revoche_apple.quante, 0), 0), 20)
    for update skip locked
  )
  update private.revoche_apple r
  set presa = gen_random_uuid(), presa_il = now(), tentativi = r.tentativi + 1
  from pronte p
  where r.id = p.id
  returning r.id, r.presa, r.origine, r.chiave_cifrata, r.tentativi;
end;
$$;

-- Fatta, o rifiutata da Apple per quasi un giorno: la riga sparisce. Altrimenti si
-- riprova dopo 1, 2, 4… minuti, fino a una volta ogni sei ore.
create function private.segna_revoca_apple(revoca bigint, presa_mia uuid, chiusa boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if chiusa then
    delete from private.revoche_apple r where r.id = revoca and r.presa = presa_mia;
  else
    update private.revoche_apple r
    set presa = null, presa_il = null,
        prossima_il = now() + least(
          interval '1 minute' * power(2, least(r.tentativi - 1, 12)), interval '6 hours')
    where r.id = revoca and r.presa = presa_mia;
  end if;
  return found;
end;
$$;

-- Pulizia notturna: dopo trenta giorni di tentativi una revoca si abbandona (la chiave di un
-- account eliminato non si tiene per sempre). Restituisce quante, perché lo script lo dica.
create function private.pulisci_revoche_apple()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolte integer;
begin
  delete from private.revoche_apple where creata_il < now() - interval '30 days';
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;

-- Per controlli.sh, ogni cinque minuti: pulisce i valori in chiaro e dice se qualcosa è fermo. Conta
-- le righe e non gli errori del postino, così vale anche con Apple spento o configurato male.
-- revoche_ferme: account eliminati da più di un giorno e ancora collegati ad Apple.
-- senza_chiave: chi è entrato con Apple negli ultimi sette giorni e non potrà essere revocato.
create function private.stato_accesso_apple()
returns table (revoche_ferme integer, senza_chiave integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.pulisci_consegne_apple();
  return query select
    (select count(*)::integer from private.revoche_apple r where r.creata_il < now() - interval '1 day'),
    (select count(distinct i.user_id)::integer from auth.identities i
     where i.provider = 'apple'
       -- Dieci minuti: il tempo dello scambio.
       and i.last_sign_in_at between now() - interval '7 days' and now() - interval '10 minutes'
       and not exists (select 1 from private.chiavi_apple k where k.utente_id = i.user_id));
end;
$$;

revoke all on function private.pulisci_consegne_apple(),
  private.stato_accesso_apple(),
  private.prendi_consegne_apple(integer),
  private.chiudi_consegna_apple(uuid, text, uuid, text, boolean),
  private.prendi_revoche_apple(integer),
  private.segna_revoca_apple(bigint, uuid, boolean),
  private.pulisci_revoche_apple()
  from public, anon, authenticated;
grant execute on function private.prendi_consegne_apple(integer),
  private.chiudi_consegna_apple(uuid, text, uuid, text, boolean),
  private.prendi_revoche_apple(integer),
  private.segna_revoca_apple(bigint, uuid, boolean)
  to postino;

-- ---------------------------------------------------------------------------------------------
-- Eliminazione dell'account: ora dice se l'accesso Apple va tolto a mano

-- Sostituisce la versione della 0030, che non restituiva niente. 'eliminato', oppure
-- 'apple_a_mano' se l'account entrava con Apple ma non abbiamo la chiave per revocare: l'app spiega
-- come togliere il salone dalle impostazioni di Apple (TN3194).
drop function public.elimina_account();
create function public.elimina_account()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  a_mano boolean;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  if exists (select 1 from public.ruoli_utente where utente_id = utente and ruolo = 'proprietario')
     and not exists (select 1 from public.ruoli_utente
                     where ruolo = 'proprietario' and utente_id <> utente) then
    raise exception 'Sei l''unico proprietario: prima dai il ruolo a un''altra persona'
      using errcode = 'P0001', hint = 'ultimo_proprietario';
  end if;

  a_mano := exists (select 1 from auth.identities i
                    where i.user_id = utente and i.provider = 'apple')
        and not exists (select 1 from private.chiavi_apple k where k.utente_id = utente);
  perform private.cancella_account(utente);
  return case when a_mano then 'apple_a_mano' else 'eliminato' end;
end;
$$;

revoke all on function public.elimina_account() from public, anon;
grant execute on function public.elimina_account() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: si dice che la chiave c'è, mai quale (GDPR art. 15)

-- Sostituisce la versione della 0088: in più accesso_apple.
create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  dati jsonb := private.esporta_miei_dati_base();
  utente uuid := (select auth.uid());
begin
  return dati || jsonb_build_object(
    'avvisi_telegram', (
      select jsonb_build_object('chat', d.chat_id, 'collegato_il', d.collegato_il)
      from private.destinatari_avvisi d
      where d.utente_id = utente),
    'permessi_segnati', coalesce((
      select jsonb_agg(jsonb_build_object('file', l.file, 'il', l.consenso_il) order by l.consenso_il, l.id)
      from public.lavori l
      where l.consenso_da = utente), '[]'),
    'ultimi_auguri_il', (select g.il from private.auguri_compleanno g where g.cliente_id = utente),
    'avvisi_ricevuti', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tipo', coalesce(r.automatico, 'avviso'), 'titolo', r.titolo, 'testo', r.testo,
          'sconto_percento', r.sconto_percento, 'sconto_fino_al', r.sconto_fino_al,
          -- Per "non ti vediamo" è il giorno dell'ultima visita, quello su cui l'avviso si basa.
          'giorno', r.occorrenza, 'ricevuto_il', r.creato_il, 'letto_il', r.letto_il)
        order by r.creato_il, r.id)
      from public.avvisi_ricevuti r where r.cliente_id = utente), '[]'),
    'calendari_collegati', coalesce((
      select jsonb_agg(private.calendario_json(c) - 'id' order by c.creato_il, c.id)
      from private.calendari_collegati c where c.persona_id = utente), '[]'),
    'accesso_apple', coalesce((
      select jsonb_agg(jsonb_build_object('da', k.origine, 'chiave_per_revocare_dal', k.salvata_il)
        order by k.origine)
      from private.chiavi_apple k where k.utente_id = utente), '[]'));
end;
$$;
