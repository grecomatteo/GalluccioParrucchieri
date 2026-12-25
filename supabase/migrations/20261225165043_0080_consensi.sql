-- 0080 · Storia dei consensi, secondo consenso, disiscrizione dalle email (T5-01, T5-02, T5-05).
--
-- Fin qui il profilo teneva solo la data dell'ultimo cambio. Il GDPR (art. 7.1) chiede di poter
-- dimostrare che il consenso c'era il giorno di un invio: serve la storia, con il testo che la
-- persona aveva davanti.
--
-- - private.registro_consensi: una riga alla nascita del profilo e una per ogni cambio, scritte da
--   un trigger, da qualunque strada arrivi il cambio. Si aggiunge soltanto.
-- - profili.consenso_abitudini: avvisi scelti in base agli appuntamenti. È profilazione e vuole un
--   consenso suo; dipende dal primo.
-- - cambia_consenso(): la strada dell'app, che porta la versione del testo mostrato.
-- - disiscrivi(): smettere dal collegamento di un'email, senza password.

-- ---------------------------------------------------------------------------------------------
-- Il secondo consenso

alter table public.profili
  add column consenso_abitudini boolean not null default false,
  add column consenso_abitudini_il timestamptz,
  -- La regola la applica il trigger qui sotto; il vincolo la tiene ferma se il trigger cambia.
  add constraint abitudini_solo_con_promozioni check (consenso_promozioni or not consenso_abitudini);

comment on column public.profili.consenso_abitudini is
  'Consenso agli avvisi scelti in base agli appuntamenti (0080, T5-01): facoltativo, solo con consenso_promozioni acceso. Si cambia con cambia_consenso.';
comment on column public.profili.consenso_abitudini_il is
  'Quando è cambiato l''ultima volta. La storia è in private.registro_consensi.';

-- ---------------------------------------------------------------------------------------------
-- La storia

create table private.registro_consensi (
  -- L'ordine vero dei cambi: l'id nasce mentre la riga del profilo è bloccata.
  id bigint generated always as identity primary key,
  profilo_id uuid not null references public.profili (id) on delete cascade,
  consenso text not null check (consenso in ('promozioni', 'abitudini')),
  valore boolean not null,
  quando timestamptz not null,
  origine text not null
    check (origine in ('registrazione', 'app', 'link_email', 'salone', 'prima_del_registro')),
  testo smallint check (testo > 0)
);

comment on table private.registro_consensi is
  'Storia dei consensi (0080, GDPR art. 7.1): la scrive solo il trigger su profili, si aggiunge soltanto e sparisce con l''account.';
comment on column private.registro_consensi.testo is
  'Versione del testo mostrato, dichiarata dall''app; vuota = non dichiarata.';

create index registro_consensi_profilo_idx on private.registro_consensi (profilo_id, id);
alter table private.registro_consensi enable row level security;
revoke all on table private.registro_consensi from public, anon, authenticated, service_role;

-- Chi c'è già parte dal valore di oggi, con la data che abbiamo: quella dell'ultimo cambio o, se
-- non ha mai scelto, quella della registrazione.
insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine)
select p.id, 'promozioni', p.consenso_promozioni, coalesce(p.consenso_promozioni_il, p.creato_il),
       'prima_del_registro'
from public.profili p
order by p.creato_il, p.id;

-- Origine e versione le dichiara la funzione che scrive, con due variabili valide solo in quella
-- transazione (l'API non espone set_config). Senza, si ricavano da chi sta scrivendo.
create function private.annota_consensi()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  da text := nullif(current_setting('galluccio.origine_consenso', true), '');
  versione smallint := nullif(current_setting('galluccio.testo_consenso', true), '')::smallint;
begin
  if tg_op = 'INSERT' then
    insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
    values (new.id, 'promozioni', new.consenso_promozioni,
            coalesce(new.consenso_promozioni_il, clock_timestamp()), 'registrazione', versione);
    -- La registrazione non lo accende mai; se lo facesse il server, non resterebbe senza traccia.
    if new.consenso_abitudini then
      insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
      values (new.id, 'abitudini', true, coalesce(new.consenso_abitudini_il, clock_timestamp()), 'registrazione', versione);
    end if;
    return null;
  end if;

  da := coalesce(da, case when new.id = (select auth.uid()) then 'app' else 'salone' end);
  if new.consenso_promozioni is distinct from old.consenso_promozioni then
    insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
    values (new.id, 'promozioni', new.consenso_promozioni, new.consenso_promozioni_il, da, versione);
  end if;
  if new.consenso_abitudini is distinct from old.consenso_abitudini then
    insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
    values (new.id, 'abitudini', new.consenso_abitudini, new.consenso_abitudini_il, da, versione);
  end if;
  return null;
end;
$$;

revoke all on function private.annota_consensi() from public, anon, authenticated;

create trigger annota_consensi_alla_nascita
after insert on public.profili
for each row execute function private.annota_consensi();

create trigger annota_consensi
after update on public.profili
for each row
when (new.consenso_promozioni is distinct from old.consenso_promozioni
      or new.consenso_abitudini is distinct from old.consenso_abitudini)
execute function private.annota_consensi();

-- Come la 0010, con il secondo consenso. Le date sono clock_timestamp() e non now(): chi aspetta
-- la riga del profilo ha un now() più vecchio di chi l'ha appena cambiata, e la storia tornerebbe
-- indietro.
create or replace function private.profilo_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.aggiornato_il := now();
  if new.consenso_promozioni is distinct from old.consenso_promozioni then
    if new.consenso_promozioni and old.id is distinct from (select auth.uid()) then
      raise exception 'Il consenso alle promozioni lo dà solo il cliente'
        using errcode = 'insufficient_privilege';
    end if;
    new.consenso_promozioni_il := clock_timestamp();
    -- Il secondo vive dentro il primo: spento uno, spento l'altro.
    if not new.consenso_promozioni then
      new.consenso_abitudini := false;
    end if;
  else
    -- La data cambia solo con il valore, anche per chi scrive dal server: è una prova.
    new.consenso_promozioni_il := old.consenso_promozioni_il;
  end if;
  if new.consenso_abitudini is distinct from old.consenso_abitudini then
    if new.consenso_abitudini then
      if old.id is distinct from (select auth.uid()) then
        raise exception 'Il consenso agli avvisi sugli appuntamenti lo dà solo il cliente'
          using errcode = 'insufficient_privilege';
      end if;
      if not new.consenso_promozioni then
        perform private.rifiuta('serve_il_primo_consenso', 'Prima serve il consenso a offerte e sorprese');
      end if;
    end if;
    new.consenso_abitudini_il := clock_timestamp();
  else
    new.consenso_abitudini_il := old.consenso_abitudini_il;
  end if;
  if new.data_nascita is not null and new.data_nascita > current_date then
    raise exception 'La data di nascita non può essere nel futuro'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- La registrazione porta la versione del testo

-- Come la 0002, con testo_consenso nei metadati. Un valore malformato non ferma la registrazione:
-- resta "non dichiarata".
create or replace function private.crea_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nascita date := private.data_o_null(meta ->> 'data_nascita');
  consenso boolean := coalesce(meta ->> 'consenso_promozioni', '') = 'true';
  versione text := case when meta ->> 'testo_consenso' ~ '^[1-9][0-9]{0,3}$' then meta ->> 'testo_consenso' end;
begin
  if nascita is not null and (nascita < date '1900-01-01' or nascita > current_date) then
    nascita := null;
  end if;

  perform set_config('galluccio.testo_consenso', coalesce(versione, ''), true);
  insert into public.profili (id, nome, cognome, data_nascita, consenso_promozioni, consenso_promozioni_il)
  values (
    new.id,
    left(trim(coalesce(meta ->> 'nome', meta ->> 'given_name', split_part(meta ->> 'full_name', ' ', 1), '')), 80),
    left(trim(coalesce(meta ->> 'cognome', meta ->> 'family_name', '')), 80),
    nascita,
    consenso,
    case when consenso then now() end
  );
  perform set_config('galluccio.testo_consenso', '', true);
  return new;
end;
$$;

-- Come la 0024, con la chiave nuova. L'elenco è negli stessi punti (funzioni e condizioni dei
-- trigger): una chiave dimenticata resterebbe nei token di accesso.
create or replace function private.togli_metadati_registrazione()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data
    - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso'];
  return new;
end;
$$;

create or replace trigger togli_metadati_registrazione
before update of raw_user_meta_data on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso'])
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
    - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso']
  where id = new.id;
  return null;
end;
$$;

create or replace trigger svuota_metadati_registrazione
after insert on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso'])
execute function private.svuota_metadati_registrazione();

-- Auth copia i metadati della registrazione anche nell'identità "email" (auth.identities), dalla
-- richiesta e non da auth.users: la 0024 non li toglieva da lì, e una data di nascita corretta o un
-- consenso tolto restavano nella copia (T1-18) e nello scarico dei dati. Le identità di Google e
-- Apple non si toccano: quelle chiavi non sono le loro.
create function private.togli_dati_registrazione_identita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.identity_data := new.identity_data
    - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso'];
  return new;
end;
$$;

revoke all on function private.togli_dati_registrazione_identita() from public, anon, authenticated;

create trigger togli_dati_registrazione_identita
before insert or update of identity_data on auth.identities
for each row
when (new.provider = 'email' and jsonb_typeof(new.identity_data) = 'object'
      and new.identity_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso'])
execute function private.togli_dati_registrazione_identita();

update auth.identities
set identity_data = identity_data - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso']
where provider = 'email'
  and jsonb_typeof(identity_data) = 'object'
  and identity_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso'];

-- Chiunque può registrare l'indirizzo di un altro, spunta compresa, senza mai confermarlo. Se poi il
-- titolare entra con Google o Apple, Auth aggancia il fornitore a quell'account e lo conferma: il
-- consenso scelto da uno sconosciuto diventerebbe suo. Si spegne, e lui sceglie dal profilo. Un
-- account nuovo di Google passa di qui con il consenso già spento: niente da scrivere.
create function private.togli_consenso_mai_confermato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('galluccio.origine_consenso', 'registrazione', true);
  update public.profili p
  set consenso_promozioni = false
  where p.id = new.user_id
    and p.consenso_promozioni
    and exists (select 1 from auth.users u where u.id = p.id and u.email_confirmed_at is null);
  perform set_config('galluccio.origine_consenso', '', true);
  return null;
end;
$$;

revoke all on function private.togli_consenso_mai_confermato() from public, anon, authenticated;

create trigger togli_consenso_mai_confermato
after insert on auth.identities
for each row
when (new.provider <> 'email')
execute function private.togli_consenso_mai_confermato();

-- ---------------------------------------------------------------------------------------------
-- La strada dell'app

create function public.cambia_consenso(quale text, valore boolean, testo smallint default null)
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
  if quale is null or quale not in ('promozioni', 'abitudini') or valore is null or testo < 1 then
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
  '0080: accende o spegne un proprio consenso (promozioni, abitudini) con la versione del testo mostrato. Errori: parametri_non_validi, serve_il_primo_consenso.';
revoke all on function public.cambia_consenso(text, boolean, smallint) from public, anon, service_role;
grant execute on function public.cambia_consenso(text, boolean, smallint) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Smettere dal collegamento di un'email

-- Il gettone è in chiaro perché serve al postino a ogni email; permette solo di smettere. La riga
-- nasce con la prima email promozionale (0083): chi non ne riceve non ne ha bisogno.
create table private.disiscrizioni (
  cliente_id uuid primary key references public.profili (id) on delete cascade,
  gettone uuid not null unique default gen_random_uuid()
);

comment on table private.disiscrizioni is
  'Gettone del collegamento "Non riceverne più" di ogni cliente a cui è partita un''email promozionale (0080, T5-05).';
alter table private.disiscrizioni enable row level security;
revoke all on table private.disiscrizioni from public, anon, authenticated, service_role;

-- Anche per chi ha l'accesso aperto sul sito (T5-05): conta l'account del gettone, chiunque sia
-- collegato. La risposta è sempre la stessa, così non dice se un account esiste.
create function public.disiscrivi(gettone uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('galluccio.origine_consenso', 'link_email', true);
  -- Spento il primo consenso, il trigger spegne anche il secondo.
  update public.profili p
  set consenso_promozioni = false
  from private.disiscrizioni d
  where d.gettone = disiscrivi.gettone
    and p.id = d.cliente_id
    and p.consenso_promozioni;
  perform set_config('galluccio.origine_consenso', '', true);
  return '{"fatto": true}'::jsonb;
end;
$$;

comment on function public.disiscrivi(uuid) is
  '0080: spegne i consensi dell''account a cui era indirizzata l''email. Risponde sempre {"fatto": true}.';
revoke all on function public.disiscrivi(uuid) from public, service_role;
grant execute on function public.disiscrivi(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: come la 0067, con il consenso nuovo e la storia.
create or replace function private.esporta_miei_dati_base()
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  utente uuid := (select auth.uid());
  fuso text;
  risultato jsonb;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  select fuso_orario into fuso from public.impostazioni_salone;
  perform pg_catalog.set_config('TimeZone', coalesce(fuso, 'UTC'), true);

  -- Una sola istruzione: tutte le parti vedono lo stesso istante del database, anche se in
  -- parallelo l'account si sta eliminando.
  select jsonb_build_object(
    'versione', 3,
    'generato_il', now(),
    'fuso_orario', coalesce(fuso, 'UTC'),
    'account', jsonb_build_object(
      'email', u.email,
      'email_confermata_il', u.email_confirmed_at,
      'telefono', u.phone,
      -- Cambi di email o telefono chiesti e non ancora confermati.
      'nuova_email_da_confermare', nullif(u.email_change, ''),
      'nuovo_telefono_da_confermare', nullif(u.phone_change, ''),
      'creato_il', u.created_at,
      'ultimo_accesso_il', u.last_sign_in_at,
      -- Quello che l'app ha mandato alla registrazione (nome, cognome, data di nascita,
      -- consenso) o che ha dato Google o Apple (nome, foto del profilo).
      'dati_di_registrazione', coalesce(u.raw_user_meta_data, '{}'::jsonb)
    ),
    'modi_di_accesso', coalesce((
      select jsonb_agg(jsonb_build_object(
          'modo', i.provider,
          'email', i.email,
          'collegato_il', i.created_at,
          'ultimo_accesso_il', i.last_sign_in_at,
          'dati_del_fornitore', coalesce(i.identity_data, '{}'::jsonb)
        ) order by i.created_at)
      from auth.identities i
      where i.user_id = u.id
    ), '[]'::jsonb),
    'sessioni_aperte', coalesce((
      select jsonb_agg(jsonb_build_object(
          'aperta_il', s.created_at,
          'ultimo_uso_il', coalesce(s.refreshed_at at time zone 'UTC', s.updated_at),
          'dispositivo', s.user_agent,
          'indirizzo_ip', host(s.ip)
        ) order by s.created_at)
      from auth.sessions s
      where s.user_id = u.id
    ), '[]'::jsonb),
    'registro_accessi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'il', a.created_at,
          'azione', a.payload ->> 'action',
          'indirizzo_ip', nullif(a.ip_address, '')
        ) order by a.created_at)
      from auth.audit_log_entries a
      where a.payload ->> 'actor_id' = u.id::text
    ), '[]'::jsonb),
    'profilo', (
      select jsonb_build_object(
        'nome', p.nome,
        'cognome', p.cognome,
        'data_nascita', p.data_nascita,
        'telefono', p.telefono,
        'consenso_promozioni', p.consenso_promozioni,
        'consenso_promozioni_il', p.consenso_promozioni_il,
        'consenso_abitudini', p.consenso_abitudini,
        'consenso_abitudini_il', p.consenso_abitudini_il,
        'promemoria_giorno_prima', p.promemoria_giorno_prima,
        'promemoria_ora_prima', p.promemoria_ora_prima,
        'avvisi_staff_prenotazioni', p.avvisi_staff_prenotazioni,
        'avvisi_staff_modifiche', p.avvisi_staff_modifiche,
        'avviso_premio', p.avviso_premio,
        'avvisi_staff_fine_giornata', p.avvisi_staff_fine_giornata,
        'creato_il', p.creato_il,
        'aggiornato_il', p.aggiornato_il
      )
      from public.profili p
      where p.id = u.id
    ),
    -- La storia dei consensi (0080, T5-02). Il gettone della disiscrizione non c'è, come il token
    -- dei telefoni: è una credenziale, e alla persona non dice niente.
    'consensi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'consenso', r.consenso,
          'valore', r.valore,
          'quando', r.quando,
          'origine', r.origine,
          'testo', r.testo
        ) order by r.id)
      from private.registro_consensi r
      where r.profilo_id = u.id
    ), '[]'::jsonb),
    -- I telefoni registrati per le notifiche, senza il token: alla persona non serve ed è una
    -- credenziale per mandarle notifiche.
    'dispositivi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'piattaforma', d.piattaforma,
          'registrato_il', d.creato_il,
          'ultimo_uso', d.ultimo_uso
        ) order by d.creato_il, d.id)
      from public.dispositivi_notifiche d
      where d.utente_id = u.id
    ), '[]'::jsonb),
    -- Tutti i messaggi conservati (i chiusi si cancellano dopo 30 giorni, T2-08), anche i
    -- promemoria in attesa: tipo, canale, stato e quando. Niente testo dell'errore, che riguarda
    -- il servizio e non la persona.
    'messaggi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tipo', q.tipo,
          'canale', q.canale,
          'stato', q.stato,
          'previsto_il', q.previsto_il,
          'chiuso_il', q.chiuso_il,
          'creato_il', q.creato_il
        ) order by q.creato_il, q.id)
      from private.coda_notifiche q
      where q.destinatario_id = u.id
    ), '[]'::jsonb),
    -- L'avviso di inattività, se c'è (0029): da quando l'account si elimina e se l'email è
    -- partita. Niente testo dell'errore, che riguarda il servizio e non la persona.
    'avviso_inattivita', (
      select jsonb_build_object(
        'ultima_attivita_il', v.attivita_il,
        'eliminazione_dal', v.cancellazione_dal,
        'stato', v.stato,
        'creato_il', v.creato_il,
        'chiuso_il', v.chiuso_il
      )
      from private.avvisi_inattivita v
      where v.utente_id = u.id
    ),
    'ruoli_nel_salone', coalesce((
      select jsonb_agg(r.ruolo order by r.ruolo)
      from public.ruoli_utente r
      where r.utente_id = u.id
    ), '[]'::jsonb),
    -- Per chi è collegato a una scheda (un barbiere, o il proprietario che è anche barbiere): la
    -- scheda (nome, specialità, foto) e quando è stata collegata.
    'scheda_barbiere', (
      select jsonb_build_object(
        'nome', b.nome,
        'specialita', b.specialita,
        'foto_percorso', b.foto_percorso,
        'attivo', b.attivo,
        'collegata_il', ab.collegato_il
      )
      from private.account_barbieri ab
      join public.barbieri b on b.id = ab.barbiere_id
      where ab.utente_id = u.id
    ),
    -- Le modifiche agli appuntamenti fatte da questo account come staff (registro della 0032;
    -- art. 15: chi lavora nel salone ritrova le proprie azioni). Gli appuntamenti si indicano
    -- con giorno, barbiere e servizio, senza dati del cliente.
    'registro_modifiche', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'appuntamento_id', h.appuntamento_id,
          -- Come il resto del file: date nel fuso del salone, nomi di barbiere e servizio.
          'prima', case when h.prima is not null then jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.prima ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.prima ->> 'servizio_id')::uuid),
            'inizio', to_jsonb((h.prima ->> 'inizio')::timestamptz),
            'stato', h.prima -> 'stato',
            'motivo', h.prima -> 'motivo') end,
          'dopo', jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.dopo ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.dopo ->> 'servizio_id')::uuid),
            'inizio', to_jsonb((h.dopo ->> 'inizio')::timestamptz),
            'stato', h.dopo -> 'stato',
            'motivo', h.dopo -> 'motivo'))
        order by h.creato_il, h.id)
      from private.storico_appuntamenti h
      where h.utente_id = u.id), '[]'::jsonb),
    -- Il registro degli accessi dello staff (0037, T3-13), solo le righe che riguardano questo
    -- account: l'accesso dato o tolto a lui e quelli dati o tolti da lui. Niente id di altre
    -- persone: per le azioni fatte da lui basta sapere cosa e quando, come nel registro sopra.
    'registro_accessi_staff', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', g.il,
          'azione', g.azione,
          'riguarda_me', g.utente_id is not distinct from u.id,
          'fatto_da_me', g.fatto_da is not distinct from u.id,
          'prima', case when g.prima is not null then jsonb_build_object(
            'proprietario', g.prima -> 'proprietario',
            'barbiere', (select x.nome from public.barbieri x where x.id = (g.prima ->> 'barbiere_id')::uuid)) end,
          'dopo', case when g.dopo is not null then jsonb_build_object(
            'proprietario', g.dopo -> 'proprietario',
            'barbiere', (select x.nome from public.barbieri x where x.id = (g.dopo ->> 'barbiere_id')::uuid)) end)
        order by g.il, g.id)
      from private.storico_staff g
      where g.utente_id = u.id or g.fatto_da = u.id), '[]'::jsonb),
    -- Gli appuntamenti in cui la persona è il cliente, con i nomi di barbiere e servizio anche
    -- se disattivati. Nome e telefono scritti dal salone sono dati sulla persona.
    'appuntamenti', coalesce((
      select jsonb_agg(jsonb_build_object(
          'servizio', s.nome,
          'barbiere', b.nome,
          'inizio', lower(ap.periodo),
          'fine', upper(ap.periodo),
          'stato', ap.stato,
          'prezzo_centesimi', ap.prezzo_centesimi,
          'annullato_il', ap.annullato_il,
          'motivo_annullamento', ap.motivo_annullamento,
          'nome_scritto_dal_salone', null,
          'telefono_scritto_dal_salone', null,
          'creato_il', ap.creato_il,
          'aggiornato_il', ap.aggiornato_il
        ) order by lower(ap.periodo))
      from public.appuntamenti ap
      join public.servizi s on s.id = ap.servizio_id
      join public.barbieri b on b.id = ap.barbiere_id
      where ap.cliente_id = u.id
    ), '[]'::jsonb),
    -- Gli appuntamenti fissi del cliente (0036, T3-07): cadenza, ora, barbiere, servizio, fino a.
    'appuntamenti_fissi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'servizio', s.nome,
          'barbiere', b.nome,
          'giorno_settimana', sa.giorno_settimana,
          'ora', to_char(sa.ora, 'HH24:MI'),
          'ogni_settimane', sa.ogni_settimane,
          'dal', sa.dal,
          'fino_al', sa.fino_al,
          'fermata_il', sa.fermata_il,
          'creata_il', sa.creata_il
        ) order by sa.dal, sa.creata_il)
      from public.serie_appuntamenti sa
      join public.servizi s on s.id = sa.servizio_id
      join public.barbieri b on b.id = sa.barbiere_id
      where sa.cliente_id = u.id
    ), '[]'::jsonb),
    -- La carta fedeltà (0053): timbri, ogni movimento e i premi. Non dice chi dello staff li ha
    -- fatti: è un dato di un'altra persona.
    'carta', (
      select jsonb_build_object(
        'numero', c.numero,
        'timbri', c.timbri,
        'creata_il', c.creata_il,
        'movimenti', coalesce((
          select jsonb_agg(jsonb_build_object(
              'quando', m.creato_il, 'tipo', m.tipo, 'quantita', m.quantita,
              'annullato_il', m.annullato_il) order by m.id)
          from private.movimenti_carta m where m.carta_id = c.id), '[]'::jsonb),
        'premi', coalesce((
          select jsonb_agg(jsonb_build_object(
              'sconto_percento', r.sconto_percento, 'testo', r.testo, 'stato', r.stato,
              'pronto_il', r.pronto_il, 'usato_il', r.usato_il, 'modo', r.modo)
            order by r.pronto_il, r.id)
          from public.premi r where r.carta_id = c.id), '[]'::jsonb))
      from public.carte c
      where c.cliente_id = u.id
    ),
    -- Per chi è dello staff: le proprie operazioni sulle carte (art. 15), senza dire di chi sono.
    'registro_carte', coalesce((
      select jsonb_agg(jsonb_build_object('quando', x.quando, 'tipo', x.tipo, 'quantita', x.quantita)
        order by x.quando, x.tipo)
      from (
        select m.creato_il as quando, m.tipo, m.quantita::integer as quantita
        from private.movimenti_carta m where m.fatto_da = u.id
        union all
        select r.usato_il, 'premio_usato', null
        from public.premi r where r.usato_da = u.id
      ) x), '[]'::jsonb)
  )
  into risultato
  from auth.users u
  where u.id = utente;

  -- Token valido ma account che non c'è più (eliminato nel frattempo).
  if risultato is null then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;

  return risultato;
end;
$$;
