-- 0086 · Avvisi nella coda (T5-04, T5-05).
--
-- Il motore (0084) mette in coda anche la spedizione, e il postino manda gli avvisi dopo i messaggi
-- di servizio: stessa coda, due corsie. Le email degli avvisi hanno un tetto loro e non tolgono
-- posto alle conferme. Migrazione e postino si rilasciano insieme: un postino vecchio chiude un tipo
-- che non conosce come fallito.
--
-- Ordine dei lock: motore → avvisi → profili (key share) → avvisi_ricevuti → coda.

-- ---------------------------------------------------------------------------------------------
-- Tipo, colonna, indici

alter type private.tipo_notifica add value if not exists 'avviso';

-- Il confronto è sul testo, come nella 0065: il valore nuovo non si può usare nella stessa transazione.
alter table private.coda_notifiche
  add column avviso_ricevuto_id uuid references public.avvisi_ricevuti (id) on delete cascade,
  drop constraint solo_push_promemoria_e_staff,
  add constraint solo_push_promemoria_e_staff check (
    case when tipo::text = 'avviso' then canale in ('push', 'push_o_email')
    else (tipo::text in ('promemoria_giorno_prima', 'promemoria_ora_prima',
                         'staff_nuova', 'staff_spostata', 'staff_disdetta', 'premio_pronto')) = (canale = 'push') end),
  drop constraint oggetto_del_messaggio,
  add constraint oggetto_del_messaggio check (
    (appuntamento_id is not null) = (tipo::text not in ('premio_pronto', 'fine_giornata', 'avviso'))
    and (periodo_previsto is not null) = (appuntamento_id is not null)
    and (premio_id is not null) = (tipo::text = 'premio_pronto')
    and (giornata is not null) = (tipo::text = 'fine_giornata')
    and (avviso_ricevuto_id is not null) = (tipo::text = 'avviso'));

create unique index coda_notifiche_un_avviso_idx on private.coda_notifiche (avviso_ricevuto_id)
  where avviso_ricevuto_id is not null;

-- Due corsie: cercare i messaggi di servizio non scorre migliaia di avvisi in attesa.
drop index private.coda_notifiche_da_inviare_idx;
create index coda_notifiche_servizio_da_inviare_idx on private.coda_notifiche (invia_dopo, id)
  where stato = 'in_attesa' and avviso_ricevuto_id is null;
create index coda_notifiche_avvisi_da_inviare_idx on private.coda_notifiche (invia_dopo, id)
  where stato = 'in_attesa' and avviso_ricevuto_id is not null;

-- ---------------------------------------------------------------------------------------------
-- Tetti delle email

create function private.email_di_servizio_il(giorno date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with giorno_locale as (
    select giorno::timestamp at time zone i.fuso_orario as da,
           (giorno + 1)::timestamp at time zone i.fuso_orario as a
    from public.impostazioni_salone i
  )
  -- "filter" e non una condizione: con le statistiche vecchie Postgres sceglierebbe l'indice degli
  -- avvisi e li scorrerebbe tutti, a ogni email.
  select ((select count(*) filter (where c.avviso_ricevuto_id is null)
           from private.coda_notifiche c, giorno_locale g
           where c.email_inviata_il >= g.da and c.email_inviata_il < g.a)
        + (select count(*) from private.avvisi_inattivita v, giorno_locale g
           where v.email_inviata_il >= g.da and v.email_inviata_il < g.a))::integer
$$;

comment on function private.email_di_servizio_il(date) is
  'Email del giorno senza quelle degli avvisi (0086): il conto del tetto email_al_giorno. email_inviate_il resta il totale, per gli avvisi e per la quota di Sweego.';

-- Come la 0065, con il ramo degli avvisi.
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
  tutte integer;
begin
  -- Un postino per volta conta e prenota: il conteggio e la scrittura stanno sotto lo stesso lock.
  -- Nessun'altra funzione prende questo lock, e qui si blocca solo la riga della coda: niente stalli
  -- con l'ordine telefoni → coda di segna_inviata e simili.
  perform pg_advisory_xact_lock(hashtext('private.prenota_email'));

  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;
  inizio_oggi := oggi::timestamp at time zone imp.fuso_orario;

  select c.email_inviata_il, c.previsto_il, lower(c.periodo_previsto) as inizio,
         c.avviso_ricevuto_id, r.scade_il
  into riga
  from private.coda_notifiche c
  left join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
  where c.id = prenota_email.notifica_id and c.stato = 'in_invio' and c.presa = prenota_email.presa
    and not c.email_fatta
  for update of c;
  if not found then
    return query select 'presa_non_valida'::text, null::timestamptz;
    return;
  end if;

  -- Nuovo tentativo dello stesso messaggio oggi: è già contato.
  if riga.email_inviata_il >= inizio_oggi then
    return query select 'invia'::text, null::timestamptz;
    return;
  end if;

  -- Gli avvisi hanno il loro tetto, e si fermano anche quando è pieno quello di tutti (0086, T5-04).
  if riga.avviso_ricevuto_id is not null then
    tutte := private.email_inviate_il(oggi);
    if tutte >= imp.email_al_giorno
       or tutte - private.email_di_servizio_il(oggi) >= imp.email_promozionali_al_giorno then
      -- Domani alle 9 e non alle 8: prima è ora di silenzio.
      domani := ((oggi + 1)::timestamp + time '09:00') at time zone imp.fuso_orario;
      if imp.email_promozionali_al_giorno = 0 or riga.scade_il <= domani then
        return query select 'rinuncia'::text, null::timestamptz;
      else
        return query select 'domani'::text, domani;
      end if;
      return;
    end if;
  elsif private.email_di_servizio_il(oggi) >= imp.email_al_giorno then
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

-- Come la 0044: gli avvisi ai clienti non tolgono posto a quelli di inattività.
create or replace function private.prendi_avvisi_inattivita(quanti integer)
returns table (
  utente_id uuid,
  presa uuid,
  email text,
  nome text,
  cancellazione_dal timestamptz,
  tentativi integer,
  fuso_orario text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  inizio_oggi timestamptz;
  posti integer;
begin
  -- Lo stesso lock di prenota_email: conteggio e prenotazione insieme, con qualsiasi postino.
  perform pg_advisory_xact_lock(hashtext('private.prenota_email'));
  select * into imp from public.impostazioni_salone;
  inizio_oggi := (now() at time zone imp.fuso_orario)::date::timestamp at time zone imp.fuso_orario;
  posti := greatest(0, imp.email_al_giorno / 2
                       - private.email_di_servizio_il((now() at time zone imp.fuso_orario)::date));

  return query
  with pronti as (
    -- skip locked: due postini non si aspettano e non prendono la stessa riga.
    select v.utente_id, v.attivita_il from private.avvisi_inattivita v
    where (v.stato = 'in_attesa' and v.invia_dopo <= now())
       or (v.stato = 'in_invio' and v.preso_il < now() - interval '10 minutes')
    order by v.invia_dopo, v.utente_id
    limit least(greatest(coalesce(quanti, 0), 0), 20, posti)
    for update skip locked
  ),
  controllati as (
    select p.utente_id,
      coalesce(private.ultima_attivita(p.utente_id) > p.attivita_il, true)
        or private.account_staff(p.utente_id) as tornato
    from pronti p
  ),
  tolti as (
    delete from private.avvisi_inattivita v
    using controllati c
    where v.utente_id = c.utente_id and c.tornato
  ),
  presi as (
    update private.avvisi_inattivita v
    set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid(),
        tentativi = v.tentativi + 1,
        cancellazione_dal = greatest(v.cancellazione_dal,
          now() + (select x.preavviso from private.tempi_inattivita() x)),
        email_inviata_il = case when v.email_inviata_il >= inizio_oggi then v.email_inviata_il else now() end
    from controllati c
    where v.utente_id = c.utente_id and not c.tornato
    returning v.utente_id, v.presa, v.cancellazione_dal, v.tentativi
  )
  select p.utente_id, p.presa,
    case when u.email_confirmed_at is not null then nullif(u.email, '') end,
    coalesce(pr.nome, ''), p.cancellazione_dal, p.tentativi,
    s.fuso_orario, s.indirizzo, s.citta, s.telefono
  from presi p
  join auth.users u on u.id = p.utente_id
  left join public.profili pr on pr.id = p.utente_id
  cross join public.impostazioni_salone s;
end;
$$;

-- Come prima, con il conto del solo servizio: è quello che decide se l'avviso della chiusura parte oggi.
create or replace function public.anteprima_chiusura(barbiere_id uuid, inizio timestamptz, fine timestamptz)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  intervallo tstzrange;
  imp public.impostazioni_salone;
  oggi date;
  riprova timestamptz;
  restano integer;
  risultato json;
begin
  perform private.solo_proprietario();
  intervallo := private.periodo_chiusura(anteprima_chiusura.barbiere_id, inizio, fine);
  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;
  riprova := ((oggi + 1)::timestamp + time '08:00') at time zone imp.fuso_orario;
  restano := greatest(0, imp.email_al_giorno - private.email_di_servizio_il(oggi));

  with coinvolti as (
    select a.id, a.barbiere_id, lower(a.periodo) as da, upper(a.periodo) as a_ora, s.nome as servizio,
           b.nome as barbiere, a.cliente_id is not null as app,
           case when a.cliente_id is not null then private.nome_breve(p.nome, p.cognome)
                else private.nome_breve(k.nome, k.cognome) end as cliente,
           a.cliente_id is not null and nullif(u.email, '') is not null as con_email,
           a.cliente_id is not null
             and exists (select 1 from public.dispositivi_notifiche d where d.utente_id = a.cliente_id) as telefono
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    join public.barbieri b on b.id = a.barbiere_id
    left join public.profili p on p.id = a.cliente_id
    left join auth.users u on u.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
    where a.stato = 'prenotato' and lower(a.periodo) > now() and a.periodo && intervallo
      and (anteprima_chiusura.barbiere_id is null or a.barbiere_id = anteprima_chiusura.barbiere_id)
  ), in_fila as (
    select c.*,
           case when c.con_email then row_number() over (partition by c.con_email order by c.telefono, c.da, c.id) end as posto
    from coinvolti c
  ), con_avviso as (
    select f.*,
           f.con_email and f.posto <= restano as email_oggi,
           f.con_email and f.posto > restano and f.da > riprova as email_domani,
           case
             when f.telefono then 'notifica'
             when f.con_email and f.posto <= restano then 'email'
             when f.con_email and f.da > riprova then 'email_domani'
             else 'nessuno'
           end as avviso
    from in_fila f
  )
  select json_build_object(
    'appuntamenti', coalesce(json_agg(json_build_object(
        'id', c.id, 'barbiere_id', c.barbiere_id, 'barbiere', c.barbiere, 'inizio', c.da, 'fine', c.a_ora,
        'servizio', c.servizio, 'cliente', c.cliente, 'con_app', c.app, 'avviso', c.avviso)
        order by c.da, c.id), '[]'::json),
    'totale', count(*),
    'con_app', count(*) filter (where c.app),
    'senza_app', count(*) filter (where not c.app),
    'email', count(*) filter (where c.con_email),
    'email_oggi', count(*) filter (where c.email_oggi),
    'email_domani', count(*) filter (where c.email_domani),
    'da_chiamare', count(*) filter (where c.avviso = 'nessuno'))
  into risultato
  from con_avviso c;
  return risultato;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- La presa del lotto: come la 0068, con la corsia degli avvisi. Le colonne nuove chiedono di rifarla.

drop function private.prendi_lotto(integer);
create function private.prendi_lotto(quanti integer DEFAULT 100)
returns TABLE(id bigint, presa uuid, tipo private.tipo_notifica, appuntamento_id uuid, inizio timestamp with time zone, fine timestamp with time zone, servizio text, barbiere text, fuso_orario text, tentativi smallint, dispositivi jsonb, email text, salone_indirizzo text, salone_citta text, salone_telefono text, cliente text, serie jsonb, premio_id uuid, premio_timbri smallint, giornata date, da_confermare integer, avviso_ricevuto_id uuid, titolo text, testo text, azione text, scade_il timestamp with time zone, gettone uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  questa_presa uuid := gen_random_uuid();
  presi bigint[];
  avvisi bigint[];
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
  -- Lo stesso un avviso (0086): se alle 9 non vale più, si scarta allora.
  if ora_buona > now() then
    update private.coda_notifiche c
    set invia_dopo = ora_buona, previsto_il = ora_buona
    where c.id in (
      select x.id from private.coda_notifiche x
      where x.stato = 'in_attesa' and x.invia_dopo <= now()
        and (x.premio_id is not null or x.avviso_ricevuto_id is not null)
      for update skip locked
    );
  end if;

  with scelti as (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.avviso_ricevuto_id is null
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

  -- Gli avvisi solo nei posti che restano (0086): mille avvisi delle 9:00 non passano davanti alla
  -- conferma di chi prenota alle 9:01.
  if cardinality(presi) < quanti then
    with scelti as (
      select x.id from private.coda_notifiche x
      where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.avviso_ricevuto_id is not null
      order by x.invia_dopo, x.id
      limit quanti - cardinality(presi)
      for update skip locked
    ), aggiornati as (
      update private.coda_notifiche c
      set stato = 'in_invio', preso_il = now(), presa = questa_presa
      from scelti
      where c.id = scelti.id
      returning c.id
    )
    select coalesce(array_agg(aggiornati.id), '{}') into avvisi from aggiornati;
    presi := presi || avvisi;
  end if;

  if cardinality(presi) = 0 then
    return;
  end if;

  -- Se un canale era già arrivato (0068), il messaggio il destinatario l'ha avuto: si rinuncia solo
  -- all'altro canale, e la riga resta "inviata" anche nello scarico dei suoi dati.
  update private.coda_notifiche c
  set stato = case when c.push_fatta or c.email_fatta then 'inviata'::private.stato_notifica
                   else 'annullata' end,
      preso_il = null, presa = null, chiuso_il = now(), errore = v.scarto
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
        -- Avvisi ai clienti (0086): tutto quello che può essere cambiato da quando il motore li ha scelti.
        when c2.tipo = 'avviso' and now() >= r.scade_il then 'avviso scaduto'
        when c2.tipo = 'avviso' and v.stato = 'annullato' then 'avviso annullato'
        when c2.tipo = 'avviso' and not pronto.attivo then 'avviso spento'
        when c2.tipo = 'avviso'
             and not (p.consenso_promozioni
                      and (p.consenso_abitudini or not coalesce(r.automatico = 'assenza' or v.a_chi <> 'tutti', false)))
          then 'consenso tolto'
        when c2.tipo = 'avviso' and u.email_confirmed_at is null then 'indirizzo non confermato'
        when c2.tipo = 'avviso' and r.letto_il is not null then 'avviso già letto'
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
    left join public.avvisi_ricevuti r on r.id = c2.avviso_ricevuto_id
    left join public.avvisi v on v.id = r.avviso_id
    left join public.avvisi_automatici pronto on pronto.tipo = r.automatico
    where c2.id = any (presi)
  ) v
  where c.id = v.id and v.scarto is not null;

  -- Un canale già fatto e l'altro non più possibile (telefoni tolti, email assente): la riga è
  -- arrivata per la parte che poteva, si chiude come inviata con l'errore che aveva. Una riga solo
  -- push già arrivata non ha altro da fare, anche se la persona ha un indirizzo (0086).
  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now()
  from (
    select c2.id from private.coda_notifiche c2
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi) and c2.stato = 'in_invio' and c2.presa = questa_presa
      and (c2.push_fatta or c2.email_fatta)
      and (c2.push_fatta or not exists (select 1 from public.dispositivi_notifiche d
                                        where d.utente_id = c2.destinatario_id))
      and (c2.email_fatta or c2.canale = 'push' or nullif(u.email, '') is null)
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
         case when c.giornata is not null then private.da_confermare(c.giornata, now()) end,
         c.avviso_ricevuto_id, av.titolo, av.testo, av.azione, av.scade_il, g.gettone
  from private.coda_notifiche c
  -- Senza appuntamento nei messaggi della fedeltà (0065).
  left join public.appuntamenti a on a.id = c.appuntamento_id
  left join public.servizi s on s.id = a.servizio_id
  left join public.barbieri b on b.id = a.barbiere_id
  left join public.premi pr on pr.id = c.premio_id
  left join public.avvisi_ricevuti av on av.id = c.avviso_ricevuto_id
  left join private.disiscrizioni g on c.avviso_ricevuto_id is not null and g.cliente_id = c.destinatario_id
  cross join public.impostazioni_salone imp
  left join auth.users u on u.id = c.destinatario_id
  left join public.profili pc on pc.id = a.cliente_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('dispositivo_id', dn.id, 'token', dn.token) order by dn.ultimo_uso desc, dn.id) as lista
    from public.dispositivi_notifiche dn
    where dn.utente_id = c.destinatario_id
  ) d on true
  where c.id = any (presi) and c.stato = 'in_invio' and c.presa = questa_presa
  -- Il postino li lavora in quest'ordine: prima il servizio.
  order by c.avviso_ricevuto_id is not null, c.invia_dopo, c.push_fatta or d.lista is not null, lower(c.periodo_previsto), c.id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Dal motore alla coda

-- La riga in coda nasce solo se c'è un modo di arrivare: gli altri trovano l'avviso nella campanella.
-- Con il tetto a zero l'email non è un modo: si rimanderebbe ogni mattina fino alla scadenza.
create function private.accoda_consegna(ricevuti uuid[], con_email boolean, adesso timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  per_email boolean := con_email and (select i.email_promozionali_al_giorno > 0 from public.impostazioni_salone i);
begin
  if ricevuti is null then
    return;
  end if;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, avviso_ricevuto_id, invia_dopo, previsto_il)
  select r.cliente_id, 'avviso',
         case when per_email then 'push_o_email'::private.canale_notifica else 'push' end, r.id, adesso, adesso
  from unnest(ricevuti) n (id)
  join public.avvisi_ricevuti r on r.id = n.id
  where per_email or exists (select 1 from public.dispositivi_notifiche d where d.utente_id = r.cliente_id);
  -- Qui e non nella presa del lotto: il motore tiene già i profili, il postino andrebbe in stallo con
  -- un account che si elimina.
  if per_email then
    insert into private.disiscrizioni (cliente_id)
    select r.cliente_id from unnest(ricevuti) n (id) join public.avvisi_ricevuti r on r.id = n.id
    order by r.cliente_id
    on conflict do nothing;
  end if;
end;
$$;

-- Le due parti del motore come nella 0084, con la spedizione.
create or replace function private.accoda_automatico(a public.avvisi_automatici, oggi date, adesso timestamptz, scade timestamptz, quanti integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  scritti integer;
  ricevuti uuid[];
  nuovi uuid[];
  occorrenze date[];
begin
  if (a.tipo = 'natale' and (extract(month from oggi) <> 12 or extract(day from oggi) <> 25))
     or (a.tipo = 'pasqua' and oggi <> private.pasqua(extract(year from oggi)::integer))
     or (a.tipo = 'onomastico' and not exists (
       select 1 from private.onomastici o where o.mese = extract(month from oggi) and o.giorno = extract(day from oggi))) then
    return 0;
  end if;

  -- Chi festeggia oggi e non l'ha ancora avuto. "not in" e non "not exists": durante l'invio le
  -- statistiche dicono ancora che di questi avvisi non ce n'è, e il piano diventerebbe quadratico.
  select array_agg(c.id), array_agg(c.occorrenza) into nuovi, occorrenze
  from (
    select p.id, case when a.tipo = 'assenza' then v.giorno else oggi end as occorrenza
    from public.profili p
    left join private.auguri_compleanno g on a.tipo = 'compleanno' and g.cliente_id = p.id
    left join private.ultime_visite(adesso) v on a.tipo = 'assenza' and v.cliente_id = p.id
    -- Il nome intero ("Maria Teresa") vince sulla prima parola ("Maria").
    left join private.onomastici o on a.tipo = 'onomastico'
      and o.nome = coalesce(
        (select x.nome from private.onomastici x where x.nome = p.nome_normalizzato),
        split_part(p.nome_normalizzato, ' ', 1))
    where p.consenso_promozioni
      and case a.tipo
        -- Prima il mese, che costa poco: gli auguri cadono sempre nel mese di nascita.
        when 'compleanno' then extract(month from p.data_nascita) = extract(month from oggi)
          and private.giorno_auguri(p.data_nascita, extract(year from oggi)::integer) = oggi
          and (g.il is null or g.il < oggi - 300)
        when 'onomastico' then o.mese = extract(month from oggi) and o.giorno = extract(day from oggi)
        -- Sette giorni di finestra: accenderlo non scrive a chi manca da anni, e un giorno di fermo
        -- non perde nessuno.
        when 'assenza' then v.giorno between oggi - 7 * a.settimane - 6 and oggi - 7 * a.settimane
        else true end
  ) c
  where (c.id, c.occorrenza) not in (
    select r.cliente_id, r.occorrenza from public.avvisi_ricevuti r
    where r.automatico = a.tipo and r.occorrenza is not null);
  if nuovi is null then
    return 0;
  end if;

  with scelti as (
    select p.id, p.nome
    from public.profili p
    where p.id in (
      -- Un join e non "= any": con il piano generico l'elenco si scorrerebbe tutto per ogni cliente.
      select m.cliente_id from private.clienti_ammessi(a.tipo = 'assenza', adesso) m
      join unnest(nuovi) n (id) on n.id = m.cliente_id
      where not m.al_limite)
    order by p.id
    limit quanti
    -- Un account che si sta eliminando si salta, invece di far fallire tutto il lotto.
    for key share skip locked
  ), scritte as (
    insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, azione,
                                        sconto_percento, sconto_fino_al, creato_il, scade_il)
    select s.id, a.tipo, c.occorrenza, private.con_nome(a.titolo, s.nome), private.con_nome(a.testo, s.nome),
           a.azione, a.sconto_percento, oggi + a.sconto_giorni, adesso, scade
    from scelti s join unnest(nuovi, occorrenze) c (id, occorrenza) on c.id = s.id
    on conflict do nothing
    returning id
  )
  select count(*), array_agg(id) into scritti, ricevuti from scritte;
  perform private.accoda_consegna(ricevuti, a.email, adesso);

  if a.tipo = 'compleanno' and scritti > 0 then
    insert into private.auguri_compleanno (cliente_id, il)
    select r.cliente_id, oggi from public.avvisi_ricevuti r
    where r.automatico = 'compleanno' and r.occorrenza = oggi
    on conflict (cliente_id) do update set il = excluded.il;
  end if;
  return scritti;
end;
$$;

create or replace function private.accoda_avvisi_alle(quanti integer, adesso timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  fuso text;
  locale timestamp;
  oggi date;
  automatico public.avvisi_automatici;
  a public.avvisi;
  lavorati integer := 0;
  n integer;
  letti integer;
  scritti integer;
  ricevuti uuid[];
  pieni integer;
  ultimo uuid;
begin
  if quanti is null or quanti < 1 then
    return 0;
  end if;
  -- Due motori insieme conterebbero male i due avvisi in 30 giorni.
  if not pg_try_advisory_xact_lock(hashtextextended('motore:avvisi', 0)) then
    return 0;
  end if;

  -- Finito di scorrere i clienti e di spedire, l'avviso è inviato: fino ad allora si può fermare.
  update public.avvisi x set stato = 'inviato', concluso_il = adesso
  where x.id in (
    select y.id from public.avvisi y where y.stato = 'in_invio' and y.accodati_il is not null
      and not exists (
        select 1 from private.coda_notifiche c join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
        where r.avviso_id = y.id and c.stato in ('in_attesa', 'in_invio'))
    order by y.id for no key update skip locked);

  select i.fuso_orario into fuso from public.impostazioni_salone i;
  locale := adesso at time zone fuso;
  oggi := locale::date;
  if locale::time < '09:00' or locale::time >= '21:00' then
    return 0;
  end if;

  -- Prima i pronti: un avviso scritto a mano non deve togliere gli auguri a chi compie gli anni.
  for automatico in
    select x.* from public.avvisi_automatici x
    where x.attivo and x.ora <= locale::time
      and x.attivo_da <= private.istante_locale(oggi + x.ora, fuso)
    order by array_position(array['compleanno', 'natale', 'pasqua', 'onomastico', 'assenza'], x.tipo)
  loop
    lavorati := lavorati + private.accoda_automatico(automatico, oggi, adesso,
      private.istante_locale(oggi + time '21:00', fuso), quanti - lavorati);
    if lavorati >= quanti then
      return lavorati;
    end if;
  end loop;

  -- Poi quelli scritti a mano, dal più vecchio.
  for a in
    select x.* from public.avvisi x
    where x.stato in ('programmato', 'in_invio') and x.accodati_il is null and x.invia_il <= adesso
    order by x.invia_il, x.id
    for no key update skip locked
  loop
    if a.stato = 'programmato' and a.invia_il < adesso - interval '24 hours' then
      update public.avvisi x set stato = 'non_inviato', concluso_il = adesso where x.id = a.id;
      continue;
    end if;
    -- Un invio rimasto a metà per giorni si chiude con quelli che l'hanno già.
    if a.invia_il <= adesso - interval '3 days' then
      update public.avvisi x set accodati_il = adesso where x.id = a.id;
      continue;
    end if;

    n := quanti - lavorati;
    with pagina as materialized (
      select d.cliente_id, d.al_limite
      from private.destinatari_avviso(a.a_chi, a.settimane, a.barbiere_id, adesso) d
      where a.fatti_fino_a is null or d.cliente_id > a.fatti_fino_a
      order by d.cliente_id
      limit n
    ), presi as (
      select p.id, p.nome from public.profili p
      where p.id in (select g.cliente_id from pagina g where not g.al_limite)
      order by p.id
      for key share skip locked
    ), scritte as (
      insert into public.avvisi_ricevuti (cliente_id, avviso_id, titolo, testo, azione, creato_il, scade_il)
      select p.id, a.id, private.con_nome(a.titolo, p.nome), private.con_nome(a.testo, p.nome), a.azione, adesso,
             a.invia_il + interval '3 days'
      from presi p
      on conflict do nothing
      returning id
    )
    select (select count(*) from pagina), (select count(*) from pagina g where g.al_limite),
           (select count(*) from scritte), (select array_agg(s.id) from scritte s), (select g.cliente_id from pagina g order by g.cliente_id desc limit 1)
      into letti, pieni, scritti, ricevuti, ultimo;
    perform private.accoda_consegna(ricevuti, a.email, adesso);

    update public.avvisi x
    set stato = 'in_invio', inviati = x.inviati + scritti, saltati = x.saltati + pieni,
        fatti_fino_a = coalesce(ultimo, x.fatti_fino_a),
        accodati_il = case when letti < n then adesso end
    where x.id = a.id;
    lavorati := lavorati + letti;
    exit when lavorati >= quanti;
  end loop;
  return lavorati;
end;
$$;

create or replace function public.annulla_avviso(avviso uuid, versione timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.avvisi;
begin
  perform private.solo_proprietario();
  select * into a from public.avvisi x where x.id = avviso for no key update;
  if a.id is null then
    perform private.rifiuta('non_trovato', 'Questo avviso non c''è più');
  end if;
  if a.stato = 'annullato' then
    return private.avviso_json(a);
  end if;
  if a.stato in ('inviato', 'non_inviato') then
    perform private.rifiuta('avviso_concluso', 'L''avviso è già concluso');
  end if;
  if a.aggiornato_il is distinct from versione then
    perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiato nel frattempo: ricarica');
  end if;
  -- Sparisce per chi non l'ha ancora avuto, che non lo conta tra i due in 30 giorni: non letto, e
  -- con la spedizione in attesa o non riuscita e nessun canale già arrivato, o senza spedizione. Prima la
  -- campanella e poi la coda, come l'eliminazione di un account. Una riga presa da altri è appena
  -- stata letta o spedita, o è di un account che si elimina: si lascia.
  with non_letti as materialized (
    select y.id from public.avvisi_ricevuti y
    where y.avviso_id = a.id and y.letto_il is null
    order by y.id for update skip locked
  ), non_partiti as materialized (
    select c.avviso_ricevuto_id as id from private.coda_notifiche c
    where c.avviso_ricevuto_id in (select n.id from non_letti n)
      and c.stato in ('in_attesa', 'fallita', 'annullata') and not c.push_fatta and not c.email_fatta
    order by c.id for update skip locked
  )
  delete from public.avvisi_ricevuti r
  where r.id in (
    select p.id from non_partiti p
    union all
    select n.id from non_letti n
    where not exists (select 1 from private.coda_notifiche c where c.avviso_ricevuto_id = n.id));
  update public.avvisi x
  set stato = 'annullato', concluso_il = clock_timestamp(), aggiornato_il = clock_timestamp(),
      inviati = (select count(*) from public.avvisi_ricevuti r where r.avviso_id = a.id)
  where x.id = a.id
  returning * into a;
  return private.avviso_json(a);
end;
$$;

comment on table private.disiscrizioni is
  'Gettone del collegamento "Non riceverne più" (0080, T5-05). Nasce con il primo avviso che può andare per email (0086).';

-- ---------------------------------------------------------------------------------------------
-- Permessi

revoke all on function
  private.email_di_servizio_il(date), private.accoda_consegna(uuid[], boolean, timestamptz), private.prendi_lotto(integer)
from public, anon, authenticated;
grant execute on function private.prendi_lotto(integer), private.accoda_avvisi(integer) to postino;
