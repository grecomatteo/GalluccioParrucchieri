-- 0065 · Notifiche della fedeltà (tappa 4, PR 6; decisione T4-06).
--
-- "La carta è piena" al cliente e "Chi è venuto oggi?" al proprietario: i primi messaggi senza un
-- appuntamento, nella stessa coda degli altri (ADR 0005). Migrazione e postino si rilasciano insieme:
-- un postino vecchio chiude un tipo che non conosce come fallito.

-- ---------------------------------------------------------------------------------------------
-- Tipi, colonne, preferenze

alter type private.tipo_notifica add value if not exists 'premio_pronto';
alter type private.tipo_notifica add value if not exists 'fine_giornata';

alter table private.coda_notifiche
  alter column appuntamento_id drop not null,
  alter column periodo_previsto drop not null,
  add column premio_id uuid references public.premi (id) on delete cascade,
  add column giornata date;

-- Il confronto è sul testo: un valore appena aggiunto non si può usare come costante del tipo nella
-- stessa transazione (55P04).
alter table private.coda_notifiche
  drop constraint solo_push_promemoria_e_staff,
  add constraint solo_push_promemoria_e_staff check (
    (tipo::text in ('promemoria_giorno_prima', 'promemoria_ora_prima',
                    'staff_nuova', 'staff_spostata', 'staff_disdetta', 'premio_pronto')) = (canale = 'push')),
  -- Ogni tipo ha il suo oggetto e solo quello.
  add constraint oggetto_del_messaggio check (
    (appuntamento_id is not null) = (tipo::text not in ('premio_pronto', 'fine_giornata'))
    and (periodo_previsto is not null) = (appuntamento_id is not null)
    and (premio_id is not null) = (tipo::text = 'premio_pronto')
    and (giornata is not null) = (tipo::text = 'fine_giornata'));

-- Un messaggio per premio e uno per persona e giorno, anche con due postini insieme.
create unique index coda_notifiche_un_premio_idx on private.coda_notifiche (premio_id)
  where premio_id is not null;
create unique index coda_notifiche_una_giornata_idx on private.coda_notifiche (destinatario_id, giornata)
  where giornata is not null;

alter table public.profili
  add column avviso_premio boolean not null default true,
  add column avvisi_staff_fine_giornata boolean not null default true;
grant update (avviso_premio, avvisi_staff_fine_giornata) on table public.profili to authenticated;
comment on column public.profili.avviso_premio is
  'Notifica quando la carta fedeltà è piena (0065).';
comment on column public.profili.avvisi_staff_fine_giornata is
  'Per il proprietario: promemoria della giornata da confermare, notifica ed email (0065).';

-- ---------------------------------------------------------------------------------------------
-- Il premio pronto

-- La prima ora buona da "quando" in poi: mai tra le 21 e le 9, ora del salone.
create function private.fuori_silenzio(quando timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when x.locale::time >= '21:00' then (x.locale::date + 1 + time '09:00') at time zone x.fuso
    when x.locale::time < '09:00' then (x.locale::date + time '09:00') at time zone x.fuso
    else quando end
  from (select i.fuso_orario as fuso, quando at time zone i.fuso_orario as locale
        from public.impostazioni_salone i) x
$$;

-- Dieci minuti di attesa: una conferma corretta subito toglie il premio, e all'invio il messaggio si
-- scarta. Chi non ha l'app non riceve niente. Gira nella transazione che fa nascere il premio, con
-- la carta già bloccata: la coda viene per ultima nell'ordine dei lock.
create function private.accoda_premio_pronto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quando timestamptz := private.fuori_silenzio(now() + interval '10 minutes');
begin
  insert into private.coda_notifiche (destinatario_id, tipo, canale, premio_id, invia_dopo, previsto_il)
  select c.cliente_id, 'premio_pronto', 'push', new.id, quando, quando
  from public.carte c where c.id = new.carta_id and c.cliente_id is not null;
  return null;
end;
$$;

create trigger accoda_premio_pronto
after insert on public.premi
for each row when (new.stato = 'pronto')
execute function private.accoda_premio_pronto();

-- ---------------------------------------------------------------------------------------------
-- La giornata da confermare

-- Quanti appuntamenti di quel giorno, già finiti, aspettano la conferma: gli stessi che conta
-- giornate_da_confermare per il proprietario. Un appuntamento dura al massimo 12 ore: i confini
-- sulla fine servono all'indice di quelli da confermare.
create function private.da_confermare(giorno date, adesso timestamptz)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from public.appuntamenti a,
    (select giorno::timestamp at time zone i.fuso_orario as da,
            (giorno + 1)::timestamp at time zone i.fuso_orario as a
     from public.impostazioni_salone i) g
  where a.stato = 'prenotato' and upper(a.periodo) <= adesso
    and upper(a.periodo) > g.da and upper(a.periodo) < g.a + interval '12 hours'
    and lower(a.periodo) >= g.da and lower(a.periodo) < g.a
$$;

-- Una riga per proprietario quando la giornata è finita: dopo il più tardi tra l'ora scelta e la
-- fine dell'ultimo appuntamento, ed entro tre ore. Anche per ieri: un ultimo appuntamento che
-- passa la mezzanotte, o un'ora scelta alle 23, non fanno saltare il promemoria.
create function private.accoda_promemoria_conferma_alle(adesso timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  fuso text;
  ora time;
  oggi date;
  un_giorno date;
  finestra tstzrange;
  quando timestamptz;
  nate integer := 0;
  n integer;
begin
  select i.fuso_orario, i.ora_promemoria_conferma into fuso, ora from public.impostazioni_salone i;
  oggi := (adesso at time zone fuso)::date;
  foreach un_giorno in array array[oggi - 1, oggi] loop
    continue when adesso < (un_giorno + ora) at time zone fuso or private.da_confermare(un_giorno, adesso) = 0;
    finestra := tstzrange(un_giorno::timestamp at time zone fuso, (un_giorno + 1)::timestamp at time zone fuso);
    select greatest((un_giorno + ora) at time zone fuso, max(upper(a.periodo))) into quando
    from public.appuntamenti a
    where a.stato <> 'annullato' and a.periodo && finestra and lower(a.periodo) <@ finestra
      and a.barbiere_id = any (array(select b.id from public.barbieri b));
    continue when adesso < quando or adesso > quando + interval '3 hours';

    insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, previsto_il)
    select x.id, 'fine_giornata', 'push_e_email', un_giorno, quando
    from (
      -- Chi si sta eliminando si salta: altrimenti la riga resterebbe senza destinatario.
      select p.id from public.profili p
      where p.avvisi_staff_fine_giornata
        and p.id in (select r.utente_id from public.ruoli_utente r where r.ruolo = 'proprietario')
      order by p.id
      for key share skip locked
    ) x
    on conflict do nothing;
    get diagnostics n = row_count;
    nate := nate + n;
  end loop;
  return nate;
end;
$$;

-- Quella che chiama il postino, ogni 5 minuti.
create function private.accoda_promemoria_conferma()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.accoda_promemoria_conferma_alle(now())
$$;

revoke all on function private.fuori_silenzio(timestamptz), private.accoda_premio_pronto(),
  private.da_confermare(date, timestamptz), private.accoda_promemoria_conferma_alle(timestamptz),
  private.accoda_promemoria_conferma() from public, anon, authenticated;
grant execute on function private.accoda_promemoria_conferma() to postino;

-- ---------------------------------------------------------------------------------------------
-- Il postino. Dalla 0042: messaggi senza appuntamento, con quello che serve ai loro testi, e i
-- motivi per scartarli.

drop function private.prendi_lotto(integer);
create function private.prendi_lotto(quanti integer DEFAULT 100)
returns TABLE(id bigint, presa uuid, tipo private.tipo_notifica, appuntamento_id uuid, inizio timestamp with time zone, fine timestamp with time zone, servizio text, barbiere text, fuso_orario text, tentativi smallint, dispositivi jsonb, email text, salone_indirizzo text, salone_citta text, salone_telefono text, cliente text, serie jsonb, premio_id uuid, premio_timbri smallint, giornata date, da_confermare integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  questa_presa uuid := gen_random_uuid();
  presi bigint[];
  ora_buona timestamptz := private.fuori_silenzio(now());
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

  -- Una carta piena arrivata qui dopo le 21 (postino in ritardo, anche di pochi secondi) slitta alle
  -- 9 (0065). Si sposta l'ora, non si salta la riga: ferma in coda sembrerebbe un postino bloccato.
  if ora_buona > now() then
    update private.coda_notifiche c
    set invia_dopo = ora_buona, previsto_il = ora_buona
    where c.id in (
      select x.id from private.coda_notifiche x
      where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.premio_id is not null
      for update skip locked
    );
  end if;

  with scelti as (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now()
    -- 0042: a parità di ora (i messaggi di una chiusura nascono tutti insieme) prima chi non ha
    -- telefoni (l'email è il suo unico avviso), poi l'appuntamento più vicino: oltre il tetto delle
    -- email slittano a domani quelle di chi ha già la notifica e ha l'appuntamento più lontano.
    order by x.invia_dopo,
             x.push_fatta or exists (select 1 from public.dispositivi_notifiche d where d.utente_id = x.destinatario_id),
             lower(x.periodo_previsto), x.id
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
        -- Appuntamenti fissi (0036): un messaggio di serie creata o cambiata è superato se la serie
        -- nel frattempo è stata fermata o cambiata dalla prima data (parte il messaggio più nuovo).
        -- Scartato solo se alla serie non resta niente da fare: se il cambio o lo stop partono da
        -- una data futura, le date di prima ci sono e il cliente deve saperlo.
        when c2.tipo in ('serie_creata', 'serie_cambiata')
             and not exists (select 1 from public.appuntamenti x
                             where x.serie_id = a.serie_id and x.stato = 'prenotato' and lower(x.periodo) > now())
          then 'serie cambiata'
        -- Messaggi senza appuntamento (0065): la carta e la giornata si rileggono adesso.
        when c2.tipo = 'premio_pronto' and not p.avviso_premio then 'avviso spento'
        when c2.tipo = 'premio_pronto'
             and not exists (select 1 from public.premi r join public.carte k on k.id = r.carta_id
                             where r.id = c2.premio_id and r.stato = 'pronto' and k.cliente_id = c2.destinatario_id)
          then 'premio non più pronto'
        when c2.tipo = 'fine_giornata' and not p.avvisi_staff_fine_giornata then 'avviso spento'
        when c2.tipo = 'fine_giornata'
             and not exists (select 1 from public.ruoli_utente r
                             where r.utente_id = c2.destinatario_id and r.ruolo = 'proprietario')
          then 'non più dello staff'
        when c2.tipo = 'fine_giornata' and now() > c2.previsto_il + interval '3 hours' then 'promemoria in ritardo'
        when c2.tipo = 'fine_giornata' and private.da_confermare(c2.giornata, now()) = 0 then 'giornata già confermata'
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
                    'Un cliente') end,
         -- Cadenza e fine dell'appuntamento fisso, solo nei messaggi della serie (0036).
         case when c.tipo in ('serie_creata', 'serie_cambiata', 'serie_fermata') then
           (select jsonb_build_object('ogni_settimane', sa.ogni_settimane, 'fino_al', sa.fino_al)
            from public.serie_appuntamenti sa where sa.id = a.serie_id) end,
         c.premio_id, pr.timbri_spesi, c.giornata,
         case when c.giornata is not null then private.da_confermare(c.giornata, now()) end
  from private.coda_notifiche c
  -- Senza appuntamento nei messaggi della fedeltà (0065).
  left join public.appuntamenti a on a.id = c.appuntamento_id
  left join public.servizi s on s.id = a.servizio_id
  left join public.barbieri b on b.id = a.barbiere_id
  left join public.premi pr on pr.id = c.premio_id
  cross join public.impostazioni_salone imp
  left join auth.users u on u.id = c.destinatario_id
  left join public.profili pc on pc.id = a.cliente_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('dispositivo_id', dn.id, 'token', dn.token) order by dn.ultimo_uso desc, dn.id) as lista
    from public.dispositivi_notifiche dn
    where dn.utente_id = c.destinatario_id
  ) d on true
  where c.id = any (presi) and c.stato = 'in_invio' and c.presa = questa_presa
  order by c.invia_dopo, c.push_fatta or d.lista is not null, lower(c.periodo_previsto), c.id;
end;
$$;
revoke all on function private.prendi_lotto(integer) from public, anon, authenticated;
grant execute on function private.prendi_lotto(integer) to postino;

-- Dalla 0042: con il tetto pieno il promemoria di fine giornata rinuncia all'email.
create or replace function private.prenota_email(notifica_id bigint, presa uuid)
returns TABLE(esito text, riprova_il timestamp with time zone)
language plpgsql
security definer
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  oggi date;
  inizio_oggi timestamptz;
  domani timestamptz;
  riga record;
begin
  -- Un postino per volta conta e prenota: il conteggio e la scrittura stanno sotto lo stesso lock.
  -- Nessun'altra funzione prende questo lock, e qui si blocca solo la riga della coda: niente stalli
  -- con l'ordine telefoni → coda di segna_inviata e simili.
  perform pg_advisory_xact_lock(hashtext('private.prenota_email'));

  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;
  inizio_oggi := oggi::timestamp at time zone imp.fuso_orario;

  select c.email_inviata_il, c.previsto_il, lower(c.periodo_previsto) as inizio into riga
  from private.coda_notifiche c
  where c.id = prenota_email.notifica_id and c.stato = 'in_invio' and c.presa = prenota_email.presa
    and not c.email_fatta
  for update;
  if not found then
    return query select 'presa_non_valida'::text, null::timestamptz;
    return;
  end if;

  -- Nuovo tentativo dello stesso messaggio oggi: è già contato.
  if riga.email_inviata_il >= inizio_oggi then
    return query select 'invia'::text, null::timestamptz;
    return;
  end if;

  if private.email_inviate_il(oggi) >= imp.email_al_giorno then
    -- Domani alle 8, ora del salone (le 8 esistono anche nei giorni del cambio dell'ora).
    domani := ((oggi + 1)::timestamp + time '08:00') at time zone imp.fuso_orario;
    -- Si rinuncia all'email (il postino la chiude come non spedita e la riga per quello che è
    -- riuscito) se aspetta da tre giorni (tetto a zero, coda enorme), o se domani alle 8
    -- l'appuntamento sarà già iniziato: arriverebbe tardi, e consumerebbe il tetto di domani
    -- prima degli avvisi che servono. Senza telefoni la riga finisce fallita e il riepilogo della
    -- chiusura mette il cliente fra quelli da chiamare.
    -- Il promemoria di fine giornata non ha appuntamento: domani non serve più (0065).
    if riga.inizio is null or riga.previsto_il < now() - interval '3 days' or riga.inizio <= domani then
      return query select 'rinuncia'::text, null::timestamptz;
      return;
    end if;
    return query select 'domani'::text, domani;
    return;
  end if;

  update private.coda_notifiche c set email_inviata_il = now() where c.id = prenota_email.notifica_id;
  return query select 'invia'::text, null::timestamptz;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: le due preferenze nuove, il resto è la 0053.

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
        'avviso_premio', p.avviso_premio,
        'avvisi_staff_fine_giornata', p.avvisi_staff_fine_giornata,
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
