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
-- - public.tieni_fuori_orario ("Tieni") e appuntamenti_fuori_orario senza i tenuti;
-- - trigger su barbieri: un barbiere con appuntamenti futuri non si disattiva (anche con l'update
--   diretto), e un barbiere nuovo nasce con l'orario base del salone;
-- - public.staff, public.aggiungi_staff, public.togli_staff sotto il lock consultivo "staff", con
--   il registro private.storico_staff (24 mesi, private.pulisci_storico_staff).
--
-- Arriva da un thread parallelo alla corsia del database: non ridefinisce prepara_appuntamento,
-- accoda_notifiche, elimina_account, esporta_miei_dati né le funzioni di pulizia (piano, I7). Le
-- regole delle prenotazioni (impostazioni_salone) si cambiano con i grant per colonna di oggi.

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
  a public.appuntamenti;
  b public.appuntamenti;
begin
  if not coalesce((select private.e_staff()), false) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;

  select * into a from public.appuntamenti x where x.id = tieni_fuori_orario.appuntamento_id;
  if a.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  if a.cliente_id is not null then
    perform 1 from public.profili p where p.id = a.cliente_id for key share;
    perform pg_advisory_xact_lock(hashtextextended(a.cliente_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('barbiere:' || a.barbiere_id::text, 0));
  select * into b from public.appuntamenti x where x.id = a.id for update;
  if b.id is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  -- Passato a un altro barbiere o cliente mentre si prendevano i lock: quelli presi non sono più i
  -- suoi, e riprovare qui li prenderebbe fuori ordine. L'app rilegge e riprova.
  if b.cliente_id is distinct from a.cliente_id or b.barbiere_id <> a.barbiere_id then
    perform private.rifiuta('appuntamento_cambiato', 'L''appuntamento è appena cambiato: riprova');
  end if;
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

-- Sostituisce la versione della 0030: stesso calcolo, senza gli appuntamenti tenuti.
create or replace function public.appuntamenti_fuori_orario(giorni integer default 60)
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
  if giorni is null or giorni not between 1 and 366 then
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
      and not exists (
        select 1 from fasce f
        where f.barbiere_id = a.barbiere_id
          and f.giorno = (lower(a.periodo) at time zone fuso)::date
          and f.inizio <= (lower(a.periodo) at time zone fuso)::time
          and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
      )
    order by lower(a.periodo), a.barbiere_id;
end;
$$;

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
