-- Agenda in tempo reale e notifiche ai barbieri (tappa 3, PR 4; T3-03, T3-11).
--
-- 1. Tempo reale: un trigger per istruzione su appuntamenti manda con realtime.send, sul canale
--    privato "agenda", un segnale senza dati personali ({giorni, barbieri}): l'agenda aperta
--    rilegge solo quel pezzo. Uno per istruzione, anche se cambia 200 righe (chiusure, serie).
--    Lo riceve solo lo staff (policy di sola lettura su realtime.messages), nessuno lo manda
--    dall'API, la pubblicazione supabase_realtime resta senza tabelle. Un invio fallito dà solo un
--    avviso (realtime.send lo intercetta): la prenotazione non fallisce mai per il segnale.
-- 2. Notifiche ai barbieri: staff_nuova, staff_spostata, staff_disdetta, solo push, solo per le
--    azioni del cliente stesso dall'app, all'account collegato al barbiere dell'appuntamento.
--    Preferenze sul profilo; il postino ricontrolla all'invio preferenza e collegamento.

-- ---------------------------------------------------------------------------------------------
-- Tempo reale

-- Chi è dello staff legge i messaggi del canale "agenda"; nessuna policy di scrittura, quindi
-- nessuno li manda dall'API (li manda solo il database). realtime.messages la crea il servizio
-- Realtime: in produzione esiste già (compose up prima delle migrazioni; se mancasse, la policy
-- non si crea e il controllo della guida di produzione lo trova). Le immagini di Postgres di
-- Supabase hanno comunque schema realtime e realtime.send, anche con il servizio spento: i
-- segnali finiscono in realtime.messages (o, senza la partizione del giorno, solo in un avviso
-- nel log) e nessuno li legge. Senza realtime.send il trigger non fa niente.
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists agenda_staff_legge on realtime.messages';
    execute $p$create policy agenda_staff_legge on realtime.messages
      for select to authenticated
      using (realtime.topic() = 'agenda' and extension = 'broadcast' and (select private.e_staff()))$p$;
  else
    raise notice 'realtime.messages non c''è (Realtime spento): policy del canale agenda non creata';
  end if;
end;
$$;

-- I giorni locali del salone che un appuntamento tocca (per un 23:30–00:30 anche il giorno dopo,
-- come li mostra agenda_salone). Al massimo 14: un periodo assurdo inserito dal server non fa
-- un segnale enorme.
create function private.giorni_del_periodo(p tstzrange, fuso text)
returns setof text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select to_char(d, 'YYYY-MM-DD')
  from generate_series(
    (lower(p) at time zone fuso)::date::timestamp,
    least((coalesce(upper(p) - interval '1 microsecond', lower(p)) at time zone fuso)::date,
          (lower(p) at time zone fuso)::date + 13)::timestamp,
    interval '1 day') d
$$;

revoke all on function private.giorni_del_periodo(tstzrange, text) from public, anon, authenticated;

-- Il segnale: giorni locali (vecchi e nuovi) e barbieri toccati dall'istruzione. Negli
-- aggiornamenti conta solo chi cambia qualcosa che l'agenda mostra.
create function private.segnala_agenda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fuso text;
  giorni text[];
  barbieri uuid[];
  attesa text;
begin
  if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then
    return null;
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  if tg_op = 'INSERT' then
    select array_agg(distinct g), array_agg(distinct n.barbiere_id)
    into giorni, barbieri
    from nuove n, private.giorni_del_periodo(n.periodo, fuso) g;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct g), array_agg(distinct v.barbiere_id)
    into giorni, barbieri
    from vecchie v, private.giorni_del_periodo(v.periodo, fuso) g;
  else
    with cambiate as (
      select v.periodo as periodo_vecchio, v.barbiere_id as barbiere_vecchio,
             n.periodo as periodo_nuovo, n.barbiere_id as barbiere_nuovo
      from vecchie v
      join nuove n on n.id = v.id
      where (v.stato, v.periodo, v.barbiere_id, v.servizio_id, v.cliente_id, v.cliente_senza_app_id,
             v.fuori_orario_ok)
            is distinct from
            (n.stato, n.periodo, n.barbiere_id, n.servizio_id, n.cliente_id, n.cliente_senza_app_id,
             n.fuori_orario_ok)
    ), toccati as (
      select periodo_vecchio as periodo, barbiere_vecchio as barbiere from cambiate
      union
      select periodo_nuovo, barbiere_nuovo from cambiate
    )
    select array_agg(distinct g), array_agg(distinct t.barbiere)
    into giorni, barbieri
    from toccati t, private.giorni_del_periodo(t.periodo, fuso) g;
  end if;
  if giorni is null then
    return null;
  end if;
  -- Attesa massima breve sul lock di realtime.messages: se Realtime sta togliendo una partizione
  -- (lock esclusivo sulla tabella madre) dietro una lettura lunga, per esempio il backup notturno,
  -- la prenotazione non resta in coda dietro di lui. realtime.send intercetta l'errore del timeout
  -- e lascia un avviso: il segnale si perde, la prenotazione no (l'app rilegge comunque ogni 60 s).
  attesa := current_setting('lock_timeout');
  perform set_config('lock_timeout', '200ms', true);
  perform realtime.send(jsonb_build_object('giorni', to_jsonb(giorni), 'barbieri', to_jsonb(barbieri)),
                        'cambio', 'agenda', true);
  perform set_config('lock_timeout', attesa, true);
  return null;
end;
$$;

revoke all on function private.segnala_agenda() from public, anon, authenticated;

create trigger segnala_agenda_inserimento
after insert on public.appuntamenti
referencing new table as nuove
for each statement execute function private.segnala_agenda();

create trigger segnala_agenda_aggiornamento
after update on public.appuntamenti
referencing old table as vecchie new table as nuove
for each statement execute function private.segnala_agenda();

create trigger segnala_agenda_cancellazione
after delete on public.appuntamenti
referencing old table as vecchie
for each statement execute function private.segnala_agenda();

-- ---------------------------------------------------------------------------------------------
-- Notifiche ai barbieri: tipi e preferenze

alter type private.tipo_notifica add value if not exists 'staff_nuova';
alter type private.tipo_notifica add value if not exists 'staff_spostata';
alter type private.tipo_notifica add value if not exists 'staff_disdetta';

-- Promemoria e notifiche ai barbieri escono solo come notifica, gli altri messaggi anche per email.
-- Il confronto è sul testo: i valori appena aggiunti non si possono usare come costanti del tipo
-- nella stessa transazione (55P04).
alter table private.coda_notifiche drop constraint promemoria_solo_push;
alter table private.coda_notifiche add constraint solo_push_promemoria_e_staff check (
  (tipo::text in ('promemoria_giorno_prima', 'promemoria_ora_prima',
                  'staff_nuova', 'staff_spostata', 'staff_disdetta')) = (canale = 'push'));

-- Accese di partenza; le cambia il barbiere da "Il mio account". Solo notifica, mai email.
alter table public.profili
  add column avvisi_staff_prenotazioni boolean not null default true,
  add column avvisi_staff_modifiche boolean not null default true;
grant update (avvisi_staff_prenotazioni, avvisi_staff_modifiche) on table public.profili to authenticated;

comment on column public.profili.avvisi_staff_prenotazioni is
  'Per lo staff: avviso quando un cliente prenota un appuntamento con il suo barbiere (0034).';
comment on column public.profili.avvisi_staff_modifiche is
  'Per lo staff: avviso quando un cliente sposta o disdice un appuntamento con il suo barbiere (0034).';

-- Un avviso all'account collegato al barbiere, se c'è, se non è chi ha agito e se l'avviso è
-- acceso (il postino lo ricontrolla all'invio). Solo push. Il periodo è quello che il messaggio
-- racconta: il nuovo per "nuova" e "spostata", il vecchio per "disdetta".
create function private.accoda_avviso_staff(
  p_tipo private.tipo_notifica,
  p_barbiere uuid,
  p_appuntamento uuid,
  p_periodo tstzrange,
  p_autore uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  destinatario uuid;
begin
  select ab.utente_id into destinatario from private.account_barbieri ab where ab.barbiere_id = p_barbiere;
  if destinatario is null or destinatario = p_autore or lower(p_periodo) <= now() then
    return;
  end if;
  if not exists (
    select 1 from public.profili p
    where p.id = destinatario
      and case when p_tipo = 'staff_nuova' then p.avvisi_staff_prenotazioni else p.avvisi_staff_modifiche end
  ) then
    return;
  end if;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
  values (destinatario, p_tipo, 'push', p_appuntamento, p_periodo);
end;
$$;

revoke all on function private.accoda_avviso_staff(private.tipo_notifica, uuid, uuid, tstzrange, uuid)
  from public, anon, authenticated;

-- Solo le azioni del cliente stesso dall'app (auth.uid() = cliente): prenota, sposta, disdice.
-- Lo staff, il server e le pulizie non avvisano nessuno. Lo spostamento del cliente crea una riga
-- nuova (sostituisce_id): con lo stesso barbiere "spostata", tra due barbieri "disdetta" al primo
-- (sull'appuntamento vecchio) e "nuova" al secondo.
create function private.accoda_avvisi_staff(vecchio public.appuntamenti, nuovo public.appuntamenti)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  prima public.appuntamenti;
begin
  if utente is null or nuovo.cliente_id is distinct from utente then
    return;
  end if;
  if vecchio.id is null then
    if nuovo.stato <> 'prenotato' then
      return;
    end if;
    if nuovo.sostituisce_id is null then
      perform private.accoda_avviso_staff('staff_nuova', nuovo.barbiere_id, nuovo.id, nuovo.periodo, utente);
      return;
    end if;
    select * into prima from public.appuntamenti x where x.id = nuovo.sostituisce_id;
    if prima.barbiere_id = nuovo.barbiere_id then
      perform private.accoda_avviso_staff('staff_spostata', nuovo.barbiere_id, nuovo.id, nuovo.periodo, utente);
    else
      if prima.id is not null then
        perform private.accoda_avviso_staff('staff_disdetta', prima.barbiere_id, prima.id, prima.periodo, utente);
      end if;
      perform private.accoda_avviso_staff('staff_nuova', nuovo.barbiere_id, nuovo.id, nuovo.periodo, utente);
    end if;
  elsif vecchio.stato = 'prenotato' and nuovo.stato = 'annullato'
        and nuovo.motivo_annullamento = 'disdetta_cliente' then
    perform private.accoda_avviso_staff('staff_disdetta', vecchio.barbiere_id, nuovo.id, vecchio.periodo, utente);
  end if;
end;
$$;

revoke all on function private.accoda_avvisi_staff(public.appuntamenti, public.appuntamenti)
  from public, anon, authenticated;

-- Come la 0033, più la chiamata alle notifiche ai barbieri all'inizio.
create or replace function private.accoda_notifiche()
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
  -- Le notifiche ai barbieri (0034), prima dei ritorni anticipati dei messaggi al cliente.
  perform private.accoda_avvisi_staff(case when tg_op = 'UPDATE' then old end, new);

  if tg_op = 'UPDATE' then
    perform private.togli_promemoria(new.id, 'appuntamento cambiato');

    if old.stato = 'prenotato' and old.cliente_id is not null
       and new.cliente_id is distinct from old.cliente_id and lower(old.periodo) > now() then
      insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
      values (old.cliente_id, 'annullata_dal_salone', 'push_e_email', old.id, old.periodo);
      perform pg_notify('coda_notifiche', '');
    end if;
  end if;

  if new.cliente_id is null or lower(new.periodo) <= now() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.stato <> 'prenotato' then
      return null;
    end if;
    tipo := case when new.sostituisce_id is not null then 'spostata' else 'confermata' end;
    promemoria := true;
  elsif old.stato = 'prenotato' and new.stato = 'annullato' then
    case
      when new.motivo_annullamento = 'disdetta_cliente' then
        tipo := 'disdetta';
      when new.motivo_annullamento in ('spostato', 'account_eliminato') then
        return null;
      else
        tipo := 'annullata_dal_salone';
        canale := 'push_e_email';
    end case;
  elsif new.stato = 'prenotato' then
    if old.stato = 'mancato' and new.cliente_id is not distinct from old.cliente_id
       and new.periodo is not distinct from old.periodo
       and new.barbiere_id is not distinct from old.barbiere_id then
      -- "Era venuto": il cliente l'aveva già, nessun messaggio; tornano solo i promemoria.
      tipo := null;
    elsif old.stato <> 'prenotato' or new.cliente_id is distinct from old.cliente_id then
      tipo := 'confermata';
    elsif new.servizio_id is distinct from old.servizio_id then
      -- Il salone ha cambiato il servizio (con o senza orario): un solo messaggio, col servizio.
      tipo := 'modificata_dal_salone';
      canale := 'push_e_email';
    else
      tipo := 'spostata';
      canale := 'push_e_email';
    end if;
    promemoria := true;
  else
    return null;
  end if;

  if tipo is not null then
    insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto)
    values (new.cliente_id, tipo, canale, new.id, new.periodo);
  end if;
  if promemoria then
    perform private.crea_promemoria(new);
  end if;
  perform pg_notify('coda_notifiche', '');
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lotto del postino

-- Come la 0033, più: le notifiche ai barbieri si scartano se la preferenza è spenta o l'account
-- non è più collegato a quella scheda con un ruolo; colonna nuova cliente (nome breve, solo per
-- le notifiche ai barbieri). Cambia il tipo restituito: si ricrea.
drop function private.prendi_lotto(integer);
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
  email text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text,
  cliente text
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
  set stato = case when c.tentativi + 1 < 4 then 'in_attesa'::private.stato_notifica
                   when c.push_fatta or c.email_fatta then 'inviata'
                   else 'fallita' end,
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
        -- Conferme, spostamenti e modifiche del salone (0033) raccontano un orario: se l'appuntamento è stato annullato,
        -- spostato o è passato a un altro cliente, il messaggio giusto è un altro (già in coda).
        when c2.tipo in ('confermata', 'spostata', 'modificata_dal_salone')
             and (a.stato is distinct from 'prenotato' or a.periodo is distinct from c2.periodo_previsto
                  or a.cliente_id is distinct from c2.destinatario_id
                  -- Un cambio del solo servizio lascia uguale l'orario: lo dice il messaggio più
                  -- nuovo dello stesso appuntamento, che legge già il servizio di adesso (0033).
                  or exists (select 1 from private.coda_notifiche n
                             where n.appuntamento_id = c2.appuntamento_id
                               and n.destinatario_id = c2.destinatario_id
                               and n.tipo in ('confermata', 'spostata', 'modificata_dal_salone')
                               and n.id > c2.id))
          then 'appuntamento cambiato'
        -- Notifiche ai barbieri (0034): "nuova" e "spostata" raccontano un orario; se nel frattempo
        -- lo staff ha annullato o spostato l'appuntamento (e le azioni dello staff non avvisano),
        -- o il cliente ha eliminato l'account, il messaggio è falso. Solo l'inizio: un cambio di
        -- servizio del salone non lo invalida. La disdetta racconta l'appuntamento vecchio e parte.
        when c2.tipo in ('staff_nuova', 'staff_spostata')
             and (a.stato is distinct from 'prenotato' or lower(a.periodo) is distinct from lower(c2.periodo_previsto))
          then 'appuntamento cambiato'
        -- Notifiche ai barbieri (0034): preferenza spenta, o l'account non è più collegato a quella
        -- scheda con un ruolo (accesso tolto, scheda passata a un altro).
        when c2.tipo = 'staff_nuova' and not p.avvisi_staff_prenotazioni then 'avviso spento'
        when c2.tipo in ('staff_spostata', 'staff_disdetta') and not p.avvisi_staff_modifiche then 'avviso spento'
        when c2.tipo in ('staff_nuova', 'staff_spostata', 'staff_disdetta')
             and not exists (select 1 from private.account_barbieri ab
                             join public.ruoli_utente r on r.utente_id = ab.utente_id
                             where ab.utente_id = c2.destinatario_id and ab.barbiere_id = a.barbiere_id)
          then 'non più dello staff'
        when c2.tipo = 'promemoria_giorno_prima' and not p.promemoria_giorno_prima then 'promemoria spento'
        when c2.tipo = 'promemoria_ora_prima' and not p.promemoria_ora_prima then 'promemoria spento'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (now() > c2.previsto_il + interval '30 minutes' or now() >= lower(c2.periodo_previsto))
          then 'promemoria in ritardo'
        -- Un postino rimasto fermo per ore non manda "confermata" per un appuntamento già iniziato.
        when not c2.push_fatta and not c2.email_fatta and now() >= lower(c2.periodo_previsto)
          then 'appuntamento passato'
        when not c2.push_fatta and not c2.email_fatta
             and not exists (select 1 from public.dispositivi_notifiche d where d.utente_id = c2.destinatario_id)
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

  -- Un canale già fatto e l'altro non più possibile (telefoni tolti, email assente): la riga è
  -- arrivata per la parte che poteva, si chiude come inviata con l'errore che aveva.
  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now()
  from (
    select c2.id from private.coda_notifiche c2
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi) and c2.stato = 'in_invio' and c2.presa = questa_presa
      and (c2.push_fatta or c2.email_fatta)
      and (c2.push_fatta or not exists (select 1 from public.dispositivi_notifiche d
                                        where d.utente_id = c2.destinatario_id))
      and (c2.email_fatta or nullif(u.email, '') is null)
  ) v
  where c.id = v.id;

  return query
  select c.id, c.presa, c.tipo, c.appuntamento_id, lower(c.periodo_previsto), upper(c.periodo_previsto),
         s.nome, b.nome, imp.fuso_orario, c.tentativi,
         case when c.push_fatta then '[]'::jsonb else coalesce(d.lista, '[]'::jsonb) end,
         case when c.email_fatta then null
              when c.canale = 'push_e_email' or (c.canale = 'push_o_email' and d.lista is null)
              then nullif(u.email, '') end,
         imp.indirizzo, imp.citta, imp.telefono,
         -- Il nome breve del cliente solo nelle notifiche ai barbieri ("Marco R."), mai negli altri.
         case when c.tipo in ('staff_nuova', 'staff_spostata', 'staff_disdetta') then
           coalesce(nullif(concat_ws(' ', btrim(pc.nome), upper(left(nullif(btrim(pc.cognome), ''), 1)) || '.'), ''),
                    'Un cliente') end
  from private.coda_notifiche c
  join public.appuntamenti a on a.id = c.appuntamento_id
  join public.servizi s on s.id = a.servizio_id
  join public.barbieri b on b.id = a.barbiere_id
  cross join public.impostazioni_salone imp
  left join auth.users u on u.id = c.destinatario_id
  left join public.profili pc on pc.id = a.cliente_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('dispositivo_id', dn.id, 'token', dn.token) order by dn.ultimo_uso desc, dn.id) as lista
    from public.dispositivi_notifiche dn
    where dn.utente_id = c.destinatario_id
  ) d on true
  where c.id = any (presi) and c.stato = 'in_invio' and c.presa = questa_presa
  order by c.invia_dopo, c.id;
end;
$$;

revoke all on function private.prendi_lotto(integer) from public, anon, authenticated;
grant execute on function private.prendi_lotto(integer) to postino;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati

-- Come la 0037, più le due preferenze delle notifiche ai barbieri tra quelle del profilo.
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
