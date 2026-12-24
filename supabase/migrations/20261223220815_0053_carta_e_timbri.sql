-- 0053 · Carta fedeltà: carte, timbri e premi (tappa 4, PR 1; decisioni T4-01, T4-02, F1-05).
--
-- Ogni cliente, con o senza app, ha una carta. Un appuntamento svolto dà un timbro; al timbro
-- numero N (impostazioni_salone.carta_timbri) nasce un premio e la carta riparte da zero.
--
-- - public.carte ha il totale (per elenchi e filtri), private.movimenti_carta spiega ogni numero:
--   carte.timbri = somma di quantita, sempre 0 <= timbri < N, e zero con un premio pronto
--   (scripts/stress-fedelta.js).
-- - public.premi tiene lo sconto e il testo del momento in cui il premio è nato.
-- - Una strada sola per muovere i timbri: private.muovi_carta. I premi nascono in
--   private.regola_premi, usata anche dove non c'è un timbro nuovo (collegamento, impostazioni).
-- - Il timbro lo dà un trigger sullo stato dell'appuntamento, così vale per ogni strada.
-- - Con un premio pronto non ancora usato i tagli non danno timbri: la carta resta piena e, usato il
--   premio, riparte da zero (T4-01, scelta di Matteo). Il taglio resta scritto con quantita 0; i
--   timbri di troppo di un'altra strada diventano 'persi', legati al premio che li ha fatti perdere.
--
-- Ordine dei lock (guida del backend): ... appuntamenti -> serratura del numero di timbri ->
-- carte (in ordine di id) -> premi -> coda delle notifiche.

-- ---------------------------------------------------------------------------------------------
-- Impostazioni

-- Nessun grant di scrittura: le cambierà solo la funzione del proprietario (0059), che deve far
-- nascere i premi di chi arriva al numero nuovo. Si leggono come le altre: non sono dati personali.
alter table public.impostazioni_salone
  add column carta_timbri smallint not null default 10
    constraint carta_timbri_validi check (carta_timbri between 4 and 12),
  add column carta_sconto_percento smallint not null default 20
    constraint carta_sconto_valido check (carta_sconto_percento between 5 and 50),
  -- "a scelta tra quelli in salone": lo sconto è su un prodotto scelto dal cliente (T4-09).
  add column carta_premio_testo text not null default 'su un prodotto a scelta tra quelli in salone'
    constraint carta_premio_testo_valido check (
      char_length(carta_premio_testo) between 3 and 80
      and carta_premio_testo = btrim(carta_premio_testo, ' ' || chr(160))
      and carta_premio_testo !~ '[[:cntrl:]­​-‏ -‮⁠-⁩﻿]'
    ),
  add column giorni_conferma smallint not null default 7
    constraint giorni_conferma_validi check (giorni_conferma between 1 and 30),
  add column ora_promemoria_conferma time not null default '19:30'
    constraint ora_promemoria_conferma_al_minuto check (extract(second from ora_promemoria_conferma) = 0);

-- ---------------------------------------------------------------------------------------------
-- Tabelle

create table public.carte (
  id uuid primary key default gen_random_uuid(),
  -- "N° 0482" sulla carta. Può avere dei buchi (registrazioni annullate).
  numero bigint generated always as identity unique,
  cliente_id uuid unique references public.profili (id) on delete cascade,
  cliente_senza_app_id uuid unique references public.clienti_senza_app (id) on delete cascade,
  timbri smallint not null default 0 constraint timbri_mai_sotto_zero check (timbri >= 0),
  creata_il timestamptz not null default now(),
  aggiornata_il timestamptz not null default now(),
  constraint carta_di_una_persona check (num_nonnulls(cliente_id, cliente_senza_app_id) = 1)
);

create type public.stato_premio as enum ('pronto', 'usato', 'tolto');

create table public.premi (
  id uuid primary key default gen_random_uuid(),
  carta_id uuid not null references public.carte (id) on delete cascade,
  sconto_percento smallint not null check (sconto_percento between 1 and 100),
  testo text not null,
  -- Quanti timbri è costato: se il premio si disfa, tornano sulla carta questi e non il N di oggi.
  timbri_spesi smallint not null check (timbri_spesi > 0),
  stato public.stato_premio not null default 'pronto',
  pronto_il timestamptz not null default now(),
  usato_il timestamptz,
  modo text check (modo in ('qr', 'a_mano')),
  usato_da uuid references auth.users (id) on delete set null,
  constraint usato_con_ora_e_modo check (
    (stato = 'usato') = (usato_il is not null) and (stato = 'usato') = (modo is not null)
    and (usato_da is null or stato = 'usato')
  )
);
create index premi_carta_idx on public.premi (carta_id, pronto_il);
create index premi_usato_da_idx on public.premi (usato_da) where usato_da is not null;

create table private.movimenti_carta (
  id bigint generated always as identity primary key,
  carta_id uuid not null references public.carte (id) on delete cascade,
  tipo text not null,
  quantita smallint not null,
  appuntamento_id uuid references public.appuntamenti (id) on delete set null,
  premio_id uuid references public.premi (id) on delete cascade,
  -- Timbri a mano: lo stesso tocco ripetuto conta una volta.
  richiesta uuid unique,
  fatto_da uuid references auth.users (id) on delete set null,
  creato_il timestamptz not null default now(),
  -- Solo sui 'taglio' corretti: l'unica colonna del registro che cambia dopo.
  annullato_il timestamptz,
  constraint quantita_del_tipo check (case tipo
    -- 0: un taglio fatto a carta piena.
    when 'taglio' then quantita in (0, 1)
    when 'taglio_tolto' then quantita in (0, -1)
    when 'a_mano' then quantita <> 0 and quantita between -12 and 12
    when 'carta_piena' then quantita < 0
    when 'premio_tolto' then quantita > 0
    -- Sotto zero quando si perdono, sopra quando una correzione li riprende.
    when 'persi' then quantita <> 0
    else false end),
  constraint premio_del_tipo check (
    (tipo in ('carta_piena', 'premio_tolto', 'persi')) = (premio_id is not null)),
  constraint annullato_solo_un_taglio check (annullato_il is null or tipo = 'taglio')
);
-- Un appuntamento non dà mai due timbri, qualunque strada lo tocchi.
create unique index movimenti_carta_un_timbro on private.movimenti_carta (appuntamento_id)
  where tipo = 'taglio' and annullato_il is null;
create index movimenti_carta_carta_idx on private.movimenti_carta (carta_id, id);
create index movimenti_carta_premio_idx on private.movimenti_carta (premio_id) where premio_id is not null;
create index movimenti_carta_appuntamento_idx on private.movimenti_carta (appuntamento_id)
  where appuntamento_id is not null;
create index movimenti_carta_fatto_da_idx on private.movimenti_carta (fatto_da) where fatto_da is not null;

-- Nessun accesso diretto: il cliente legge la sua carta con mia_carta(), lo staff con le funzioni
-- del gestionale. RLS accesa senza policy: anche con un grant per errore non si legge niente.
alter table public.carte enable row level security;
alter table public.premi enable row level security;
alter table private.movimenti_carta enable row level security;
revoke all on table public.carte, public.premi from public, anon, authenticated;
revoke all on table private.movimenti_carta from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Muovere i timbri

-- Serratura del numero di timbri: chi muove una carta la prende condivisa prima di leggere
-- carta_timbri, chi cambia il numero (0059) in esclusiva. Senza, una conferma partita con 10 può
-- lasciare 5 timbri su una carta che intanto è diventata da 5, senza premio.
create function private.blocca_numero_timbri(esclusiva boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if esclusiva then
    perform pg_advisory_xact_lock(hashtextextended('carta_timbri', 0));
  else
    perform pg_advisory_xact_lock_shared(hashtextextended('carta_timbri', 0));
  end if;
end;
$$;

-- I timbri persi per un premio e non ancora ripresi, come somma dei movimenti (zero o negativa).
create function private.persi_per(p_premio uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(m.quantita), 0)::integer from private.movimenti_carta m
  where m.premio_id = p_premio and m.tipo = 'persi'
$$;

-- Applica le regole a una carta e scrive il totale: se è piena nasce un premio, uno solo, e ciò che
-- avanza si perde; se un premio pronto c'è già, si perde tutto. p_timbri è il totale nuovo quando
-- chi chiama lo sta cambiando (muovi_carta); senza, vale quello della carta. Restituisce i premi
-- nati (0 o 1).
--
-- Il totale si scrive una volta sola per movimento, di proposito: al secondo update della stessa
-- riga nella stessa transazione Postgres ricontrolla la chiave esterna verso il profilo e ne
-- prende il lock, dopo la carta. L'eliminazione dell'account parte dal profilo: 40P01 (trovato
-- dalla prova di robustezza). Chi muove più timbri in una transazione prende prima i profili.
create function private.regola_premi(p_carta uuid, p_timbri integer default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  regole record;
  prima integer;
  sulla_carta integer;
  premio uuid;
  nati integer := 0;
begin
  perform private.blocca_numero_timbri();
  select c.timbri into prima from public.carte c where c.id = p_carta for no key update;
  sulla_carta := coalesce(p_timbri, prima);
  select i.carta_timbri, i.carta_sconto_percento, i.carta_premio_testo into strict regole
  from public.impostazioni_salone i;

  select r.id into premio from public.premi r
  where r.carta_id = p_carta and r.stato = 'pronto' order by r.pronto_il, r.id limit 1;
  if premio is null and sulla_carta >= regole.carta_timbri then
    insert into public.premi (carta_id, sconto_percento, testo, timbri_spesi)
    values (p_carta, regole.carta_sconto_percento, regole.carta_premio_testo, regole.carta_timbri)
    returning id into premio;
    insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id)
    values (p_carta, 'carta_piena', -regole.carta_timbri, premio);
    sulla_carta := sulla_carta - regole.carta_timbri;
    nati := 1;
  end if;
  if premio is not null and sulla_carta > 0 then
    insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id)
    values (p_carta, 'persi', -sulla_carta, premio);
    sulla_carta := 0;
  end if;

  if sulla_carta <> prima or p_timbri is not null or nati > 0 then
    update public.carte c set timbri = sulla_carta, aggiornata_il = now() where c.id = p_carta;
  end if;
  return nati;
end;
$$;

-- L'unica strada che aggiunge o toglie timbri.
--
-- Aggiungere con un premio pronto: un taglio si scrive con quantita 0, a mano si rifiuta
-- (carta_piena). Conta la carta com'è adesso, non l'ora del taglio.
--
-- Togliere: prima conta quanto c'è, cioè i timbri sulla carta più quelli spesi o persi nei premi
-- ancora pronti. Se non basta non scrive niente e restituisce false. Se basta riprende prima i
-- persi, e il premio resta; poi disfa i premi pronti dal più recente, quanti ne servono. Un premio
-- usato non si tocca mai, e nemmeno i timbri persi per lui.
create function private.muovi_carta(
  p_carta uuid, p_tipo text, p_quantita integer, p_appuntamento uuid default null, p_richiesta uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  sulla_carta integer;
  nei_premi integer;
  premio record;
  ripresi integer;
  autore uuid;
begin
  if p_tipo not in ('taglio', 'taglio_tolto', 'a_mano') then
    raise exception 'Movimento non valido: %', p_tipo;
  end if;
  perform private.blocca_numero_timbri();
  select c.timbri into sulla_carta from public.carte c where c.id = p_carta for no key update;
  if not found then
    perform private.rifiuta('non_trovato', 'Carta non trovata');
  end if;
  -- Chi l'ha fatto, solo se il suo account c'è ancora (come il registro delle modifiche).
  select u.id into autore from auth.users u where u.id = (select auth.uid());

  if p_quantita > 0 and exists (
    select 1 from public.premi r where r.carta_id = p_carta and r.stato = 'pronto'
  ) then
    if p_tipo = 'a_mano' then
      perform private.rifiuta('carta_piena', 'La carta è già piena: prima va usato il premio');
    end if;
    p_quantita := 0;
  end if;

  if sulla_carta + p_quantita < 0 then
    -- I persi sono movimenti sotto zero: la somma si sottrae.
    select coalesce(sum(r.timbri_spesi - private.persi_per(r.id)), 0) into nei_premi
    from public.premi r where r.carta_id = p_carta and r.stato = 'pronto';
    if sulla_carta + nei_premi + p_quantita < 0 then
      return false;
    end if;
    for premio in
      select r.id, -private.persi_per(r.id) as persi from public.premi r
      where r.carta_id = p_carta and r.stato = 'pronto'
      order by r.pronto_il desc, r.id desc
    loop
      ripresi := least(premio.persi, -(sulla_carta + p_quantita));
      continue when ripresi <= 0;
      insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id, fatto_da)
      values (p_carta, 'persi', ripresi, premio.id, autore);
      sulla_carta := sulla_carta + ripresi;
    end loop;
    -- Se qui manca ancora qualcosa, di persi non ne restano su nessun premio.
    for premio in
      select r.id, r.timbri_spesi from public.premi r
      where r.carta_id = p_carta and r.stato = 'pronto'
      order by r.pronto_il desc, r.id desc
      for no key update
    loop
      exit when sulla_carta + p_quantita >= 0;
      update public.premi r set stato = 'tolto' where r.id = premio.id;
      insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id, fatto_da)
      values (p_carta, 'premio_tolto', premio.timbri_spesi, premio.id, autore);
      sulla_carta := sulla_carta + premio.timbri_spesi;
    end loop;
  end if;

  insert into private.movimenti_carta (carta_id, tipo, quantita, appuntamento_id, richiesta, fatto_da)
  values (p_carta, p_tipo, p_quantita, p_appuntamento, p_richiesta, autore);

  -- Anche dopo una correzione: un premio nato quando ne servivano 12, disfatto ora che ne servono
  -- 4, rimette sulla carta più timbri di quanti ne stanno; e con due premi pronti (due carte unite)
  -- ciò che torna dal secondo si perde per il primo.
  perform private.regola_premi(p_carta, sulla_carta + p_quantita);
  return true;
end;
$$;

-- Il timbro segue lo stato dell'appuntamento: entra in "svolto" e lo prende, ne esce e lo perde.
-- Si toglie dalla carta che l'ha avuto, che dopo un cambio di cliente può non essere quella del
-- cliente di adesso, e solo se l'ha avuto: a carta piena il movimento è a 0. Se non resta niente da togliere (il premio è già stato usato) il timbro
-- resta consumato: il suo movimento resta vivo, e tornare a "svolto" non ne dà un secondo.
create function private.timbra_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  carta uuid;
  dato record;
begin
  select m.id, m.carta_id, m.quantita into dato
  from private.movimenti_carta m
  where m.appuntamento_id = new.id and m.tipo = 'taglio' and m.annullato_il is null;

  if new.stato = 'svolto' then
    if dato.id is not null then
      return null;
    end if;
    select c.id into carta from public.carte c
    where c.cliente_id = new.cliente_id or c.cliente_senza_app_id = new.cliente_senza_app_id;
    -- Senza cliente (account eliminato, scheda tolta) non c'è una carta: nessun timbro.
    if new.cliente_id is not null or new.cliente_senza_app_id is not null then
      perform private.muovi_carta(carta, 'taglio', 1, new.id);
    end if;
  elsif dato.id is not null then
    if private.muovi_carta(dato.carta_id, 'taglio_tolto', -dato.quantita, new.id) then
      update private.movimenti_carta m set annullato_il = now() where m.id = dato.id;
    end if;
  end if;
  return null;
end;
$$;

create trigger timbra_appuntamento_inserimento
  after insert on public.appuntamenti
  for each row when (new.stato = 'svolto')
  execute function private.timbra_appuntamento();
create trigger timbra_appuntamento_aggiornamento
  after update of stato on public.appuntamenti
  for each row when (old.stato is distinct from new.stato and 'svolto' in (old.stato, new.stato))
  execute function private.timbra_appuntamento();

-- ---------------------------------------------------------------------------------------------
-- La carta nasce con la persona

create function private.crea_carta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'profili' then
    insert into public.carte (cliente_id) values (new.id) on conflict do nothing;
  else
    insert into public.carte (cliente_senza_app_id) values (new.id) on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger crea_carta after insert on public.profili
  for each row execute function private.crea_carta();
create trigger crea_carta after insert on public.clienti_senza_app
  for each row execute function private.crea_carta();

-- Per chi c'è già: la carta e un movimento per ogni appuntamento svolto, dal più vecchio, con la
-- regola di sempre: nasce un premio solo, poi i tagli sono a 0. Non tocca
-- gli appuntamenti, quindi non accoda messaggi. Si può ripetere: salta ciò che c'è.
create function private.riempi_carte()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
  dati integer := 0;
begin
  insert into public.carte (cliente_id)
  select p.id from public.profili p order by p.creato_il, p.id on conflict do nothing;
  insert into public.carte (cliente_senza_app_id)
  select k.id from public.clienti_senza_app k order by k.creato_il, k.id on conflict do nothing;

  for a in
    select x.id, c.id as carta
    from public.appuntamenti x
    join public.carte c on c.cliente_id = x.cliente_id or c.cliente_senza_app_id = x.cliente_senza_app_id
    where x.stato = 'svolto'
      and not exists (select 1 from private.movimenti_carta m
                      where m.appuntamento_id = x.id and m.tipo = 'taglio' and m.annullato_il is null)
    order by lower(x.periodo), x.id
  loop
    perform private.muovi_carta(a.carta, 'taglio', 1, a.id);
    dati := dati + 1;
  end loop;
  return dati;
end;
$$;

select private.riempi_carte();

-- ---------------------------------------------------------------------------------------------
-- La carta vista dal cliente

-- Sempre e solo la propria. Una lettura sola: timbri e premi sono dello stesso istante.
create function public.mia_carta()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  risultato jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'numero', c.numero,
    'timbri', c.timbri,
    'timbri_totali', i.carta_timbri,
    'sconto_percento', i.carta_sconto_percento,
    'premio_testo', i.carta_premio_testo,
    'premi_pronti', coalesce(p.pronti, '[]'::jsonb),
    'ultimo_uso', (
      select jsonb_build_object('usato_il', r.usato_il, 'sconto_percento', r.sconto_percento)
      from public.premi r
      where r.carta_id = c.id and r.stato = 'usato'
      order by r.usato_il desc, r.id desc
      limit 1),
    -- Cresce sempre, anche quando la carta si riempie e riparte: dice all'app se c'è un timbro
    -- nuovo da far battere.
    'timbri_ricevuti', c.timbri + coalesce(p.spesi, 0),
    'adesso', now())
  into risultato
  from public.carte c
  cross join public.impostazioni_salone i
  left join lateral (
    select sum(r.timbri_spesi)::integer as spesi,
      jsonb_agg(jsonb_build_object('id', r.id, 'sconto_percento', r.sconto_percento,
          'testo', r.testo, 'pronto_il', r.pronto_il) order by r.pronto_il, r.id)
        filter (where r.stato = 'pronto') as pronti
    from public.premi r
    where r.carta_id = c.id and r.stato <> 'tolto'
  ) p on true
  where c.cliente_id = (select auth.uid());

  -- Token valido ma account eliminato nel frattempo.
  if risultato is null then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;
  return risultato;
end;
$$;

revoke all on function public.mia_carta() from public, anon;
grant execute on function public.mia_carta() to authenticated;
revoke all on function private.blocca_numero_timbri(boolean), private.regola_premi(uuid, integer),
  private.persi_per(uuid), private.muovi_carta(uuid, text, integer, uuid, uuid), private.timbra_appuntamento(),
  private.crea_carta(), private.riempi_carte() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: la carta, e per lo staff le proprie operazioni sulle carte. La versione resta
-- 3 perché si aggiunge soltanto.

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
        'promemoria_giorno_prima', p.promemoria_giorno_prima,
        'promemoria_ora_prima', p.promemoria_ora_prima,
        'avvisi_staff_prenotazioni', p.avvisi_staff_prenotazioni,
        'avvisi_staff_modifiche', p.avvisi_staff_modifiche,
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
          'nome_scritto_dal_salone', ap.nome_cliente,
          'telefono_scritto_dal_salone', ap.telefono_cliente,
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

-- ---------------------------------------------------------------------------------------------
-- Eliminazione di un account: come la 0050, più le righe della fedeltà. La cascata toglie la carta
-- del cliente e vuota usato_da e fatto_da di chi è dello staff, nell'ordine del suo piano: senza
-- prenderle prima si incrocia con chi sta muovendo le stesse carte (40P01). La propria carta prima
-- dei premi, come muovi_carta.
create or replace function private.blocca_appuntamenti_cliente(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tentativo integer := 0;
begin
  loop
    begin
      perform 1 from public.clienti_senza_app k
      where k.creato_da = utente
      order by k.id
      for no key update nowait;
      perform 1 from public.serie_appuntamenti s
      where s.creata_da = utente
      order by s.id
      for no key update nowait;
      perform 1 from public.appuntamenti a
      where a.cliente_id = utente or a.creato_da = utente
      order by a.id
      for no key update nowait;
      perform 1 from public.carte c where c.cliente_id = utente for update nowait;
      perform 1 from public.premi r where r.usato_da = utente order by r.id for no key update nowait;
      perform 1 from private.movimenti_carta m where m.fatto_da = utente order by m.id for no key update nowait;
      return;
    exception when lock_not_available then
      tentativo := tentativo + 1;
      -- 5, 10, 15 … ms: circa un secondo in tutto con 19 attese.
      exit when tentativo >= 20;
      perform pg_sleep(0.005 * tentativo);
    end;
  end loop;
  perform 1 from public.clienti_senza_app k
  where k.creato_da = utente
  order by k.id
  for no key update;
  perform 1 from public.serie_appuntamenti s
  where s.creata_da = utente
  order by s.id
  for no key update;
  perform 1 from public.appuntamenti a
  where a.cliente_id = utente or a.creato_da = utente
  order by a.id
  for no key update;
  perform 1 from public.carte c where c.cliente_id = utente for update;
  perform 1 from public.premi r where r.usato_da = utente order by r.id for no key update;
  perform 1 from private.movimenti_carta m where m.fatto_da = utente order by m.id for no key update;
end;
$$;
