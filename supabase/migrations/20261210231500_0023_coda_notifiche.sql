-- Tappa 2, PR 3b: la coda dei messaggi al cliente (notifiche push ed email) e le funzioni del
-- postino (decisioni T2-01, T2-02, T2-07, T2-08, T2-11; revisione del piano R-05, R-09, R-11,
-- R-12, R-13, R-20; ADR 0005).
--
-- I messaggi nascono da un trigger su appuntamenti, nella stessa transazione del cambiamento:
-- vale per ogni strada (app, funzioni, gestionale, SQL del salone) e una prenotazione fallita non
-- lascia messaggi orfani. Li spedisce il postino, un servizio a parte che si collega con il ruolo
-- postino e può solo chiamare le sue funzioni. L'indirizzo email non entra mai nella coda: il
-- postino lo riceve al momento dell'invio.

-- ---------------------------------------------------------------------------------------------
-- Tipi. Nello schema private: non fanno parte dell'API.
create type private.tipo_notifica as enum (
  'confermata',               -- prenotazione nuova (dal cliente o dal salone)
  'spostata',                 -- spostamento del cliente o cambio di orario o barbiere dal salone
  'disdetta',                 -- disdetta del cliente
  'annullata_dal_salone',     -- annullamento deciso dal salone
  'promemoria_giorno_prima',
  'promemoria_ora_prima'
);
-- push: solo sul telefono (i promemoria). push_o_email: sul telefono, per email se il cliente non
-- ha telefoni registrati (T2-11). push_e_email: tutti e due, sempre (gli avvisi del salone, R-09).
-- Il canale vero si decide al momento dell'invio, non alla creazione della riga.
create type private.canale_notifica as enum ('push', 'push_o_email', 'push_e_email');
create type private.stato_notifica as enum ('in_attesa', 'in_invio', 'inviata', 'fallita', 'annullata');

-- ---------------------------------------------------------------------------------------------
-- La coda.
create table private.coda_notifiche (
  id bigint generated always as identity primary key,
  -- Il profilo del cliente. Senza chiave esterna di proposito (revisione critica): la chiave
  -- esterna bloccherebbe il profilo (for key share) dentro il trigger, dopo la riga
  -- dell'appuntamento, cioè nell'ordine opposto a elimina_account (profilo, poi appuntamenti), e
  -- un salone che annulla mentre il cliente elimina l'account andrebbe in stallo. La coda del
  -- profilo la cancella il trigger private.togli_coda_del_profilo, dentro l'eliminazione.
  destinatario_id uuid not null,
  tipo private.tipo_notifica not null,
  canale private.canale_notifica not null,
  appuntamento_id uuid not null references public.appuntamenti (id) on delete cascade,
  -- Orario dell'appuntamento quando il messaggio è nato: il testo racconta quel momento (la
  -- disdetta dice l'orario disdetto, lo spostamento il nuovo), e il postino scarta un promemoria
  -- se l'appuntamento nel frattempo è cambiato.
  periodo_previsto tstzrange not null,
  invia_dopo timestamptz not null default now(),
  -- L'ora a cui il messaggio doveva partire la prima volta: i tentativi spostano invia_dopo, il
  -- ritardo di un promemoria si misura da qui.
  previsto_il timestamptz not null default now(),
  stato private.stato_notifica not null default 'in_attesa',
  -- Prese (contate anche quelle scadute) e invii falliti: oltre 4 la riga è fallita.
  tentativi smallint not null default 0 check (tentativi between 0 and 10),
  preso_il timestamptz,
  -- Identifica la presa: segna_inviata e segna_fallita lo vogliono, così un postino lento non
  -- chiude la presa di un altro.
  presa uuid,
  chiuso_il timestamptz,
  -- Motivo dell'ultimo errore o dello scarto, senza indirizzi email né token (li toglie
  -- private.pulisci_errore).
  errore text check (char_length(errore) <= 300),
  creato_il timestamptz not null default now(),
  constraint preso_se_in_invio check ((stato = 'in_invio') = (preso_il is not null and presa is not null)),
  constraint chiuso_se_finito check ((stato in ('inviata', 'fallita', 'annullata')) = (chiuso_il is not null)),
  constraint promemoria_solo_push check (
    (tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')) = (canale = 'push'))
);

comment on table private.coda_notifiche is
  'Messaggi al cliente da spedire o spediti. La riempie il trigger su appuntamenti, la svuota il postino. Righe chiuse cancellate dopo 30 giorni (T2-08).';

-- Presa di un lotto: solo le righe in attesa, nell'ordine di invio.
create index coda_notifiche_da_inviare_idx on private.coda_notifiche (invia_dopo, id) where stato = 'in_attesa';
-- Righe rimaste in invio (postino caduto a metà).
create index coda_notifiche_in_invio_idx on private.coda_notifiche (preso_il) where stato = 'in_invio';
-- Un solo promemoria vivo (in attesa o in invio) per tipo e appuntamento (invariante, anche sotto
-- carico). Comprende in_invio: una riga presa che torna in attesa non trova mai un doppione.
create unique index coda_notifiche_un_promemoria_idx on private.coda_notifiche (appuntamento_id, tipo)
  where stato in ('in_attesa', 'in_invio') and tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima');
-- Cascate e pulizia.
create index coda_notifiche_appuntamento_idx on private.coda_notifiche (appuntamento_id);
create index coda_notifiche_destinatario_idx on private.coda_notifiche (destinatario_id, creato_il);
create index coda_notifiche_chiuso_idx on private.coda_notifiche (chiuso_il) where chiuso_il is not null;

alter table private.coda_notifiche enable row level security;
revoke all on table private.coda_notifiche from public, anon, authenticated;

-- Ricevute del servizio push (Expo): l'invio restituisce un ticket per telefono, la ricevuta dice
-- dopo qualche minuto se il telefono esiste ancora (DeviceNotRegistered: si toglie il token).
create table private.ricevute_push (
  id bigint generated always as identity primary key,
  ticket text not null unique check (ticket ~ '^[A-Za-z0-9-]{1,100}$'),
  notifica_id bigint not null references private.coda_notifiche (id) on delete cascade,
  dispositivo_id uuid not null references public.dispositivi_notifiche (id) on delete cascade,
  creata_il timestamptz not null default now()
);

comment on table private.ricevute_push is
  'Ticket del servizio push da controllare fra 15 minuti e 24 ore dopo l''invio. Si cancellano quando sono controllati o dopo 24 ore.';

create index ricevute_push_creata_idx on private.ricevute_push (creata_il);
create index ricevute_push_notifica_idx on private.ricevute_push (notifica_id);
create index ricevute_push_dispositivo_idx on private.ricevute_push (dispositivo_id);

alter table private.ricevute_push enable row level security;
revoke all on table private.ricevute_push from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il trigger: quali cambiamenti producono quali messaggi (tabella della specifica, R-05).

-- Toglie i promemoria vivi di un appuntamento, anche quelli già presi dal postino: se è in
-- tempo non lo manda (segna_inviata risponde false), altrimenti è già partito con l'appuntamento
-- ricontrollato un attimo prima. Chiamata solo dal trigger, che gira già come proprietario.
create function private.togli_promemoria(appuntamento uuid, motivo text)
returns void
language sql
set search_path = ''
as $$
  update private.coda_notifiche
  set stato = 'annullata', preso_il = null, presa = null, chiuso_il = now(), errore = motivo
  where appuntamento_id = appuntamento
    and stato in ('in_attesa', 'in_invio')
    and tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima');
$$;

-- Crea i promemoria di un appuntamento, in ora locale del salone: "il giorno prima alle 18:00"
-- parte dalla data locale, mai da inizio - 1 giorno (con l'ora legale sarebbe un'ora sbagliata,
-- R-11). Non crea quelli la cui ora è già passata. Le ore lette ora valgono per i promemoria
-- creati da qui in poi; quelli già in coda restano com'erano (R-20).
create function private.crea_promemoria(a public.appuntamenti)
returns void
language plpgsql
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  inizio timestamptz := lower(a.periodo);
  giorno_prima timestamptz;
  ora_prima timestamptz;
begin
  select * into imp from public.impostazioni_salone;
  giorno_prima := (((inizio at time zone imp.fuso_orario)::date - 1) + imp.ora_promemoria_giorno_prima)
                  at time zone imp.fuso_orario;
  ora_prima := inizio - make_interval(mins => imp.minuti_promemoria_prima);

  if giorno_prima > now() and giorno_prima < inizio then
    insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo, previsto_il)
    values (a.cliente_id, 'promemoria_giorno_prima', 'push', a.id, a.periodo, giorno_prima, giorno_prima);
  end if;
  if ora_prima > now() then
    insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo, previsto_il)
    values (a.cliente_id, 'promemoria_ora_prima', 'push', a.id, a.periodo, ora_prima, ora_prima);
  end if;
end;
$$;

create function private.accoda_notifiche()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tipo private.tipo_notifica;
  canale private.canale_notifica := 'push_o_email';
  promemoria boolean := false;
begin
  if tg_op = 'UPDATE' then
    -- Ogni cambiamento che conta (stato, orario, barbiere, cliente) toglie i promemoria in
    -- attesa; se l'appuntamento resta prenotato si ricreano sotto.
    perform private.togli_promemoria(new.id, 'appuntamento cambiato');
  end if;

  -- Nessun messaggio per chi non ha account (o non l'ha più) e per appuntamenti già iniziati
  -- (il salone che registra a posteriori).
  if new.cliente_id is null or lower(new.periodo) <= now() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.stato <> 'prenotato' then
      return null;
    end if;
    -- Lo spostamento del cliente annulla il vecchio (senza messaggio) e inserisce il nuovo con
    -- sostituisce_id: un solo messaggio, "spostata".
    tipo := case when new.sostituisce_id is not null then 'spostata' else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      -- spostato: il messaggio lo manda il nuovo appuntamento; account_eliminato: nessuno.
      when new.motivo_annullamento in ('spostato', 'account_eliminato') then
        return null;
      else
        -- salone, e ogni motivo futuro (chiusura, tappa 3): il cliente non se lo aspetta, quindi
        -- avviso sul telefono e per email (R-09, T2-11). Un motivo nuovo dimenticato qui avvisa
        -- comunque il cliente invece di tacere.
        tipo := 'annullata_dal_salone';
        canale := 'push_e_email';
    end case;
  elsif new.stato = 'prenotato' then
    if old.stato <> 'prenotato' or new.cliente_id is distinct from old.cliente_id then
      -- Riattivato dal salone, o passato a un altro cliente: per lui è una prenotazione nuova.
      tipo := 'confermata';
    else
      -- Cambio di orario o di barbiere deciso dal salone (tappa 3): come ogni avviso del salone,
      -- sul telefono e per email (T2-11, R-09).
      tipo := 'spostata';
      canale := 'push_e_email';
    end if;
    promemoria := true;
  else
    -- svolto, mancato, o cambi su un appuntamento già annullato: nessun messaggio.
    return null;
  end if;

  insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
  values (new.cliente_id, tipo, canale, new.id, new.periodo);
  if promemoria then
    perform private.crea_promemoria(new);
  end if;
  -- Sveglia il postino (le notifiche uguali nella stessa transazione arrivano una volta sola).
  perform pg_notify('coda_notifiche', '');
  return null;
end;
$$;

create trigger accoda_notifiche_inserimento
after insert on public.appuntamenti
for each row
when (new.cliente_id is not null)
execute function private.accoda_notifiche();

create trigger accoda_notifiche_aggiornamento
after update of stato, periodo, barbiere_id, cliente_id on public.appuntamenti
for each row
when (old.stato is distinct from new.stato
      or old.periodo is distinct from new.periodo
      or old.barbiere_id is distinct from new.barbiere_id
      or old.cliente_id is distinct from new.cliente_id)
execute function private.accoda_notifiche();

-- La coda di un profilo cancellato (eliminazione dell'account) sparisce con lui, nella stessa
-- transazione e dopo che elimina_account ha già bloccato il profilo.
create function private.togli_coda_del_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.coda_notifiche where destinatario_id = old.id;
  return null;
end;
$$;

create trigger togli_coda_del_profilo
after delete on public.profili
for each row
execute function private.togli_coda_del_profilo();

-- ---------------------------------------------------------------------------------------------
-- Il ruolo del postino: senza login nella migrazione (login e password li dà lo script dei
-- segreti sulla VPS), mai concesso ad authenticator, solo le sue funzioni (R-12).
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'postino') then
    create role postino nologin noinherit;
  end if;
end;
$$;
grant usage on schema private to postino;

-- Toglie indirizzi email e token da un testo di errore e lo accorcia.
create function private.pulisci_errore(testo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(
    regexp_replace(
      regexp_replace(coalesce(testo, ''), '[^[:space:]@<>"'']+@[^[:space:]@<>"'']+', '[email]', 'g'),
      'Expo(nent)?PushToken\[[^]]*\]', '[token]', 'g'),
    300);
$$;

-- Prende fino a "quanti" messaggi da spedire, li segna in invio con un identificativo di presa e
-- restituisce quello che serve a scriverli. Due postini insieme non prendono mai la stessa riga
-- (skip locked). Prima riprende le righe rimaste in invio da oltre 10 minuti (postino caduto a
-- metà: possono arrivare due volte, meglio di mai), contando il tentativo. Scarta, segnandoli
-- annullati con il motivo, i promemoria non più validi (appuntamento cambiato, preferenza spenta,
-- in ritardo di oltre 30 minuti sull'ora prevista, appuntamento già iniziato) e i messaggi senza
-- nessun modo di arrivare. Il canale si decide qui: push se il cliente ha telefoni registrati,
-- email se non ne ha (o sempre, per gli avvisi del salone).
-- Scarti e risultato sono due istruzioni: un telefono tolto proprio in mezzo può lasciare una
-- riga senza telefoni né email; il postino la chiude con segna_fallita(..., riprova => false).
create function private.prendi_lotto(quanti integer default 100)
returns table (
  id bigint,
  presa uuid,
  tipo private.tipo_notifica,
  appuntamento_id uuid,
  inizio timestamptz,
  fine timestamptz,
  servizio text,
  barbiere text,
  fuso_orario text,
  tentativi smallint,
  dispositivi jsonb,
  email text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  questa_presa uuid := gen_random_uuid();
  presi bigint[];
begin
  quanti := least(greatest(coalesce(quanti, 100), 1), 500);

  update private.coda_notifiche c
  set stato = case when c.tentativi + 1 >= 4 then 'fallita'::private.stato_notifica else 'in_attesa' end,
      tentativi = c.tentativi + 1,
      preso_il = null,
      presa = null,
      chiuso_il = case when c.tentativi + 1 >= 4 then now() end,
      errore = 'presa scaduta'
  where c.id in (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_invio' and x.preso_il < now() - interval '10 minutes'
    for update skip locked
  );

  with scelti as (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now()
    order by x.invia_dopo, x.id
    limit quanti
    for update skip locked
  ), aggiornati as (
    update private.coda_notifiche c
    set stato = 'in_invio', preso_il = now(), presa = questa_presa
    from scelti
    where c.id = scelti.id
    returning c.id
  )
  select coalesce(array_agg(aggiornati.id), '{}') into presi from aggiornati;

  if cardinality(presi) = 0 then
    return;
  end if;

  update private.coda_notifiche c
  set stato = 'annullata', preso_il = null, presa = null, chiuso_il = now(), errore = v.scarto
  from (
    select c2.id,
      case
        when p.id is null then 'destinatario assente'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id)
          then 'appuntamento cambiato'
        when c2.tipo = 'promemoria_giorno_prima' and not p.promemoria_giorno_prima then 'promemoria spento'
        when c2.tipo = 'promemoria_ora_prima' and not p.promemoria_ora_prima then 'promemoria spento'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (now() > c2.previsto_il + interval '30 minutes' or now() >= lower(c2.periodo_previsto))
          then 'promemoria in ritardo'
        when not exists (select 1 from public.dispositivi_notifiche d where d.utente_id = c2.destinatario_id)
             and (c2.canale = 'push' or nullif(u.email, '') is null)
          then 'nessun modo di recapito'
      end as scarto
    from private.coda_notifiche c2
    left join public.profili p on p.id = c2.destinatario_id
    left join public.appuntamenti a on a.id = c2.appuntamento_id
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi)
  ) v
  where c.id = v.id and v.scarto is not null;

  return query
  select c.id, c.presa, c.tipo, c.appuntamento_id, lower(c.periodo_previsto), upper(c.periodo_previsto),
         s.nome, b.nome, imp.fuso_orario, c.tentativi,
         coalesce(d.lista, '[]'::jsonb),
         case when c.canale = 'push_e_email' or (c.canale = 'push_o_email' and d.lista is null)
              then nullif(u.email, '') end
  from private.coda_notifiche c
  join public.appuntamenti a on a.id = c.appuntamento_id
  join public.servizi s on s.id = a.servizio_id
  join public.barbieri b on b.id = a.barbiere_id
  cross join public.impostazioni_salone imp
  left join auth.users u on u.id = c.destinatario_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('dispositivo_id', dn.id, 'token', dn.token) order by dn.ultimo_uso desc, dn.id) as lista
    from public.dispositivi_notifiche dn
    where dn.utente_id = c.destinatario_id
  ) d on true
  where c.id = any (presi) and c.stato = 'in_invio' and c.presa = questa_presa
  order by c.invia_dopo, c.id;
end;
$$;

-- Segna spedito un messaggio preso, con i ticket del servizio push (uno per telefono, da
-- controllare più tardi): [{"dispositivo_id": "...", "ticket": "..."}]. Restituisce false se la
-- riga non è più in invio con questa presa (presa scaduta e ripresa da un altro postino, o
-- promemoria tolto perché l'appuntamento è cambiato). Blocca prima i telefoni e poi la riga della
-- coda, come l'eliminazione dell'account (telefoni e poi coda): niente stalli, e i ticket di
-- telefoni tolti nel frattempo si ignorano invece di far fallire la chiamata.
create function private.segna_inviata(notifica_id bigint, presa uuid, ricevute jsonb default '[]'::jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  bloccati uuid[];
begin
  if ricevute is null or jsonb_typeof(ricevute) <> 'array' then
    raise exception 'Ricevute non valide: serve un array' using errcode = '22023';
  end if;

  select coalesce(array_agg(d.id), '{}') into bloccati
  from (
    select dn.id from public.dispositivi_notifiche dn
    where dn.id in (
      select r.dispositivo_id from jsonb_to_recordset(ricevute) as r (dispositivo_id uuid, ticket text)
    )
    order by dn.id
    for key share
  ) d;

  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now(), errore = null
  where c.id = segna_inviata.notifica_id and c.stato = 'in_invio' and c.presa = segna_inviata.presa;
  if not found then
    return false;
  end if;

  insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
  select r.ticket, segna_inviata.notifica_id, r.dispositivo_id
  from jsonb_to_recordset(ricevute) as r (dispositivo_id uuid, ticket text)
  where r.dispositivo_id = any (bloccati)
    and r.ticket ~ '^[A-Za-z0-9-]{1,100}$'
  on conflict (ticket) do nothing;
  return true;
end;
$$;

-- Segna fallito un tentativo. Con riprova (errori temporanei: 429, 5xx, rete) la riga torna in
-- attesa dopo 1, 5 e 15 minuti; al quarto tentativo, o senza riprova, è fallita.
-- Restituisce il nuovo stato (null se la riga non è più in invio con questa presa).
create function private.segna_fallita(notifica_id bigint, presa uuid, errore text, riprova boolean default true)
returns private.stato_notifica
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuovo private.stato_notifica;
begin
  update private.coda_notifiche c
  set tentativi = c.tentativi + 1,
      stato = case when coalesce(riprova, false) and c.tentativi + 1 < 4
                   then 'in_attesa'::private.stato_notifica else 'fallita' end,
      invia_dopo = case when coalesce(riprova, false) and c.tentativi + 1 < 4
                        then now() + make_interval(mins => (array[1, 5, 15])[c.tentativi + 1])
                        else c.invia_dopo end,
      preso_il = null,
      presa = null,
      chiuso_il = case when coalesce(riprova, false) and c.tentativi + 1 < 4 then null else now() end,
      errore = private.pulisci_errore(segna_fallita.errore)
  where c.id = segna_fallita.notifica_id and c.stato = 'in_invio' and c.presa = segna_fallita.presa
  returning c.stato into nuovo;
  return nuovo;
end;
$$;

-- Ticket da controllare: spediti da almeno 15 minuti e da meno di 24 ore (Expo tiene le
-- ricevute per un giorno). Al massimo 1000, quanti ne accetta una richiesta di ricevute.
create function private.ricevute_da_controllare(quante integer default 1000)
returns table (ticket text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.ticket from private.ricevute_push r
  where r.creata_il <= now() - interval '15 minutes'
    and r.creata_il > now() - interval '24 hours'
  order by r.creata_il, r.id
  limit least(greatest(coalesce(quante, 1000), 1), 1000);
$$;

-- Chiude una ricevuta controllata. Con togli_dispositivo (DeviceNotRegistered: l'app è stata
-- disinstallata) toglie anche il telefono.
create function private.chiudi_ricevuta(ticket text, togli_dispositivo boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispositivo uuid;
begin
  delete from private.ricevute_push r where r.ticket = chiudi_ricevuta.ticket
  returning r.dispositivo_id into dispositivo;
  if dispositivo is not null and coalesce(togli_dispositivo, false) then
    delete from public.dispositivi_notifiche where id = dispositivo;
  end if;
end;
$$;

-- Toglie un token che il servizio push ha rifiutato subito all'invio. Restituisce se c'era.
create function private.togli_token(token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.dispositivi_notifiche d where d.token = togli_token.token;
  return found;
end;
$$;

-- Pulizia (T2-08): messaggi chiusi dopo 30 giorni, ricevute dopo 24 ore, telefoni non registrati
-- di nuovo da 180 giorni. La chiama la pulizia notturna della VPS e può chiamarla il postino.
create function private.pulisci_notifiche()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  messaggi integer;
  ricevute integer;
  dispositivi integer;
begin
  delete from private.ricevute_push where creata_il < now() - interval '24 hours';
  get diagnostics ricevute = row_count;
  delete from private.coda_notifiche
  where chiuso_il < now() - interval '30 days' and stato in ('inviata', 'fallita', 'annullata');
  get diagnostics messaggi = row_count;
  delete from public.dispositivi_notifiche where ultimo_uso < now() - interval '180 days';
  get diagnostics dispositivi = row_count;
  -- Per sicurezza: righe di un destinatario che non c'è più (il trigger sul profilo le toglie già).
  delete from private.coda_notifiche c
  where not exists (select 1 from public.profili p where p.id = c.destinatario_id);
  return jsonb_build_object('messaggi', messaggi, 'ricevute', ricevute, 'dispositivi', dispositivi);
end;
$$;

-- Permessi: nessuna di queste funzioni dall'API; il postino solo le sue.
revoke all on function private.togli_promemoria(uuid, text) from public, anon, authenticated;
revoke all on function private.crea_promemoria(public.appuntamenti) from public, anon, authenticated;
revoke all on function private.accoda_notifiche() from public, anon, authenticated;
revoke all on function private.togli_coda_del_profilo() from public, anon, authenticated;
revoke all on function private.pulisci_errore(text) from public, anon, authenticated;
revoke all on function private.prendi_lotto(integer) from public, anon, authenticated;
revoke all on function private.segna_inviata(bigint, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.segna_fallita(bigint, uuid, text, boolean) from public, anon, authenticated;
revoke all on function private.ricevute_da_controllare(integer) from public, anon, authenticated;
revoke all on function private.chiudi_ricevuta(text, boolean) from public, anon, authenticated;
revoke all on function private.togli_token(text) from public, anon, authenticated;
revoke all on function private.pulisci_notifiche() from public, anon, authenticated;

grant execute on function private.prendi_lotto(integer) to postino;
grant execute on function private.segna_inviata(bigint, uuid, jsonb) to postino;
grant execute on function private.segna_fallita(bigint, uuid, text, boolean) to postino;
grant execute on function private.ricevute_da_controllare(integer) to postino;
grant execute on function private.chiudi_ricevuta(text, boolean) to postino;
grant execute on function private.togli_token(text) to postino;
grant execute on function private.pulisci_notifiche() to postino;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati (sostituisce quello della 0022): aggiunge i messaggi conservati.
-- Resta la versione 2: la 0022 e la 0023 escono insieme con la tappa 2.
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
