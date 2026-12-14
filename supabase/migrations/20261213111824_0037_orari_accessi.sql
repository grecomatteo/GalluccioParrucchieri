-- 0037 · Orari, regole e accessi dal gestionale (tappa 3, PR 7)
-- Il proprietario cambia dall'app l'orario dei barbieri e del salone, i periodi, chi è nello staff;
-- il server tiene le regole (OR-02, T3-12, T3-13; revisione del piano I4, M7, M10).
--
-- Contenuto:
-- - public.salva_orario: sostituisce una settimana tipo intera (base o di un periodo, di un
--   barbiere o del salone) in una transazione, sotto il lock del barbiere, e dice quanti
--   appuntamenti restano fuori dal nuovo orario: senza conferma si ferma (hint lascia_fuori);
-- - public.salva_periodo, public.ripeti_periodo ("ripeti l'anno prossimo"), public.elimina_periodo,
--   con la stessa conferma;
-- - public.tieni_fuori_orario ("Tieni") e appuntamenti_fuori_orario senza i tenuti, a pagine;
-- - trigger su barbieri: un barbiere con appuntamenti futuri non si disattiva (anche con l'update
--   diretto), e un barbiere nuovo nasce con l'orario base del salone;
-- - public.staff, public.aggiungi_staff, public.togli_staff sotto il lock consultivo "staff", con
--   il registro private.storico_staff (24 mesi, private.pulisci_storico_staff);
-- - esporta_miei_dati: la versione della 0032 con le righe del registro degli accessi.
--
-- Arriva da un thread parallelo alla corsia del database: non ridefinisce prepara_appuntamento,
-- accoda_notifiche, elimina_account né le funzioni di pulizia (piano, I7). Le regole delle
-- prenotazioni (impostazioni_salone) si cambiano con i grant per colonna di oggi.

-- ---------------------------------------------------------------------------------------------
-- Fasce di una settimana tipo

-- Legge e controlla le fasce mandate dall'app: un array di {giorno, inizio, fine}, giorno da 1
-- (lunedì) a 7, ore "HH:MM" al minuto esatto, fine fino a "24:00" e dopo l'inizio. Due fasce dello
-- stesso giorno che si toccano o si accavallano sono un errore (fasce_sovrapposte) con il giorno nel
-- dettaglio, così l'app lo mostra sul giorno giusto. Un array vuoto = tutti i giorni di riposo.
-- Al massimo 70 fasce (dieci al giorno): oltre è un errore dell'app, non un orario.
create function private.leggi_fasce(fasce jsonb)
returns table (giorno smallint, inizio time, fine time)
language plpgsql
immutable
set search_path = ''
as $$
declare
  f jsonb;
  g smallint;
  i time;
  e time;
  letti smallint[] := '{}';
  inizi time[] := '{}';
  fini time[] := '{}';
  k integer;
  j integer;
begin
  if fasce is null or jsonb_typeof(fasce) <> 'array' or jsonb_array_length(fasce) > 70 then
    raise exception 'Fasce non valide' using errcode = 'P0001', hint = 'fasce_non_valide';
  end if;

  for f in select x from jsonb_array_elements(fasce) x loop
    -- coalesce: una chiave assente dà null, e "null" nel controllo non deve passare.
    if not coalesce(
         jsonb_typeof(f) = 'object'
         and jsonb_typeof(f -> 'giorno') = 'number'
         and (f ->> 'giorno') ~ '^[1-7]$'
         and jsonb_typeof(f -> 'inizio') = 'string'
         and jsonb_typeof(f -> 'fine') = 'string'
         and (f ->> 'inizio') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         and (f ->> 'fine') ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$', false) then
      raise exception 'Fasce non valide' using errcode = 'P0001', hint = 'fasce_non_valide',
        detail = coalesce(f ->> 'giorno', '');
    end if;
    g := (f ->> 'giorno')::smallint;
    i := (f ->> 'inizio')::time;
    e := (f ->> 'fine')::time;
    -- time '24:00' è più grande di ogni altra ora del giorno: il confronto vale anche per lei.
    if e <= i then
      raise exception 'La fine di una fascia deve venire dopo l''inizio'
        using errcode = 'P0001', hint = 'fasce_non_valide', detail = g::text;
    end if;
    letti := letti || g;
    inizi := inizi || i;
    fini := fini || e;
  end loop;

  -- Al massimo 70 fasce: il doppio ciclo costa poco e dice esattamente quale giorno sbaglia.
  for k in 1 .. coalesce(cardinality(letti), 0) loop
    for j in k + 1 .. cardinality(letti) loop
      if letti[k] = letti[j] and inizi[k] < fini[j] and inizi[j] < fini[k] then
        raise exception 'Due fasce dello stesso giorno si accavallano'
          using errcode = 'P0001', hint = 'fasce_sovrapposte', detail = letti[k]::text;
      end if;
    end loop;
  end loop;

  return query
    select t.g, t.i, t.e
    from unnest(letti, inizi, fini) as t (g, i, e)
    order by t.g, t.i;
end;
$$;

-- Gli appuntamenti prenotati di un barbiere, non ancora finiti e non "tenuti", che non stanno
-- dentro l'orario che vale nel loro giorno: lo stesso criterio di appuntamenti_fuori_orario, ma su
-- tutto il futuro (lo staff può prenotare oltre i giorni prenotabili dei clienti). Chi salva un
-- orario la chiama prima e dopo il cambiamento, sotto il lock del barbiere: la differenza è il
-- numero esatto di appuntamenti che il cambiamento lascia fuori (revisione del piano, M7).
-- periodo && [adesso, ∞) usa l'indice di esclusione degli appuntamenti (barbiere, periodo).
create function private.fuori_orario_futuri(p_barbiere uuid)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  with imp as (
    select i.fuso_orario as fuso from public.impostazioni_salone i
  ),
  app as (
    select a.id,
           lower(a.periodo) at time zone imp.fuso as li,
           upper(a.periodo) at time zone imp.fuso as ui
    from public.appuntamenti a, imp
    where a.barbiere_id = p_barbiere
      and a.periodo && tstzrange(now(), null)
      and a.stato = 'prenotato'
      and not a.fuori_orario_ok
  ),
  giorni as (
    select min(app.li)::date as dal, max(app.li)::date as al from app
  ),
  fasce as (
    select f.*
    from giorni
    cross join lateral private.fasce_effettive(array[p_barbiere], giorni.dal, giorni.al) f
    where giorni.dal is not null
  )
  select coalesce(array_agg(app.id order by app.id), '{}')
  from app
  where not exists (
    select 1 from fasce f
    where f.giorno = app.li::date
      and f.inizio <= app.li::time
      and app.ui <= f.giorno + f.fine
  );
$$;

-- Il lock di chi cambia l'orario di un barbiere: lo stesso delle prenotazioni (0020), così una
-- prenotazione e un cambio di orario dello stesso barbiere si mettono in fila e il conteggio dei
-- "lasciati fuori" è esatto. Per il salone un lock suo: le sue fasce non decidono prenotazioni.
-- Un cambio di orario non prende il lock di nessun cliente, quindi non inverte l'ordine dei lock.
create function private.blocca_orario(p_barbiere uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended(
    coalesce('barbiere:' || p_barbiere::text, 'orario:salone'), 0));
$$;

-- Dopo un cambiamento: quanti appuntamenti sono fuori adesso e non lo erano prima. Senza conferma,
-- se ce n'è almeno uno, l'errore annulla tutta la funzione (hint lascia_fuori, il numero nel
-- dettaglio): l'app chiede la conferma e richiama con conferma vera.
create function private.conta_lasciati_fuori(p_barbiere uuid, prima uuid[], conferma boolean)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  quanti integer;
begin
  if p_barbiere is null then
    return 0;
  end if;
  select count(*) into quanti
  from unnest(private.fuori_orario_futuri(p_barbiere)) x (id)
  where x.id <> all (prima);
  if quanti > 0 and not coalesce(conferma, false) then
    raise exception '%', case when quanti = 1 then '1 appuntamento resta fuori dal nuovo orario'
                              else format('%s appuntamenti restano fuori dal nuovo orario', quanti) end
      using errcode = 'P0001', hint = 'lascia_fuori', detail = quanti::text;
  end if;
  return quanti;
end;
$$;

-- Sostituisce le fasce di una settimana tipo (base o periodo) con quelle lette.
create function private.scrivi_fasce(p_barbiere uuid, p_periodo uuid, fasce jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  lette jsonb;
begin
  -- Prima si leggono (e si controllano) le fasce nuove, poi si toccano quelle vecchie.
  select coalesce(jsonb_agg(to_jsonb(n)), '[]') into lette from private.leggi_fasce(fasce) n;

  delete from public.orari_settimanali o
  where o.barbiere_id is not distinct from p_barbiere
    and o.periodo_id is not distinct from p_periodo;
  insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  select p_barbiere, p_periodo, n.giorno, n.inizio, n.fine
  from jsonb_to_recordset(lette) as n (giorno smallint, inizio time, fine time);
end;
$$;

-- Solo il proprietario cambia orari e periodi; il barbiere li legge (spec, "Permessi").
create function private.solo_proprietario()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not coalesce(private.e_proprietario(), false) then
    raise exception 'Solo il proprietario' using errcode = '42501';
  end if;
end;
$$;

-- Il periodo indicato, bloccato, con il controllo che sia del barbiere indicato.
create function private.periodo_del_barbiere(p_periodo uuid, p_barbiere uuid)
returns public.periodi_orario
language plpgsql
set search_path = ''
as $$
declare
  p public.periodi_orario;
begin
  select * into p from public.periodi_orario where id = p_periodo for update;
  if p.id is null then
    perform private.rifiuta('non_trovato', 'Periodo non trovato');
  end if;
  if p.barbiere_id is distinct from p_barbiere then
    perform private.rifiuta('parametri_non_validi', 'Il periodo è di un altro barbiere');
  end if;
  return p;
end;
$$;

create function private.controlla_barbiere(p_barbiere uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_barbiere is not null and not exists (select 1 from public.barbieri where id = p_barbiere) then
    perform private.rifiuta('non_trovato', 'Barbiere non trovato');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Salvare orari e periodi

-- Sostituisce in una transazione la settimana tipo di un barbiere (o del salone, barbiere vuoto):
-- l'orario base (periodo vuoto) o quella di un periodo. Non si passa mai per uno stato intermedio:
-- le prenotazioni vedono o tutta la settimana vecchia o tutta la nuova. Restituisce quanti
-- appuntamenti il nuovo orario lascia fuori (0 per il salone, che non decide prenotazioni).
create function public.salva_orario(
  barbiere uuid,
  periodo uuid,
  fasce jsonb,
  conferma boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  prima uuid[];
begin
  perform private.solo_proprietario();
  perform private.controlla_barbiere(barbiere);
  perform private.blocca_orario(barbiere);
  if periodo is not null then
    perform private.periodo_del_barbiere(periodo, barbiere);
  end if;

  prima := case when barbiere is null then '{}' else private.fuori_orario_futuri(barbiere) end;
  perform private.scrivi_fasce(barbiere, periodo, fasce);
  return private.conta_lasciati_fuori(barbiere, prima, conferma);
end;
$$;

comment on function public.salva_orario(uuid, uuid, jsonb, boolean) is
  'Sostituisce la settimana tipo (base o di un periodo) di un barbiere o del salone; senza conferma si ferma se lascia fuori appuntamenti (hint lascia_fuori). Solo proprietario.';

-- I giorni di un periodo dall'app: dal e al compresi. Al massimo 366 giorni, date tra il 2000 e il
-- 2100 come nel vincolo della tabella, ma con un errore che l'app sa tradurre.
create function private.validita_periodo(dal date, al date)
returns daterange
language plpgsql
immutable
set search_path = ''
as $$
begin
  if dal is null or al is null or not isfinite(dal) or not isfinite(al) or al < dal
     or dal < date '2000-01-01' or al > date '2100-12-31' or al - dal + 1 > 366 then
    raise exception 'Le date del periodo non vanno bene: al massimo un anno'
      using errcode = 'P0001', hint = 'periodo_non_valido';
  end if;
  return daterange(dal, al + 1, '[)');
end;
$$;

-- Crea (periodo vuoto) o cambia un periodo: nome, date e la sua settimana tipo, tutto insieme.
-- Il barbiere di un periodo non cambia (0026): per un periodo esistente deve essere lo stesso.
-- Il nome non deve dire il motivo di un'assenza (OR-01, lo ricorda l'app): per le assenze ci sono
-- le chiusure. Restituisce l'id e quanti appuntamenti restano fuori.
create function public.salva_periodo(
  periodo uuid,
  barbiere uuid,
  nome text,
  dal date,
  al date,
  fasce jsonb,
  conferma boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  date_nuove daterange;
  pulito text := btrim(coalesce(nome, ''));
  scelto uuid := periodo;
  prima uuid[];
begin
  perform private.solo_proprietario();
  date_nuove := private.validita_periodo(dal, al);
  if char_length(pulito) > 60 then
    perform private.rifiuta('parametri_non_validi', 'Nome troppo lungo: al massimo 60 caratteri');
  end if;
  perform private.controlla_barbiere(barbiere);
  perform private.blocca_orario(barbiere);
  if scelto is not null then
    perform private.periodo_del_barbiere(scelto, barbiere);
  end if;

  prima := case when barbiere is null then '{}' else private.fuori_orario_futuri(barbiere) end;
  if scelto is null then
    insert into public.periodi_orario (barbiere_id, nome, validita)
    values (barbiere, pulito, date_nuove)
    returning periodi_orario.id into scelto;
  else
    update public.periodi_orario p set nome = pulito, validita = date_nuove where p.id = scelto;
  end if;
  perform private.scrivi_fasce(barbiere, scelto, fasce);

  return jsonb_build_object('id', scelto,
    'lasciati_fuori', private.conta_lasciati_fuori(barbiere, prima, conferma));
end;
$$;

comment on function public.salva_periodo(uuid, uuid, text, date, date, jsonb, boolean) is
  'Crea o cambia un periodo di orario (nome, date comprese, settimana tipo); conferma come salva_orario. Solo proprietario.';

-- "Ripeti l'anno prossimo": una copia del periodo con le date di un anno dopo e la stessa
-- settimana tipo (il 29 febbraio diventa il 28). Rifiutata se la copia c'è già (periodo_esistente).
create function public.ripeti_periodo(periodo uuid, conferma boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.periodi_orario;
  date_nuove daterange;
  ultimo_giorno date;
  copia uuid;
  prima uuid[];
begin
  perform private.solo_proprietario();
  select * into p from public.periodi_orario x where x.id = periodo;
  if p.id is null then
    perform private.rifiuta('non_trovato', 'Periodo non trovato');
  end if;
  perform private.blocca_orario(p.barbiere_id);
  p := private.periodo_del_barbiere(periodo, p.barbiere_id);

  -- Un anno dopo, sulle date comprese. Il 29 febbraio diventa il 28; un periodo che finisce
  -- l'ultimo giorno di febbraio finisce l'ultimo giorno di febbraio anche l'anno dopo (28 o 29),
  -- così non si perde né si aggiunge un giorno di fine mese (revisione della PR).
  ultimo_giorno := upper(p.validita) - 1;
  ultimo_giorno := case
    when extract(month from ultimo_giorno + 1) = 3 and extract(month from ultimo_giorno) = 2
      then (date_trunc('month', ultimo_giorno + interval '1 year') + interval '1 month')::date - 1
    else (ultimo_giorno + interval '1 year')::date end;
  date_nuove := private.validita_periodo((lower(p.validita) + interval '1 year')::date, ultimo_giorno);
  if exists (select 1 from public.periodi_orario x
             where x.barbiere_id is not distinct from p.barbiere_id and x.validita = date_nuove) then
    perform private.rifiuta('periodo_esistente', 'C''è già un periodo con queste date');
  end if;

  prima := case when p.barbiere_id is null then '{}' else private.fuori_orario_futuri(p.barbiere_id) end;
  insert into public.periodi_orario (barbiere_id, nome, validita)
  values (p.barbiere_id, p.nome, date_nuove)
  returning periodi_orario.id into copia;
  insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
  select o.barbiere_id, copia, o.giorno_settimana, o.inizio, o.fine
  from public.orari_settimanali o where o.periodo_id = p.id;

  return jsonb_build_object('id', copia,
    'lasciati_fuori', private.conta_lasciati_fuori(p.barbiere_id, prima, conferma));
end;
$$;

comment on function public.ripeti_periodo(uuid, boolean) is
  'Copia un periodo di orario con le date di un anno dopo; conferma come salva_orario. Solo proprietario.';

-- Toglie un periodo (e le sue fasce): nei suoi giorni torna a valere l'orario base o un altro
-- periodo, quindi può lasciare fuori appuntamenti come ogni cambio di orario.
create function public.elimina_periodo(periodo uuid, conferma boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.periodi_orario;
  prima uuid[];
begin
  perform private.solo_proprietario();
  select * into p from public.periodi_orario x where x.id = periodo;
  if p.id is null then
    perform private.rifiuta('non_trovato', 'Periodo non trovato');
  end if;
  perform private.blocca_orario(p.barbiere_id);
  p := private.periodo_del_barbiere(periodo, p.barbiere_id);

  prima := case when p.barbiere_id is null then '{}' else private.fuori_orario_futuri(p.barbiere_id) end;
  delete from public.periodi_orario x where x.id = p.id;
  return private.conta_lasciati_fuori(p.barbiere_id, prima, conferma);
end;
$$;

comment on function public.elimina_periodo(uuid, boolean) is
  'Toglie un periodo di orario; conferma come salva_orario. Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Fuori orario: "Tieni"

-- L'appuntamento resta com'è e non compare più tra i fuori orario (fuori_orario_ok, colonna della
-- 0032, che torna falsa se l'appuntamento si sposta senza conferma). Per lo staff, come le altre
-- decisioni sugli appuntamenti (anche il barbiere inserisce fuori orario con la conferma).
-- Ordine dei lock delle funzioni che scrivono appuntamenti: profilo del cliente, lock del cliente,
-- lock del barbiere, riga. Se nel frattempo l'appuntamento è passato a un altro barbiere o cliente,
-- i lock presi non sono più i suoi: appuntamento_cambiato, e l'app riprova.
create function public.tieni_fuori_orario(appuntamento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.appuntamenti;
begin
  if not coalesce((select private.e_staff()), false) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;

  -- Lock nell'ordine di tutte le operazioni del salone (0032): profilo e lock del cliente, account
  -- di chi lavora (che non si elimina a metà), barbiere, riga. Se cliente o barbiere cambiano
  -- mentre si prendono i lock: appuntamento_cambiato, l'app rilegge e riprova.
  b := private.blocca_appuntamento_salone(tieni_fuori_orario.appuntamento_id);
  if b.stato <> 'prenotato' or upper(b.periodo) <= now() then
    perform private.rifiuta('non_modificabile', 'Questo appuntamento non si può più cambiare');
  end if;
  if not b.fuori_orario_ok then
    update public.appuntamenti x set fuori_orario_ok = true where x.id = b.id;
  end if;
end;
$$;

comment on function public.tieni_fuori_orario(uuid) is
  '"Tieni": l''appuntamento fuori orario resta com''è e sparisce dall''elenco dei fuori orario. Solo staff.';

-- Sostituisce la versione della 0030: stesso calcolo, senza gli appuntamenti tenuti, e a pagine
-- (revisione R6: PostgREST taglia a 1000 righe senza errore, e togliendo l'orario a un barbiere con
-- un anno di appuntamenti si va oltre). Al massimo `quanti` righe (1–1000, di partenza 500) in
-- ordine di inizio e id; la pagina dopo si chiede con inizio e id dell'ultima riga ricevuta
-- (dopo_inizio, dopo_id: tutti e due o nessuno). Finite le righe, la pagina ne ha meno di quanti.
drop function public.appuntamenti_fuori_orario(integer);
create function public.appuntamenti_fuori_orario(
  giorni integer default 60,
  dopo_inizio timestamptz default null,
  dopo_id uuid default null,
  quanti integer default 500
)
returns table (appuntamento_id uuid, barbiere_id uuid, inizio timestamptz, fine timestamptz,
               dal_salone boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if giorni is null or giorni not between 1 and 366
     or quanti is null or quanti not between 1 and 1000
     or (dopo_inizio is null) <> (dopo_id is null) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;

  return query
    with fasce as (
      select f.* from private.fasce_effettive(
        (select coalesce(array_agg(b.id), '{}') from public.barbieri b), oggi, oggi + giorni) f
    )
    select a.id, a.barbiere_id, lower(a.periodo), upper(a.periodo),
           (a.cliente_id is null or a.creato_da is distinct from a.cliente_id)
    from public.appuntamenti a
    where a.stato = 'prenotato'
      and not a.fuori_orario_ok
      and upper(a.periodo) > now()
      and lower(a.periodo) < (oggi + giorni)::timestamp at time zone fuso
      and (appuntamenti_fuori_orario.dopo_inizio is null
           or (lower(a.periodo), a.id) > (appuntamenti_fuori_orario.dopo_inizio, appuntamenti_fuori_orario.dopo_id))
      and not exists (
        select 1 from fasce f
        where f.barbiere_id = a.barbiere_id
          and f.giorno = (lower(a.periodo) at time zone fuso)::date
          and f.inizio <= (lower(a.periodo) at time zone fuso)::time
          and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
      )
    order by lower(a.periodo), a.id
    limit quanti;
end;
$$;

revoke all on function public.appuntamenti_fuori_orario(integer, timestamptz, uuid, integer) from public, anon;
grant execute on function public.appuntamenti_fuori_orario(integer, timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Barbieri

-- Un barbiere con appuntamenti da fare non si disattiva (T3-12): i suoi clienti resterebbero con
-- un appuntamento che non potrebbero più spostare, senza un avviso. Prima si chiudono i suoi
-- giorni (le chiusure avvisano i clienti), poi lo si disattiva. In un trigger, così vale anche per
-- l'update diretto che il proprietario ha su barbieri.attivo (revisione del piano, I4). Sotto il
-- lock del barbiere, lo stesso delle prenotazioni: una prenotazione non entra fra il controllo e la
-- disattivazione, e una che aspettava il lock dopo la disattivazione trova il barbiere spento.
-- Come le altre regole del salone, la salta solo il server (Studio, script): non passa dall'API
-- come utente. Nel dettaglio quanti sono e quando finisce l'ultimo (in JSON), per la chiusura che
-- l'app propone già compilata.
create function private.controlla_disattivazione_barbiere()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quanti integer;
  ultimo timestamptz;
begin
  if old.attivo and not new.attivo
     and coalesce((select auth.jwt() ->> 'role'), '') = 'authenticated' then
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || new.id::text, 0));
    select count(*), max(upper(a.periodo)) into quanti, ultimo
    from public.appuntamenti a
    where a.barbiere_id = new.id
      and a.periodo && tstzrange(now(), null)
      and a.stato = 'prenotato';
    if quanti > 0 then
      raise exception '%', format('%s ha %s da adesso in poi: chiudi i suoi giorni per avvisare i clienti, poi disattivalo',
          new.nome, case when quanti = 1 then '1 appuntamento' else quanti || ' appuntamenti' end)
        using errcode = 'P0001', hint = 'appuntamenti_futuri',
              detail = json_build_object('quanti', quanti, 'ultimo', ultimo)::text;
    end if;
  end if;
  return new;
end;
$$;

create trigger controlla_disattivazione_barbiere
before update of attivo on public.barbieri
for each row execute function private.controlla_disattivazione_barbiere();

-- Un barbiere nuovo nasce con l'orario base del salone come suo orario base, così non nasce senza
-- orario (si cambia dopo). Il controllo è differito alla fine della transazione: chi crea il
-- barbiere e le sue fasce insieme (seed, script) tiene le sue, e la copia avviene solo se a quel
-- punto non ne ha nessuna.
create function private.copia_orario_salone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.barbieri where id = new.id)
     and not exists (select 1 from public.orari_settimanali where barbiere_id = new.id) then
    insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
    select new.id, o.giorno_settimana, o.inizio, o.fine
    from public.orari_settimanali o
    where o.barbiere_id is null and o.periodo_id is null;
  end if;
  return null;
end;
$$;

create constraint trigger copia_orario_salone
after insert on public.barbieri
deferrable initially deferred
for each row execute function private.copia_orario_salone();

-- ---------------------------------------------------------------------------------------------
-- Accessi dello staff (T3-13)

-- Il registro di chi ha dato o tolto un accesso (spec, "Chi può entrare"). Conservazione 24 mesi
-- (private.pulisci_storico_staff, nella pulizia notturna); legittimo interesse del salone a sapere
-- chi ha dato accesso ai dati dei clienti. Con l'eliminazione di un account il suo id diventa
-- vuoto, la riga resta (chi l'ha fatto o a chi, "un account eliminato"). Nessun accesso dall'API.
create table private.storico_staff (
  id bigint generated always as identity primary key,
  il timestamptz not null default now(),
  fatto_da uuid references auth.users (id) on delete set null,
  utente_id uuid references auth.users (id) on delete set null,
  azione text not null check (azione in ('aggiunto', 'cambiato', 'tolto')),
  prima jsonb,
  dopo jsonb
);

comment on table private.storico_staff is
  'Registro degli accessi dello staff dati e tolti dal gestionale: chi, a chi, cosa, quando. 24 mesi.';

create index storico_staff_il_idx on private.storico_staff (il);
create index storico_staff_fatto_da_idx on private.storico_staff (fatto_da);
create index storico_staff_utente_idx on private.storico_staff (utente_id);

alter table private.storico_staff enable row level security;
revoke all on table private.storico_staff from public, anon, authenticated;

-- L'accesso di un account com'è adesso: proprietario sì o no, la scheda collegata. Null se non ha
-- nessun ruolo.
create function private.accesso_staff(p_utente uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when exists (select 1 from public.ruoli_utente r where r.utente_id = p_utente)
    then jsonb_build_object(
      'proprietario', exists (select 1 from public.ruoli_utente r
                              where r.utente_id = p_utente and r.ruolo = 'proprietario'),
      'barbiere_id', (select ab.barbiere_id from private.account_barbieri ab where ab.utente_id = p_utente))
  end;
$$;

-- L'ultimo proprietario non perde il ruolo: il salone resterebbe senza nessuno che lo gestisce.
-- Da chiamare sotto il lock "staff".
create function private.resta_un_proprietario(p_utente uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if exists (select 1 from public.ruoli_utente where utente_id = p_utente and ruolo = 'proprietario')
     and not exists (select 1 from public.ruoli_utente
                     where ruolo = 'proprietario' and utente_id <> p_utente) then
    raise exception 'È l''unico proprietario: prima dai il ruolo a un''altra persona'
      using errcode = 'P0001', hint = 'ultimo_proprietario';
  end if;
end;
$$;

-- Chi ha un ruolo, per "Chi può entrare": nome e cognome del profilo, email dell'account, se è
-- proprietario e la scheda collegata (anche per il proprietario che è anche barbiere). Solo il
-- proprietario: l'email dello staff non la vede nessun altro.
create function public.staff()
returns table (utente_id uuid, nome text, cognome text, email text, proprietario boolean,
               barbiere_id uuid, barbiere text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  return query
    select u.id, p.nome, p.cognome, u.email::text,
           bool_or(r.ruolo = 'proprietario'), ab.barbiere_id, b.nome
    from public.ruoli_utente r
    join auth.users u on u.id = r.utente_id
    left join public.profili p on p.id = u.id
    left join private.account_barbieri ab on ab.utente_id = u.id
    left join public.barbieri b on b.id = ab.barbiere_id
    group by u.id, p.nome, p.cognome, u.email, ab.barbiere_id, b.nome
    order by bool_or(r.ruolo = 'proprietario') desc, lower(coalesce(p.nome, '')),
             lower(coalesce(p.cognome, '')), u.id;
end;
$$;

comment on function public.staff() is
  'Chi ha un ruolo nello staff, con email, ruolo e scheda collegata. Solo proprietario.';

-- Dà (o cambia) l'accesso di un account cercato per email esatta, maiuscole e spazi ai lati a
-- parte: proprietario (con o senza la sua scheda di barbiere) o barbiere con la sua scheda. Il
-- server non suggerisce indirizzi simili: "Nessun account con questa email" e basta. Serve l'email
-- confermata (M10): un ruolo non va a un indirizzo che nessuno ha dimostrato di possedere. Chiamata
-- due volte con gli stessi valori non cambia niente; con valori diversi cambia l'accesso
-- (anche da proprietario a barbiere, salvo l'ultimo proprietario). Sotto il lock "staff", lo stesso
-- di elimina_account, preso per primo. Gli appuntamenti personali dell'account restano suoi.
create function public.aggiungi_staff(email text, proprietario boolean, barbiere uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cercata text := lower(btrim(coalesce(email, '')));
  utente uuid;
  confermata timestamptz;
  prima jsonb;
  dopo jsonb;
begin
  if cercata = '' or char_length(cercata) > 320 or proprietario is null
     or (not proprietario and barbiere is null) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  -- Prima il lock, poi il ruolo: una chiamata in attesa del lock rilegge il ruolo dopo chi glielo
  -- stava togliendo, così un proprietario appena tolto non dà più accessi (revisione della PR).
  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  perform private.solo_proprietario();

  -- auth.users.email ha un indice unico solo tra gli account non anonimi; Auth la salva minuscola.
  select u.id, u.email_confirmed_at into utente, confermata
  from auth.users u
  where lower(u.email) = cercata and not coalesce(u.is_anonymous, false)
  order by u.created_at
  limit 1;
  if utente is null then
    perform private.rifiuta('account_non_trovato', 'Nessun account con questa email');
  end if;
  -- L'account bloccato (for key share): se nello stesso istante si elimina (dall'app, dal pannello o
  -- per inattività), la sua eliminazione aspetta questa transazione o questa trova l'account sparito.
  perform 1 from auth.users u where u.id = utente for key share;
  if not found then
    perform private.rifiuta('account_non_trovato', 'Nessun account con questa email');
  end if;
  if confermata is null then
    perform private.rifiuta('email_non_confermata',
      'Questo account non ha ancora confermato l''email: chiedigli di farlo, poi riprova');
  end if;

  if barbiere is not null then
    -- La scheda bloccata: due proprietari che la collegano insieme a due account diversi si
    -- mettono in fila, e il secondo trova il collegamento del primo.
    perform 1 from public.barbieri b where b.id = barbiere and b.attivo for share;
    if not found then
      perform private.rifiuta('barbiere_non_valido', 'Scheda del barbiere non trovata o non attiva');
    end if;
    if exists (select 1 from private.account_barbieri ab
               where ab.barbiere_id = barbiere and ab.utente_id <> utente) then
      perform private.rifiuta('scheda_collegata',
        'Questa scheda è già collegata a un altro account: prima togli il suo accesso');
    end if;
  end if;

  prima := private.accesso_staff(utente);
  dopo := jsonb_build_object('proprietario', proprietario, 'barbiere_id', barbiere);
  if prima is not distinct from dopo then
    return utente;
  end if;
  if not proprietario then
    perform private.resta_un_proprietario(utente);
  end if;

  delete from public.ruoli_utente r where r.utente_id = utente;
  insert into public.ruoli_utente (utente_id, ruolo)
  values (utente, case when proprietario then 'proprietario' else 'barbiere' end::public.ruolo_staff);
  delete from private.account_barbieri ab where ab.utente_id = utente;
  if barbiere is not null then
    insert into private.account_barbieri (barbiere_id, utente_id) values (barbiere, utente);
  end if;

  insert into private.storico_staff (fatto_da, utente_id, azione, prima, dopo)
  values ((select auth.uid()), utente, case when prima is null then 'aggiunto' else 'cambiato' end,
          prima, dopo);
  return utente;
end;
$$;

comment on function public.aggiungi_staff(text, boolean, uuid) is
  'Dà o cambia l''accesso allo staff di un account con l''email confermata (email esatta). Solo proprietario.';

-- Toglie l'accesso: ruoli e collegamento alla scheda. L'accesso al gestionale finisce subito (le
-- policy leggono il ruolo a ogni richiesta); l'account resta, come cliente. L'ultimo proprietario
-- no (ultimo_proprietario), nemmeno se toglie se stesso. Sotto il lock "staff".
create function public.togli_staff(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  prima jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  perform private.solo_proprietario();

  prima := private.accesso_staff(utente);
  if prima is null then
    perform private.rifiuta('non_trovato', 'Questo account non ha un accesso da togliere');
  end if;
  perform private.resta_un_proprietario(utente);

  delete from public.ruoli_utente r where r.utente_id = togli_staff.utente;
  delete from private.account_barbieri ab where ab.utente_id = togli_staff.utente;
  insert into private.storico_staff (fatto_da, utente_id, azione, prima, dopo)
  values ((select auth.uid()), utente, 'tolto', prima, null);
end;
$$;

comment on function public.togli_staff(uuid) is
  'Toglie ruoli e scheda collegata a un account dello staff; mai all''ultimo proprietario. Solo proprietario.';

-- Pulizia notturna del registro: via le righe più vecchie di 24 mesi. La chiama
-- infra/scripts/pulizia-registro.sh; restituisce quante righe ha tolto.
create function private.pulisci_storico_staff()
returns integer
language sql
set search_path = ''
as $$
  with via as (
    delete from private.storico_staff where il < now() - interval '24 months' returning 1
  )
  select count(*)::integer from via;
$$;

-- ---------------------------------------------------------------------------------------------
-- Permessi

revoke all on function private.leggi_fasce(jsonb) from public, anon, authenticated;
-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: le righe del registro degli accessi dello staff

-- Come la versione della 0032 (sempre versione 3: una voce in più non rompe chi legge il file),
-- con la voce registro_accessi_staff. Il resto è identico.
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

revoke all on function private.fuori_orario_futuri(uuid) from public, anon, authenticated;
revoke all on function private.blocca_orario(uuid) from public, anon, authenticated;
revoke all on function private.conta_lasciati_fuori(uuid, uuid[], boolean) from public, anon, authenticated;
revoke all on function private.scrivi_fasce(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.solo_proprietario() from public, anon, authenticated;
revoke all on function private.periodo_del_barbiere(uuid, uuid) from public, anon, authenticated;
revoke all on function private.controlla_barbiere(uuid) from public, anon, authenticated;
revoke all on function private.validita_periodo(date, date) from public, anon, authenticated;
revoke all on function private.controlla_disattivazione_barbiere() from public, anon, authenticated;
revoke all on function private.copia_orario_salone() from public, anon, authenticated;
revoke all on function private.accesso_staff(uuid) from public, anon, authenticated;
revoke all on function private.resta_un_proprietario(uuid) from public, anon, authenticated;
revoke all on function private.pulisci_storico_staff() from public, anon, authenticated;

revoke all on function public.salva_orario(uuid, uuid, jsonb, boolean) from public, anon;
revoke all on function public.salva_periodo(uuid, uuid, text, date, date, jsonb, boolean) from public, anon;
revoke all on function public.ripeti_periodo(uuid, boolean) from public, anon;
revoke all on function public.elimina_periodo(uuid, boolean) from public, anon;
revoke all on function public.tieni_fuori_orario(uuid) from public, anon;
revoke all on function public.staff() from public, anon;
revoke all on function public.aggiungi_staff(text, boolean, uuid) from public, anon;
revoke all on function public.togli_staff(uuid) from public, anon;
grant execute on function public.salva_orario(uuid, uuid, jsonb, boolean) to authenticated;
grant execute on function public.salva_periodo(uuid, uuid, text, date, date, jsonb, boolean) to authenticated;
grant execute on function public.ripeti_periodo(uuid, boolean) to authenticated;
grant execute on function public.elimina_periodo(uuid, boolean) to authenticated;
grant execute on function public.tieni_fuori_orario(uuid) to authenticated;
grant execute on function public.staff() to authenticated;
grant execute on function public.aggiungi_staff(text, boolean, uuid) to authenticated;
grant execute on function public.togli_staff(uuid) to authenticated;
