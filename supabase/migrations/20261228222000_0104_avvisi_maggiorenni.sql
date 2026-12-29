-- 0104 · Gli avvisi scelti dagli appuntamenti solo a chi ha detto di avere 18 anni (T5-15).
--
-- "Non ti vediamo", "chi manca da" e "i clienti di un barbiere" guardano le visite: è profilazione per
-- pubblicità, e ai minori di norma non si fa (GDPR, considerando 38). La 0092 fermava chi aveva scritto
-- una data sotto i 18 anni, ma chi non l'aveva scritta li riceveva. Adesso serve una delle due:
--
-- - la data di nascita, che vale sempre più della dichiarazione;
-- - la dichiarazione, che sta nel testo stesso del consenso dalla versione 3. Non è una colonna in più:
--   la storia dei consensi (0080) dice già chi l'ha fatta, quando e con quali parole.
--
-- Senza nessuna delle due non si sceglie e non si spedisce. Auguri, feste e avvisi a tutti restano
-- come prima, dai 14 anni.

alter table private.testi_consensi
  add column dichiara_maggiorenne boolean not null default false;
comment on column private.testi_consensi.dichiara_maggiorenne is
  'Accettando questo testo la persona dichiara di avere almeno 18 anni (0104).';

insert into private.testi_consensi (consenso, versione) values ('abitudini', 3);
update private.testi_consensi set dichiara_maggiorenne = true where consenso = 'abitudini' and versione = 3;

-- Vale l'ultima scelta: chi spegne ritira anche la dichiarazione. Una vista e non una funzione per
-- persona: letta tutta insieme per scegliere i destinatari (8.000 clienti in 5 ms invece di 90), e
-- dall'indice della storia quando serve una persona sola.
create view private.maggiorenni_dichiarati with (security_invoker = true) as
select u.cliente_id
from (
  select distinct on (r.profilo_id) r.profilo_id as cliente_id, r.valore and t.dichiara_maggiorenne as dichiarato
  from private.registro_consensi r
  left join private.testi_consensi t on t.consenso = r.consenso and t.versione = r.testo
  where r.consenso = 'abitudini'
  order by r.profilo_id, r.id desc
) u
where u.dichiarato;
comment on view private.maggiorenni_dichiarati is
  'Chi, con l''ultima scelta del secondo consenso, ha dichiarato di avere almeno 18 anni (0104). Conta solo per chi non ha scritto la data di nascita.';
revoke all on private.maggiorenni_dichiarati from public, anon, authenticated, service_role;

-- Chi l'aveva acceso con un testo vecchio e non ha scritto la data, o ha scritto una data sotto i 18
-- anni, non riceverebbe niente con l'interruttore acceso: si spegne, così lo ritrova spento e può
-- riaccenderlo leggendo il testo nuovo. La storia lo segna come cambio del salone.
update public.profili p
set consenso_abitudini = false
where p.consenso_abitudini
  and (p.data_nascita is null
       or p.data_nascita > (select ((now() at time zone i.fuso_orario)::date - interval '18 years')::date
                            from public.impostazioni_salone i));

-- L'interruttore segue la data di nascita. Una data sotto i 18 anni smentisce la dichiarazione: il
-- consenso si spegne e la dichiarazione cade, anche se poi la data si toglie, e finché c'è quella data
-- non si riaccende. Tolta una data da maggiorenne, resta acceso solo se c'è la dichiarazione: mai un
-- interruttore acceso senza che arrivi niente.
-- security definer: legge la storia, che chi scrive il profilo non può leggere.
create function private.consenso_segue_eta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.consenso_abitudini then
    return new;
  end if;
  if new.data_nascita > (select ((now() at time zone i.fuso_orario)::date - interval '18 years')::date
                         from public.impostazioni_salone i) then
    if not old.consenso_abitudini then
      perform private.rifiuta('serve_maggiore_eta', 'Questi avvisi sono per chi ha almeno 18 anni');
    end if;
    new.consenso_abitudini := false;
  elsif new.data_nascita is null and old.data_nascita is not null and old.consenso_abitudini
        and not exists (select 1 from private.maggiorenni_dichiarati m where m.cliente_id = new.id) then
    new.consenso_abitudini := false;
  end if;
  return new;
end;
$$;
revoke all on function private.consenso_segue_eta() from public, anon, authenticated, service_role;

-- Il nome viene prima di profilo_prima_di_aggiornare: i trigger vanno in ordine alfabetico, e la data
-- del consenso la scrive quello.
create trigger avvisi_dai_18_anni
before update on public.profili
for each row
when (new.data_nascita is distinct from old.data_nascita
      or new.consenso_abitudini is distinct from old.consenso_abitudini)
execute function private.consenso_segue_eta();

-- ---------------------------------------------------------------------------------------------
-- Chi può ricevere un avviso: come nella 0092, ma senza data serve la dichiarazione

create or replace function private.clienti_ammessi(guarda_appuntamenti boolean, adesso timestamptz)
returns table (cliente_id uuid, al_limite boolean)
language sql
stable
set search_path = ''
as $$
  with regole as (
    select (adesso at time zone i.fuso_orario)::date as oggi,
           ((adesso at time zone i.fuso_orario) - interval '30 days') at time zone i.fuso_orario as da,
           i.avvisi_per_cliente as massimo,
           -- Chi sceglie guardando gli appuntamenti profila: solo dai 18 anni, scritti o dichiarati (T5-15).
           case when guarda_appuntamenti then interval '18 years' else interval '14 years' end as eta_minima
    from public.impostazioni_salone i
  ), pieni as (
    select r.cliente_id
    from public.avvisi_ricevuti r
    where r.creato_il > (select da from regole)
    group by r.cliente_id
    having count(*) >= (select massimo from regole)
  )
  select p.id, f.cliente_id is not null
  from public.profili p
  join auth.users u on u.id = p.id
  left join pieni f on f.cliente_id = p.id
  where p.consenso_promozioni
    and (p.consenso_abitudini or not guarda_appuntamenti)
    and u.email_confirmed_at is not null
    and case when p.data_nascita is not null then p.data_nascita <= (select (oggi - eta_minima)::date from regole)
             else not guarda_appuntamenti or p.id in (select m.cliente_id from private.maggiorenni_dichiarati m) end
    and not exists (select 1 from public.ruoli_utente s where s.utente_id = p.id)
    and not exists (select 1 from private.account_barbieri b where b.utente_id = p.id)
$$;

-- ---------------------------------------------------------------------------------------------
-- La presa del lotto: come nella 0092, con la stessa regola riletta all'invio

create or replace function private.prendi_lotto(quanti integer DEFAULT 100)
returns TABLE(id bigint, presa uuid, tipo private.tipo_notifica, appuntamento_id uuid, inizio timestamp with time zone, fine timestamp with time zone, servizio text, barbiere text, fuso_orario text, tentativi smallint, dispositivi jsonb, email text, salone_indirizzo text, salone_citta text, salone_telefono text, cliente text, serie jsonb, premio_id uuid, premio_timbri smallint, giornata date, da_confermare integer, avviso_ricevuto_id uuid, titolo text, testo text, azione text, scade_il timestamp with time zone, gettone uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  questa_presa uuid := gen_random_uuid();
  presi bigint[];
  avvisi bigint[];
  scartati bigint[];
  motivi text[];
  ora_buona timestamptz := private.fuori_silenzio(now());
  -- Chi è nato dopo ha meno di 18 anni. In una variabile: con un join Postgres, che di quella tabella
  -- non ha statistiche, a coda appena svuotata sceglieva un piano da 10 secondi.
  nati_entro date := (select ((now() at time zone i.fuso_orario)::date - interval '18 years')::date from public.impostazioni_salone i);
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

  -- Prima si scelgono e poi si segnano, in due passi: con un join, senza statistiche (il primo grande
  -- invio, o la coda appena svuotata) Postgres scorreva la coda una volta per ogni riga scelta.
  presi := array(
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.avviso_ricevuto_id is null
    -- 0042: a parità di ora (i messaggi di una chiusura nascono tutti insieme) prima chi non ha
    -- telefoni (l'email è il suo unico avviso), poi l'appuntamento più vicino: oltre il tetto delle
    -- email slittano a domani quelle di chi ha già la notifica e ha l'appuntamento più lontano.
    order by x.invia_dopo,
             x.push_fatta or exists (select 1 from public.dispositivi_notifiche d where d.utente_id = x.destinatario_id),
             lower(x.periodo_previsto), x.id
    limit quanti
    for update skip locked);

  -- Gli avvisi solo nei posti che restano (0086): mille avvisi delle 9:00 non passano davanti alla
  -- conferma di chi prenota alle 9:01.
  if cardinality(presi) < quanti then
    avvisi := array(
      select x.id from private.coda_notifiche x
      where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.avviso_ricevuto_id is not null
      -- Prima chi scade prima (0092): gli auguri valgono fino a stasera, e un avviso scritto a mano
      -- arrivato un minuto prima si prendeva tutte le email del giorno.
      order by x.scade_il, x.invia_dopo, x.id
      limit quanti - cardinality(presi)
      for update skip locked);
    presi := presi || avvisi;
  end if;

  if cardinality(presi) = 0 then
    return;
  end if;
  update private.coda_notifiche c
  set stato = 'in_invio', preso_il = now(), presa = questa_presa
  where c.id = any (presi);

  -- Se un canale era già arrivato (0068), il messaggio il destinatario l'ha avuto: si rinuncia solo
  -- all'altro canale, e la riga resta "inviata" anche nello scarico dei suoi dati.
  -- Due passi anche qui, per lo stesso motivo: rifaceva la sottoquery per ogni riga, fino a dieci secondi.
  select array_agg(v.id), array_agg(v.scarto) into scartati, motivi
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
        -- La data di nascita può cambiare o sparire mentre l'avviso è in coda (T5-15, 0104).
        when c2.tipo = 'avviso' and coalesce(r.automatico = 'assenza' or v.a_chi <> 'tutti', false)
             and case when p.data_nascita is not null then p.data_nascita > nati_entro
                      else not exists (select 1 from private.maggiorenni_dichiarati m where m.cliente_id = p.id) end
          then 'età'
        when c2.tipo = 'avviso' and u.email_confirmed_at is null then 'indirizzo non confermato'
        when c2.tipo = 'avviso' and r.letto_il is not null then 'avviso già letto'
        when c2.tipo = 'promemoria_giorno_prima' and not p.promemoria_giorno_prima then 'promemoria spento'
        when c2.tipo = 'promemoria_ora_prima' and not p.promemoria_ora_prima then 'promemoria spento'
        when c2.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
             and (now() > c2.previsto_il + interval '30 minutes' or now() >= lower(c2.periodo_previsto))
          then 'promemoria in ritardo'
        -- Un postino rimasto fermo per ore non manda "confermata" per un appuntamento già iniziato.
        -- Nemmeno sull'altro canale, se uno era arrivato (0092): con il servizio push fermo per ore la
        -- notifica resta in coda, e "spostato" arriverebbe a visita finita.
        when now() >= lower(c2.periodo_previsto)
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
  where v.scarto is not null;
  update private.coda_notifiche c
  set stato = case when c.push_fatta or c.email_fatta then 'inviata'::private.stato_notifica
                   else 'annullata' end,
      preso_il = null, presa = null, chiuso_il = now(), errore = motivi[array_position(scartati, c.id)]
  where c.id = any (scartati);

  -- Un canale già fatto e l'altro non più possibile (telefoni tolti, email assente): la riga è
  -- arrivata per la parte che poteva, si chiude come inviata con l'errore che aveva. Una riga solo
  -- push già arrivata non ha altro da fare, anche se la persona ha un indirizzo (0086).
  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now()
  where c.id = any (array(
    select c2.id from private.coda_notifiche c2
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi) and c2.stato = 'in_invio' and c2.presa = questa_presa
      and (c2.push_fatta or c2.email_fatta)
      and (c2.push_fatta or not exists (select 1 from public.dispositivi_notifiche d
                                        where d.utente_id = c2.destinatario_id))
      and (c2.email_fatta or c2.canale = 'push' or nullif(u.email, '') is null)
  ));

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
  order by c.avviso_ricevuto_id is not null, c.scade_il, c.invia_dopo, c.push_fatta or d.lista is not null, lower(c.periodo_previsto), c.id;
end;
$$;
