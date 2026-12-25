-- 0056 · Elenco e scheda dei clienti (tappa 4, PR 4; decisioni T3-05, F1-06).
--
-- - elenco_clienti: tutti i clienti, con e senza app, in ordine alfabetico, a pagine per chiave
--   (dopo l'ultimo nome mostrato, non "salta le prime 500 righe": la pagina 50 costa come la prima e
--   un cliente aggiunto intanto non sposta le altre).
-- - scheda_cliente e storico_cliente: una persona sola.
-- - private.ricerca_cliente e private.telefono_per: le regole di ricerca e di chi vede il telefono,
--   in un posto solo. Le usano anche cerca_clienti e appuntamento_salone, ridefinite qui.
--
-- Mai email, data di nascita o consenso in nessuna risposta, neanche al proprietario.

-- ---------------------------------------------------------------------------------------------
-- Regole condivise

-- Il telefono intero: al proprietario sempre, al barbiere solo se l'ultimo appuntamento che conta
-- (quello del dettaglio, o l'ultimo del cliente) è futuro o finito da al più 30 giorni: chiamare chi
-- è in ritardo, chi non è venuto, chi va spostato. Così l'agenda di dieci anni non diventa una
-- rubrica (T3-05).
create function private.telefono_per(telefono text, ultimo timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select case when private.e_proprietario() or ultimo > now() - interval '30 days' then telefono end
$$;

create function private.telefono_finale(telefono text)
returns text
language sql
immutable
set search_path = ''
as $$
  select right(regexp_replace(telefono, '\D', '', 'g'), 3)
$$;

-- Il testo cercato, pulito, e la condizione su profili o clienti_senza_app ("t"), da mettere in un
-- execute con $1 = modello e $2 = cifre. Una condizione sola per tipo di ricerca: con execute il
-- piano si fa con i valori veri, così il prefisso usa l'indice per prefisso e "contiene" quello dei
-- trigrammi (un piano generico con tutte e tre le strade in OR finiva in una lettura di tutta la
-- tabella). Il testo arriva solo come parametro, mai dentro l'SQL. Condizione null: meno di tre
-- cifre di telefono, nessun risultato.
create function private.ricerca_cliente(
  testo text, out condizione text, out modello text, out cifre text, out per_telefono boolean
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  q text := private.normalizza(testo);
begin
  if q is null or length(q) not between 2 and 60 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  per_telefono := btrim(testo) ~ '^[+0-9 ()./-]+$';
  if per_telefono then
    -- Le cifre nazionali del testo: lo stesso calcolo del telefono salvato, con sei zeri in coda
    -- perché anche "+39 333" perda il prefisso, poi tolti.
    cifre := private.cifre_telefono(regexp_replace(testo, '\D', '', 'g') || '000000');
    cifre := left(cifre, length(cifre) - 6);
    if length(cifre) < 3 then
      return;
    end if;
  end if;
  -- Il testo entra nel modello di like come dato: \ % _ si proteggono.
  modello := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  condizione := case
    when per_telefono then $c$t.telefono_cifre like '%' || $2 || '%'$c$
    when length(q) < 3 then $c$(t.nome_normalizzato like $1 || '%' or t.cognome_normalizzato like $1 || '%')$c$
    else $c$((coalesce(t.nome_normalizzato, '') || ' ' || coalesce(t.cognome_normalizzato, '')) like '%' || $1 || '%'
          or (coalesce(t.cognome_normalizzato, '') || ' ' || coalesce(t.nome_normalizzato, '')) like '%' || $1 || '%')$c$
  end;
end;
$$;

-- L'ordine dell'elenco: nome e cognome senza accenti né maiuscole; chi non ha un nome va in fondo.
create function private.chiave_nome(nome_normalizzato text, cognome_normalizzato text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(nullif(btrim(coalesce(nome_normalizzato, '') || ' ' || coalesce(cognome_normalizzato, '')), ''), '~')
$$;

create index profili_elenco_idx on public.profili
  ((private.chiave_nome(nome_normalizzato, cognome_normalizzato)) collate "C", id);
create index clienti_senza_app_elenco_idx on public.clienti_senza_app
  ((private.chiave_nome(nome_normalizzato, cognome_normalizzato)) collate "C", id);
-- Il filtro "sconto pronto": pochi, letti da qui.
create index premi_pronti_idx on public.premi (carta_id) where stato = 'pronto';

-- ---------------------------------------------------------------------------------------------
-- Elenco

create function public.elenco_clienti(testo text, filtro text, dopo jsonb, quanti integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  condizione text := 'true';
  modello text;
  cifre text;
  dopo_chiave text := dopo ->> 'nome';
  dopo_id uuid;
  ramo text;
  rami text[];
  righe jsonb;
  totale integer;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if filtro is null or filtro not in ('tutti', 'premio_pronto', 'senza_app', 'con_app')
     or quanti is null or quanti not between 1 and 100 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  if jsonb_typeof(dopo) is distinct from 'null' and dopo is not null then
    if jsonb_typeof(dopo) <> 'object' or dopo_chiave is null or length(dopo_chiave) > 200
       or not coalesce(pg_input_is_valid(dopo ->> 'id', 'uuid'), false) then
      perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
    end if;
    dopo_id := (dopo ->> 'id')::uuid;
  end if;
  if btrim(coalesce(testo, '')) <> '' then
    select x.condizione, x.modello, x.cifre into condizione, modello, cifre from private.ricerca_cliente(testo) x;
    if condizione is null then
      return jsonb_build_object('clienti', '[]'::jsonb, 'dopo', null, 'totale', 0);
    end if;
  end if;

  -- Un ramo per tabella: ognuno legge dal suo indice già in ordine e si ferma alla pagina.
  ramo := $q$from public.%1$s t where %2$s$q$;
  rami := array[
    case when filtro <> 'senza_app' then format(ramo, 'profili', condizione
      || case when filtro = 'premio_pronto' then $c$ and t.id in (select c.cliente_id from public.carte c
           where exists (select 1 from public.premi p where p.carta_id = c.id and p.stato = 'pronto'))$c$ else '' end) end,
    case when filtro <> 'con_app' then format(ramo, 'clienti_senza_app', condizione
      || case when filtro = 'premio_pronto' then $c$ and t.id in (select c.cliente_senza_app_id from public.carte c
           where exists (select 1 from public.premi p where p.carta_id = c.id and p.stato = 'pronto'))$c$ else '' end) end];

  execute (
    select 'with pagina as (select * from (' || string_agg(format(
        $q$(select %L::text as tipo, t.id, t.nome, t.cognome, t.telefono,
              private.chiave_nome(t.nome_normalizzato, t.cognome_normalizzato) collate "C" as chiave
            %s and ($3 is null or (private.chiave_nome(t.nome_normalizzato, t.cognome_normalizzato) collate "C", t.id) > ($3 collate "C", $4))
            order by private.chiave_nome(t.nome_normalizzato, t.cognome_normalizzato) collate "C", t.id limit $5 + 1)$q$,
        case x.n when 1 then 'app' else 'senza_app' end, x.ramo), ' union all ' order by x.n)
      || $q$) tutti order by chiave, id limit $5 + 1)
    select jsonb_agg(jsonb_build_object(
        'id', p.id, 'tipo', p.tipo, 'nome', p.nome, 'cognome', p.cognome,
        'telefono_finale', private.telefono_finale(p.telefono),
        'tagli', a.tagli, 'mancati', a.mancati,
        'timbri', c.timbri,
        'premi_pronti', (select count(*) from public.premi r where r.carta_id = c.id and r.stato = 'pronto'),
        'prossimo', a.prossimo, 'chiave', p.chiave) order by p.chiave, p.id)
    from pagina p
    -- Un id è di una tabella sola: l'altra ricerca non trova niente, e tutte e due usano l'indice.
    left join lateral (
      select k.id, k.timbri from public.carte k where k.cliente_id = p.id or k.cliente_senza_app_id = p.id
    ) c on true
    cross join lateral (
      -- Due rami, così ognuno usa il suo indice (cliente, periodo); uno solo ha righe.
      select count(*) filter (where y.stato = 'svolto') as tagli,
        count(*) filter (where y.stato = 'mancato') as mancati,
        min(lower(y.periodo)) filter (where y.stato = 'prenotato' and lower(y.periodo) > now()) as prossimo
      from (
        select x.stato, x.periodo from public.appuntamenti x where p.tipo = 'app' and x.cliente_id = p.id
        union all
        select x.stato, x.periodo from public.appuntamenti x where p.tipo = 'senza_app' and x.cliente_senza_app_id = p.id
      ) y
    ) a$q$
    from unnest(rami) with ordinality x (ramo, n) where x.ramo is not null)
  into righe using modello, cifre, dopo_chiave, dopo_id, quanti;
  righe := coalesce(righe, '[]'::jsonb);

  if dopo_id is null then
    execute (select 'select ' || string_agg(format('(select count(*) %s)', x), ' + ') from unnest(rami) x where x is not null)
    into totale using modello, cifre;
  end if;
  return jsonb_build_object(
      'clienti', coalesce((select jsonb_agg(v.x - 'chiave' order by v.n)
                  from jsonb_array_elements(righe) with ordinality v (x, n) where v.n <= quanti), '[]'::jsonb),
      -- La riga in più dice solo se c'è un'altra pagina.
      'dopo', case when jsonb_array_length(righe) > quanti
        then jsonb_build_object('nome', righe -> (quanti - 1) -> 'chiave', 'id', righe -> (quanti - 1) -> 'id') end)
    || case when dopo_id is null then jsonb_build_object('totale', totale) else '{}'::jsonb end;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Scheda e storico

create function public.scheda_cliente(cliente uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  risultato jsonb;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  with persona as (
    select 'app' as tipo, p.id, p.nome, p.cognome, p.telefono, p.telefono_cifre, p.creato_il
    from public.profili p where p.id = scheda_cliente.cliente
    union all
    select 'senza_app', k.id, k.nome, k.cognome, k.telefono, k.telefono_cifre, k.creato_il
    from public.clienti_senza_app k where k.id = scheda_cliente.cliente
  ),
  suoi as materialized (
    select a.id, a.stato, a.periodo, a.barbiere_id, a.servizio_id from public.appuntamenti a
    where a.cliente_id = scheda_cliente.cliente
    union all
    select a.id, a.stato, a.periodo, a.barbiere_id, a.servizio_id from public.appuntamenti a
    where a.cliente_senza_app_id = scheda_cliente.cliente
  )
  select jsonb_build_object(
    'id', x.id,
    'tipo', x.tipo,
    'nome', x.nome,
    'cognome', x.cognome,
    'telefono', private.telefono_per(x.telefono,
      (select max(upper(s.periodo)) from suoi s where s.stato <> 'annullato')),
    'telefono_finale', private.telefono_finale(x.telefono),
    'cliente_dal', x.creato_il,
    'tagli', (select count(*) from suoi s where s.stato = 'svolto'),
    'mancati', (select count(*) from suoi s where s.stato = 'mancato'),
    'prossimo', (
      select jsonb_build_object('id', s.id, 'inizio', lower(s.periodo), 'barbiere', b.nome, 'servizio', v.nome)
      from suoi s join public.barbieri b on b.id = s.barbiere_id join public.servizi v on v.id = s.servizio_id
      where s.stato = 'prenotato' and lower(s.periodo) > now()
      order by s.periodo limit 1),
    'carta', private.carta_salone(x.id),
    -- Account con lo stesso telefono: un suggerimento per il collegamento, non una prova.
    'candidati', case when x.tipo = 'senza_app' and private.e_proprietario() then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'cognome', p.cognome,
          'telefono_finale', private.telefono_finale(p.telefono)) order by p.creato_il, p.id)
      from (select * from public.profili y where y.telefono_cifre = x.telefono_cifre
            order by y.creato_il, y.id limit 5) p), '[]'::jsonb) end)
  into risultato
  from persona x;
  if risultato is null then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  return risultato;
end;
$$;

-- La carta come la vede lo staff, nella scheda e nel dettaglio di un appuntamento.
create function private.carta_salone(persona uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('numero', c.numero, 'timbri', c.timbri, 'timbri_totali', i.carta_timbri,
    'premi_pronti', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'sconto_percento', r.sconto_percento,
          'testo', r.testo, 'pronto_il', r.pronto_il) order by r.pronto_il, r.id)
      from public.premi r where r.carta_id = c.id and r.stato = 'pronto'), '[]'::jsonb))
  from public.carte c cross join public.impostazioni_salone i
  where c.cliente_id = persona or c.cliente_senza_app_id = persona
$$;

-- Tutto ciò che è successo a una persona, dal più recente (gli appuntamenti futuri per primi). La
-- pagina seguente parte da "prima_di" = l'ultimo "quando" ricevuto; le righe dello stesso istante
-- (una correzione ne scrive più d'una) stanno sempre nella stessa pagina, che può quindi averne
-- qualcuna in più di "quanti".
create function public.storico_cliente(cliente uuid, prima_di timestamptz default null, quanti integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  confine timestamptz := coalesce(prima_di, 'infinity');
  carta uuid;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if quanti is null or quanti not between 1 and 100 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  select c.id into carta from public.carte c
  where c.cliente_id = storico_cliente.cliente or c.cliente_senza_app_id = storico_cliente.cliente;
  if carta is null then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;

  return (
    with righe as (
      select * from (
        select lower(a.periodo) as quando, a.id::text as chiave, jsonb_build_object(
            'tipo', 'appuntamento', 'id', a.id, 'barbiere', b.nome, 'servizio', s.nome, 'stato', a.stato,
            'confermato', a.stato = 'svolto' or a.confermato_il is not null,
            -- A carta piena il movimento c'è, ma vale 0 (T4-01).
            'timbro', coalesce((select case m.quantita when 0 then 'carta_piena' else 'dato' end
              from private.movimenti_carta m
              where m.appuntamento_id = a.id and m.tipo = 'taglio' and m.annullato_il is null), 'no'),
            'versione', a.aggiornato_il) as dati, null::uuid as fatto_da
        -- La pagina si taglia qui, dall'indice, prima di leggere barbieri, servizi e timbri: chi
        -- viene da dieci anni costa come chi è appena arrivato.
        from (
          (select * from public.appuntamenti x
           where x.cliente_id = storico_cliente.cliente and lower(x.periodo) < confine
           order by lower(x.periodo) desc fetch first (quanti) rows with ties)
          union all
          (select * from public.appuntamenti x
           where x.cliente_senza_app_id = storico_cliente.cliente and lower(x.periodo) < confine
           order by lower(x.periodo) desc fetch first (quanti) rows with ties)
        ) a
        join public.barbieri b on b.id = a.barbiere_id
        join public.servizi s on s.id = a.servizio_id
        union all
        select m.creato_il, m.id::text, jsonb_build_object('tipo', 'timbri_a_mano', 'quantita', m.quantita), m.fatto_da
        from private.movimenti_carta m where m.carta_id = carta and m.tipo = 'a_mano'
        union all
        select r.pronto_il, r.id::text, jsonb_build_object('tipo', 'premio_pronto', 'premio_id', r.id,
          'stato', r.stato, 'sconto_percento', r.sconto_percento, 'testo', r.testo), null
        from public.premi r where r.carta_id = carta
        union all
        select r.usato_il, r.id::text, jsonb_build_object('tipo', 'premio_usato', 'premio_id', r.id,
          'sconto_percento', r.sconto_percento, 'testo', r.testo, 'modo', r.modo), r.usato_da
        from public.premi r where r.carta_id = carta and r.stato = 'usato'
        union all
        select m.creato_il, m.id::text, jsonb_build_object('tipo', 'premio_tolto', 'premio_id', m.premio_id,
          'sconto_percento', r.sconto_percento, 'testo', r.testo), m.fatto_da
        from private.movimenti_carta m join public.premi r on r.id = m.premio_id
        where m.carta_id = carta and m.tipo = 'premio_tolto'
      ) tutte
      where tutte.quando < confine
      order by tutte.quando desc
      fetch first (quanti) rows with ties
    )
    select jsonb_build_object(
      'righe', coalesce(jsonb_agg(jsonb_build_object('quando', r.quando) || r.dati
          -- Nome e iniziale di chi l'ha fatto; null se l'account non c'è più o dopo 24 mesi.
          || case when r.dati ->> 'tipo' in ('timbri_a_mano', 'premio_usato', 'premio_tolto')
               then jsonb_build_object('chi', (select private.nome_breve(p.nome, p.cognome)
                                               from public.profili p where p.id = r.fatto_da))
               else '{}'::jsonb end
        order by r.quando desc, r.dati ->> 'tipo', r.chiave desc), '[]'::jsonb),
      'prima_di', case when count(*) >= quanti then min(r.quando) end)
    from righe r);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Le funzioni di prima, con le regole condivise

create or replace function public.cerca_clienti(testo text, limite integer default 8)
returns table(tipo text, id uuid, nome text, cognome text, telefono_finale text, tagli integer, ultimo_appuntamento timestamp with time zone)
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  r record;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if limite is null or limite not between 1 and 20 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  r := private.ricerca_cliente(testo);
  if r.condizione is null then
    return;
  end if;

  return query execute format($q$
    with candidati as (
      select 'app'::text as tipo, t.id, t.nome, t.cognome, t.telefono,
             coalesce(t.nome_normalizzato, '') || ' ' || coalesce(t.cognome_normalizzato, '') as completo,
             t.cognome_normalizzato as c,
             -- order by … limit 1 invece di max(): si legge dal fondo dell'indice (cliente,
             -- periodo) e ci si ferma al primo, qualunque sia la stima delle righe.
             (select lower(a.periodo) from public.appuntamenti a
              where a.cliente_id = t.id and a.stato <> 'annullato'
              order by a.periodo desc limit 1) as ultimo
      from public.profili t
      where %1$s
      union all
      select 'senza_app', t.id, t.nome, t.cognome, t.telefono,
             t.nome_normalizzato || ' ' || coalesce(t.cognome_normalizzato, ''),
             t.cognome_normalizzato,
             (select lower(a.periodo) from public.appuntamenti a
              where a.cliente_senza_app_id = t.id and a.stato <> 'annullato'
              order by a.periodo desc limit 1)
      from public.clienti_senza_app t
      where %1$s
    ),
    scelti as (
      select k.*,
             case
               when $4 then 0
               when k.completo like $1 || '%%' or k.c like $1 || '%%' then 0
               when k.completo like '%% ' || $1 || '%%' then 1
               else 2
             end as punteggio
      from candidati k
      order by punteggio, k.ultimo desc nulls last, k.completo, k.id
      limit $3
    )
    select x.tipo, x.id, x.nome, x.cognome, private.telefono_finale(x.telefono),
           -- Due sottoquery separate (non un case dentro il where), così ognuna usa il suo indice.
           case when x.tipo = 'app'
             then (select count(*)::integer from public.appuntamenti a
                   where a.cliente_id = x.id and a.stato = 'svolto')
             else (select count(*)::integer from public.appuntamenti a
                   where a.cliente_senza_app_id = x.id and a.stato = 'svolto')
           end,
           x.ultimo
    from scelti x
    order by x.punteggio, x.ultimo desc nulls last, x.completo, x.id
  $q$, r.condizione)
  using r.modello, r.cifre, limite, r.per_telefono;
end;
$$;

create or replace function public.appuntamento_salone(appuntamento_id uuid)
returns jsonb
language plpgsql
stable security definer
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
    'confermato_il', a.confermato_il,
    'creato_il', a.creato_il,
    'aggiornato_il', a.aggiornato_il,
    'serie_id', a.serie_id,
    -- L'appuntamento fisso (0036, 0051): cadenza, fine, quanti ne restano, per "Finisce il …:
    -- rinnova", "Ferma" e "Questo e i successivi".
    'serie', (
      select jsonb_build_object(
        'id', sa.id, 'barbiere_id', sa.barbiere_id, 'servizio_id', sa.servizio_id,
        'giorno_settimana', sa.giorno_settimana, 'ora', to_char(sa.ora, 'HH24:MI'),
        'ogni_settimane', sa.ogni_settimane, 'dal', sa.dal, 'fino_al', sa.fino_al,
        'fermata_il', sa.fermata_il,
        'sostituita_da', (select n.id from public.serie_appuntamenti n where n.sostituisce_id = sa.id
                          order by n.creata_il desc, n.id limit 1),
        'rinnovata_da', (select n.id from public.serie_appuntamenti n where n.rinnova_id = sa.id),
        'prossimi', (select count(*) from public.appuntamenti x
                     where x.serie_id = any (fa.ids) and x.stato = 'prenotato' and lower(x.periodo) > now()),
        'ultimo', (select max(lower(x.periodo)) from public.appuntamenti x
                   where x.serie_id = sa.id and x.stato = 'prenotato'),
        'precedente', (select max(lower(x.periodo)) from public.appuntamenti x
                       where x.serie_id = any (fa.ids) and x.stato <> 'annullato'
                         and lower(x.periodo) < ((lower(a.periodo) at time zone fuso)::date)::timestamp at time zone fuso))
      from public.serie_appuntamenti sa
      cross join lateral (select array(select f.id from private.famiglia_serie(sa.id) f) as ids) fa
      where sa.id = a.serie_id),
    'fuori_orario', not exists (
      select 1
      from private.fasce_effettive(array[a.barbiere_id],
             (lower(a.periodo) at time zone fuso)::date,
             (lower(a.periodo) at time zone fuso)::date) f
      where f.inizio <= (lower(a.periodo) at time zone fuso)::time
        and (upper(a.periodo) at time zone fuso) <= f.giorno + f.fine),
    'fuori_orario_ok', a.fuori_orario_ok,
    'cliente', case
      when a.cliente_id is not null then jsonb_build_object(
        'tipo', 'app',
        'id', p.id,
        'nome', p.nome,
        'cognome', p.cognome,
        'telefono', private.telefono_per(p.telefono, upper(a.periodo)),
        'cliente_dal', p.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_id = a.cliente_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_id = a.cliente_id and x.stato = 'mancato'))
      when a.cliente_senza_app_id is not null then jsonb_build_object(
        'tipo', 'senza_app',
        'id', k.id,
        'nome', k.nome,
        'cognome', k.cognome,
        'telefono', private.telefono_per(k.telefono, upper(a.periodo)),
        'cliente_dal', k.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'mancato'))
      else jsonb_build_object('tipo', 'anonimo')
    end,
    -- Null senza cliente.
    'carta', private.carta_salone(coalesce(a.cliente_id, a.cliente_senza_app_id)),
    'storico', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'autore', h.autore,
          -- Nome e iniziale di chi dello staff l'ha fatto; null se l'account non c'è più.
          'chi', case when h.autore = 'staff' then (
            select btrim(coalesce(pr.nome, '') || ' ' || coalesce(left(pr.cognome, 1) || '.', ''))
            from public.profili pr where pr.id = h.utente_id) end,
          'prima', case when h.prima is not null then h.prima || jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.prima ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.prima ->> 'servizio_id')::uuid)) end,
          'dopo', h.dopo || jsonb_build_object(
            'barbiere', (select x.nome from public.barbieri x where x.id = (h.dopo ->> 'barbiere_id')::uuid),
            'servizio', (select x.nome from public.servizi x where x.id = (h.dopo ->> 'servizio_id')::uuid)))
        order by h.creato_il, h.id)
      from private.storico_appuntamenti h
      where h.appuntamento_id = a.id), '[]'::jsonb)
  )
  into risultato
  from public.appuntamenti a
  join public.barbieri b on b.id = a.barbiere_id
  join public.servizi s on s.id = a.servizio_id
  left join public.profili p on p.id = a.cliente_id
  left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
  where a.id = appuntamento_salone.appuntamento_id;

  if risultato is null then
    perform private.rifiuta('non_trovato', 'Appuntamento non trovato');
  end if;
  return risultato;
end;
$$;

revoke all on function public.elenco_clienti(text, text, jsonb, integer), public.scheda_cliente(uuid),
  public.storico_cliente(uuid, timestamptz, integer) from public, anon;
grant execute on function public.elenco_clienti(text, text, jsonb, integer), public.scheda_cliente(uuid),
  public.storico_cliente(uuid, timestamptz, integer) to authenticated;
revoke all on function private.telefono_per(text, timestamptz), private.telefono_finale(text),
  private.ricerca_cliente(text), private.carta_salone(uuid)
  from public, anon, authenticated;
-- L'indice su profili la calcola con i permessi di chi modifica il proprio profilo dall'API, come
-- private.normalizza (0031). Non legge niente.
revoke all on function private.chiave_nome(text, text) from public, anon;
grant execute on function private.chiave_nome(text, text) to authenticated, service_role;
