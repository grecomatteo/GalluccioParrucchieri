-- 0042 · Il tetto giornaliero delle email delle notifiche (tappa 3, PR 8; revisione del piano B6).
--
-- Sweego gratuito spedisce 100 email al giorno, condivise con i codici di Auth. Il postino ne usa
-- al più impostazioni_salone.email_al_giorno (60) per giorno locale del salone: oltre, la push
-- parte subito e l'email il mattino dopo alle 8. Così una chiusura grande non lascia i clienti
-- nuovi senza il codice di registrazione.
--
-- Il conteggio è uno solo, private.email_inviate_il (0035), lo stesso dell'anteprima della
-- chiusura: conta le righe della coda con email_inviata_il nel giorno. Il postino "prenota" la
-- spedizione con prenota_email subito prima di provarla, sotto un lock consultivo: due postini in
-- parallelo (durante un aggiornamento) non sforano il tetto. Una prenotazione resta anche se
-- l'invio poi fallisce: l'email può essere partita comunque (tempo scaduto dopo DATA) e contarla
-- in più tiene la quota di Auth al sicuro. Un nuovo tentativo dello stesso messaggio nello stesso
-- giorno riusa la sua prenotazione.
--
-- Priorità (revisione critica della PR 8): il tetto si riempie nell'ordine della coda, e
-- prendi_lotto, a parità di ora, mette prima chi non ha telefoni (l'email è il suo unico avviso) e
-- poi l'appuntamento più vicino. Un'email che domani alle 8 arriverebbe dopo l'inizio
-- dell'appuntamento non si rimanda: si rinuncia. Il riepilogo della chiusura conta "in invio" solo
-- i messaggi che possono ancora arrivare prima dell'appuntamento, e l'anteprima dice chi chiamare.

create function private.prenota_email(notifica_id bigint, presa uuid)
returns table (esito text, riprova_il timestamptz)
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
    if riga.previsto_il < now() - interval '3 days' or riga.inizio <= domani then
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

comment on function private.prenota_email(bigint, uuid) is
  'Postino (0042): conta l''email nel tetto del giorno prima di spedirla, o dice quando riprovare.';
revoke all on function private.prenota_email(bigint, uuid) from public, anon, authenticated;
grant execute on function private.prenota_email(bigint, uuid) to postino;

-- Rimanda l'email con l'ora a cui riprovare (domani mattina per il tetto). Come la 0028: la riga
-- torna in attesa senza contare un tentativo, i ticket della push riuscita si salvano. Senza ora,
-- fra un minuto come prima. Mai prima di un minuto, anche con un'ora passata o assurda.
create function private.rimanda(
  notifica_id bigint,
  presa uuid,
  ricevute jsonb,
  push_riuscita boolean,
  dopo timestamptz
)
returns private.stato_notifica
language plpgsql
security definer
set search_path = ''
as $$
declare
  bloccati uuid[];
  nuovo private.stato_notifica;
begin
  if ricevute is null or jsonb_typeof(ricevute) <> 'array' then
    raise exception 'Ricevute non valide: serve un array' using errcode = '22023';
  end if;
  if dopo > now() + interval '2 days' then
    raise exception 'Ora di ripartenza troppo lontana' using errcode = '22023';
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
  set push_fatta = c.push_fatta or coalesce(push_riuscita, false),
      stato = 'in_attesa',
      invia_dopo = greatest(now() + interval '1 minute', coalesce(rimanda.dopo, now())),
      preso_il = null,
      presa = null,
      errore = case when rimanda.dopo is null then 'email rimandata' else 'email rimandata: tetto del giorno' end
  where c.id = rimanda.notifica_id and c.stato = 'in_invio' and c.presa = rimanda.presa
  returning c.stato into nuovo;
  if nuovo is null then
    return null;
  end if;

  insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
  select r.ticket, rimanda.notifica_id, r.dispositivo_id
  from jsonb_to_recordset(ricevute) as r (dispositivo_id uuid, ticket text)
  where r.dispositivo_id = any (bloccati)
    and r.ticket ~ '^[A-Za-z0-9-]{1,100}$'
  on conflict (ticket) do nothing;
  return nuovo;
end;
$$;

revoke all on function private.rimanda(bigint, uuid, jsonb, boolean, timestamptz) from public, anon, authenticated;
grant execute on function private.rimanda(bigint, uuid, jsonb, boolean, timestamptz) to postino;

-- La versione a quattro argomenti resta per il postino di prima (fra la migrazione e l'immagine
-- nuova): chiama quella nuova senza ora.
create or replace function private.rimanda(notifica_id bigint, presa uuid, ricevute jsonb, push_riuscita boolean)
returns private.stato_notifica
language sql
security definer
set search_path = ''
as $$
  select private.rimanda(notifica_id, presa, ricevute, push_riuscita, null::timestamptz)
$$;

-- ---------------------------------------------------------------------------------------------
-- Lotto del postino: la priorità delle email (come la 0036, cambia solo l'ordine)

create or replace function private.prendi_lotto(quanti integer default 100)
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
  cliente text,
  serie jsonb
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
            from public.serie_appuntamenti sa where sa.id = a.serie_id) end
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
  order by c.invia_dopo, c.push_fatta or d.lista is not null, lower(c.periodo_previsto), c.id;
end;
$$;
revoke all on function private.prendi_lotto(integer) from public, anon, authenticated;
grant execute on function private.prendi_lotto(integer) to postino;

-- ---------------------------------------------------------------------------------------------
-- Anteprima della chiusura

-- L'anteprima dice anche chi riceve l'avviso in tempo e chi va chiamato, con la stessa regola del
-- postino: chi ha telefoni ha la notifica subito; le email partono oggi finché c'è posto nel tetto,
-- prima quelle di chi non ha telefoni e poi per appuntamento più vicino (l'ordine di prendi_lotto);
-- quelle oltre il tetto partono domani alle 8, se l'appuntamento è dopo. Come la 0035, più il campo
-- "avviso" di ogni appuntamento e il conteggio "da_chiamare".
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
  restano := greatest(0, imp.email_al_giorno - private.email_inviate_il(oggi));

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

comment on function public.anteprima_chiusura(uuid, timestamptz, timestamptz) is
  'Proprietario (0035, 0042): appuntamenti da fare che una chiusura annullerebbe, come arriva l''avviso a ognuno ed email di oggi e di domani.';

-- ---------------------------------------------------------------------------------------------
-- Riepilogo della chiusura: "in invio" solo se il messaggio arriva prima dell'appuntamento

-- Come la 0035, con lo stato del messaggio letto una volta sola (lateral) e l'ora a cui parte.
create or replace function public.riepilogo_chiusura(chiusura_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ch public.chiusure;
  righe json;
  conti json;
begin
  perform private.solo_proprietario();
  select * into ch from public.chiusure x where x.id = riepilogo_chiusura.chiusura_id;
  if ch.id is null then
    perform private.rifiuta('non_trovato', 'Chiusura non trovata');
  end if;

  with annullati as (
    select a.id, lower(a.periodo) as da, a.cliente_id, a.cliente_senza_app_id, s.nome as servizio,
           b.nome as barbiere,
           case when a.cliente_id is not null then concat_ws(' ', p.nome, p.cognome)
                else concat_ws(' ', k.nome, k.cognome) end as nome,
           case when a.cliente_id is not null then p.telefono else k.telefono end as telefono,
           m.stato as messaggio,
           m.push_fatta or m.email_fatta as in_parte,
           m.invia_dopo as parte_il,
           exists (
             select 1 from public.appuntamenti n
             where n.creato_il >= ch.creato_il and n.stato in ('prenotato', 'svolto')
               and ((a.cliente_id is not null and n.cliente_id = a.cliente_id)
                    or (a.cliente_senza_app_id is not null and n.cliente_senza_app_id = a.cliente_senza_app_id))
           ) as riprenotato
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    join public.barbieri b on b.id = a.barbiere_id
    left join public.profili p on p.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
    left join lateral (
      select c.stato, c.push_fatta, c.email_fatta, c.invia_dopo from private.coda_notifiche c
      where c.appuntamento_id = a.id and c.tipo = 'annullata_per_chiusura'
      order by c.id desc limit 1
    ) m on true
    where a.chiusura_id = ch.id
  ), con_stato as (
    select x.*,
      case
        when x.riprenotato then 'riprenotato'
        -- Account eliminato dopo la chiusura: nessuno da chiamare.
        when x.cliente_id is null and x.cliente_senza_app_id is null then 'anonimo'
        when x.cliente_id is null then 'da_chiamare'
        when x.messaggio = 'inviata' or x.in_parte then
          case when now() > ch.creato_il + interval '24 hours' then 'da_chiamare' else 'avvisato' end
        -- 0042: "in invio" solo se il messaggio può ancora arrivare prima dell'appuntamento. Un
        -- cliente senza telefoni la cui email è slittata oltre l'inizio (tetto delle email) va
        -- chiamato adesso, non quando il messaggio sarà scartato.
        when x.messaggio in ('in_attesa', 'in_invio') and x.parte_il < x.da and x.da > now() then 'in_invio'
        else 'da_chiamare'
      end as stato
    from annullati x
  )
  select coalesce(json_agg(json_build_object(
           'appuntamento_id', y.id, 'inizio', y.da, 'barbiere', y.barbiere, 'servizio', y.servizio,
           'nome', nullif(btrim(y.nome), ''), 'telefono', y.telefono, 'con_app', y.cliente_id is not null,
           'stato', y.stato) order by y.da, y.id), '[]'::json),
         json_build_object(
           'avvisati', count(*) filter (where y.stato in ('avvisato', 'in_invio')),
           'riprenotato', count(*) filter (where y.stato = 'riprenotato'),
           'da_chiamare', count(*) filter (where y.stato = 'da_chiamare'),
           'anonimi', count(*) filter (where y.stato = 'anonimo'))
  into righe, conti
  from con_stato y;

  return json_build_object(
    'id', ch.id, 'barbiere_id', ch.barbiere_id, 'inizio', lower(ch.periodo), 'fine', upper(ch.periodo),
    'motivo', ch.motivo, 'creata_il', ch.creato_il, 'conteggi', conti, 'appuntamenti', righe);
end;
$$;

comment on function public.riepilogo_chiusura(uuid) is
  'Proprietario (0035): gli appuntamenti annullati da una chiusura, con chi ha riprenotato e chi è da chiamare.';
revoke all on function public.riepilogo_chiusura(uuid) from public, anon;
grant execute on function public.riepilogo_chiusura(uuid) to authenticated;
