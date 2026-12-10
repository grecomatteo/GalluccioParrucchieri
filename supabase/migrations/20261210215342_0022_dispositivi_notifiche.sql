-- Tappa 2, PR 3a: i telefoni del cliente per le notifiche push e le preferenze dei promemoria
-- (decisioni T2-07, T2-08; revisione del piano R-08, R-17).
--
-- Il token push di un telefono identifica il telefono, non la persona: se sullo stesso telefono
-- entra un altro account, il token passa al nuovo account e il vecchio non riceve più niente.
-- Si registra solo con registra_dispositivo; il cliente vede e toglie i propri.

-- ---------------------------------------------------------------------------------------------
-- Dispositivi. Sul sito niente push (T2-03): solo iPhone e Android.
create type public.piattaforma_dispositivo as enum ('ios', 'android');

create table public.dispositivi_notifiche (
  id uuid primary key default gen_random_uuid(),
  -- Il profilo, non auth.users: così l'eliminazione dell'account li toglie in cascata dopo aver
  -- bloccato il profilo (ordine dei lock della 0021).
  utente_id uuid not null references public.profili (id) on delete cascade,
  -- Token di Expo Push Service (T2-01): ExponentPushToken[...] o ExpoPushToken[...].
  token text not null unique
    constraint token_expo check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
  piattaforma public.piattaforma_dispositivo not null,
  creato_il timestamptz not null default now(),
  ultimo_uso timestamptz not null default now()
);

comment on table public.dispositivi_notifiche is
  'Telefoni a cui mandare le notifiche push. Si cancellano all''uscita, all''eliminazione dell''account, quando il servizio push li dichiara non validi o dopo 180 giorni senza uso (T2-08).';

create index dispositivi_notifiche_utente_idx on public.dispositivi_notifiche (utente_id, ultimo_uso);

alter table public.dispositivi_notifiche enable row level security;
revoke all on table public.dispositivi_notifiche from anon, authenticated;
-- Il cliente legge e toglie i propri (all'uscita, o con il permesso spento); niente insert né
-- update diretti: solo registra_dispositivo.
grant select, delete on table public.dispositivi_notifiche to authenticated;

create policy "dispositivi_notifiche: ognuno legge i propri"
on public.dispositivi_notifiche for select to authenticated
using (utente_id = (select auth.uid()));

create policy "dispositivi_notifiche: ognuno toglie i propri"
on public.dispositivi_notifiche for delete to authenticated
using (utente_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Registrazione del telefono, a ogni avvio con permesso concesso e sessione aperta.
-- Prende il token anche se era di un altro account (la RLS da sola non lo permetterebbe, la riga
-- dell'altro non si vede), aggiorna l'ultimo uso e tiene al massimo 10 telefoni per account,
-- togliendo quelli usati meno di recente (R-08). Errori P0001: token_non_valido.
create function public.registra_dispositivo(token text, piattaforma public.piattaforma_dispositivo)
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

revoke all on function public.registra_dispositivo(text, public.piattaforma_dispositivo) from public, anon;
grant execute on function public.registra_dispositivo(text, public.piattaforma_dispositivo) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Preferenze dei promemoria (accese di partenza: sono messaggi di servizio, non promozionali;
-- i messaggi sull'appuntamento non si spengono, F1-12). Le cambia il cliente dal profilo.
alter table public.profili
  add column promemoria_giorno_prima boolean not null default true,
  add column promemoria_ora_prima boolean not null default true;
grant update (promemoria_giorno_prima, promemoria_ora_prima) on table public.profili to authenticated;

-- Ore dei promemoria (T2-07), le decide il salone: il giorno prima alle 18:00 e 60 minuti prima.
alter table public.impostazioni_salone
  add column ora_promemoria_giorno_prima time not null default '18:00'
    constraint ora_promemoria_al_minuto check (extract(second from ora_promemoria_giorno_prima) = 0),
  add column minuti_promemoria_prima integer not null default 60
    check (minuti_promemoria_prima between 15 and 720);
grant update (ora_promemoria_giorno_prima, minuti_promemoria_prima)
  on table public.impostazioni_salone to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati, versione 2 (sostituisce quella della 0021): i telefoni registrati (senza
-- token) e le preferenze dei promemoria.
create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
-- Volatile (il predefinito): imposta il fuso orario per la durata della chiamata.
-- security definer: deve leggere auth.users, le identità, le sessioni e i nomi di barbieri e
-- servizi disattivati, che la RLS nasconde al cliente. Ogni lettura è filtrata su auth.uid().
security definer
set search_path = ''
-- Le date escono nel fuso del salone (impostato più sotto); questo valore e quello impostato
-- dentro valgono solo per la durata della funzione.
set "TimeZone" = 'UTC'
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
    'versione', 2,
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
        'promemoria_giorno_prima', p.promemoria_giorno_prima,
        'promemoria_ora_prima', p.promemoria_ora_prima,
        'creato_il', p.creato_il,
        'aggiornato_il', p.aggiornato_il
      )
      from public.profili p
      where p.id = u.id
    ),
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
    'ruoli_nel_salone', coalesce((
      select jsonb_agg(r.ruolo order by r.ruolo)
      from public.ruoli_utente r
      where r.utente_id = u.id
    ), '[]'::jsonb),
    -- Per un barbiere: la sua scheda (nome, specialità, foto) e quando è stata collegata.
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
          'nome_scritto_dal_salone', ap.nome_cliente,
          'telefono_scritto_dal_salone', ap.telefono_cliente,
          'creato_il', ap.creato_il,
          'aggiornato_il', ap.aggiornato_il
        ) order by lower(ap.periodo))
      from public.appuntamenti ap
      join public.servizi s on s.id = ap.servizio_id
      join public.barbieri b on b.id = ap.barbiere_id
      where ap.cliente_id = u.id
    ), '[]'::jsonb)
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

comment on function public.esporta_miei_dati() is
  'Tutti i dati personali dell''account collegato in un JSON (GDPR, articoli 15 e 20). Formato: versione 2.';
