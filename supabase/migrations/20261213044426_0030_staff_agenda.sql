-- 0030 · Apre l'agenda allo staff (tappa 3, PR 1)
-- Il barbiere legge tutti gli appuntamenti (F1-07), ma dei clienti vede solo ciò che gli serve,
-- dalle funzioni dell'agenda e mai dalla riga intera di profili (T3-05). Il proprietario può essere
-- anche barbiere, con la sua scheda (Luigi: revisione del piano, B5). Lo staff può eliminare il
-- proprio account, tranne l'ultimo proprietario (App Store 5.1.1(v), GDPR art. 17; revisione, I5).
--
-- Contenuto:
-- - private.barbiere_corrente() vale per ogni account dello staff collegato a una scheda attiva;
-- - private.e_staff(), public.mio_ruolo();
-- - policy: il barbiere non legge più profili e appuntamenti dei clienti dall'API (solo i propri);
-- - private.appuntamento_prima_di_aggiornare: l'account eliminato non tocca aggiornato_il;
-- - private.orari_liberi_periodo con il modo "salone" (senza preavviso né limite dei giorni);
-- - public.agenda_salone, public.appuntamento_salone, public.chiusure_salone;
-- - public.appuntamenti_fuori_orario controllata con private.e_staff();
-- - public.elimina_account per lo staff; public.esporta_miei_dati versione 3;
-- - private.annulla_prima_di_cancellare_profilo in un'istruzione sola (account tolto dal pannello).

-- ---------------------------------------------------------------------------------------------
-- Ruoli

-- La scheda del barbiere collegata all'account corrente, se l'account ha un ruolo nello staff
-- (barbiere o proprietario) e la scheda è attiva. Il proprietario collegato alla sua scheda ha
-- così la sua colonna, le sue notifiche e le sue preferenze come ogni barbiere (B5). Togliendo
-- tutti i ruoli o disattivando la scheda, l'account perde l'accesso da barbiere.
create or replace function private.barbiere_corrente()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from private.account_barbieri ab
  join public.barbieri b on b.id = ab.barbiere_id
  where ab.utente_id = (select auth.uid())
    and b.attivo
    and exists (select 1 from public.ruoli_utente r where r.utente_id = ab.utente_id);
$$;

-- Lo staff che usa il gestionale: il proprietario, o un barbiere collegato a una scheda attiva.
-- Un account con il ruolo "barbiere" ma senza scheda, o con la scheda disattivata, non è staff.
create function private.e_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.e_proprietario() or private.barbiere_corrente() is not null;
$$;

revoke all on function private.e_staff() from public, anon;
grant execute on function private.e_staff() to authenticated, service_role;

-- Il ruolo dell'account collegato, per l'app: se è proprietario e quale scheda di barbiere ha
-- (anche tutte e due). Un cliente riceve falso e nessuna scheda. Decide solo cosa mostrare: i
-- permessi restano nelle policy e nelle funzioni (ADR 0002).
create function public.mio_ruolo()
returns table (proprietario boolean, barbiere_id uuid)
language sql
stable
set search_path = ''
as $$
  select coalesce(private.e_proprietario(), false), private.barbiere_corrente();
$$;

comment on function public.mio_ruolo() is
  'Ruolo dell''account collegato: proprietario sì o no e la scheda del barbiere collegata (o nessuna).';

revoke all on function public.mio_ruolo() from public, anon;
grant execute on function public.mio_ruolo() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Policy

-- Il barbiere vede tutta l'agenda (F1-07), ma solo dalle funzioni qui sotto. Non legge più le
-- righe di appuntamenti dall'API, nemmeno quelle dei suoi clienti: la riga ha nome intero e
-- telefono di chi non ha l'app, e una policy "lo staff tutti" (come diceva la specifica) avrebbe
-- dato a ogni barbiere, con una richiesta sola, i telefoni di tutto lo storico del salone
-- (revisione della PR, T3-05). Il tempo reale non ne ha bisogno: il segnale passa da
-- realtime.messages, senza righe (T3-03).
drop policy "appuntamenti: il cliente i propri, il barbiere i suoi, il proprietario tutti"
  on public.appuntamenti;
create policy "appuntamenti: il cliente i propri, il proprietario tutti"
on public.appuntamenti for select to authenticated
using (cliente_id = (select auth.uid()) or (select private.e_proprietario()));

-- Il barbiere non legge più la riga dei profili (T3-05): prima vedeva per sempre, data di nascita
-- e consenso compresi, il profilo di chiunque avesse avuto un appuntamento con lui (report finale
-- della tappa 2). Nome, cognome, telefono e conteggi gli arrivano solo dalle funzioni dell'agenda.
drop policy "profili: il cliente il proprio, il barbiere i suoi clienti, il proprietario tutti"
  on public.profili;
create policy "profili: il cliente il proprio, il proprietario tutti"
on public.profili for select to authenticated
using (id = (select auth.uid()) or (select private.e_proprietario()));

-- ---------------------------------------------------------------------------------------------
-- Orari liberi: il modo "salone"

-- Sostituisce la versione della 0026 con un parametro in più, p_salone: per lo staff (agenda e,
-- dalla 0032, orari_liberi_salone) niente preavviso e niente limite dei giorni prenotabili. Tutto
-- il resto, compreso il calcolo per il cliente, è uguale.
drop function private.orari_liberi_periodo(uuid, uuid, date, date, uuid, uuid, uuid[]);

create function private.orari_liberi_periodo(
  p_servizio uuid,
  p_barbiere uuid,
  p_dal date,
  p_al date,
  p_cliente uuid,
  p_ignora uuid,
  p_escludi uuid[] default '{}',
  p_salone boolean default false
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
           case when p_salone then now()
                else now() + make_interval(mins => i.minuti_preavviso) end as primo,
           case when p_salone then 'infinity'::timestamptz
                else private.limite_prenotazioni(i.fuso_orario, i.giorni_prenotabili) end as ultimo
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
  fasce as (
    select f.* from private.fasce_effettive(
      (select coalesce(array_agg(brb.id), '{}') from brb), p_dal, p_al) f
  ),
  candidati as (
    select brb.id as barbiere_id, brb.ordine, f.fine as fine_fascia, g.giorno, g.stabile,
           g.giorno + f.inizio + make_interval(mins => k * imp.passo) as locale
    from imp
    cross join brb
    join fasce f on f.barbiere_id = brb.id
    join giorni g on g.giorno = f.giorno
    cross join lateral generate_series(
      0, (extract(epoch from (f.fine - f.inizio))::integer / 60) / imp.passo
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

revoke all on function private.orari_liberi_periodo(uuid, uuid, date, date, uuid, uuid, uuid[], boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Lettura dell'agenda

-- In una chiamata sola tutto quello che serve a disegnare l'agenda di 1–7 giorni locali (regola
-- 16: una richiesta invece di quattro). Solo staff (proprietario e barbieri attivi collegati).
-- barbieri: le schede da mostrare (anche disattivate, per guardare il passato); null o vuoto =
-- quelle attive più quelle con appuntamenti nei giorni chiesti.
-- Dei clienti esce solo il nome breve ("Luca B.") e il tipo: niente telefono, email, data di
-- nascita o consenso (T3-05). Delle chiusure solo gli intervalli, mai il motivo, che può essere
-- personale. "liberi" è il primo orario libero di oggi di ogni barbiere per il suo servizio attivo
-- più breve (T3-10), solo se oggi è tra i giorni chiesti.
-- security definer: il barbiere non legge profili, chiusure degli altri e servizi spenti; da qui
-- escono solo i campi elencati.
create function public.agenda_salone(dal date, giorni integer default 1, barbieri uuid[] default null)
returns json
language plpgsql
stable
security definer
set search_path = ''
set jit = off
as $$
declare
  fuso text;
  oggi date;
  da timestamptz;
  fino timestamptz;
  scelti uuid[];
  liberi json[] := '{}';
  r record;
  risultato json;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  -- Dieci anni avanti e indietro bastano a ogni uso vero; un anno assurdo non costa niente al
  -- database e riceve un errore chiaro.
  if dal is null or giorni is null or giorni not between 1 and 7
     or dal not between oggi - 3660 and oggi + 3660
     or coalesce(cardinality(barbieri), 0) > 50 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  -- Giorni locali del salone: nei giorni del cambio dell'ora la finestra dura 23 o 25 ore.
  da := dal::timestamp at time zone fuso;
  fino := (dal + giorni)::timestamp at time zone fuso;

  select coalesce(array_agg(b.id order by b.ordine, b.id), '{}') into scelti
  from public.barbieri b
  where case
    when barbieri is null or cardinality(barbieri) = 0 then
      b.attivo or exists (
        select 1 from public.appuntamenti x
        where x.barbiere_id = b.id and x.stato <> 'annullato' and x.periodo && tstzrange(da, fino))
    else b.id = any (barbieri)
  end;

  -- Il primo posto libero di oggi, dal momento attuale, con le regole del salone (niente
  -- preavviso), per il servizio attivo più breve di ogni barbiere. Una chiamata per servizio, non
  -- per barbiere (di solito una sola: il servizio più breve lo fanno tutti), perché ogni chiamata
  -- di private.orari_liberi_periodo costa soprattutto la pianificazione (regola 16).
  if oggi >= dal and oggi < dal + giorni then
    for r in
      select m.servizio, array_agg(m.barbiere) as chi
      from (
        select b.id as barbiere, (
          select s.id from public.servizi s
          join public.barbieri_servizi bs on bs.servizio_id = s.id and bs.barbiere_id = b.id
          where s.attivo
          order by s.durata_minuti, s.ordine, s.id
          limit 1) as servizio
        from public.barbieri b
        where b.id = any (scelti) and b.attivo
      ) m
      where m.servizio is not null
      group by m.servizio
    loop
      liberi := liberi || array(
        select json_build_object('barbiere_id', x.barbiere_id, 'inizio', min(x.inizio))
        from private.orari_liberi_periodo(
               r.servizio, null, oggi, oggi, null, null,
               (select coalesce(array_agg(b.id), '{}') from public.barbieri b where b.id <> all (r.chi)),
               true) x
        group by x.barbiere_id);
    end loop;
  end if;

  -- json e non jsonb, e le espressioni scritte qui invece che in funzioni di aiuto: con una
  -- settimana piena (500 appuntamenti) il JSON binario e le chiamate per riga costavano più di
  -- tutta la lettura (regola 16).
  with fasce as materialized (
    -- Anche il giorno prima: un appuntamento iniziato prima della mezzanotte si giudica sull'orario
    -- del giorno in cui comincia.
    select f.* from private.fasce_effettive(scelti, dal - 1, dal + giorni - 1) f
  ),
  app as (
    select a.id, a.barbiere_id, lower(a.periodo) as inizio, upper(a.periodo) as fine, a.stato,
           a.servizio_id, s.nome as servizio,
           -- Nome e iniziale del cognome ("Luca B."), o solo il nome. Per chi non ha l'app il
           -- salone scrive nome e cognome in un campo solo: prima parola e iniziale dell'ultima
           -- ("Franco Pace" -> "Franco P."), mai il cognome intero nell'agenda.
           case when a.cliente_id is not null then
                  nullif(concat_ws(' ', nullif(btrim(p.nome), ''),
                    case when nullif(btrim(p.cognome), '') is not null
                         then upper(left(btrim(p.cognome), 1)) || '.' end), '')
                else (select nullif(concat_ws(' ', m[1], upper(m[2]) || '.'), '')
                      from regexp_match(btrim(a.nome_cliente), '^(\S+)(?:.*\s(\S))?') m)
                end as cliente,
           case when a.cliente_id is not null then 'app'
                when a.nome_cliente is not null then 'senza_app'
                else 'anonimo' end as tipo_cliente,
           null::uuid as serie_id,
           -- Fuori orario: non sta tutto dentro una fascia del giorno locale in cui comincia (le
           -- fasce non si sovrappongono, quindi al più una corrisponde).
           f.barbiere_id is null as fuori_orario
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    left join public.profili p on p.id = a.cliente_id
    left join fasce f
      on f.barbiere_id = a.barbiere_id
     and f.giorno = (lower(a.periodo) at time zone fuso)::date
     and f.inizio <= (lower(a.periodo) at time zone fuso)::time
     and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine
    where a.barbiere_id = any (scelti)
      and a.stato <> 'annullato'
      and a.periodo && tstzrange(da, fino, '[)')
  )
  select json_build_object(
    'dal', dal,
    'giorni', giorni,
    'fuso_orario', fuso,
    'barbieri', coalesce((
      select json_agg(json_build_object(
          'id', b.id, 'nome', b.nome, 'foto_percorso', b.foto_percorso, 'ordine', b.ordine,
          'attivo', b.attivo) order by b.ordine, b.id)
      from public.barbieri b where b.id = any (scelti)), '[]'::json),
    'appuntamenti', coalesce((select json_agg(a order by a.inizio, a.barbiere_id) from app a), '[]'::json),
    'fasce', coalesce((
      select json_agg(json_build_object(
          'barbiere_id', f.barbiere_id, 'giorno', f.giorno, 'inizio', f.inizio, 'fine', f.fine)
        order by f.giorno, f.barbiere_id, f.inizio)
      from fasce f where f.giorno >= dal), '[]'::json),
    'chiusure', coalesce((
      select json_agg(json_build_object(
          'id', c.id, 'barbiere_id', c.barbiere_id,
          'inizio', lower(c.periodo), 'fine', upper(c.periodo))
        order by lower(c.periodo), c.id)
      from public.chiusure c
      where (c.barbiere_id is null or c.barbiere_id = any (scelti))
        and c.periodo && tstzrange(da, fino, '[)')), '[]'::json),
    'liberi', to_json(liberi)
  )
  into risultato;

  return risultato;
end;
$$;

comment on function public.agenda_salone(date, integer, uuid[]) is
  'Agenda di 1–7 giorni locali in un JSON: barbieri, appuntamenti (nome breve del cliente), fasce, chiusure senza motivo, primi posti liberi di oggi. Solo staff.';

revoke all on function public.agenda_salone(date, integer, uuid[]) from public, anon;
grant execute on function public.agenda_salone(date, integer, uuid[]) to authenticated;

-- Il dettaglio di un appuntamento per lo staff: quando, servizio con prezzo, barbiere e il
-- cliente con nome, cognome, telefono e conteggi (cliente dal, tagli svolti, mancati). Mai email,
-- data di nascita, consenso o preferenze (T3-05). Lo storico delle modifiche arriva con la 0032:
-- qui la chiave c'è vuota.
create function public.appuntamento_salone(appuntamento_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  risultato jsonb;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;

  select jsonb_build_object(
    'id', a.id,
    'barbiere_id', a.barbiere_id,
    'barbiere', b.nome,
    'servizio_id', a.servizio_id,
    'servizio', s.nome,
    'prezzo_centesimi', a.prezzo_centesimi,
    'inizio', lower(a.periodo),
    'fine', upper(a.periodo),
    'stato', a.stato,
    'motivo_annullamento', a.motivo_annullamento,
    'annullato_il', a.annullato_il,
    'creato_il', a.creato_il,
    -- La versione dell'appuntamento: le funzioni che lo cambiano (0032, 0033) la confrontano.
    'aggiornato_il', a.aggiornato_il,
    'serie_id', null,
    'fuori_orario', not exists (
      select 1
      from private.fasce_effettive(array[a.barbiere_id],
             (lower(a.periodo) at time zone fuso)::date,
             (lower(a.periodo) at time zone fuso)::date) f
      where f.inizio <= (lower(a.periodo) at time zone fuso)::time
        and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine),
    'cliente', case
      when a.cliente_id is not null then jsonb_build_object(
        'tipo', 'app',
        'id', p.id,
        'nome', p.nome,
        'cognome', p.cognome,
        'telefono', p.telefono,
        'cliente_dal', p.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_id = a.cliente_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_id = a.cliente_id and x.stato = 'mancato'))
      when a.nome_cliente is not null then jsonb_build_object(
        'tipo', 'senza_app',
        'id', null,
        'nome', a.nome_cliente,
        'cognome', null,
        'telefono', a.telefono_cliente,
        'cliente_dal', null,
        'tagli', null,
        'mancati', null)
      else jsonb_build_object('tipo', 'anonimo')
    end,
    'storico', '[]'::jsonb
  )
  into risultato
  from public.appuntamenti a
  join public.barbieri b on b.id = a.barbiere_id
  join public.servizi s on s.id = a.servizio_id
  left join public.profili p on p.id = a.cliente_id
  where a.id = appuntamento_salone.appuntamento_id;

  if risultato is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  return risultato;
end;
$$;

comment on function public.appuntamento_salone(uuid) is
  'Dettaglio di un appuntamento per lo staff: cliente con telefono e conteggi, mai email, data di nascita o consenso.';

revoke all on function public.appuntamento_salone(uuid) from public, anon;
grant execute on function public.appuntamento_salone(uuid) to authenticated;

-- Le chiusure di tutti tra due giorni locali (compresi), per lo staff: il barbiere vede in sola
-- lettura anche le assenze degli altri (revisione del piano, I13), ma il motivo, che può essere
-- un dato sanitario, lo riceve solo il proprietario. La RLS non può nascondere una colonna: per
-- questo una funzione e non la tabella.
create function public.chiusure_salone(dal date, al date)
returns table (id uuid, barbiere_id uuid, inizio timestamptz, fine timestamptz, motivo text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fuso text;
  oggi date;
  proprietario boolean := (select private.e_proprietario());
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  if dal is null or al is null or not isfinite(dal) or not isfinite(al)
     or al < dal or al - dal > 400 or dal not between oggi - 3660 and oggi + 3660 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  return query
    select c.id, c.barbiere_id, lower(c.periodo), upper(c.periodo),
           case when proprietario then c.motivo end
    from public.chiusure c
    where c.periodo && tstzrange(dal::timestamp at time zone fuso,
                                 (al + 1)::timestamp at time zone fuso, '[)')
    order by lower(c.periodo), c.id;
end;
$$;

comment on function public.chiusure_salone(date, date) is
  'Chiusure tra due giorni locali per lo staff; il motivo solo al proprietario.';

revoke all on function public.chiusure_salone(date, date) from public, anon;
grant execute on function public.chiusure_salone(date, date) to authenticated;

-- Sostituisce la versione della 0026: stesso calcolo, controllo dello staff con private.e_staff()
-- (allineata alla policy: il barbiere legge tutti gli appuntamenti, qui senza dati del cliente).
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
-- Eliminazione dell'account dello staff

-- Sostituisce la versione della 0016. Lo staff si può eliminare come un cliente (App Store
-- 5.1.1(v), GDPR art. 17): ruoli e collegamento alla scheda se ne vanno a cascata con l'account,
-- la scheda e i suoi appuntamenti restano al salone. Solo l'ultimo proprietario no, perché il
-- salone resterebbe senza nessuno che lo gestisce: prima dà il ruolo a un'altra persona.
-- Lock consultivo "staff", preso prima di tutto il resto (anche del profilo): due proprietari che
-- si eliminano nello stesso momento non lasciano il salone senza proprietari. Lo stesso lock lo
-- prenderanno le funzioni che tolgono un ruolo (0037). Lo prende anche il cliente: deve vedere i
-- ruoli dopo chi glieli sta dando o togliendo, e un'eliminazione è rara e breve.
create or replace function public.elimina_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('staff', 0));
  if exists (select 1 from public.ruoli_utente where utente_id = utente and ruolo = 'proprietario')
     and not exists (select 1 from public.ruoli_utente
                     where ruolo = 'proprietario' and utente_id <> utente) then
    raise exception 'Sei l''unico proprietario: prima dai il ruolo a un''altra persona'
      using errcode = 'P0001', hint = 'ultimo_proprietario';
  end if;

  perform private.cancella_account(utente);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati, versione 3

-- Sostituisce la versione della 0029. Versione 3, l'unica nuova della tappa 3 (le chiavi aggiunte
-- dopo non la cambiano): la chiave registro_modifiche conterrà le modifiche agli appuntamenti
-- fatte da questo account nel gestionale (dalla 0032; finché non c'è il registro è vuota).
-- Per lo staff restano ruoli_nel_salone (anche tutti e due) e scheda_barbiere.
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
    -- Le modifiche agli appuntamenti fatte da questo account nel gestionale (registro della 0032).
    'registro_modifiche', '[]'::jsonb,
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
  'Tutti i dati personali dell''account collegato in un JSON (GDPR, articoli 15 e 20). Formato: versione 3.';

-- ---------------------------------------------------------------------------------------------
-- Account eliminato: creato_da diventa null (on delete set null) su tutti gli appuntamenti che
-- quella persona dello staff ha inserito. Prima il trigger cambiava aggiornato_il di centinaia di
-- appuntamenti, che è la versione con cui l'agenda riconosce una modifica concorrente (0032): le
-- modifiche in corso degli altri sarebbero fallite. Se cambia solo creato_da, la riga resta com'è.
-- Il resto è uguale alla 0028.
create or replace function private.appuntamento_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.creato_da is distinct from old.creato_da
     and (to_jsonb(new) - 'creato_da') = (to_jsonb(old) - 'creato_da') then
    return new;
  end if;
  new.aggiornato_il := now();
  if new.stato in ('svolto', 'mancato') and old.stato = 'prenotato'
     and lower(new.periodo) > now() + interval '1 hour' then
    -- raise diretto: il trigger gira con i permessi di chi aggiorna, che non esegue
    -- private.rifiuta.
    raise exception 'Non è ancora il momento: per toglierlo annullalo, così il cliente lo sa'
      using errcode = 'P0001', hint = 'non_ancora_iniziato';
  end if;
  if new.stato = 'annullato' and old.stato <> 'annullato' then
    new.annullato_il := now();
    new.motivo_annullamento := coalesce(new.motivo_annullamento, 'salone');
  elsif new.stato <> 'annullato' then
    if old.motivo_annullamento = 'spostato' then
      raise exception 'Questo appuntamento è stato spostato: modifica quello nuovo'
        using errcode = 'P0001', hint = 'spostato_non_riattivabile';
    end if;
    new.annullato_il := null;
    new.motivo_annullamento := null;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Account tolto dal pannello (delete da auth.users, Studio o API di amministrazione) di un cliente
-- che aveva spostato un appuntamento ancora da fare: falliva con 23503 su creato_da. Il primo
-- update (annulla) creava una versione nuova della riga in questa transazione, il secondo (toglie
-- sostituisce_id) la riscriveva, e Postgres ricontrolla la chiave esterna di una riga scritta
-- dalla transazione stessa anche se creato_da non cambia: l'account, appena cancellato, non c'era
-- più. Trovato dalla prova di robustezza (pulizia degli account di prova). Ora un update solo,
-- che toglie anche creato_da quando l'appuntamento l'aveva preso il cliente stesso (lo farebbe
-- comunque la chiave esterna, on delete set null). Il resto è uguale alla 0028.
create or replace function private.annulla_prima_di_cancellare_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.dispositivi_notifiche where utente_id = old.id order by id for update;

  update public.appuntamenti a
  set stato = case when a.stato = 'prenotato' and lower(a.periodo) > now()
                   then 'annullato'::public.stato_appuntamento else a.stato end,
      motivo_annullamento = case when a.stato = 'prenotato' and lower(a.periodo) > now()
                                 then 'account_eliminato'::public.motivo_annullamento
                                 else a.motivo_annullamento end,
      nome_cliente = null,
      telefono_cliente = null,
      sostituisce_id = null,
      creato_da = case when a.creato_da = old.id then null else a.creato_da end
  where a.cliente_id = old.id
    and ((a.stato = 'prenotato' and lower(a.periodo) > now())
         or a.nome_cliente is not null or a.telefono_cliente is not null
         or a.sostituisce_id is not null);

  return old;
end;
$$;
