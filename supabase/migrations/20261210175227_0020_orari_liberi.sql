-- 0020 · Orari liberi (tappa 2, PR 1)
-- Il cliente non vede gli appuntamenti degli altri (RLS), quindi gli orari liberi li calcola il
-- server: public.orari_liberi e public.primi_posti_liberi restituiscono solo coppie barbiere e
-- inizio, mai nomi, durate degli altri o motivi delle chiusure.
--
-- Le regole sull'orario stanno in una funzione sola, private.orario_prenotabile, che usa il
-- trigger delle prenotazioni. Gli orari liberi si calcolano a insiemi
-- (private.orari_liberi_periodo), perché una funzione chiamata per ogni orario candidato non sta
-- nei tempi (con "Chiunque" sono migliaia di candidati): le due parti condividono gli aiuti per
-- l'ora legale e per i limiti, e i test pgTAP e la prova di robustezza (decine di casi casuali,
-- decine di migliaia di orari provati) controllano che un orario mostrato sia sempre accettato e
-- uno non mostrato sempre rifiutato (equivalenza).
--
-- Novità sulle regole:
-- - preavviso minimo (T2-05): impostazioni_salone.minuti_preavviso, hint nuovo troppo_presto;
-- - ora legale: un'ora locale che non esiste (ultima domenica di marzo, 2:00–3:00) o che esiste
--   due volte (ultima domenica di ottobre, 2:00–3:00) non si genera e il trigger la rifiuta con
--   orario_non_valido. Da sola Postgres sposterebbe quella inesistente in avanti e sceglierebbe la
--   seconda di quelle doppie: il controllo è esplicito;
-- - "fino a N giorni avanti" si conta in ora locale del salone, così non dipende dal fuso della
--   sessione (con la sessione in UTC un giorno valeva 24 ore anche la settimana del cambio d'ora).

alter table public.impostazioni_salone
  add column minuti_preavviso integer not null default 30
    check (minuti_preavviso between 0 and 10080);

comment on column public.impostazioni_salone.minuti_preavviso is
  'Quanti minuti prima dell''inizio si può ancora prenotare (T2-05, proposta 30). 0 = fino all''ultimo.';

-- Un preavviso lungo quanto tutti i giorni prenotabili non lascerebbe mai un orario libero.
alter table public.impostazioni_salone
  add constraint preavviso_entro_giorni_prenotabili
    check (minuti_preavviso < giorni_prenotabili * 1440);

grant update (minuti_preavviso) on table public.impostazioni_salone to authenticated;

-- Le fasce iniziano e finiscono al minuto esatto: con i secondi il controllo del passo
-- arrotondava (09:00:00.4 → passo giusto alle 09:15) mentre gli orari liberi non mostravano niente.
alter table public.orari_settimanali
  add constraint fasce_al_minuto check (
    extract(second from inizio) = 0 and extract(second from fine) = 0
  );

-- Vero se l'ora locale esiste ed esiste una volta sola nel fuso indicato. Falso per le ore saltate
-- (passaggio all'ora legale) e per quelle ripetute (ritorno all'ora solare). Per le ore ripetute
-- si cerca l'altro istante con lo scostamento di qualche ora prima e qualche ora dopo: due cambi
-- d'ora a meno di tre ore l'uno dall'altro non esistono in nessun fuso.
create function private.ora_locale_valida(locale timestamp, fuso text)
returns boolean
language sql
stable
set search_path = ''
as $$
  with istante as (
    select locale at time zone fuso as t
  ),
  altri as (
    select (locale - ((x at time zone fuso) - (x at time zone 'UTC'))) at time zone 'UTC' as a
    from istante, lateral (values (istante.t - interval '3 hours'), (istante.t + interval '3 hours')) v (x)
  )
  select (select (t at time zone fuso) = locale from istante)
     and not exists (
       select 1 from altri, istante
       where altri.a <> istante.t and (altri.a at time zone fuso) = locale
     );
$$;

-- L'ultimo istante prenotabile: adesso più N giorni, contati in ora locale del salone.
create function private.limite_prenotazioni(fuso text, giorni integer)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((now() at time zone fuso) + make_interval(days => giorni)) at time zone fuso;
$$;

-- Le regole sull'orario di una prenotazione del cliente. Restituisce null se l'orario va bene,
-- altrimenti il codice del primo controllo che non passa (lo stesso hint che vede l'app).
-- Non guarda le sovrapposizioni (le fanno i vincoli niente_sovrapposizioni e
-- niente_sovrapposizioni_cliente, con l'errore 23P01) né le regole sul cliente (gia_prenotato,
-- nel trigger): sono regole sull'orario e basta.
-- Gira con i diritti di chi la chiama: la chiama solo il trigger (security definer).
create function private.orario_prenotabile(p_barbiere uuid, p_servizio uuid, p_inizio timestamptz)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  s public.servizi;
  imp public.impostazioni_salone;
  fine timestamptz;
  inizio_locale timestamp;
  fine_locale timestamp;
  inizio_fascia time;
begin
  select * into s from public.servizi where id = p_servizio;
  select * into imp from public.impostazioni_salone;

  if s.id is null or not s.attivo or not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    where b.id = p_barbiere and b.attivo and bs.servizio_id = s.id
  ) then
    return 'servizio_non_disponibile';
  end if;

  if p_inizio is null then
    return 'orario_non_valido';
  end if;
  if p_inizio <= now() then
    return 'nel_passato';
  end if;
  if p_inizio < now() + make_interval(mins => imp.minuti_preavviso) then
    return 'troppo_presto';
  end if;
  if p_inizio > private.limite_prenotazioni(imp.fuso_orario, imp.giorni_prenotabili) then
    return 'troppo_avanti';
  end if;

  fine := p_inizio + make_interval(mins => s.durata_minuti);
  inizio_locale := p_inizio at time zone imp.fuso_orario;
  fine_locale := fine at time zone imp.fuso_orario;

  -- La fascia oraria del barbiere che contiene tutto l'appuntamento (le fasce dello stesso
  -- barbiere non si sovrappongono, quindi al massimo una).
  -- La fine si confronta come data e ora, così una fascia "fino alle 24:00" vale fino all'ultimo
  -- minuto (un appuntamento che finisce alle 24:00 è dentro).
  select o.inizio into inizio_fascia
  from public.orari_settimanali o
  where o.barbiere_id = p_barbiere
    and o.giorno_settimana = extract(isodow from inizio_locale)
    and o.inizio <= inizio_locale::time
    and fine_locale <= inizio_locale::date + o.fine;

  if inizio_fascia is null then
    return 'fuori_orario';
  end if;

  -- Al minuto esatto, sul passo contato dall'inizio della fascia, mai in un'ora locale saltata o
  -- ripetuta dal cambio dell'ora.
  if p_inizio <> date_trunc('minute', p_inizio)
     or (extract(epoch from (inizio_locale::time - inizio_fascia))::integer % (imp.passo_minuti * 60)) <> 0
     or not private.ora_locale_valida(inizio_locale, imp.fuso_orario) then
    return 'orario_non_valido';
  end if;

  if exists (
    select 1
    from public.chiusure c
    where (c.barbiere_id is null or c.barbiere_id = p_barbiere)
      and c.periodo && tstzrange(p_inizio, fine, '[)')
  ) then
    return 'chiuso';
  end if;

  return null;
end;
$$;

-- Prepara e controlla un nuovo appuntamento (sostituisce la versione della 0010).
-- Stessi codici e messaggi di prima, più troppo_presto; le regole sull'orario sono in
-- private.orario_prenotabile. Nuovo: i lock del cliente e del barbiere si prendono prima di
-- scrivere, contro gli stalli (vedi sotto).
create or replace function private.prepara_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  utente uuid := (select auth.uid());
  inizio timestamptz := lower(new.periodo);
  codice text;
  salone boolean;
begin
  select * into s from public.servizi where id = new.servizio_id;

  if not exists (select 1 from public.impostazioni_salone) then
    raise exception 'Impostazioni del salone mancanti' using errcode = 'P0001';
  end if;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio inesistente');
  end if;

  new.creato_da := utente;
  new.creato_il := now();
  new.aggiornato_il := now();
  new.annullato_il := null;
  if new.prezzo_centesimi is null then
    new.prezzo_centesimi := s.prezzo_centesimi;
  end if;
  if upper(new.periodo) is null and inizio is not null then
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');
  end if;

  -- Il salone (proprietario, o chi agisce lato server senza passare dall'API come utente)
  -- inserisce liberamente: niente controlli di orario, così può gestire eccezioni.
  -- I vincoli sulle sovrapposizioni valgono comunque.
  salone := coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated'
            or (select private.e_proprietario());
  if not salone then
    if utente is null then
      raise exception 'Accesso richiesto' using errcode = '42501';
    end if;
    new.cliente_id := utente;
  end if;

  -- Lock prima di scrivere (trovato dalla prova di robustezza): due inserimenti simultanei che si
  -- sovrappongono in parte controllavano il vincolo di esclusione aspettandosi a vicenda, e
  -- Postgres ne annullava uno con 40P01 (stallo) invece di 23P01. Con i lock il secondo aspetta
  -- che il primo finisca e poi riceve 23P01 come deve. Vale anche per il salone.
  -- Regola per ogni funzione che scrive appuntamenti: prima le righe di profili da bloccare
  -- (elimina_account, e dalla 0021 sposta e annulla), poi i lock del cliente, poi quelli dei
  -- barbieri in ordine di id, e solo dopo si scrivono le righe. I lock sono rientranti.
  if new.cliente_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('barbiere:' || new.barbiere_id::text, 0));

  if salone then
    return new;
  end if;

  -- Da qui: prenotazione del cliente dall'app.
  if inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  new.nome_cliente := null;
  new.telefono_cliente := null;
  new.stato := 'prenotato';
  new.prezzo_centesimi := s.prezzo_centesimi;
  new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');

  codice := private.orario_prenotabile(new.barbiere_id, new.servizio_id, inizio);
  if codice is not null then
    perform private.rifiuta(codice, case codice
      when 'servizio_non_disponibile' then 'Questo barbiere non fa questo servizio'
      when 'nel_passato' then 'L''orario è già passato'
      when 'troppo_presto' then 'Questo orario è troppo vicino: scegline uno più avanti'
      when 'troppo_avanti' then 'Non si può ancora prenotare così avanti'
      when 'fuori_orario' then 'Il barbiere non lavora in questo orario'
      when 'chiuso' then 'Il salone o il barbiere è chiuso in questo orario'
      else 'Orario non previsto'
    end);
  end if;

  -- Un solo appuntamento futuro per servizio (proposta dei requisiti): evita i doppioni.
  -- È una regola sul cliente, non sull'orario: orari_liberi non la applica (R-02).
  -- Il lock del cliente, preso sopra, serializza le prenotazioni dello stesso cliente.
  if exists (
    select 1
    from public.appuntamenti a
    where a.cliente_id = new.cliente_id
      and a.servizio_id = new.servizio_id
      and a.stato = 'prenotato'
      and upper(a.periodo) > now()
  ) then
    perform private.rifiuta('gia_prenotato', 'Hai già un appuntamento per questo servizio');
  end if;

  return new;
end;
$$;

-- Gli orari liberi di un servizio tra due giorni locali (compresi), a insiemi. Le stesse regole di
-- private.orario_prenotabile, più le sovrapposizioni con gli appuntamenti non annullati del
-- barbiere e del cliente (come i due vincoli); p_ignora è un appuntamento da non contare
-- (spostamento), già controllato da chi chiama. p_escludi: barbieri da saltare.
-- Gira con i diritti di chi la chiama: la chiamano solo le funzioni pubbliche qui sotto.
create function private.orari_liberi_periodo(
  p_servizio uuid,
  p_barbiere uuid,
  p_dal date,
  p_al date,
  p_cliente uuid,
  p_ignora uuid,
  p_escludi uuid[] default '{}'
)
returns table (barbiere_id uuid, inizio timestamptz)
language sql
stable
set search_path = ''
set jit = off
as $$
  with imp as (
    select i.fuso_orario as fuso,
           i.passo_minuti as passo,
           now() + make_interval(mins => i.minuti_preavviso) as primo,
           private.limite_prenotazioni(i.fuso_orario, i.giorni_prenotabili) as ultimo
    from public.impostazioni_salone i
  ),
  srv as (
    select make_interval(mins => s.durata_minuti) as durata
    from public.servizi s
    where s.id = p_servizio and s.attivo
  ),
  brb as (
    select b.id, b.ordine
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id and bs.servizio_id = p_servizio
    where b.attivo
      and (p_barbiere is null or b.id = p_barbiere)
      and b.id <> all (p_escludi)
  ),
  -- Un giorno è "stabile" se lo scostamento dal tempo universale è lo stesso da tre ore prima
  -- dell'inizio a tre ore dopo la fine: lì nessuna ora locale manca o si ripete, e il controllo
  -- completo (private.ora_locale_valida, lo stesso del trigger) serve solo nei giorni del cambio.
  giorni as (
    select d::date as giorno,
           (a at time zone imp.fuso) - (a at time zone 'UTC')
             = (z at time zone imp.fuso) - (z at time zone 'UTC') as stabile
    from imp,
         generate_series(p_dal::timestamp, p_al::timestamp, interval '1 day') d,
         lateral (select (d at time zone imp.fuso) - interval '3 hours' as a,
                         ((d + interval '1 day') at time zone imp.fuso) + interval '3 hours' as z) e
  ),
  candidati as (
    select brb.id as barbiere_id, brb.ordine, o.fine as fine_fascia, g.giorno, g.stabile,
           g.giorno + o.inizio + make_interval(mins => k * imp.passo) as locale
    from imp
    cross join brb
    join public.orari_settimanali o on o.barbiere_id = brb.id
    join giorni g on o.giorno_settimana = extract(isodow from g.giorno)
    cross join lateral generate_series(
      0, (extract(epoch from (o.fine - o.inizio))::integer / 60) / imp.passo
    ) k
  ),
  istanti as (
    select c.*, c.locale at time zone imp.fuso as t, srv.durata
    from candidati c, imp, srv
  ),
  -- Quello che occupa il periodo richiesto, letto una volta sola e unito per barbiere in un
  -- multirange (appuntamenti, chiusure del barbiere, chiusure del salone, appuntamenti del
  -- cliente): il controllo per ogni orario diventa un confronto in memoria e il piano non dipende
  -- dalle stime dell'ottimizzatore. La finestra copre con margine tutti gli orari candidati.
  finestra as (
    select tstzrange((p_dal - 1)::timestamp at time zone imp.fuso,
                     (p_al + 2)::timestamp at time zone imp.fuso, '[)') as r
    from imp
  ),
  occupati as (
    select a.barbiere_id, range_agg(a.periodo) as m
    from public.appuntamenti a, finestra f
    where a.barbiere_id in (select brb.id from brb)
      and a.stato <> 'annullato'
      and a.periodo && f.r
      and a.id is distinct from p_ignora
    group by a.barbiere_id
  ),
  chiusi as (
    select c.barbiere_id, range_agg(c.periodo) as m
    from public.chiusure c, finestra f
    where (c.barbiere_id is null or c.barbiere_id in (select brb.id from brb))
      and c.periodo && f.r
    group by c.barbiere_id
  ),
  del_cliente as (
    select range_agg(a.periodo) as m
    from public.appuntamenti a, finestra f
    where a.cliente_id = p_cliente
      and a.stato <> 'annullato'
      and a.periodo && f.r
      and a.id is distinct from p_ignora
  )
  select x.barbiere_id, x.t
  from istanti x
  cross join imp
  cross join del_cliente dc
  left join occupati ob on ob.barbiere_id = x.barbiere_id
  left join chiusi cb on cb.barbiere_id = x.barbiere_id
  left join chiusi cs on cs.barbiere_id is null
  cross join lateral (select tstzrange(x.t, x.t + x.durata, '[)') as r) q
  where x.t > now()
    and x.t >= imp.primo
    and x.t <= imp.ultimo
    and x.t = date_trunc('minute', x.t)
    and x.locale::date = x.giorno
    and ((x.t + x.durata) at time zone imp.fuso) <= x.giorno + x.fine_fascia
    and (x.stabile or private.ora_locale_valida(x.locale, imp.fuso))
    and not coalesce(ob.m && q.r, false)
    and not coalesce(cb.m && q.r, false)
    and not coalesce(cs.m && q.r, false)
    and not coalesce(dc.m && q.r, false)
  order by x.t, x.ordine, x.barbiere_id;
$$;

-- Controlli comuni alle due funzioni pubbliche. Errori P0001 con hint stabili:
-- servizio_non_disponibile (servizio inesistente o spento, barbiere che non lo fa o spento),
-- non_trovato (ignora non è un appuntamento prenotato del chiamante).
create function private.controlla_richiesta_orari(p_servizio uuid, p_barbiere uuid, p_ignora uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if p_servizio is null or not exists (
    select 1 from public.servizi s where s.id = p_servizio and s.attivo
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio non disponibile');
  end if;
  if p_barbiere is not null and not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id and bs.servizio_id = p_servizio
    where b.id = p_barbiere and b.attivo
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;
  -- R-04: ignora vale solo per un appuntamento prenotato del chiamante, altrimenti chi conosce un
  -- id ne ricaverebbe giorno, ora e barbiere vedendo comparire l'orario.
  if p_ignora is not null and not exists (
    select 1 from public.appuntamenti a
    where a.id = p_ignora and a.cliente_id = (select auth.uid()) and a.stato = 'prenotato'
  ) then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
end;
$$;

-- Orari liberi per un servizio, con un barbiere o con "Chiunque" (barbiere vuoto), da un giorno
-- (data locale del salone, vuota = oggi) per 1–14 giorni. Solo barbiere e inizio.
-- security definer: legge appuntamenti e chiusure che il cliente non vede; non restituisce niente
-- di quei dati.
create function public.orari_liberi(
  servizio uuid,
  barbiere uuid default null,
  dal date default null,
  giorni integer default 14,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
set statement_timeout = '3s'
as $$
declare
  fuso text;
  oggi date;
begin
  perform private.controlla_richiesta_orari(servizio, barbiere, ignora);
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  dal := coalesce(dal, oggi);
  if giorni is null or giorni not between 1 and 14 or dal < oggi or dal > oggi + 366 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  return query
    select x.barbiere_id, x.inizio
    from private.orari_liberi_periodo(servizio, barbiere, dal, dal + giorni - 1,
                                      (select auth.uid()), ignora) x;
end;
$$;

comment on function public.orari_liberi(uuid, uuid, date, integer, uuid) is
  'Orari liberi (barbiere e inizio) per un servizio, da un giorno locale per 1–14 giorni.';

-- Il primo orario libero di ogni barbiere che fa il servizio (o di uno solo), entro i giorni
-- prenotabili: serve alla card "Primo posto libero", a "Chiunque" e a dire "nessun posto nei
-- prossimi N giorni" (R-03). Cerca una settimana alla volta e si ferma appena li ha trovati tutti.
create function public.primi_posti_liberi(
  servizio uuid,
  barbiere uuid default null,
  ignora uuid default null
)
returns table (barbiere_id uuid, inizio timestamptz)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
set statement_timeout = '3s'
as $$
declare
  imp public.impostazioni_salone;
  giorno date;
  ultimo date;
  da_trovare integer;
  trovati uuid[] := '{}';
  inizi timestamptz[] := '{}';
  r record;
begin
  perform private.controlla_richiesta_orari(servizio, barbiere, ignora);
  select * into imp from public.impostazioni_salone;
  giorno := (now() at time zone imp.fuso_orario)::date;
  ultimo := (private.limite_prenotazioni(imp.fuso_orario, imp.giorni_prenotabili)
             at time zone imp.fuso_orario)::date;

  -- Si cercano solo i barbieri che hanno almeno una fascia lunga quanto il servizio: per gli
  -- altri nessun giorno può avere un posto, e la ricerca durerebbe tutti i giorni prenotabili.
  select count(*) into da_trovare
  from public.barbieri b
  join public.barbieri_servizi bs on bs.barbiere_id = b.id and bs.servizio_id = servizio
  join public.servizi s on s.id = bs.servizio_id
  where b.attivo and (primi_posti_liberi.barbiere is null or b.id = primi_posti_liberi.barbiere)
    and exists (
      select 1 from public.orari_settimanali o
      where o.barbiere_id = b.id
        and o.fine - o.inizio >= make_interval(mins => s.durata_minuti)
    );

  while giorno <= ultimo and cardinality(trovati) < da_trovare loop
    for r in
      select distinct on (x.barbiere_id) x.barbiere_id, x.inizio
      from private.orari_liberi_periodo(servizio, primi_posti_liberi.barbiere, giorno,
                                        least(giorno + 6, ultimo), (select auth.uid()),
                                        ignora, trovati) x
      order by x.barbiere_id, x.inizio
    loop
      trovati := trovati || r.barbiere_id;
      inizi := inizi || r.inizio;
    end loop;
    giorno := giorno + 7;
  end loop;

  return query
    select t.b, t.i
    from unnest(trovati, inizi) as t (b, i)
    join public.barbieri b on b.id = t.b
    order by t.i, b.ordine, t.b;
end;
$$;

comment on function public.primi_posti_liberi(uuid, uuid, uuid) is
  'Il primo orario libero di ogni barbiere che fa il servizio, entro i giorni prenotabili.';

-- Permessi: le funzioni private non le chiama nessuno da fuori; le pubbliche solo chi ha un
-- account (T2-10: gli orari non si leggono in massa senza account).
revoke all on function private.ora_locale_valida(timestamp, text) from public, anon, authenticated;
revoke all on function private.limite_prenotazioni(text, integer) from public, anon, authenticated;
revoke all on function private.orario_prenotabile(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.orari_liberi_periodo(uuid, uuid, date, date, uuid, uuid, uuid[])
  from public, anon, authenticated;
revoke all on function private.controlla_richiesta_orari(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.orari_liberi(uuid, uuid, date, integer, uuid) from public, anon;
revoke all on function public.primi_posti_liberi(uuid, uuid, uuid) from public, anon;
grant execute on function public.orari_liberi(uuid, uuid, date, integer, uuid) to authenticated;
grant execute on function public.primi_posti_liberi(uuid, uuid, uuid) to authenticated;
