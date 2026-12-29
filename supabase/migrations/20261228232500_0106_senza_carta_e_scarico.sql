-- 0106 · Clienti senza app che non vogliono la carta, e scarico dei dati con la storia dei propri
-- appuntamenti (revisione privacy, tappa 6).
--
-- La carta di chi non ha l'app nasce da sola e si basa sul legittimo interesse del salone: chi non la
-- vuole deve poter dire di no senza sparire dall'agenda (GDPR art. 21). Dire di no cancella la carta
-- con timbri, movimenti e sconti, e segna quando; i tagli dopo non danno timbri. Se cambia idea, la
-- carta riparte da zero.
-- Una persona senza carta è una scheda senza riga in public.carte: le funzioni qui sotto non la danno
-- più per scontata. Chi ha l'app ha sempre la carta: fa parte del servizio, e va via con l'account.

-- Tre schermate nate dopo la 0101, che nel registro degli errori finivano in "altra".
alter type public.schermata_app add value if not exists '/accesso/verifica';
alter type public.schermata_app add value if not exists '/salone/codice';
alter type public.schermata_app add value if not exists '/salone/codice/nuovo';

alter table public.clienti_senza_app add column senza_carta_dal timestamptz;
comment on column public.clienti_senza_app.senza_carta_dal is
  '0106: da quando la persona non vuole la carta fedeltà; vuota = ha la carta.';

create function public.salone_carta_senza_app(cliente uuid, con_carta boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  scheda public.clienti_senza_app;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if cliente is null or con_carta is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  -- Ordine dei lock di sempre: scheda, numero dei timbri, carta. Il collegamento a un account prende
  -- la scheda per primo anche lui: chi arriva secondo non la trova più.
  select * into scheda from public.clienti_senza_app k
  where k.id = salone_carta_senza_app.cliente for no key update;
  if scheda.id is null then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;

  -- Ripetere la stessa scelta non cambia niente, nemmeno la data.
  if con_carta and scheda.senza_carta_dal is not null then
    update public.clienti_senza_app k set senza_carta_dal = null where k.id = scheda.id;
    insert into public.carte (cliente_senza_app_id) values (scheda.id) on conflict do nothing;
  elsif not con_carta and scheda.senza_carta_dal is null then
    update public.clienti_senza_app k set senza_carta_dal = now() where k.id = scheda.id;
    perform private.blocca_numero_timbri();
    delete from public.carte c where c.cliente_senza_app_id = scheda.id;
  end if;

  return jsonb_build_object(
    'carta', private.carta_salone(scheda.id),
    'senza_carta_dal', (select k.senza_carta_dal from public.clienti_senza_app k where k.id = scheda.id));
end;
$$;

comment on function public.salone_carta_senza_app(uuid, boolean) is
  '0106: toglie o ridà la carta a un cliente senza app (GDPR art. 21). Toglierla cancella timbri, movimenti e sconti.';
revoke all on function public.salone_carta_senza_app(uuid, boolean) from public, anon, service_role;
grant execute on function public.salone_carta_senza_app(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il taglio di chi non ha la carta non dà timbri. La carta si legge già bloccata: se qualcuno la
-- toglie nello stesso momento, si vede che non c'è più invece di far fallire la conferma.
create or replace function private.timbra_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  carta uuid;
  dato record;
begin
  select m.id, m.carta_id, m.quantita into dato
  from private.movimenti_carta m
  where m.appuntamento_id = new.id and m.tipo = 'taglio' and m.annullato_il is null;

  if new.stato = 'svolto' then
    if dato.id is not null then
      return null;
    end if;
    -- Senza cliente (account eliminato, scheda tolta) non c'è una carta: nessun timbro.
    if new.cliente_id is null and new.cliente_senza_app_id is null then
      return null;
    end if;
    perform private.blocca_numero_timbri();
    select c.id into carta from public.carte c
    where c.cliente_id = new.cliente_id or c.cliente_senza_app_id = new.cliente_senza_app_id
    for no key update;
    -- Un account ha sempre la carta: se manca è un errore, e muovi_carta lo dice. Chi non ha l'app
    -- può non volerla (0106).
    if carta is not null or new.cliente_id is not null then
      perform private.muovi_carta(carta, 'taglio', 1, new.id);
    end if;
  elsif dato.id is not null then
    perform private.blocca_numero_timbri();
    perform 1 from public.carte c where c.id = dato.carta_id for no key update;
    if not found then
      -- Tolta in questo istante, con i suoi timbri: non c'è niente da togliere.
      return null;
    end if;
    if private.muovi_carta(dato.carta_id, 'taglio_tolto', -dato.quantita, new.id) then
      update private.movimenti_carta m set annullato_il = now() where m.id = dato.id;
    end if;
  end if;
  return null;
end;
$$;

-- Riempire le carte non la ridà a chi non la vuole, e non ridà i timbri vecchi a una carta che è
-- ripartita da zero: quella nasce dopo la scheda, le altre nello stesso istante.
create or replace function private.riempi_carte()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
  nuove uuid[];
  dati integer := 0;
begin
  insert into public.carte (cliente_id)
  select p.id from public.profili p order by p.creato_il, p.id on conflict do nothing;
  with create_ora as (
    insert into public.carte (cliente_senza_app_id)
    select k.id from public.clienti_senza_app k where k.senza_carta_dal is null order by k.creato_il, k.id
    on conflict do nothing returning id
  )
  select coalesce(array_agg(n.id), '{}') into nuove from create_ora n;

  for a in
    select x.id, c.id as carta
    from public.appuntamenti x
    join public.carte c on c.cliente_id = x.cliente_id or c.cliente_senza_app_id = x.cliente_senza_app_id
    left join public.clienti_senza_app k on k.id = c.cliente_senza_app_id
    where x.stato = 'svolto'
      and (k.id is null or c.id = any (nuove) or c.creata_il <= k.creato_il or upper(x.periodo) > c.creata_il)
      and not exists (select 1 from private.movimenti_carta m
                      where m.appuntamento_id = x.id and m.tipo = 'taglio' and m.annullato_il is null)
    order by lower(x.periodo), x.id
  loop
    perform private.muovi_carta(a.carta, 'taglio', 1, a.id);
    dati := dati + 1;
  end loop;
  return dati;
end;
$$;

-- Chi dice di no alla carta è venuto in salone: conta come ultima visita. I timbri che lo dicevano
-- sono appena stati cancellati, e senza questo la pulizia della notte toglierebbe la persona con il
-- suo no. Il resto è dalla 0068.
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
    union all
    select k.id from public.clienti_senza_app k where k.senza_carta_dal >= now() - interval '24 months'
    union all
    select c.cliente_senza_app_id from public.carte c
    where c.cliente_senza_app_id is not null and c.creata_il >= now() - interval '24 months'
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
    union all
    select k.id from public.clienti_senza_app k
    where k.id = any (candidate) and k.senza_carta_dal >= now() - interval '24 months'
    union all
    select c.cliente_senza_app_id from public.carte c
    where c.cliente_senza_app_id = any (candidate) and c.creata_il >= now() - interval '24 months'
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

-- ---------------------------------------------------------------------------------------------
-- Le letture del gestionale

-- `carta` è null per chi non la vuole, e `senza_carta_dal` dice da quando.
create or replace function public.scheda_cliente(cliente uuid)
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
    select 'app' as tipo, p.id, p.nome, p.cognome, p.telefono, p.telefono_cifre, p.creato_il, null::timestamptz as senza_carta_dal
    from public.profili p where p.id = scheda_cliente.cliente
    union all
    select 'senza_app', k.id, k.nome, k.cognome, k.telefono, k.telefono_cifre, k.creato_il, k.senza_carta_dal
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
    'senza_carta_dal', x.senza_carta_dal,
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

-- Lo storico di chi non ha la carta ha solo gli appuntamenti.
create or replace function public.storico_cliente(cliente uuid, prima_di timestamptz default null, quanti integer default 30)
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
  if carta is null and not exists (
    select 1 from public.clienti_senza_app k where k.id = storico_cliente.cliente
  ) then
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
        -- Tolto da una correzione, oppure usato per sbaglio e rimesso: tutte e due le mosse restano.
        -- "rimesso" distingue un uso di prima da quello che vale adesso, l'unico che si può rimettere.
        select m.creato_il, m.id::text, jsonb_build_object('tipo', m.tipo, 'premio_id', m.premio_id,
          'sconto_percento', r.sconto_percento, 'testo', r.testo)
          || case when m.tipo = 'premio_usato' then jsonb_build_object('modo', m.modo, 'rimesso', true) else '{}'::jsonb end, m.fatto_da
        from private.movimenti_carta m join public.premi r on r.id = m.premio_id
        where m.carta_id = carta and m.tipo in ('premio_tolto', 'premio_usato', 'premio_rimesso')
        union all
        select m.creato_il, m.id::text, jsonb_build_object('tipo', 'scheda_collegata'), m.fatto_da
        from private.movimenti_carta m where m.carta_id = carta and m.tipo = 'scheda_collegata'
      ) tutte
      where tutte.quando < confine
      order by tutte.quando desc
      fetch first (quanti) rows with ties
    )
    select jsonb_build_object(
      'righe', coalesce(jsonb_agg(jsonb_build_object('quando', r.quando) || r.dati
          -- Nome e iniziale di chi l'ha fatto; null se l'account non c'è più o dopo 24 mesi.
          || case when r.dati ->> 'tipo' in ('timbri_a_mano', 'premio_usato', 'premio_tolto', 'premio_rimesso',
                                               'scheda_collegata')
               then jsonb_build_object('chi', (select private.nome_breve(p.nome, p.cognome)
                                               from public.profili p where p.id = r.fatto_da))
               else '{}'::jsonb end
        order by r.quando desc, r.dati ->> 'tipo', r.chiave desc), '[]'::jsonb),
      'prima_di', case when count(*) >= quanti then min(r.quando) end)
    from righe r);
end;
$$;

-- Fine giornata: senza carta il taglio non promette un timbro.
create or replace function public.fine_giornata(giorno date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  proprietario boolean := coalesce((select private.e_proprietario()), false);
  barbiere uuid := (select private.barbiere_corrente());
  fuso text;
  oggi date;
  finestra tstzrange;
  rimasti integer;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select i.fuso_orario into fuso from public.impostazioni_salone i;
  oggi := (now() at time zone fuso)::date;
  -- Gli stessi confini dell'agenda.
  if giorno is null or giorno not between oggi - 3660 and oggi + 3660 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  finestra := tstzrange(giorno::timestamp at time zone fuso, (giorno + 1)::timestamp at time zone fuso);
  rimasti := private.giorni_per_confermare(giorno);

  return (
    with miei as (
      select a.*, lower(a.periodo) as inizio
      from public.appuntamenti a
      where a.stato <> 'annullato' and a.periodo && finestra and lower(a.periodo) <@ finestra
        and a.barbiere_id = any (case when proprietario then array(select b.id from public.barbieri b)
                                      else array[barbiere] end)
    )
    select jsonb_build_object(
      'giorno', giorno,
      'si_puo', giorno <= oggi and rimasti >= 0,
      'giorni_rimasti', rimasti,
      'non_iniziati', count(*) filter (where m.inizio > now()),
      'appuntamenti', coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id,
          'inizio', m.inizio,
          'fine', upper(m.periodo),
          'barbiere_id', m.barbiere_id,
          'barbiere', b.nome,
          'cliente_id', coalesce(p.id, k.id),
          'cliente', case when p.id is not null then private.nome_breve(p.nome, p.cognome)
                          when k.id is not null then private.nome_breve_scheda(k.nome, k.cognome) end,
          'servizio', s.nome,
          'stato', m.stato,
          'confermato', m.stato = 'svolto' or m.confermato_il is not null,
          -- Venuto, dà un timbro? No senza cliente o senza carta (0106), no a carta piena
          -- (T4-01), e no se il suo timbro è già stato consumato. Per chi è già svolto vale quello che è successo.
          'prende_timbro', c.id is not null
            and case when m.stato = 'svolto' then coalesce(t.quantita = 1, false)
                     else t.quantita is null and piena.si is null end,
          'carta_piena', case when m.stato = 'svolto' then coalesce(t.quantita = 0, false)
                              else t.quantita is null and piena.si is not null end,
          'versione', m.aggiornato_il)
        order by m.inizio, b.ordine, m.id) filter (where m.inizio <= now()), '[]'::jsonb))
    from miei m
    join public.barbieri b on b.id = m.barbiere_id
    join public.servizi s on s.id = m.servizio_id
    -- Ogni riga cerca i suoi dati da sola, dagli indici ("offset 0" impedisce a Postgres di
    -- riscriverle come join): il tempo non dipende da quante righe crede ci siano nelle tabelle.
    left join lateral (
      select x.id, x.nome, x.cognome from public.profili x where x.id = m.cliente_id offset 0
    ) p on true
    left join lateral (
      select x.id, x.nome, x.cognome from public.clienti_senza_app x where x.id = m.cliente_senza_app_id offset 0
    ) k on true
    -- Il movimento vivo di questo appuntamento, uno al più (indice unico).
    left join lateral (
      select x.quantita from private.movimenti_carta x
      where x.appuntamento_id = m.id and x.tipo = 'taglio' and x.annullato_il is null offset 0
    ) t on true
    left join lateral (
      select x.id from public.carte x where x.cliente_id = m.cliente_id
      union all
      select x.id from public.carte x where x.cliente_senza_app_id = m.cliente_senza_app_id
    ) c on true
    left join lateral (
      select true as si from public.premi x where x.carta_id = c.id and x.stato = 'pronto' limit 1
    ) piena on true
  );
end;
$$;

-- Timbri a mano: chi guarda una scheda vecchia legge che la carta non c'è, non che il cliente è sparito.
create or replace function public.salone_muovi_timbri(cliente uuid, quanti integer, richiesta uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  carta uuid;
  gia private.movimenti_carta;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if cliente is null or richiesta is null or quanti is null or quanti = 0 or quanti not between -12 and 12 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  select c.id into carta from public.carte c
  where c.cliente_id = cliente or c.cliente_senza_app_id = cliente;
  if carta is null or not private.blocca_carta(carta) then
    if exists (select 1 from public.clienti_senza_app k
               where k.id = salone_muovi_timbri.cliente and k.senza_carta_dal is not null) then
      perform private.rifiuta('senza_carta', 'Questo cliente non vuole la carta');
    end if;
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;

  select * into gia from private.movimenti_carta m where m.richiesta = salone_muovi_timbri.richiesta;
  if gia.id is null then
    begin
      if not private.muovi_carta(carta, 'a_mano', quanti, null, salone_muovi_timbri.richiesta) then
        perform private.rifiuta('nessun_timbro', 'Su questa carta non ci sono abbastanza timbri');
      end if;
    exception when unique_violation then
      -- La stessa richiesta, nello stesso istante, su un'altra carta.
      perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
    end;
  elsif gia.carta_id <> carta or gia.quantita <> quanti then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  -- Anche ripetendo la richiesta: i persi sono i movimenti della stessa transazione, dopo il suo.
  return (select jsonb_build_object('timbri', c.timbri,
      'premi_pronti', (select count(*) from public.premi r where r.carta_id = c.id and r.stato = 'pronto'),
      'persi', (select coalesce(-sum(p.quantita), 0)
        from private.movimenti_carta m
        join private.movimenti_carta p on p.carta_id = m.carta_id and p.id > m.id
          and p.creato_il = m.creato_il and p.tipo = 'persi' and p.quantita < 0
        where m.richiesta = salone_muovi_timbri.richiesta))
    from public.carte c where c.id = carta);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati (GDPR art. 15): anche la storia dei propri appuntamenti, che l'informativa
-- dichiara. Dice se è stato il cliente, il salone o il sistema, mai chi del salone: è un dato di
-- un'altra persona.
create function private.stato_per_lo_scarico(stato jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'barbiere', (select b.nome from public.barbieri b where b.id = (stato ->> 'barbiere_id')::uuid),
    'servizio', (select s.nome from public.servizi s where s.id = (stato ->> 'servizio_id')::uuid),
    'inizio', to_jsonb((stato ->> 'inizio')::timestamptz),
    'stato', stato -> 'stato',
    'motivo', stato -> 'motivo')
$$;
revoke all on function private.stato_per_lo_scarico(jsonb) from public, anon, authenticated;

create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  dati jsonb;
  utente uuid := (select auth.uid());
begin
  -- Per lo staff il file contiene anche il lavoro nel salone (0103).
  perform private.richiedi_sessione_piena();
  dati := private.esporta_miei_dati_base();
  return dati || jsonb_build_object(
    'modifiche_ai_miei_appuntamenti', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quando', h.creato_il,
          'azione', h.azione,
          'fatta_da', case h.autore when 'cliente' then 'me' when 'staff' then 'salone' else 'sistema' end,
          'prima', case when h.prima is not null then private.stato_per_lo_scarico(h.prima) end,
          'dopo', private.stato_per_lo_scarico(h.dopo))
        order by h.creato_il, h.id)
      from public.appuntamenti a
      join private.storico_appuntamenti h on h.appuntamento_id = a.id
      where a.cliente_id = utente), '[]'),
    'avvisi_telegram', (
      select jsonb_build_object('chat', d.chat_id, 'collegato_il', d.collegato_il)
      from private.destinatari_avvisi d
      where d.utente_id = utente),
    'permessi_segnati', coalesce((
      select jsonb_agg(jsonb_build_object('file', l.file, 'il', l.consenso_il) order by l.consenso_il, l.id)
      from public.lavori l
      where l.consenso_da = utente), '[]'),
    'ultimi_auguri_il', (select g.il from private.auguri_compleanno g where g.cliente_id = utente),
    'avvisi_ricevuti', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tipo', coalesce(r.automatico, 'avviso'), 'titolo', r.titolo, 'testo', r.testo,
          'sconto_percento', r.sconto_percento, 'sconto_fino_al', r.sconto_fino_al,
          -- Per "non ti vediamo" è il giorno dell'ultima visita, quello su cui l'avviso si basa.
          'giorno', r.occorrenza, 'ricevuto_il', r.creato_il, 'letto_il', r.letto_il)
        order by r.creato_il, r.id)
      from public.avvisi_ricevuti r where r.cliente_id = utente), '[]'),
    'calendari_collegati', coalesce((
      select jsonb_agg(private.calendario_json(c) - 'id' order by c.creato_il, c.id)
      from private.calendari_collegati c where c.persona_id = utente), '[]'),
    'accesso_apple', coalesce((
      select jsonb_agg(jsonb_build_object('da', k.origine, 'chiave_per_revocare_dal', k.salvata_il)
        order by k.origine)
      from private.chiavi_apple k where k.utente_id = utente), '[]'),
    -- Mai il segreto: è una credenziale.
    'secondo_fattore', coalesce((
      select jsonb_agg(jsonb_build_object('nome', f.friendly_name, 'tipo', f.factor_type,
          'attivo', f.status = 'verified', 'creato_il', f.created_at) order by f.created_at, f.id)
      from auth.mfa_factors f where f.user_id = utente), '[]'));
end;
$$;
