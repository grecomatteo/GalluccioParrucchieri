-- 0068 · Correzioni della revisione critica R2 della fedeltà (tappa 4, migrazioni 0065-0067).
--
-- Tre funzioni riprese dalla loro ultima definizione, ognuna con un punto solo cambiato:
-- 1. private.prendi_lotto (0065): un messaggio già arrivato sul telefono, con l'email rimasta
--    indietro e poi superata, si chiudeva come "annullata", anche nello scarico dei dati.
-- 2. private.pulisci_clienti_senza_app (0061): poteva finire in stallo con il proprietario che
--    nello stesso momento cambia il numero di timbri, e a fallire era il suo salvataggio.
-- 3. private.cancella_account (0067): riscriveva ogni appuntamento del cliente anche quando non
--    c'era più niente da svuotare.

-- Dalla 0065.
create or replace function private.prendi_lotto(quanti integer DEFAULT 100)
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

-- Dalla 0061.
create or replace function private.pulisci_clienti_senza_app()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolte integer;
  candidate uuid[];
begin
  -- La prima istruzione sceglie e blocca le candidate, con una passata sola sugli appuntamenti
  -- raggruppati (una lettura per scheda costava secondi quando una scheda ne ha migliaia). La
  -- seconda ricontrolla con una fotografia nuova: un appuntamento confermato tra la fotografia
  -- della prima e il suo lock non si vedrebbe, e la scheda sparirebbe lasciandolo senza nome.
  -- Dopo il lock nessun nuovo appuntamento può più agganciarsi (la chiave esterna aspetta).
  with ultimi as (
    select a.cliente_senza_app_id as id, max(upper(a.periodo)) as fine
    from public.appuntamenti a
    where a.cliente_senza_app_id is not null
    group by a.cliente_senza_app_id
  ), vive as (
    select c.cliente_senza_app_id as id
    from public.carte c join private.movimenti_carta m on m.carta_id = c.id
    where c.cliente_senza_app_id is not null
      and m.tipo in ('a_mano', 'premio_usato') and m.creato_il >= now() - interval '24 months'
    union all
    select c.cliente_senza_app_id
    from public.carte c join public.premi r on r.carta_id = c.id
    where c.cliente_senza_app_id is not null and r.usato_il >= now() - interval '24 months'
  )
  select coalesce(array_agg(v.id), '{}') into candidate
  from (
    select s.id
    from public.clienti_senza_app s
    left join ultimi u on u.id = s.id
    where coalesce(u.fine, s.creato_il) < now() - interval '24 months'
      and not exists (select 1 from vive v where v.id = s.id)
    order by s.id
    limit 1000
    for update of s skip locked
  ) v;

  with ultimi as (
    select a.cliente_senza_app_id as id, max(upper(a.periodo)) as fine
    from public.appuntamenti a
    where a.cliente_senza_app_id = any (candidate)
    group by a.cliente_senza_app_id
  ), vive as (
    select c.cliente_senza_app_id as id
    from public.carte c join private.movimenti_carta m on m.carta_id = c.id
    where c.cliente_senza_app_id = any (candidate)
      and m.tipo in ('a_mano', 'premio_usato') and m.creato_il >= now() - interval '24 months'
    union all
    select c.cliente_senza_app_id
    from public.carte c join public.premi r on r.carta_id = c.id
    where c.cliente_senza_app_id = any (candidate) and r.usato_il >= now() - interval '24 months'
  )
  select coalesce(array_agg(s.id order by s.id), '{}') into candidate
  from public.clienti_senza_app s
  where s.id = any (candidate)
    and coalesce((select u.fine from ultimi u where u.id = s.id), s.creato_il)
        < now() - interval '24 months'
    and not exists (select 1 from vive v where v.id = s.id);

  -- Gli appuntamenti si staccano tutti insieme: lasciarlo fare alla chiave esterna, una scheda per
  -- volta, ripete per ognuna anche l'avviso all'agenda e raddoppia il tempo.
  update public.appuntamenti a set cliente_senza_app_id = null
  where a.cliente_senza_app_id = any (candidate);

  -- Le carte spariscono con le schede, in un ordine qualsiasi. Chi intanto cambia il numero di
  -- timbri le blocca tutte: la serratura fa aspettare uno dei due, invece dello stallo (0068).
  perform private.blocca_numero_timbri();
  delete from public.clienti_senza_app s where s.id = any (candidate);
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;

-- Dalla 0067.
create or replace function private.cancella_account(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ogni nuovo appuntamento per questo cliente controlla il profilo (chiave esterna) e quindi
  -- aspetta questo lock: da qui in poi nessuna prenotazione sua può arrivare di nascosto.
  -- Spostamenti e disdette bloccano il profilo per primi (for key share) e aspettano anche loro.
  perform 1 from public.profili where id = utente for update;

  -- Poi l'account (0050), prima di ogni appuntamento: le funzioni del salone bloccano l'account di
  -- chi lavora (blocca_staff, for key share) e solo dopo la riga dell'appuntamento. Ora che qui si
  -- bloccano anche gli appuntamenti scritti dallo staff, prendere l'account solo alla fine (con la
  -- cancellazione) farebbe stallo con la stessa persona che annulla da un altro dispositivo.
  perform 1 from auth.users where id = utente for update;

  -- Poi i telefoni, prima di toccare appuntamenti e coda (D-01): il postino blocca i telefoni
  -- (segna_inviata) e poi la riga della coda; qui la riga della coda si blocca annullando gli
  -- appuntamenti, quindi i telefoni vanno presi prima.
  perform 1 from public.dispositivi_notifiche where utente_id = utente order by id for update;

  -- Poi tutti i suoi appuntamenti, senza tenerne nessuno mentre aspetta (0046), e ciò che ha
  -- scritto se è dello staff (0050): un update del salone su più righe le blocca in un ordine
  -- qualsiasi.
  perform private.blocca_appuntamenti_cliente(utente);

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'account_eliminato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  -- I collegamenti tra spostamenti: dopo l'eliminazione gli appuntamenti restano solo come storico
  -- anonimo del salone, non ricollegabili tra loro. Solo le righe che ne hanno uno (0068): senza i
  -- nomi da svuotare (0067), riscrivere tutto lo storico era quasi metà del tempo.
  update public.appuntamenti
  set sostituisce_id = null
  where cliente_id = utente and sostituisce_id is not null;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli, telefoni e
  -- coda (trigger togli_coda_del_profilo); negli appuntamenti cliente_id diventa vuoto. Il
  -- trigger della 0016 lo annota.
  delete from auth.users where id = utente;
end;
$$;
