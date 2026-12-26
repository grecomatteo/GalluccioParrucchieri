-- 0084 · Avvisi: chi li riceve e quando (T5-01, T5-03, T5-06).
--
-- Una funzione sola decide chi può ricevere un avviso; la usano il motore e l'anteprima, così il
-- numero che legge il proprietario è quello vero. Il motore è private.accoda_avvisi: qui scrive la
-- campanella (avvisi_ricevuti); notifiche ed email arrivano con la 0086, che lo farà chiamare dal
-- postino. Fino ad allora non lo chiama nessuno.
--
-- Ordine dei lock: serratura del motore → avvisi → profili (key share) → avvisi_ricevuti.

-- Per ogni persona l'elenco degli appuntamenti è già nell'indice; questo serve al conto dei 30 giorni.
create index avvisi_ricevuti_recenti_idx on public.avvisi_ricevuti (creato_il, cliente_id);

-- Nome e festa. Un nome ha una data sola; i dati sono nella 0085.
create table private.onomastici (
  nome text primary key constraint nome_normalizzato check (nome = private.normalizza(nome) and nome <> ''),
  mese smallint not null,
  giorno smallint not null,
  -- Il 2000 è bisestile: il 29 febbraio sarebbe una data valida, ma tre anni su quattro non c'è.
  constraint data_vera check (make_date(2000, mese, giorno) is not null and not (mese = 2 and giorno = 29))
);
create index onomastici_giorno_idx on private.onomastici (mese, giorno);
alter table private.onomastici enable row level security;
revoke all on private.onomastici from public, anon, authenticated;
comment on table private.onomastici is
  'Nome senza accenti né maiuscole e giorno della sua festa (0084). Un nome che non c''è non riceve auguri.';

-- Il giorno in cui si fanno gli auguri quest'anno: chi è nato il 29 febbraio li riceve il 28 negli
-- anni che non ce l'hanno.
create function private.giorno_auguri(nascita date, anno integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select (make_date(anno, extract(month from nascita)::integer, 1)
    + least(extract(day from nascita)::integer,
            extract(day from make_date(anno, extract(month from nascita)::integer, 1) + interval '1 month - 1 day')::integer) - 1)
$$;

-- Chi può ricevere un avviso adesso, e se ha già avuto il massimo negli ultimi 30 giorni: consenso a
-- offerte e sorprese (e anche quello sugli appuntamenti, quando la scelta li guarda), indirizzo
-- confermato, non dello staff, non sotto i 14 anni.
create function private.clienti_ammessi(guarda_appuntamenti boolean, adesso timestamptz)
returns table (cliente_id uuid, al_limite boolean)
language sql
stable
set search_path = ''
as $$
  with regole as (
    select (adesso at time zone i.fuso_orario)::date as oggi,
           ((adesso at time zone i.fuso_orario) - interval '30 days') at time zone i.fuso_orario as da,
           i.avvisi_per_cliente as massimo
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
    and (p.data_nascita is null or p.data_nascita <= (select (oggi - interval '14 years')::date from regole))
    and not exists (select 1 from public.ruoli_utente s where s.utente_id = p.id)
    and not exists (select 1 from private.account_barbieri b where b.utente_id = p.id)
$$;

comment on function private.clienti_ammessi(boolean, timestamptz) is
  'I clienti a cui si può mandare un avviso in quel momento, e chi ha già avuto il massimo in 30 giorni (0084, T5-01, T5-03).';

-- Quando è venuta l'ultima volta ogni persona, negli ultimi 12 mesi: il Garante non ne ammette di più per la
-- profilazione. È venuta con un appuntamento svolto, o con uno già iniziato e non ancora confermato;
-- serve almeno uno svolto. Chi ha un appuntamento futuro non manca.
create function private.ultime_visite(adesso timestamptz)
returns table (cliente_id uuid, giorno date)
language sql
stable
set search_path = ''
as $$
  select a.cliente_id, (max(lower(a.periodo)) at time zone (select i.fuso_orario from public.impostazioni_salone i))::date
  from public.appuntamenti a
  where a.cliente_id is not null
    and a.stato in ('svolto', 'prenotato')
    and lower(a.periodo) > adesso - interval '12 months'
  group by a.cliente_id
  having bool_or(a.stato = 'svolto') and max(lower(a.periodo)) <= adesso
$$;

-- I destinatari di un avviso scritto a mano: la stessa risposta per il motore e per l'anteprima.
create function private.destinatari_avviso(a_chi text, settimane integer, barbiere uuid, adesso timestamptz)
returns table (cliente_id uuid, al_limite boolean)
language plpgsql
stable
set search_path = ''
as $$
begin
  if a_chi = 'tutti' then
    return query select c.cliente_id, c.al_limite from private.clienti_ammessi(false, adesso) c;
  elsif a_chi = 'assenti' then
    return query
      select c.cliente_id, c.al_limite
      from private.clienti_ammessi(true, adesso) c
      join private.ultime_visite(adesso) v on v.cliente_id = c.cliente_id
      where v.giorno <= (select (adesso at time zone i.fuso_orario)::date from public.impostazioni_salone i) - 7 * settimane;
  else
    return query
      select c.cliente_id, c.al_limite
      from private.clienti_ammessi(true, adesso) c
      where c.cliente_id in (
        select a.cliente_id from public.appuntamenti a
        where a.barbiere_id = barbiere and a.stato = 'svolto'
          and lower(a.periodo) > adesso - interval '12 months');
  end if;
end;
$$;

comment on function private.destinatari_avviso(text, integer, uuid, timestamptz) is
  'I destinatari di un avviso scritto a mano (0084). La usano il motore e anteprima_avviso: due calcoli diversi darebbero prima o poi due numeri diversi.';

-- ---------------------------------------------------------------------------------------------
-- Anteprima

create function public.anteprima_avviso(a_chi text, settimane integer, barbiere uuid, email boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tetto integer;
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
  select i.email_promozionali_al_giorno into tetto from public.impostazioni_salone i;

  select jsonb_build_object(
      'destinatari', x.arrivano,
      'con_notifica', x.con_telefono,
      'solo_email', case when email then x.arrivano - x.con_telefono else 0 end,
      -- L'avviso vale tre giorni: più email di così non partono in tempo.
      'email_in_tempo', case when email then least(x.arrivano - x.con_telefono, 3 * tetto) else 0 end,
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

comment on function public.anteprima_avviso(text, integer, uuid, boolean) is
  'Quanti riceverebbero l''avviso adesso, quanti per notifica o solo per email, quanti sono già al massimo e quanti non hanno dato il consenso (0084). Solo numeri. Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Motore

-- Un avviso pronto, per le occorrenze di oggi. Restituisce quanti ne ha scritti (al massimo quanti).
create function private.accoda_automatico(a public.avvisi_automatici, oggi date, adesso timestamptz, scade timestamptz, quanti integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  scritti integer;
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
    returning cliente_id
  )
  select count(*) into scritti from scritte;

  if a.tipo = 'compleanno' and scritti > 0 then
    insert into private.auguri_compleanno (cliente_id, il)
    select r.cliente_id, oggi from public.avvisi_ricevuti r
    where r.automatico = 'compleanno' and r.occorrenza = oggi
    on conflict (cliente_id) do update set il = excluded.il;
  end if;
  return scritti;
end;
$$;

create function private.accoda_avvisi_alle(quanti integer, adesso timestamptz)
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

  -- Finito di scorrere i clienti, l'avviso è inviato. Con la 0086 aspetta anche la coda vuota.
  update public.avvisi x set stato = 'inviato', concluso_il = adesso
  where x.id in (
    select y.id from public.avvisi y where y.stato = 'in_invio' and y.accodati_il is not null
    order by y.id for no key update skip locked);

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
      returning 1
    )
    select (select count(*) from pagina), (select count(*) from pagina g where g.al_limite),
           (select count(*) from scritte), (select g.cliente_id from pagina g order by g.cliente_id desc limit 1)
      into letti, pieni, scritti, ultimo;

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

comment on function private.accoda_avvisi_alle(integer, timestamptz) is
  'Il motore degli avvisi a un''ora data, per le prove (0084). In esercizio si usa accoda_avvisi.';

create function private.accoda_avvisi(quanti integer default 500)
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.accoda_avvisi_alle(quanti, now())
$$;

comment on function private.accoda_avvisi(integer) is
  'Un lotto del motore degli avvisi, da richiamare finché risponde 0 (0084). Conta i clienti lavorati, compresi i saltati di un avviso scritto a mano: contando solo gli inviati, 500 saltati di fila lo fermerebbero.';

-- Come nella 0083, più il massimo di avvisi per cliente: il gestionale lo dice senza scriverlo nell'app.
create or replace function public.salone_avvisi()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  return jsonb_build_object(
    'pronti', (
      select jsonb_agg(private.avviso_automatico_json(a)
        order by array_position(array['compleanno', 'onomastico', 'natale', 'pasqua', 'assenza'], a.tipo))
      from public.avvisi_automatici a),
    'programmati', (
      select coalesce(jsonb_agg(private.avviso_json(a) order by a.invia_il, a.id), '[]')
      from public.avvisi a where a.stato in ('programmato', 'in_invio')),
    'conclusi', (
      select coalesce(jsonb_agg(private.avviso_json(a) order by a.concluso_il desc, a.id), '[]')
      from (select x.* from public.avvisi x where x.concluso_il is not null
            order by x.concluso_il desc, x.id limit 50) a),
    -- A zero le email degli avvisi sono spente: l'app non le propone.
    'email_al_giorno', (select i.email_promozionali_al_giorno from public.impostazioni_salone i),
    'avvisi_per_cliente', (select i.avvisi_per_cliente from public.impostazioni_salone i),
    'adesso', now());
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Permessi

revoke all on function
  private.giorno_auguri(date, integer), private.clienti_ammessi(boolean, timestamptz), private.ultime_visite(timestamptz),
  private.destinatari_avviso(text, integer, uuid, timestamptz),
  private.accoda_automatico(public.avvisi_automatici, date, timestamptz, timestamptz, integer),
  private.accoda_avvisi_alle(integer, timestamptz), private.accoda_avvisi(integer)
from public, anon, authenticated;
revoke all on function public.anteprima_avviso(text, integer, uuid, boolean) from public, anon;
grant execute on function public.anteprima_avviso(text, integer, uuid, boolean) to authenticated;
