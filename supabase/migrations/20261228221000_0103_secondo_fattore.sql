-- Il gestionale vuole il secondo fattore (tappa 6, T6-12).
--
-- Con l'obbligo acceso, un account dello staff che è entrato con la sola password vale quanto un
-- cliente: le funzioni di ruolo rispondono "nessun ruolo" e quindi policy, foto, tempo reale e
-- funzioni del gestionale rifiutano senza essere toccate. In più, con la sola password, l'account
-- non registra telefoni, non scarica i dati e non si elimina.
-- L'interruttore è per server (private.secondo_fattore): nasce spento, in produzione si accende
-- con infra/scripts/secondo-fattore.sh prima di aprire.

-- ---------------------------------------------------------------------------------------------
-- L'interruttore: una riga sola. Se la riga manca vale "obbligatorio" (private.sessione_piena).
create table private.secondo_fattore (
  unica boolean primary key default true check (unica),
  obbligatorio boolean not null default false,
  cambiato_il timestamptz not null default now()
);
comment on table private.secondo_fattore is
  'Se lo staff deve entrare con il secondo fattore. Diverso per ogni server, si cambia solo da lì.';
insert into private.secondo_fattore default values;
alter table private.secondo_fattore enable row level security;
revoke all on table private.secondo_fattore from public, anon, authenticated, service_role;

-- La sessione di chi chiama ha superato il secondo fattore. Il gettone da solo non basta: vale
-- un'ora anche dopo che la sessione è stata chiusa o il fattore tolto (Auth la riporta ad aal1), e
-- quindi si guarda la sessione vera.
create function private.sessione_piena()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select not s.obbligatorio from private.secondo_fattore s) then true
    when (select auth.jwt()) ->> 'aal' is distinct from 'aal2' then false
    else exists (
      select 1 from auth.sessions s
      where s.id = ((select auth.jwt()) ->> 'session_id')::uuid
        and s.user_id = (select auth.uid())
        and s.aal = 'aal2'
        and (s.not_after is null or s.not_after > now()))
  end;
$$;
revoke all on function private.sessione_piena() from public, anon, authenticated, service_role;

-- Per l'app: questo account lavora nel salone ma la sua sessione non basta.
create function private.manca_secondo_fattore()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.account_staff((select auth.uid())) then not private.sessione_piena() else false end;
$$;
revoke all on function private.manca_secondo_fattore() from public, anon;
grant execute on function private.manca_secondo_fattore() to authenticated;

-- Per le strade di ogni account che per lo staff valgono di più: telefono, scarico, eliminazione.
create function private.richiedi_sessione_piena()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if private.manca_secondo_fattore() then
    raise exception 'Serve il secondo fattore' using errcode = '42501', hint = 'secondo_fattore';
  end if;
end;
$$;
revoke all on function private.richiedi_sessione_piena() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Le funzioni di ruolo. Prima il ruolo, poi la sessione: per i clienti nessuna lettura in più.
create or replace function private.ha_ruolo(ruolo_richiesto public.ruolo_staff)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (
    select 1
    from public.ruoli_utente r
    where r.utente_id = (select auth.uid())
      and r.ruolo = ruolo_richiesto
  ) then private.sessione_piena() else false end;
$$;

create or replace function private.barbiere_corrente()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.sessione_piena() then b.id end
  from private.account_barbieri ab
  join public.barbieri b on b.id = ab.barbiere_id
  where ab.utente_id = (select auth.uid())
    and b.attivo
    and exists (select 1 from public.ruoli_utente r where r.utente_id = ab.utente_id);
$$;

create or replace function private.solo_con_ruolo()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  io uuid := (select auth.uid());
begin
  if not exists (select 1 from public.ruoli_utente r where r.utente_id = io) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  perform private.richiedi_sessione_piena();
  return io;
end;
$$;

-- Una colonna in più: vero se il ruolo c'è ma serve il secondo fattore. Le altre due dicono cosa si
-- può fare adesso, quindi in quel caso sono "no" e vuota.
drop function public.mio_ruolo();
create function public.mio_ruolo()
returns table(proprietario boolean, barbiere_id uuid, manca_secondo_fattore boolean)
language sql
stable
set search_path = ''
as $$
  select coalesce(private.e_proprietario(), false), private.barbiere_corrente(),
         private.manca_secondo_fattore();
$$;
revoke all on function public.mio_ruolo() from public, anon;
grant execute on function public.mio_ruolo() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Telefono, scarico dei dati, eliminazione: come prima per i clienti.
create or replace function public.registra_dispositivo(token text, piattaforma piattaforma_dispositivo)
returns void
language plpgsql
security definer
set search_path = ''
AS $$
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

create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
security definer
set search_path = ''
AS $$
declare
  dati jsonb;
  utente uuid := (select auth.uid());
begin
  -- Per lo staff il file contiene anche il lavoro nel salone (0103).
  perform private.richiedi_sessione_piena();
  dati := private.esporta_miei_dati_base();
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
      from private.chiavi_apple k where k.utente_id = utente), '[]'),
    -- Mai il segreto: è una credenziale.
    'secondo_fattore', coalesce((
      select jsonb_agg(jsonb_build_object('nome', f.friendly_name, 'tipo', f.factor_type,
          'attivo', f.status = 'verified', 'creato_il', f.created_at) order by f.created_at, f.id)
      from auth.mfa_factors f where f.user_id = utente), '[]'));
end;
$$;

create or replace function public.elimina_account()
returns text
language plpgsql
security definer
set search_path = ''
AS $$
declare
  utente uuid := (select auth.uid());
  a_mano boolean;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  perform private.richiedi_sessione_piena();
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

-- Chi diventa staff può aver registrato il telefono da cliente, con la sola password: si toglie e
-- torna al primo accesso completo (l'app lo registra a ogni apertura). Vale anche per un cambio di
-- ruolo, che riscrive la riga. Il lock è quello di registra_dispositivo.
create function private.togli_telefoni_nuovo_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.utente_id::text, 0));
  perform 1 from private.secondo_fattore for share;
  if coalesce((select s.obbligatorio from private.secondo_fattore s), true) then
    delete from public.dispositivi_notifiche d where d.utente_id = new.utente_id;
  end if;
  return null;
end;
$$;
revoke all on function private.togli_telefoni_nuovo_staff() from public, anon, authenticated, service_role;
create trigger togli_telefoni_nuovo_staff
after insert on public.ruoli_utente
for each row execute function private.togli_telefoni_nuovo_staff();

-- ---------------------------------------------------------------------------------------------
-- Il fattore lo attiva solo chi lavora nel salone. A un cliente farebbe solo danni: chi conosce la sua
-- password ne attiverebbe uno proprio, e da quel momento Auth rifiuta anche "Password dimenticata".
-- Il lock è quello di chi dà e toglie gli accessi: un'attivazione in corso non resta a chi esce.
create function private.fattore_solo_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('staff', 0));
  if not private.account_staff(new.user_id) then
    raise exception 'Il secondo fattore è solo per chi lavora nel salone' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.fattore_solo_staff() from public, anon, authenticated, service_role;
create trigger fattore_solo_staff
before insert on auth.mfa_factors
for each row execute function private.fattore_solo_staff();

-- Come nella 0037, e via anche i fattori: da cliente nessuno potrebbe più azzerarli, e un telefono
-- cambiato lo lascerebbe fuori dal suo account.
create or replace function public.togli_staff(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  prima jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  perform private.solo_proprietario();

  prima := private.accesso_staff(utente);
  if prima is null then
    perform private.rifiuta('non_trovato', 'Questo account non ha un accesso da togliere');
  end if;
  perform private.resta_un_proprietario(utente);

  delete from public.ruoli_utente r where r.utente_id = togli_staff.utente;
  delete from private.account_barbieri ab where ab.utente_id = togli_staff.utente;
  delete from auth.mfa_factors f where f.user_id = togli_staff.utente;
  insert into private.storico_staff (fatto_da, utente_id, azione, prima, dopo)
  values ((select auth.uid()), utente, 'tolto', prima, null);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Codici sbagliati. Auth limita solo per indirizzo: chi ha la password e tanti indirizzi potrebbe
-- provarli tutti. Auth chiama questa funzione a ogni codice (GOTRUE_HOOK_MFA_VERIFICATION_ATTEMPT):
-- dopo 10 sbagliati in un quarto d'ora, o 30 in un giorno, rifiuta anche quello giusto. A ogni
-- rifiuto Auth chiude tutte le sessioni della persona, quindi la soglia sta ben sopra gli errori di
-- chi si confonde. Se la funzione non risponde Auth rifiuta il codice.
create table private.codici_sbagliati (
  id bigint generated always as identity primary key,
  utente_id uuid not null references auth.users (id) on delete cascade,
  il timestamptz not null default clock_timestamp()
);
comment on table private.codici_sbagliati is
  'Codici del secondo fattore sbagliati nelle ultime 24 ore: solo chi e quando, mai il codice.';
create index codici_sbagliati_utente_idx on private.codici_sbagliati (utente_id, il);
alter table private.codici_sbagliati enable row level security;
revoke all on table private.codici_sbagliati from public, anon, authenticated, service_role;

create function private.tentativo_secondo_fattore(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (event ->> 'user_id')::uuid;
  recenti integer;
  del_giorno integer;
begin
  -- Uno alla volta per persona: cento codici insieme contano cento.
  perform pg_advisory_xact_lock(hashtextextended('codici ' || utente::text, 0));
  select count(*) filter (where c.il > clock_timestamp() - interval '15 minutes'), count(*)
  into recenti, del_giorno
  from private.codici_sbagliati c
  where c.utente_id = utente and c.il > clock_timestamp() - interval '24 hours';
  if recenti >= 10 or del_giorno >= 30 then
    return jsonb_build_object('decision', 'reject', 'message', 'Troppi codici sbagliati: riprova più tardi');
  end if;
  if (event ->> 'valid')::boolean is not true then
    insert into private.codici_sbagliati (utente_id) values (utente);
  end if;
  return jsonb_build_object('decision', 'continue');
end;
$$;
revoke all on function private.tentativo_secondo_fattore(jsonb) from public, anon, authenticated, service_role;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.tentativo_secondo_fattore(jsonb) to supabase_auth_admin;

-- La chiama infra/scripts/controlli.sh ogni 5 minuti: quante persone sono arrivate alla soglia nelle
-- ultime 24 ore, cioè quante password dello staff probabilmente sono in mano a qualcun altro.
create function private.stato_codici_sbagliati()
returns integer
language plpgsql
set search_path = ''
as $$
begin
  delete from private.codici_sbagliati c where c.il <= clock_timestamp() - interval '24 hours';
  return (select count(*)::integer from (
    select 1 from private.codici_sbagliati c group by c.utente_id having count(*) >= 10) x);
end;
$$;
revoke all on function private.stato_codici_sbagliati() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Accendere e spegnere, solo dal server. Accendendo si toglie ciò che lo staff può aver collegato
-- con la sola password e che continuerebbe a portare fuori l'agenda: telefoni e calendari. Senza un
-- proprietario già pronto non si accende: resterebbe da sbloccare tutto a mano. Se manca a qualcuno si
-- accende solo dicendolo: al suo posto potrebbe attivarlo chi conosce la sua password.
-- Le chat di Telegram restano: portano solo avvisi sul servizio, mai dati dei clienti, e toglierle
-- spegnerebbe gli allarmi senza che nessuno se ne accorga.
create function private.imposta_secondo_fattore(p_obbligatorio boolean, p_anche_se_manca boolean default false)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  telefoni integer := 0;
  calendari integer := 0;
begin
  if p_obbligatorio is null then
    perform private.rifiuta('parametri_non_validi', 'Acceso o spento');
  end if;
  if p_obbligatorio and not exists (
    select 1 from public.ruoli_utente r
    join auth.mfa_factors f on f.user_id = r.utente_id and f.status = 'verified'
    where r.ruolo = 'proprietario') then
    perform private.rifiuta('nessun_proprietario_pronto',
      'Nessun proprietario ha attivato il secondo fattore: prima va attivato');
  end if;
  if p_obbligatorio and p_anche_se_manca is not true
     and (private.stato_secondo_fattore() ->> 'senza_secondo_fattore')::integer > 0 then
    perform private.rifiuta('manca_a_qualcuno',
      'Manca ancora a qualcuno dello staff: prima lo attivano tutti, oppure si accende con anche-se-manca');
  end if;
  -- Aspetta le registrazioni di telefoni in corso, che tengono ferma questa riga.
  insert into private.secondo_fattore as s (obbligatorio) values (p_obbligatorio)
  on conflict (unica) do update set obbligatorio = excluded.obbligatorio, cambiato_il = now();
  if p_obbligatorio then
    delete from public.dispositivi_notifiche d where private.account_staff(d.utente_id);
    get diagnostics telefoni = row_count;
    delete from private.calendari_collegati;
    get diagnostics calendari = row_count;
  end if;
  return private.stato_secondo_fattore()
    || jsonb_build_object('telefoni_tolti', telefoni, 'calendari_tolti', calendari);
end;
$$;

create function private.stato_secondo_fattore()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'obbligatorio', coalesce((select s.obbligatorio from private.secondo_fattore s), true),
    'staff', count(*),
    'senza_secondo_fattore', count(*) filter (where not exists (
      select 1 from auth.mfa_factors f where f.user_id = x.utente_id and f.status = 'verified')))
  from (select distinct r.utente_id from public.ruoli_utente r) x;
$$;
revoke all on function private.imposta_secondo_fattore(boolean, boolean) from public, anon, authenticated, service_role;
revoke all on function private.stato_secondo_fattore() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Telefono perso o rubato: si azzera tutto ciò che tiene dentro chi lo ha in mano. Fattori,
-- sessioni, telefoni, calendari, chat degli avvisi, codici in viaggio e password, insieme.
alter table private.storico_staff drop constraint storico_staff_azione_check;
alter table private.storico_staff add constraint storico_staff_azione_check
  check (azione in ('aggiunto', 'cambiato', 'tolto', 'secondo_fattore_azzerato',
    'bloccato', 'sbloccato'));

-- Da chiamare sotto il lock "staff". I lock sono nell'ordine di cancella_account.
create function private.azzera_accesso(p_utente uuid, p_fatto_da uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  accesso jsonb := private.accesso_staff(p_utente);
begin
  perform private.blocca_avvisi(p_utente);
  perform 1 from public.profili p where p.id = p_utente for update;
  perform 1 from auth.users u where u.id = p_utente for update;
  perform 1 from public.dispositivi_notifiche d where d.utente_id = p_utente order by d.id for update;

  delete from public.dispositivi_notifiche d where d.utente_id = p_utente;
  delete from private.calendari_collegati c where c.persona_id = p_utente;
  delete from private.destinatari_avvisi d where d.utente_id = p_utente;
  delete from private.codici_avvisi c where c.utente_id = p_utente;
  -- Con le sessioni spariscono a cascata i rinnovi.
  delete from auth.sessions s where s.user_id = p_utente;
  delete from auth.mfa_factors f where f.user_id = p_utente;
  delete from auth.webauthn_credentials w where w.user_id = p_utente;
  delete from auth.one_time_tokens t where t.user_id = p_utente;
  delete from auth.flow_state f where f.user_id = p_utente;
  delete from private.codici_sbagliati c where c.utente_id = p_utente;
  -- La password messa da parte alla registrazione (0091) riporterebbe quella vecchia.
  delete from private.registrazioni_da_completare r where r.utente_id = p_utente;
  update auth.users u
  set encrypted_password = null, recovery_token = '', confirmation_token = '',
      reauthentication_token = '', email_change = '', email_change_token_new = '',
      email_change_token_current = '', email_change_confirm_status = 0
  where u.id = p_utente;

  -- Il registro è dello staff: un cliente azzerato dal server non ci finisce.
  if accesso is not null then
    insert into private.storico_staff (fatto_da, utente_id, azione, prima, dopo)
    values (p_fatto_da, p_utente, 'secondo_fattore_azzerato', accesso, accesso);
  end if;
end;
$$;
revoke all on function private.azzera_accesso(uuid, uuid) from public, anon, authenticated, service_role;

create function public.azzera_secondo_fattore(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Prima il lock, poi il ruolo, come aggiungi_staff.
  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  perform private.solo_proprietario();
  if utente = (select auth.uid()) or exists (
    select 1 from public.ruoli_utente r
    where r.utente_id = azzera_secondo_fattore.utente and r.ruolo = 'proprietario') then
    perform private.rifiuta('proprietario_dal_server',
      'Il secondo fattore di un proprietario lo azzera chi gestisce il server');
  end if;
  if private.accesso_staff(utente) is null then
    perform private.rifiuta('non_trovato', 'Questo account non lavora nel salone');
  end if;
  perform private.azzera_accesso(utente, (select auth.uid()));
end;
$$;
revoke all on function public.azzera_secondo_fattore(uuid) from public, anon;
grant execute on function public.azzera_secondo_fattore(uuid) to authenticated;

-- Dal server (infra/scripts/secondo-fattore.sh), per qualsiasi account, anche un proprietario.
-- Da chiamare sotto il lock "staff".
create function private.account_da_email(p_email text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  trovato uuid;
begin
  select u.id into trovato from auth.users u
  where lower(u.email) = lower(btrim(p_email)) and not coalesce(u.is_anonymous, false)
  order by u.created_at limit 1;
  if trovato is null then
    perform private.rifiuta('non_trovato', 'Nessun account con questa email');
  end if;
  return trovato;
end;
$$;
revoke all on function private.account_da_email(text) from public, anon, authenticated, service_role;

create function private.azzera_secondo_fattore_dal_server(p_email text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  perform private.azzera_accesso(private.account_da_email(p_email), null);
end;
$$;
revoke all on function private.azzera_secondo_fattore_dal_server(text) from public, anon, authenticated, service_role;

-- Telefono rubato con l'email aperta: dopo l'azzeramento chi lo ha rifarebbe la password. Bloccato,
-- l'account non entra in nessun modo, nemmeno con Google o Apple, finché la persona non ha messo al
-- sicuro la sua email. Vale anche per l'unico proprietario, a cui l'accesso non si può togliere.
create function private.blocca_accesso_dal_server(p_email text, p_blocca boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  trovato uuid;
  accesso jsonb;
begin
  if p_blocca is null then
    perform private.rifiuta('parametri_non_validi', 'Bloccare o sbloccare');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  trovato := private.account_da_email(p_email);
  if p_blocca then
    perform private.azzera_accesso(trovato, null);
  end if;
  -- Una data lontana: Auth non sa leggere "infinity".
  update auth.users u set banned_until = case when p_blocca then now() + interval '100 years' end
  where u.id = trovato;
  accesso := private.accesso_staff(trovato);
  if accesso is not null then
    insert into private.storico_staff (utente_id, azione, prima, dopo)
    values (trovato, case when p_blocca then 'bloccato' else 'sbloccato' end, accesso, accesso);
  end if;
end;
$$;
revoke all on function private.blocca_accesso_dal_server(text, boolean) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- "Chi può entrare": da quando ognuno ha il secondo fattore, vuoto se non lo ha.
drop function public.staff();
create function public.staff()
returns TABLE(utente_id uuid, nome text, cognome text, email text, proprietario boolean, barbiere_id uuid, barbiere text, secondo_fattore_dal timestamp with time zone)
language plpgsql
stable security definer
set search_path = ''
AS $$
begin
  perform private.solo_proprietario();
  return query
    select u.id, p.nome, p.cognome, u.email::text,
           bool_or(r.ruolo = 'proprietario'), ab.barbiere_id, b.nome,
           (select min(f.created_at) from auth.mfa_factors f
            where f.user_id = u.id and f.status = 'verified')
    from public.ruoli_utente r
    join auth.users u on u.id = r.utente_id
    left join public.profili p on p.id = u.id
    left join private.account_barbieri ab on ab.utente_id = u.id
    left join public.barbieri b on b.id = ab.barbiere_id
    group by u.id, p.nome, p.cognome, u.email, ab.barbiere_id, b.nome
    order by bool_or(r.ruolo = 'proprietario') desc, lower(coalesce(p.nome, '')),
             lower(coalesce(p.cognome, '')), u.id;
end;
$$;

revoke all on function public.staff() from public, anon;
grant execute on function public.staff() to authenticated, service_role;
