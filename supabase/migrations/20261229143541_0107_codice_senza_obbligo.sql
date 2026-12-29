-- 0107 · Il codice di accesso conta anche dove non è obbligatorio (revisione della tappa 6, T6-12).
--
-- Con l'obbligo spento il codice lo chiedeva solo l'app: chi aveva la password di una persona che un
-- telefono lo aveva già collegato leggeva il gestionale interrogando il database. Adesso chi ha
-- collegato un telefono ha bisogno del codice ovunque; l'obbligo decide solo per chi non lo ha fatto.
-- In più, con l'obbligo spento, la sessione deve esistere ancora: prima, dopo un azzeramento o
-- un'uscita, il gettone già emesso apriva l'agenda fino alla sua scadenza (un'ora).

create or replace function private.sessione_piena()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    -- Il codice è stato scritto, e la sessione vera lo dice ancora (0103).
    when (select auth.jwt()) ->> 'aal' = 'aal2' and exists (
      select 1 from auth.sessions s
      where s.id = ((select auth.jwt()) ->> 'session_id')::uuid
        and s.user_id = (select auth.uid())
        and s.aal = 'aal2'
        and (s.not_after is null or s.not_after > now())) then true
    -- Senza codice basta la password solo se non è obbligatorio e la persona non ha telefoni
    -- collegati. Ogni gettone di Auth porta la sua sessione: senza è una chiamata dal server.
    when (select not s.obbligatorio from private.secondo_fattore s) then
      not exists (select 1 from auth.mfa_factors f
                  where f.user_id = (select auth.uid()) and f.status = 'verified')
      and ((select auth.jwt()) ->> 'session_id' is null or exists (
        select 1 from auth.sessions s
        where s.id = ((select auth.jwt()) ->> 'session_id')::uuid
          and s.user_id = (select auth.uid())
          and (s.not_after is null or s.not_after > now())))
    else false
  end;
$$;

-- Come nella 0103, con una riga in più: il fattore resta fermo mentre si registra il telefono, così
-- chi lo sta confermando aspetta e poi toglie anche questo (togli_telefoni_primo_codice).
create or replace function public.registra_dispositivo(token text, piattaforma public.piattaforma_dispositivo)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if token is null or piattaforma is null
     or token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$' then
    perform private.rifiuta('token_non_valido', 'Token del dispositivo non valido');
  end if;

  -- Ordine dei lock della 0021: prima il profilo, poi il lock del cliente (serializza le
  -- registrazioni dello stesso account, così il tetto di 10 regge anche in parallelo).
  perform 1 from public.profili where id = utente for key share;
  if not found then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(utente::text, 0));
  -- Chi lavora nel salone riceve sul telefono le prenotazioni dei clienti: serve l'accesso completo
  -- (0103). Il ruolo si legge dopo il lock, che prende anche chi lo assegna; l'interruttore resta
  -- fermo, così chi lo accende trova già scritto questo telefono e lo toglie.
  if private.account_staff(utente) then
    perform 1 from private.secondo_fattore for share;
    perform 1 from auth.mfa_factors f where f.user_id = utente order by f.id for share;
    perform private.richiedi_sessione_piena();
  end if;

  insert into public.dispositivi_notifiche as d (utente_id, token, piattaforma)
  values (utente, registra_dispositivo.token, registra_dispositivo.piattaforma)
  on conflict on constraint dispositivi_notifiche_token_key do update
  set utente_id = excluded.utente_id,
      piattaforma = excluded.piattaforma,
      ultimo_uso = now(),
      -- Passato a un altro account: per quell'account è un telefono nuovo.
      creato_il = case when d.utente_id = excluded.utente_id then d.creato_il else now() end;

  delete from public.dispositivi_notifiche
  where utente_id = utente
    and id not in (
      select x.id from public.dispositivi_notifiche x
      where x.utente_id = utente
      order by x.ultimo_uso desc, x.id
      limit 10
    );
end;
$$;

-- Al primo telefono dei codici confermato Auth chiude le altre sessioni, ma le notifiche di quei
-- dispositivi restavano: portano i nomi dei clienti a chi era entrato con la sola password. Si
-- tolgono tutte; l'app rimette subito quella del dispositivo da cui si è scritto il codice, le altre
-- tornano al prossimo accesso completo. Niente lock della persona: Auth tiene già la riga del
-- fattore, e chi registra un telefono li prende nell'ordine opposto.
create function private.togli_telefoni_primo_codice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from auth.mfa_factors f
                 where f.user_id = new.user_id and f.id <> new.id and f.status = 'verified') then
    -- Una riga occupata è già di chi la sta togliendo (azzeramento): aspettarla sarebbe uno stallo.
    delete from public.dispositivi_notifiche d where d.id in (
      select x.id from public.dispositivi_notifiche x
      where x.utente_id = new.user_id for update skip locked);
  end if;
  return null;
end;
$$;
revoke all on function private.togli_telefoni_primo_codice() from public, anon, authenticated, service_role;
create trigger togli_telefoni_primo_codice
after update of status on auth.mfa_factors
for each row when (new.status = 'verified' and old.status is distinct from new.status)
execute function private.togli_telefoni_primo_codice();

-- ---------------------------------------------------------------------------------------------
-- Registrazioni mai confermate: nome, telefono ed email di chi ha sbagliato a scrivere l'indirizzo,
-- o di qualcuno che non ha chiesto niente. Restavano 24 mesi come un account usato; dopo 30 giorni
-- non servono più a nessuno (GDPR art. 5.1.e). La lancia la pulizia notturna.
create function private.togli_account_mai_confermati()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  tolti integer := 0;
begin
  for r in
    select u.id from auth.users u
    where u.email_confirmed_at is null and u.phone_confirmed_at is null and u.last_sign_in_at is null
      and u.created_at < now() - interval '30 days'
      and coalesce(u.confirmation_sent_at, u.created_at) < now() - interval '30 days'
      and not private.account_staff(u.id)
    order by u.created_at, u.id
    limit 1000
  loop
    -- Ognuno per conto suo: un errore lo lascia alla notte dopo. Sotto i lock si ricontrolla, nello
    -- stesso ordine di elimina_account: potrebbe confermarlo proprio adesso.
    begin
      perform 1 from public.profili p where p.id = r.id for update;
      perform 1 from auth.users u
      where u.id = r.id and u.email_confirmed_at is null and u.last_sign_in_at is null
        and coalesce(u.confirmation_sent_at, u.created_at) < now() - interval '30 days'
      for update;
      if found then
        perform private.cancella_account(r.id);
        tolti := tolti + 1;
      end if;
    exception when others then
      raise warning 'account mai confermato non eliminato (%), si riprova la notte dopo', sqlstate;
    end;
  end loop;
  return tolti;
end;
$$;
revoke all on function private.togli_account_mai_confermati() from public, anon, authenticated, service_role;
