-- 0091 · La password scelta prima di confermare l'indirizzo non vale da sola (T5-13).
--
-- Chiunque può registrare l'indirizzo di un altro con una password sua. Quando poi il titolare si
-- registra davvero, Auth non aggiorna l'account ("we can't be sure of their claimed identity"): gli
-- rimanda solo il codice. Il titolare confermava, e nell'account restava la password dell'estraneo,
-- che poteva entrare. Con "Password dimenticata", Google e Apple Auth la toglie già da sé; con il
-- codice della registrazione no.
--
-- Qui la toglie il database, nella stessa transazione della conferma: non c'è un istante in cui
-- l'account è confermato e si apre con quella password. Per non costringere chi si è registrato
-- normalmente a sceglierla di nuovo, l'impronta (l'hash di Auth) si mette da parte, e torna al suo
-- posto solo se l'app presenta il segreto mandato con quella registrazione. Se non torna (rete
-- caduta, app chiusa, registrazione di un altro) l'account resta senza password: si entra con
-- "Password dimenticata", che manda il codice all'indirizzo confermato.

create table private.registrazioni_da_completare (
  utente_id uuid primary key references auth.users (id) on delete cascade,
  -- sha256 del segreto dell'app: 122 bit casuali, non serve un hash lento.
  prova text,
  -- L'hash di Auth tolto alla conferma. Vuoto finché l'indirizzo non è confermato.
  password_tolta text,
  confermata_il timestamptz,
  check ((password_tolta is null) = (confermata_il is null))
);

comment on table private.registrazioni_da_completare is
  'Registrazioni con email in attesa (0091, T5-13): la prova di chi l''ha fatta e, tra la conferma del codice e conferma_registrazione(), l''hash della password. Un''ora dopo la conferma non vale più: la toglie la conferma successiva di chiunque, o la pulizia della notte.';
create index registrazioni_da_completare_confermate_idx
  on private.registrazioni_da_completare (confermata_il) where confermata_il is not null;
alter table private.registrazioni_da_completare enable row level security;
revoke all on table private.registrazioni_da_completare from public, anon, authenticated, service_role;

create function private.togli_registrazioni_scadute()
returns integer
language sql
security definer
set search_path = ''
as $$
  -- Una riga che un altro sta usando la toglie lui.
  with tolte as (
    delete from private.registrazioni_da_completare
    where utente_id in (
      select r.utente_id from private.registrazioni_da_completare r
      where r.confermata_il < clock_timestamp() - interval '1 hour'
      for update skip locked)
    returning 1)
  select count(*)::integer from tolte
$$;
revoke all on function private.togli_registrazioni_scadute() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Alla registrazione: si ricorda la prova. Un valore malformato non ferma niente: resta senza
-- prova, e la password andrà scritta di nuovo dall'app.
create function private.ricorda_prova_registrazione()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  segreto text := lower(new.raw_user_meta_data ->> 'prova_registrazione');
begin
  if segreto ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    insert into private.registrazioni_da_completare (utente_id, prova)
    values (new.id, encode(sha256(convert_to(segreto, 'UTF8')), 'hex'));
  end if;
  return null;
end;
$$;
revoke all on function private.ricorda_prova_registrazione() from public, anon, authenticated;

create trigger ricorda_prova_registrazione
after insert on auth.users
for each row
when (new.email_confirmed_at is null and jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ? 'prova_registrazione')
execute function private.ricorda_prova_registrazione();

-- ---------------------------------------------------------------------------------------------
-- Alla conferma: via la password. `confirmation_sent_at` c'è solo se è partito il codice di una
-- registrazione: gli account creati dal server già confermati tengono la loro.
create function private.togli_password_mai_confermata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.togli_registrazioni_scadute();
  if coalesce(new.encrypted_password, '') = '' then
    -- L'ha già tolta Auth ("Password dimenticata", Google, Apple): niente da rimettere.
    delete from private.registrazioni_da_completare where utente_id = new.id;
    return new;
  end if;
  insert into private.registrazioni_da_completare (utente_id, password_tolta, confermata_il)
  values (new.id, new.encrypted_password, clock_timestamp())
  on conflict (utente_id) do update
    set password_tolta = excluded.password_tolta, confermata_il = excluded.confermata_il;
  new.encrypted_password := null;
  return new;
end;
$$;
revoke all on function private.togli_password_mai_confermata() from public, anon, authenticated;

create trigger togli_password_mai_confermata
before update of email_confirmed_at on auth.users
for each row
when (old.email_confirmed_at is null and new.email_confirmed_at is not null
      and old.confirmation_sent_at is not null)
execute function private.togli_password_mai_confermata();

-- ---------------------------------------------------------------------------------------------
-- La strada dell'app, subito dopo il codice. Un tentativo solo: giusto o sbagliato, la riga
-- sparisce. Risponde vero se la password scelta con quella prova è tornata al suo posto; falso se
-- l'app deve salvare quella che la persona ha appena scritto.
create function public.conferma_registrazione(prova uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  riga private.registrazioni_da_completare;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  -- Prima l'account e poi la riga, come la conferma di Auth ed elimina_account: al contrario due
  -- telefoni che completano ed eliminano insieme si bloccherebbero a vicenda.
  perform 1 from auth.users u where u.id = utente for no key update;
  delete from private.registrazioni_da_completare r
  where r.utente_id = utente and r.confermata_il is not null
  returning * into riga;
  perform private.togli_registrazioni_scadute();

  if riga.utente_id is null
     or conferma_registrazione.prova is null
     or riga.prova is distinct from encode(sha256(convert_to(conferma_registrazione.prova::text, 'UTF8')), 'hex')
     or riga.confermata_il < clock_timestamp() - interval '1 hour' then
    return false;
  end if;

  -- Solo se nel frattempo non ne è stata scelta un'altra.
  update auth.users u
  set encrypted_password = riga.password_tolta
  where u.id = utente and coalesce(u.encrypted_password, '') = '';
  return found;
end;
$$;

comment on function public.conferma_registrazione(uuid) is
  '0091: rimette la password scelta alla registrazione se chi ha confermato il codice è chi l''aveva fatta (segreto prova_registrazione). Falso: l''app salva la password appena scritta.';
revoke all on function public.conferma_registrazione(uuid) from public, anon, service_role;
grant execute on function public.conferma_registrazione(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- La prova non resta nei metadati dell'account, nei token né nell'identità: come la 0080, con la
-- chiave nuova. L'elenco sta negli stessi punti, funzioni e condizioni dei trigger.
create or replace function private.togli_metadati_registrazione()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data
    - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso', 'prova_registrazione'];
  return new;
end;
$$;

create or replace trigger togli_metadati_registrazione
before update of raw_user_meta_data on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso', 'prova_registrazione'])
execute function private.togli_metadati_registrazione();

create or replace function private.svuota_metadati_registrazione()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update auth.users
  set raw_user_meta_data = raw_user_meta_data
    - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso', 'prova_registrazione']
  where id = new.id;
  return null;
end;
$$;

create or replace trigger svuota_metadati_registrazione
after insert on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso', 'prova_registrazione'])
execute function private.svuota_metadati_registrazione();

create or replace function private.togli_dati_registrazione_identita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.identity_data := new.identity_data
    - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso', 'prova_registrazione'];
  return new;
end;
$$;

create or replace trigger togli_dati_registrazione_identita
before insert or update of identity_data on auth.identities
for each row
when (new.provider = 'email' and jsonb_typeof(new.identity_data) = 'object'
      and new.identity_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso', 'prova_registrazione'])
execute function private.togli_dati_registrazione_identita();
