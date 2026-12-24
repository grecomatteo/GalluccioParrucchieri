-- 0061 · Il registro della carta non perde niente (revisione critica della tappa 4, R1).
--
-- Tre punti in cui il registro, che dice chi ha dato, tolto o usato per 24 mesi (T4-03), restava muto:
-- 1. "Rimetti il premio" cancellava chi lo aveva usato e quando, senza scrivere niente: lo stesso
--    sconto si poteva dare più volte e nessuno lo avrebbe visto. Ora le due mosse restano.
-- 2. Collegare una scheda senza appuntamenti non lasciava traccia (il registro degli appuntamenti
--    ne scrive una per appuntamento): ora c'è una riga sulla carta dell'account.
-- 3. La pulizia notturna guardava solo gli appuntamenti: chi viene senza prenotare e prende i timbri
--    a mano perdeva scheda, carta e sconti dopo 24 mesi dalla creazione, anche se era venuto ieri.

alter table private.movimenti_carta
  add column modo text check (modo in ('qr', 'a_mano')),
  drop constraint quantita_del_tipo,
  drop constraint premio_del_tipo,
  add constraint quantita_del_tipo check (case tipo
    -- 0: un taglio fatto a carta piena.
    when 'taglio' then quantita in (0, 1)
    when 'taglio_tolto' then quantita in (0, -1)
    when 'a_mano' then quantita <> 0 and quantita between -12 and 12
    when 'carta_piena' then quantita < 0
    when 'premio_tolto' then quantita > 0
    -- Sotto zero quando si perdono, sopra quando una correzione li riprende.
    when 'persi' then quantita <> 0
    -- Non spostano timbri: dicono solo chi e quando. 'premio_usato' è un uso poi rimesso; quello
    -- valido sta nel premio.
    when 'premio_usato' then quantita = 0
    when 'premio_rimesso' then quantita = 0
    when 'scheda_collegata' then quantita = 0
    else false end),
  add constraint premio_del_tipo check (
    (tipo in ('carta_piena', 'premio_tolto', 'persi', 'premio_usato', 'premio_rimesso')) = (premio_id is not null)),
  add constraint modo_di_un_uso check ((tipo = 'premio_usato') = (modo is not null));

-- Applicato per sbaglio: torna pronto, e la carta torna piena. I timbri presi nel frattempo si
-- perdono, come tutti quelli a carta piena (T4-01). Il barbiere entro i giorni della conferma, il
-- proprietario sempre. Il codice usato sparisce: non deve poter tornare buono.
create or replace function public.salone_rimetti_premio(premio_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  premio public.premi;
  chi uuid;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  premio := private.blocca_premio(salone_rimetti_premio.premio_id);
  if premio.stato = 'pronto' then
    -- Già rimesso, da un altro o da questa stessa chiamata con la risposta persa.
    return;
  elsif premio.stato = 'tolto' then
    perform private.rifiuta('premio_non_pronto', 'Una correzione ha tolto questo premio');
  end if;
  if private.puo_confermare((select private.barbiere_corrente()),
       (premio.usato_il at time zone (select i.fuso_orario from public.impostazioni_salone i))::date) is not null then
    perform private.rifiuta('oltre_limite', 'È passato troppo tempo: chiedi al proprietario');
  end if;
  -- L'uso tolto resta nel registro, con chi l'aveva fatto e quando, e accanto chi lo ha rimesso. Chi
  -- l'aveva usato può essere un altro: se il suo account sta sparendo la riga resta senza nome, come
  -- la lascerebbe la cascata, invece di aspettare l'eliminazione che aspetta noi.
  select u.id into chi from auth.users u where u.id = premio.usato_da for key share skip locked;
  insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id, modo, fatto_da, creato_il)
  values (premio.carta_id, 'premio_usato', 0, premio.id, premio.modo, chi, premio.usato_il),
    (premio.carta_id, 'premio_rimesso', 0, premio.id, null, (select auth.uid()), now());
  update public.premi r
  set stato = 'pronto', usato_il = null, modo = null, usato_da = null
  where r.id = premio.id;
  delete from private.codici_premio x where x.premio_id = premio.id;
  perform private.regola_premi(premio.carta_id);
end;
$$;

-- Come la 0056, con gli usi rimessi e il collegamento.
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

-- Come la 0057, con la riga che dice chi ha collegato.
create or replace function public.salone_collega_cliente(scheda uuid, cliente uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  barbieri uuid[];
  sovrapposti jsonb;
  passati uuid[];
  staccati integer;
  carta_scheda uuid;
  carta_account uuid;
  timbri_insieme integer;
  ultimo_movimento bigint;
begin
  if not (select private.e_proprietario()) then
    raise exception 'Solo il proprietario' using errcode = '42501';
  end if;
  if scheda is null or cliente is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  perform 1 from public.profili p where p.id = cliente for key share;
  if not found then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(cliente::text, 0));
  perform private.blocca_staff();
  -- Riletto dopo il lock: chi ha perso il ruolo mentre aspettava non collega niente.
  if not (select private.e_proprietario()) then
    raise exception 'Solo il proprietario' using errcode = '42501';
  end if;
  barbieri := private.barbieri_della_scheda(scheda);
  perform private.blocca_barbieri(barbieri);
  perform 1 from public.clienti_senza_app k where k.id = scheda for update;
  if not found then
    -- Anche al secondo tentativo dopo una risposta persa: la scheda è già passata.
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
  -- Da qui nessuno aggiunge più niente alla scheda. Se è successo mentre aspettavamo, con un
  -- barbiere che non abbiamo bloccato, si ricomincia.
  if not private.barbieri_della_scheda(scheda) <@ barbieri then
    perform private.rifiuta('appuntamento_cambiato', 'La scheda è appena cambiata: riprova');
  end if;
  perform 1 from public.serie_appuntamenti s where s.cliente_senza_app_id = scheda order by s.id for update;
  perform 1 from public.appuntamenti a where a.cliente_senza_app_id = scheda order by a.id for update;

  -- Una persona non ha due appuntamenti insieme (0050). Nel futuro decide il proprietario: ne sposta
  -- uno e riprova. Nel passato non si sposta più niente, e il doppione bloccherebbe per sempre.
  select coalesce(jsonb_agg(jsonb_build_object('scheda', x.id, 'cliente', y.id, 'inizio', lower(x.periodo))
                            order by lower(x.periodo), y.id) filter (where lower(x.periodo) > now()), '[]'::jsonb),
    count(distinct x.id)
  into sovrapposti, staccati
  from public.appuntamenti x
  join public.appuntamenti y on y.cliente_id = salone_collega_cliente.cliente
    and y.stato <> 'annullato' and y.periodo && x.periodo
  where x.cliente_senza_app_id = scheda and x.stato <> 'annullato';
  if sovrapposti <> '[]'::jsonb then
    raise exception 'Ha due appuntamenti alla stessa ora: spostane uno e riprova'
      using errcode = 'P0001', hint = 'appuntamenti_sovrapposti', detail = sovrapposti::text;
  end if;

  update public.serie_appuntamenti s
  set cliente_id = salone_collega_cliente.cliente, cliente_senza_app_id = null
  where s.cliente_senza_app_id = scheda;

  -- Chi resta fuori perde la scheda quando sparisce, qui sotto (chiave esterna, set null).
  perform private.inizia_operazione_salone();
  with cambiati as (
    update public.appuntamenti a
    set cliente_id = salone_collega_cliente.cliente, cliente_senza_app_id = null
    where a.cliente_senza_app_id = scheda
      and (a.stato = 'annullato' or not exists (
        select 1 from public.appuntamenti y
        where y.cliente_id = salone_collega_cliente.cliente and y.stato <> 'annullato' and y.periodo && a.periodo))
    returning a.*
  ), scritti as (
    -- Il trigger del registro non guarda il cambio di cliente.
    insert into private.storico_appuntamenti (appuntamento_id, autore, utente_id, azione, prima, dopo)
    select c.id, 'staff', (select auth.uid()), 'collegato', null, jsonb_build_object(
      'barbiere_id', c.barbiere_id, 'servizio_id', c.servizio_id,
      'inizio', lower(c.periodo), 'stato', c.stato, 'motivo', c.motivo_annullamento)
    from cambiati c order by c.id
    returning appuntamento_id
  )
  select coalesce(array_agg(s.appuntamento_id), '{}') into passati from scritti s;
  perform private.finisci_operazione_salone();

  -- Movimenti e premi cambiano carta così come sono, o i timbri conterebbero due volte; di nuovo c'è
  -- solo la riga che dice chi ha collegato, da zero timbri. Poi le regole di sempre: se la somma riempie la carta nasce il premio, e
  -- i timbri oltre il numero, o accanto a un premio pronto, si perdono. Due premi pronti restano.
  perform private.blocca_numero_timbri();
  perform 1 from public.carte c
  where c.cliente_id = salone_collega_cliente.cliente or c.cliente_senza_app_id = scheda
  order by c.id for no key update;
  select sum(c.timbri) into timbri_insieme from public.carte c
  where c.cliente_id = salone_collega_cliente.cliente or c.cliente_senza_app_id = scheda;
  select c.id into carta_scheda from public.carte c where c.cliente_senza_app_id = scheda;
  select c.id into carta_account from public.carte c where c.cliente_id = salone_collega_cliente.cliente;
  update public.premi r set carta_id = carta_account where r.carta_id = carta_scheda;
  update private.movimenti_carta m set carta_id = carta_account where m.carta_id = carta_scheda;
  insert into private.movimenti_carta (carta_id, tipo, quantita, fatto_da)
  values (carta_account, 'scheda_collegata', 0, (select auth.uid()));
  select coalesce(max(m.id), 0) into ultimo_movimento from private.movimenti_carta m where m.carta_id = carta_account;
  perform private.regola_premi(carta_account, timbri_insieme);

  delete from public.clienti_senza_app k where k.id = scheda;

  return (select jsonb_build_object(
      'appuntamenti', cardinality(passati),
      'staccati', staccati,
      'timbri', c.timbri,
      'premi', (select count(*) from public.premi r where r.carta_id = c.id and r.stato = 'pronto'),
      -- La carta è nostra: i movimenti nuovi li ha scritti regola_premi.
      'persi', (select coalesce(-sum(m.quantita), 0) from private.movimenti_carta m
                where m.carta_id = c.id and m.id > ultimo_movimento and m.tipo = 'persi'))
    from public.carte c where c.id = carta_account);
end;
$$;

-- Come la 0055, ma una scheda è viva anche se negli ultimi 24 mesi ha avuto timbri a mano o ha usato
-- un premio. Chi l'ha usata resta; ogni altra scheda ferma sparisce come prima (T2-12).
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
  delete from public.clienti_senza_app s where s.id = any (candidate);
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;
