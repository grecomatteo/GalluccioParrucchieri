-- 0092 · Correzioni dalla revisione critica del database della tappa 5.
--
-- 1. Auguri di compleanno in più lotti: un account eliminato nel mezzo non ferma più il motore.
-- 2. Nella corsia degli avvisi parte prima chi scade prima.
--    Le email a mano rimaste dai giorni prima aspettano gli avvisi pronti di oggi.
-- 3. Le email spedite restano nel conto del giorno anche se la riga sparisce con l'account.
-- 4. Un avviso fermato mentre partiva, e mai arrivato, si toglie anche dalla campanella.
-- 5. L'anteprima toglie le email già in fila da quelle che partono in tempo.
-- 6. Un messaggio arrivato a metà non parte sull'altro canale ad appuntamento già iniziato.
-- 7. Niente avvisi scelti guardando gli appuntamenti sotto i 18 anni (T5-15).
--
-- Le funzioni ridefinite partono dall'ultima versione: 0044, 0083, 0084 e 0086.

-- ---------------------------------------------------------------------------------------------
-- Email del giorno

-- Righe e non un contatore: due account eliminati insieme si aspetterebbero sulla stessa riga.
create table private.email_di_righe_tolte (
  id bigint generated always as identity primary key,
  giorno date not null,
  avviso boolean not null
);
create index email_di_righe_tolte_giorno_idx on private.email_di_righe_tolte (giorno);
alter table private.email_di_righe_tolte enable row level security;
revoke all on private.email_di_righe_tolte from public, anon, authenticated;
comment on table private.email_di_righe_tolte is
  'Email già spedite la cui riga non c''è più (account eliminato, avviso fermato): il tetto del giorno le conta lo stesso (0092). Solo il giorno e se era un avviso, mai a chi. Si cancella dopo una settimana.';

create function private.ricorda_email_tolta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.email_di_righe_tolte (giorno, avviso)
  select (old.email_inviata_il at time zone i.fuso_orario)::date, tg_argv[0] = 'coda' and to_jsonb(old) ->> 'avviso_ricevuto_id' is not null
  from public.impostazioni_salone i;
  return null;
end;
$$;
-- Le pulizie tolgono righe di un mese fa: quelle non servono a nessun conto.
create trigger ricorda_email_tolta after delete on private.coda_notifiche
  for each row when (old.email_inviata_il > now() - interval '2 days')
  execute function private.ricorda_email_tolta('coda');
create trigger ricorda_email_tolta after delete on private.avvisi_inattivita
  for each row when (old.email_inviata_il > now() - interval '2 days')
  execute function private.ricorda_email_tolta('inattivita');

-- I confini del giorno in sottoquery e non in un join: un quarto di tempo in meno, e il piano non dipende
-- dalle statistiche di una tabella che non ne ha.
create or replace function private.email_inviate_il(giorno date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with giorno_locale as (
    select giorno::timestamp at time zone i.fuso_orario as da,
           (giorno + 1)::timestamp at time zone i.fuso_orario as a
    from public.impostazioni_salone i
  )
  select ((select count(*) from private.coda_notifiche c
           where c.email_inviata_il >= (select da from giorno_locale) and c.email_inviata_il < (select a from giorno_locale))
        + (select count(*) from private.avvisi_inattivita v
           where v.email_inviata_il >= (select da from giorno_locale) and v.email_inviata_il < (select a from giorno_locale))
        + (select count(*) from private.email_di_righe_tolte t where t.giorno = email_inviate_il.giorno))::integer
$$;

create or replace function private.email_di_servizio_il(giorno date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with giorno_locale as (
    select giorno::timestamp at time zone i.fuso_orario as da,
           (giorno + 1)::timestamp at time zone i.fuso_orario as a
    from public.impostazioni_salone i
  )
  -- "filter" e non una condizione: con le statistiche vecchie Postgres sceglierebbe l'indice degli
  -- avvisi e li scorrerebbe tutti, a ogni email.
  select ((select count(*) filter (where c.avviso_ricevuto_id is null)
           from private.coda_notifiche c
           where c.email_inviata_il >= (select da from giorno_locale) and c.email_inviata_il < (select a from giorno_locale))
        + (select count(*) from private.avvisi_inattivita v
           where v.email_inviata_il >= (select da from giorno_locale) and v.email_inviata_il < (select a from giorno_locale))
        + (select count(*) from private.email_di_righe_tolte t
           where t.giorno = email_di_servizio_il.giorno and not t.avviso))::integer
$$;

create or replace function private.pulisci_avvisi_ricevuti()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.avvisi_ricevuti r where r.id in (
    select y.id from public.avvisi_ricevuti y
    where y.creato_il < now() - interval '90 days'
      and (y.sconto_fino_al is null or y.sconto_fino_al < current_date - 1)
    order by y.id for update skip locked);
  get diagnostics n = row_count;
  delete from private.email_di_righe_tolte t where t.id in (
    select y.id from private.email_di_righe_tolte y where y.giorno < current_date - 7
    order by y.id for update skip locked);
  return n;
end;
$$;

comment on function private.pulisci_avvisi_ricevuti() is
  'Toglie gli avvisi ricevuti da più di 90 giorni, con lo sconto finito, e i conti delle email di più di una settimana fa (0083, 0092). La lancia infra/scripts/pulizia-registro.sh ogni notte.';

-- ---------------------------------------------------------------------------------------------
-- Chi può ricevere un avviso: come nella 0084, con i 18 anni quando la scelta guarda gli appuntamenti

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
           -- Chi sceglie guardando gli appuntamenti profila: sotto i 18 anni no (T5-15).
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
    and (p.data_nascita is null or p.data_nascita <= (select (oggi - eta_minima)::date from regole))
    and not exists (select 1 from public.ruoli_utente s where s.utente_id = p.id)
    and not exists (select 1 from private.account_barbieri b where b.utente_id = p.id)
$$;

create or replace function public.anteprima_avviso(a_chi text, settimane integer, barbiere uuid, email boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Quante email di avvisi partono ancora in tre giorni, tolte quelle già in fila.
  posti integer;
  risposta jsonb;
begin
  perform private.solo_proprietario();
  if a_chi is null or a_chi not in ('tutti', 'assenti', 'barbiere') or email is null
     or (a_chi = 'barbiere' and barbiere is null) then
    perform private.rifiuta('parametri_non_validi', 'Mancano dei dati');
  end if;
  if a_chi = 'assenti' and not coalesce(settimane between 3 and 40, false) then
    perform private.rifiuta('settimane_non_valide', 'Le settimane vanno da 3 a 40');
  end if;
  select greatest(0, 3 * i.email_promozionali_al_giorno - (
      select count(*) from private.coda_notifiche c
      join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
      where c.stato in ('in_attesa', 'in_invio') and c.canale = 'push_o_email' and r.scade_il > now()
        and not c.push_fatta and not c.email_fatta
        and not exists (select 1 from public.dispositivi_notifiche t where t.utente_id = c.destinatario_id)))
  into posti from public.impostazioni_salone i;

  select jsonb_build_object(
      'destinatari', x.arrivano,
      'con_notifica', x.con_telefono,
      'solo_email', case when email then x.arrivano - x.con_telefono else 0 end,
      -- L'avviso vale tre giorni: più email di così non partono in tempo.
      'email_in_tempo', case when email then least(x.arrivano - x.con_telefono, posti) else 0 end,
      'gia_al_limite', x.pieni)
    into risposta
  from (
    select count(*) filter (where not d.al_limite) as arrivano,
           count(*) filter (where not d.al_limite and exists (
             select 1 from public.dispositivi_notifiche t where t.utente_id = d.cliente_id)) as con_telefono,
           count(*) filter (where d.al_limite) as pieni
    from private.destinatari_avviso(a_chi, settimane, barbiere, now()) d
  ) x;

  -- I clienti senza il consenso che serve. Non si guarda se rientrerebbero nella scelta: vorrebbe dire
  -- usare i loro appuntamenti proprio senza quel consenso.
  return risposta || jsonb_build_object('senza_consenso', (
    select count(*) from public.profili p
    where not (p.consenso_promozioni and (p.consenso_abitudini or a_chi = 'tutti'))
      and not exists (select 1 from public.ruoli_utente s where s.utente_id = p.id)
      and not exists (select 1 from private.account_barbieri b where b.utente_id = p.id)));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Motore: come nella 0086, con la ricerca degli onomastici della 0084 (74 ms invece di 19)

create or replace function private.accoda_automatico(a public.avvisi_automatici, oggi date, adesso timestamptz, scade timestamptz, quanti integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  scritti integer;
  ricevuti uuid[];
  nuovi uuid[];
  occorrenze date[];
  festeggiati text[];
begin
  if a.tipo = 'onomastico' then
    select array_agg(o.nome) into festeggiati from private.onomastici o
    where o.mese = extract(month from oggi) and o.giorno = extract(day from oggi);
  end if;
  if (a.tipo = 'natale' and (extract(month from oggi) <> 12 or extract(day from oggi) <> 25))
     or (a.tipo = 'pasqua' and oggi <> private.pasqua(extract(year from oggi)::integer))
     or (a.tipo = 'onomastico' and festeggiati is null) then
    return 0;
  end if;

  -- Chi festeggia oggi e non l'ha ancora avuto. "not in" e non "not exists": durante l'invio le
  -- statistiche dicono ancora che di questi avvisi non ce n'è, e il piano diventerebbe quadratico.
  select array_agg(c.id), array_agg(c.occorrenza) into nuovi, occorrenze
  from (
    select p.id, case when a.tipo = 'assenza' then v.giorno else oggi end as occorrenza
    from public.profili p
    left join private.auguri_compleanno g on a.tipo = 'compleanno' and g.cliente_id = p.id
    left join private.ultime_visite(adesso) v on a.tipo = 'assenza' and v.cliente_id = p.id
    where p.consenso_promozioni
      and case a.tipo
        -- Prima il mese, che costa poco: gli auguri cadono sempre nel mese di nascita.
        when 'compleanno' then extract(month from p.data_nascita) = extract(month from oggi)
          and private.giorno_auguri(p.data_nascita, extract(year from oggi)::integer) = oggi
          and (g.il is null or g.il < oggi - 300)
        -- Il nome intero ("Maria Teresa") vince sulla prima parola ("Maria"). Prima i nomi di oggi, che
        -- sono pochi: cercare la festa di ogni cliente costava il doppio.
        when 'onomastico' then p.nome_normalizzato = any (festeggiati)
          or (split_part(p.nome_normalizzato, ' ', 1) = any (festeggiati)
              and not exists (select 1 from private.onomastici x where x.nome = p.nome_normalizzato))
        -- Sette giorni di finestra: accenderlo non scrive a chi manca da anni, e un giorno di fermo
        -- non perde nessuno.
        when 'assenza' then v.giorno between oggi - 7 * a.settimane - 6 and oggi - 7 * a.settimane
        else true end
  ) c
  where (c.id, c.occorrenza) not in (
    select r.cliente_id, r.occorrenza from public.avvisi_ricevuti r
    where r.automatico = a.tipo and r.occorrenza is not null);
  if nuovi is null then
    return 0;
  end if;

  with scelti as (
    select p.id, p.nome
    from public.profili p
    where p.id in (
      -- Un join e non "= any": con il piano generico l'elenco si scorrerebbe tutto per ogni cliente.
      select m.cliente_id from private.clienti_ammessi(a.tipo = 'assenza', adesso) m
      join unnest(nuovi) n (id) on n.id = m.cliente_id
      where not m.al_limite)
    order by p.id
    limit quanti
    -- Un account che si sta eliminando si salta, invece di far fallire tutto il lotto.
    for key share skip locked
  ), scritte as (
    insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, azione,
                                        sconto_percento, sconto_fino_al, creato_il, scade_il)
    select s.id, a.tipo, c.occorrenza, private.con_nome(a.titolo, s.nome), private.con_nome(a.testo, s.nome),
           a.azione, a.sconto_percento, oggi + a.sconto_giorni, adesso, scade
    from scelti s join unnest(nuovi, occorrenze) c (id, occorrenza) on c.id = s.id
    on conflict do nothing
    returning id
  )
  select count(*), array_agg(id) into scritti, ricevuti from scritte;
  perform private.accoda_consegna(ricevuti, a.email, adesso);

  if a.tipo = 'compleanno' and scritti > 0 then
    insert into private.auguri_compleanno (cliente_id, il)
    -- Solo i clienti di questo lotto, che ha già il lock sul loro profilo. Rifarlo per tutti quelli di
    -- oggi falliva, con tutto il lotto, se uno dei lotti prima stava eliminando l'account.
    select r.cliente_id, oggi from public.avvisi_ricevuti r where r.id = any (ricevuti)
    on conflict (cliente_id) do update set il = excluded.il;
  end if;
  return scritti;
end;
$$;

create or replace function private.accoda_avvisi_alle(quanti integer, adesso timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  fuso text;
  locale timestamp;
  oggi date;
  automatico public.avvisi_automatici;
  a public.avvisi;
  lavorati integer := 0;
  n integer;
  letti integer;
  scritti integer;
  ricevuti uuid[];
  pieni integer;
  ultimo uuid;
begin
  if quanti is null or quanti < 1 then
    return 0;
  end if;
  -- Due motori insieme conterebbero male i due avvisi in 30 giorni.
  if not pg_try_advisory_xact_lock(hashtextextended('motore:avvisi', 0)) then
    return 0;
  end if;

  -- Finito di scorrere i clienti e di spedire, l'avviso è inviato: fino ad allora si può fermare.
  update public.avvisi x set stato = 'inviato', concluso_il = adesso
  where x.id in (
    select y.id from public.avvisi y where y.stato = 'in_invio' and y.accodati_il is not null
      and not exists (
        select 1 from private.coda_notifiche c join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
        where r.avviso_id = y.id and c.stato in ('in_attesa', 'in_invio'))
    order by y.id for no key update skip locked);

  -- Fermato mentre il postino aveva in mano la spedizione, che poi non è riuscita: quel cliente non
  -- l'ha mai avuto, quindi niente campanella e non conta tra i due in 30 giorni. Prima la campanella e
  -- poi la coda, come in annulla_avviso. Qui vengono prima dei profili, al contrario del solito: non va
  -- in stallo perché tutti e quattro i lock usano "skip locked" e non aspettano nessuno.
  with fermati as materialized (
    select y.id from public.avvisi y
    where y.stato = 'annullato' and y.concluso_il > adesso - interval '4 days'
    order by y.id for no key update skip locked
  ), non_letti as materialized (
    select r.id, r.avviso_id from public.avvisi_ricevuti r
    where r.avviso_id in (select x.id from fermati x) and r.letto_il is null
      and exists (select 1 from private.coda_notifiche c where c.avviso_ricevuto_id = r.id
                  and c.stato in ('fallita', 'annullata') and not c.push_fatta and not c.email_fatta)
    order by r.id for update of r skip locked
  ), mai_partiti as materialized (
    select c.avviso_ricevuto_id as id from private.coda_notifiche c
    where c.avviso_ricevuto_id in (select n.id from non_letti n)
      and c.stato in ('fallita', 'annullata') and not c.push_fatta and not c.email_fatta
    order by c.id for update skip locked
  ), tolti as (
    delete from public.avvisi_ricevuti r where r.id in (select m.id from mai_partiti m) returning r.avviso_id
  )
  update public.avvisi x set inviati = greatest(0, x.inviati - t.quanti)
  from (select l.avviso_id, count(*)::integer as quanti from tolti l group by l.avviso_id) t
  where x.id = t.avviso_id;

  select i.fuso_orario into fuso from public.impostazioni_salone i;
  locale := adesso at time zone fuso;
  oggi := locale::date;
  if locale::time < '09:00' or locale::time >= '21:00' then
    return 0;
  end if;

  -- Prima i pronti: un avviso scritto a mano non deve togliere gli auguri a chi compie gli anni.
  for automatico in
    select x.* from public.avvisi_automatici x
    where x.attivo and x.ora <= locale::time
      and x.attivo_da <= private.istante_locale(oggi + x.ora, fuso)
    order by array_position(array['compleanno', 'natale', 'pasqua', 'onomastico', 'assenza'], x.tipo)
  loop
    lavorati := lavorati + private.accoda_automatico(automatico, oggi, adesso,
      private.istante_locale(oggi + time '21:00', fuso), quanti - lavorati);
    if lavorati >= quanti then
      return lavorati;
    end if;
  end loop;

  -- Poi quelli scritti a mano, dal più vecchio.
  for a in
    select x.* from public.avvisi x
    where x.stato in ('programmato', 'in_invio') and x.accodati_il is null and x.invia_il <= adesso
    order by x.invia_il, x.id
    for no key update skip locked
  loop
    if a.stato = 'programmato' and a.invia_il < adesso - interval '24 hours' then
      update public.avvisi x set stato = 'non_inviato', concluso_il = adesso where x.id = a.id;
      continue;
    end if;
    -- Un invio rimasto a metà per giorni si chiude con quelli che l'hanno già.
    if a.invia_il <= adesso - interval '3 days' then
      update public.avvisi x set accodati_il = adesso where x.id = a.id;
      continue;
    end if;

    n := quanti - lavorati;
    with pagina as materialized (
      select d.cliente_id, d.al_limite
      from private.destinatari_avviso(a.a_chi, a.settimane, a.barbiere_id, adesso) d
      where a.fatti_fino_a is null or d.cliente_id > a.fatti_fino_a
      order by d.cliente_id
      limit n
    ), presi as (
      select p.id, p.nome from public.profili p
      where p.id in (select g.cliente_id from pagina g where not g.al_limite)
      order by p.id
      for key share skip locked
    ), scritte as (
      insert into public.avvisi_ricevuti (cliente_id, avviso_id, titolo, testo, azione, creato_il, scade_il)
      select p.id, a.id, private.con_nome(a.titolo, p.nome), private.con_nome(a.testo, p.nome), a.azione, adesso,
             a.invia_il + interval '3 days'
      from presi p
      on conflict do nothing
      returning id
    )
    select (select count(*) from pagina), (select count(*) from pagina g where g.al_limite),
           (select count(*) from scritte), (select array_agg(s.id) from scritte s), (select g.cliente_id from pagina g order by g.cliente_id desc limit 1)
      into letti, pieni, scritti, ricevuti, ultimo;
    perform private.accoda_consegna(ricevuti, a.email, adesso);

    update public.avvisi x
    set stato = 'in_invio', inviati = x.inviati + scritti, saltati = x.saltati + pieni,
        fatti_fino_a = coalesce(ultimo, x.fatti_fino_a),
        accodati_il = case when letti < n then adesso end
    where x.id = a.id;
    lavorati := lavorati + letti;
    exit when lavorati >= quanti;
  end loop;
  return lavorati;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Le email degli avvisi a mano rimaste dai giorni prima

-- Le email rimandate ripartivano alle 9 in punto, prima che il motore (ogni cinque minuti) scrivesse gli
-- auguri: prendevano tutti i posti del giorno, e gli auguri, che valgono solo oggi, si perdevano.
create function private.email_a_mano_dalle(giorno date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select private.istante_locale(
    giorno + coalesce((select max(a.ora) + interval '10 minutes' from public.avvisi_automatici a
                       where a.attivo and a.email
                         and (a.tipo <> 'natale' or to_char(giorno, 'MM-DD') = '12-25')
                         and (a.tipo <> 'pasqua' or giorno = private.pasqua(extract(year from giorno)::integer))),
                      time '09:00'), i.fuso_orario)
  from public.impostazioni_salone i
$$;
revoke all on function private.email_a_mano_dalle(date) from public, anon, authenticated;
comment on function private.email_a_mano_dalle(date) is
  'Da che ora, quel giorno, partono le email degli avvisi a mano rimaste dai giorni prima: dieci minuti dopo l''ultimo avviso pronto acceso con email (0092).';

-- Come nella 0086, più l'attesa dei pronti.
create or replace function private.prenota_email(notifica_id bigint, presa uuid)
returns TABLE(esito text, riprova_il timestamp with time zone)
language plpgsql
security definer
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  oggi date;
  inizio_oggi timestamptz;
  domani timestamptz;
  dalle timestamptz;
  riga record;
  tutte integer;
begin
  -- Un postino per volta conta e prenota: il conteggio e la scrittura stanno sotto lo stesso lock.
  -- Nessun'altra funzione prende questo lock, e qui si blocca solo la riga della coda: niente stalli
  -- con l'ordine telefoni → coda di segna_inviata e simili.
  perform pg_advisory_xact_lock(hashtext('private.prenota_email'));

  select * into imp from public.impostazioni_salone;
  oggi := (now() at time zone imp.fuso_orario)::date;
  inizio_oggi := oggi::timestamp at time zone imp.fuso_orario;

  select c.email_inviata_il, c.previsto_il, lower(c.periodo_previsto) as inizio,
         c.avviso_ricevuto_id, r.scade_il, r.creato_il, r.automatico
  into riga
  from private.coda_notifiche c
  left join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
  where c.id = prenota_email.notifica_id and c.stato = 'in_invio' and c.presa = prenota_email.presa
    and not c.email_fatta
  for update of c;
  if not found then
    return query select 'presa_non_valida'::text, null::timestamptz;
    return;
  end if;

  -- Nuovo tentativo dello stesso messaggio oggi: è già contato.
  if riga.email_inviata_il >= inizio_oggi then
    return query select 'invia'::text, null::timestamptz;
    return;
  end if;

  -- Gli avvisi hanno il loro tetto, e si fermano anche quando è pieno quello di tutti (0086, T5-04).
  if riga.avviso_ricevuto_id is not null then
    if imp.email_promozionali_al_giorno = 0 then
      return query select 'rinuncia'::text, null::timestamptz;
      return;
    end if;
    tutte := private.email_inviate_il(oggi);
    if tutte >= imp.email_al_giorno
       or tutte - private.email_di_servizio_il(oggi) >= imp.email_promozionali_al_giorno then
      -- Domani alle 9 e non alle 8: prima è ora di silenzio.
      dalle := case when riga.automatico is null then private.email_a_mano_dalle(oggi + 1)
                    else ((oggi + 1)::timestamp + time '09:00') at time zone imp.fuso_orario end;
    -- Un avviso a mano rimasto da ieri lascia i posti di oggi ai pronti, che oggi scadono (0092).
    elsif riga.automatico is null and riga.creato_il < inizio_oggi then
      dalle := private.email_a_mano_dalle(oggi);
    end if;
    if dalle > now() then
      if riga.scade_il <= dalle then
        return query select 'rinuncia'::text, null::timestamptz;
      else
        return query select 'domani'::text, dalle;
      end if;
      return;
    end if;
  elsif private.email_di_servizio_il(oggi) >= imp.email_al_giorno then
    -- Domani alle 8, ora del salone (le 8 esistono anche nei giorni del cambio dell'ora).
    domani := ((oggi + 1)::timestamp + time '08:00') at time zone imp.fuso_orario;
    -- Si rinuncia all'email (il postino la chiude come non spedita e la riga per quello che è
    -- riuscito) se aspetta da tre giorni (tetto a zero, coda enorme), o se domani alle 8
    -- l'appuntamento sarà già iniziato: arriverebbe tardi, e consumerebbe il tetto di domani
    -- prima degli avvisi che servono. Senza telefoni la riga finisce fallita e il riepilogo della
    -- chiusura mette il cliente fra quelli da chiamare.
    -- Il promemoria di fine giornata non ha appuntamento: domani non serve più (0065).
    if riga.inizio is null or riga.previsto_il < now() - interval '3 days' or riga.inizio <= domani then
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

-- ---------------------------------------------------------------------------------------------
-- La scadenza anche nella coda: leggerla dall'avviso voleva dire ordinare tutti quelli in attesa a ogni
-- presa (50 ms con 8.000)

alter table private.coda_notifiche add column scade_il timestamptz;
comment on column private.coda_notifiche.scade_il is
  'Solo negli avvisi: la scadenza di avvisi_ricevuti, che non cambia mai. Serve a far partire prima chi scade prima (0092).';
update private.coda_notifiche c set scade_il = r.scade_il
from public.avvisi_ricevuti r where r.id = c.avviso_ricevuto_id;
drop index private.coda_notifiche_avvisi_da_inviare_idx;
create index coda_notifiche_avvisi_da_inviare_idx on private.coda_notifiche (scade_il, invia_dopo, id)
  where stato = 'in_attesa' and avviso_ricevuto_id is not null;

create or replace function private.accoda_consegna(ricevuti uuid[], con_email boolean, adesso timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  per_email boolean := con_email and (select i.email_promozionali_al_giorno > 0 from public.impostazioni_salone i);
begin
  if ricevuti is null then
    return;
  end if;
  insert into private.coda_notifiche (destinatario_id, tipo, canale, avviso_ricevuto_id, scade_il, invia_dopo, previsto_il)
  select r.cliente_id, 'avviso',
         case when per_email then 'push_o_email'::private.canale_notifica else 'push' end, r.id, r.scade_il, adesso, adesso
  from unnest(ricevuti) n (id)
  join public.avvisi_ricevuti r on r.id = n.id
  where per_email or exists (select 1 from public.dispositivi_notifiche d where d.utente_id = r.cliente_id);
  -- Qui e non nella presa del lotto: il motore tiene già i profili, il postino andrebbe in stallo con
  -- un account che si elimina.
  if per_email then
    insert into private.disiscrizioni (cliente_id)
    select r.cliente_id from unnest(ricevuti) n (id) join public.avvisi_ricevuti r on r.id = n.id
    order by r.cliente_id
    on conflict do nothing;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- La presa del lotto: come nella 0086, prima chi scade prima e con l'età riletta all'invio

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

  with scelti as (
    select x.id from private.coda_notifiche x
    where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.avviso_ricevuto_id is null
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

  -- Gli avvisi solo nei posti che restano (0086): mille avvisi delle 9:00 non passano davanti alla
  -- conferma di chi prenota alle 9:01.
  if cardinality(presi) < quanti then
    with scelti as (
      select x.id from private.coda_notifiche x
      where x.stato = 'in_attesa' and x.invia_dopo <= now() and x.avviso_ricevuto_id is not null
      -- Prima chi scade prima (0092): gli auguri valgono fino a stasera, e un avviso scritto a mano
      -- arrivato un minuto prima si prendeva tutte le email del giorno.
      order by x.scade_il, x.invia_dopo, x.id
      limit quanti - cardinality(presi)
      for update skip locked
    ), aggiornati as (
      update private.coda_notifiche c
      set stato = 'in_invio', preso_il = now(), presa = questa_presa
      from scelti
      where c.id = scelti.id
      returning c.id
    )
    select coalesce(array_agg(aggiornati.id), '{}') into avvisi from aggiornati;
    presi := presi || avvisi;
  end if;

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
        -- Avvisi ai clienti (0086): tutto quello che può essere cambiato da quando il motore li ha scelti.
        when c2.tipo = 'avviso' and now() >= r.scade_il then 'avviso scaduto'
        when c2.tipo = 'avviso' and v.stato = 'annullato' then 'avviso annullato'
        when c2.tipo = 'avviso' and not pronto.attivo then 'avviso spento'
        when c2.tipo = 'avviso'
             and not (p.consenso_promozioni
                      and (p.consenso_abitudini or not coalesce(r.automatico = 'assenza' or v.a_chi <> 'tutti', false)))
          then 'consenso tolto'
        -- La data di nascita può cambiare mentre l'avviso è in coda (T5-15).
        when c2.tipo = 'avviso' and coalesce(r.automatico = 'assenza' or v.a_chi <> 'tutti', false)
             and p.data_nascita > nati_entro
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
  -- Il lotto ripetuto anche qui: senza statistiche (il primo grande invio) Postgres scorreva tutta la
  -- coda e per ogni riga rifaceva la sottoquery, 4,5 secondi invece di 0,2.
  where c.id = v.id and c.id = any (presi) and v.scarto is not null;

  -- Un canale già fatto e l'altro non più possibile (telefoni tolti, email assente): la riga è
  -- arrivata per la parte che poteva, si chiude come inviata con l'errore che aveva. Una riga solo
  -- push già arrivata non ha altro da fare, anche se la persona ha un indirizzo (0086).
  update private.coda_notifiche c
  set stato = 'inviata', preso_il = null, presa = null, chiuso_il = now()
  from (
    select c2.id from private.coda_notifiche c2
    left join auth.users u on u.id = c2.destinatario_id
    where c2.id = any (presi) and c2.stato = 'in_invio' and c2.presa = questa_presa
      and (c2.push_fatta or c2.email_fatta)
      and (c2.push_fatta or not exists (select 1 from public.dispositivi_notifiche d
                                        where d.utente_id = c2.destinatario_id))
      and (c2.email_fatta or c2.canale = 'push' or nullif(u.email, '') is null)
  ) v
  where c.id = v.id and c.id = any (presi);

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

revoke all on function private.ricorda_email_tolta() from public, anon, authenticated;
