-- 0044 · Gli avvisi di inattività dentro il tetto delle email (revisione critica della PR 8 della
-- tappa 3, punto I4).
--
-- Gli avvisi agli account inattivi (0029) partono sulla stessa quota di Sweego dei codici di Auth,
-- ma fuori dal tetto della 0042: fino a 10 ogni 5 minuti, e la pulizia notturna ne crea fino a 200
-- per notte. Due anni dopo il lancio arrivano a ondate (chi si è iscritto la prima settimana e non è
-- più tornato) e possono esaurire le 100 email al giorno, lasciando i clienti nuovi senza codice.
--
-- Da qui contano nello stesso tetto (private.email_inviate_il) e prendono lo stesso lock di
-- private.prenota_email. Hanno 30 giorni di preavviso, quindi passano dopo gli avvisi sugli
-- appuntamenti: usano solo la prima metà del tetto. Un avviso si conta quando il postino lo prende
-- (prendi_avvisi_inattivita, con la data di eliminazione spostata da lì), una volta al giorno anche
-- se il primo invio fallisce; quelli senza posto restano in attesa e partono i giorni dopo.

alter table private.avvisi_inattivita add column email_inviata_il timestamptz;
create index avvisi_inattivita_email_inviata_idx on private.avvisi_inattivita (email_inviata_il)
  where email_inviata_il is not null;

comment on column private.avvisi_inattivita.email_inviata_il is
  'Quando il postino ha preso l''avviso per spedirlo (0044): conta nel tetto delle email del giorno.';

-- ---------------------------------------------------------------------------------------------
-- Il conteggio: notifiche più avvisi

-- Come la 0035, più gli avvisi di inattività. Resta uno solo per postino e anteprima della chiusura.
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
  select ((select count(*) from private.coda_notifiche c, giorno_locale g
           where c.email_inviata_il >= g.da and c.email_inviata_il < g.a)
        + (select count(*) from private.avvisi_inattivita v, giorno_locale g
           where v.email_inviata_il >= g.da and v.email_inviata_il < g.a))::integer
$$;

-- ---------------------------------------------------------------------------------------------
-- Il postino prende gli avvisi solo se c'è posto nella prima metà del tetto

-- Come la 0029, più: il lock di prenota_email, il numero di posti liberi come limite e
-- email_inviata_il sulle righe prese (una volta al giorno: un nuovo tentativo oggi non conta di nuovo).
create or replace function private.prendi_avvisi_inattivita(quanti integer)
returns table (
  utente_id uuid,
  presa uuid,
  email text,
  nome text,
  cancellazione_dal timestamptz,
  tentativi integer,
  fuso_orario text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  imp public.impostazioni_salone;
  inizio_oggi timestamptz;
  posti integer;
begin
  -- Lo stesso lock di prenota_email: conteggio e prenotazione insieme, con qualsiasi postino.
  perform pg_advisory_xact_lock(hashtext('private.prenota_email'));
  select * into imp from public.impostazioni_salone;
  inizio_oggi := (now() at time zone imp.fuso_orario)::date::timestamp at time zone imp.fuso_orario;
  posti := greatest(0, imp.email_al_giorno / 2
                       - private.email_inviate_il((now() at time zone imp.fuso_orario)::date));

  return query
  with pronti as (
    -- skip locked: due postini non si aspettano e non prendono la stessa riga.
    select v.utente_id, v.attivita_il from private.avvisi_inattivita v
    where (v.stato = 'in_attesa' and v.invia_dopo <= now())
       or (v.stato = 'in_invio' and v.preso_il < now() - interval '10 minutes')
    order by v.invia_dopo, v.utente_id
    limit least(greatest(coalesce(quanti, 0), 0), 20, posti)
    for update skip locked
  ),
  controllati as (
    select p.utente_id,
      coalesce(private.ultima_attivita(p.utente_id) > p.attivita_il, true)
        or private.account_staff(p.utente_id) as tornato
    from pronti p
  ),
  tolti as (
    delete from private.avvisi_inattivita v
    using controllati c
    where v.utente_id = c.utente_id and c.tornato
  ),
  presi as (
    update private.avvisi_inattivita v
    set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid(),
        tentativi = v.tentativi + 1,
        cancellazione_dal = greatest(v.cancellazione_dal,
          now() + (select x.preavviso from private.tempi_inattivita() x)),
        email_inviata_il = case when v.email_inviata_il >= inizio_oggi then v.email_inviata_il else now() end
    from controllati c
    where v.utente_id = c.utente_id and not c.tornato
    returning v.utente_id, v.presa, v.cancellazione_dal, v.tentativi
  )
  select p.utente_id, p.presa,
    case when u.email_confirmed_at is not null then nullif(u.email, '') end,
    coalesce(pr.nome, ''), p.cancellazione_dal, p.tentativi,
    s.fuso_orario, s.indirizzo, s.citta, s.telefono
  from presi p
  join auth.users u on u.id = p.utente_id
  left join public.profili pr on pr.id = p.utente_id
  cross join public.impostazioni_salone s;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- La pulizia notturna: un'attesa per il tetto non è un guasto

-- Come la 0029, cambia solo il conteggio di avvisi_in_ritardo.
create or replace function private.gestisci_account_inattivi(elimina boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  -- Tetto per notte, ad avvisi nuovi e a eliminazioni: un orologio sbagliato o un'importazione
  -- con date vecchie non svuota il salone in una notte. Il resto passa le notti dopo.
  massimo_per_notte constant integer := 200;
  r record;
  tolti integer;
  nuovi integer;
  da_spedire integer;
  eliminati integer := 0;
  non_eliminati integer := 0;
  in_ritardo integer;
begin
  select * into t from private.tempi_inattivita();

  -- 1. Chi è tornato (o è diventato staff) non riceve più nulla: l'avviso si toglie, anche se
  --    l'email è già partita. Se torna inattivo, tra 24 mesi riceve un avviso nuovo.
  with via as (
    delete from private.avvisi_inattivita v
    where coalesce(private.ultima_attivita(v.utente_id) > v.attivita_il, true)
       or private.account_staff(v.utente_id)
    returning 1
  )
  select count(*) into tolti from via;

  -- 2. Avvisi nuovi, 30 giorni prima dei 24 mesi, dai più vecchi. Un indirizzo mai confermato
  --    non riceve email (potrebbe essere di un'altra persona): l'avviso nasce già chiuso.
  with candidati as (
    select u.id, x.il,
      nullif(u.email, '') is not null and u.email_confirmed_at is not null as spedibile
    from auth.users u
    cross join lateral (select private.ultima_attivita(u.id) as il) x
    where x.il < now() - t.inattivita + t.preavviso
      and not private.account_staff(u.id)
      and not exists (select 1 from private.avvisi_inattivita v where v.utente_id = u.id)
    order by x.il, u.id
    limit massimo_per_notte
  ),
  nuovi_avvisi as (
    insert into private.avvisi_inattivita
      (utente_id, attivita_il, cancellazione_dal, stato, chiuso_il, errore)
    select c.id, c.il, now() + t.preavviso,
      case when c.spedibile then 'in_attesa' else 'senza_email' end,
      case when c.spedibile then null else now() end,
      case when c.spedibile then null else 'email assente o mai confermata' end
    from candidati c
    on conflict (utente_id) do nothing
    returning stato
  )
  select count(*), count(*) filter (where stato = 'in_attesa') into nuovi, da_spedire
  from nuovi_avvisi;
  if da_spedire > 0 then
    perform pg_notify('coda_notifiche', '');
  end if;

  -- 3. Eliminazioni: avviso chiuso (vedi in cima) e data passata. Ogni account nella sua
  --    sottotransazione: un errore (anche uno stallo con un accesso in quell'istante) lo lascia
  --    alla notte dopo senza fermare gli altri.
  if elimina then
    for r in
      select v.utente_id from private.avvisi_inattivita v
      where v.stato in ('inviato', 'rifiutato', 'senza_email') and v.cancellazione_dal <= now()
      order by v.cancellazione_dal, v.utente_id
      limit massimo_per_notte
    loop
      begin
        -- Stesso ordine di elimina_account: prima il profilo, poi l'account. Il controllo si
        -- ripete sotto i lock: un accesso arrivato nel frattempo salva l'account.
        perform 1 from public.profili where id = r.utente_id for update;
        perform 1 from auth.users where id = r.utente_id for update;
        if exists (
          select 1 from private.avvisi_inattivita v
          where v.utente_id = r.utente_id
            and v.stato in ('inviato', 'rifiutato', 'senza_email')
            and v.cancellazione_dal <= now()
            and private.ultima_attivita(r.utente_id) <= v.attivita_il
        ) and not private.account_staff(r.utente_id) then
          perform private.cancella_account(r.utente_id);
          eliminati := eliminati + 1;
        end if;
      exception when others then
        non_eliminati := non_eliminati + 1;
        raise warning 'account inattivo non eliminato (%), si riprova la notte dopo', sqlstate;
      end;
    end loop;
  end if;

  -- Avvisi che non partono da più di un giorno: quasi sempre un guasto nostro (Sweego,
  -- credenziali, postino spento). Lo script lo segnala. Dalla 0044 un'ondata di avvisi aspetta il
  -- tetto delle email per giorni: finché nelle ultime 24 ore almeno un avviso è partito davvero,
  -- l'attesa è il tetto e non un guasto.
  select count(*) into in_ritardo from private.avvisi_inattivita v
  where v.stato in ('in_attesa', 'in_invio') and v.creato_il < now() - interval '1 day'
    and not exists (select 1 from private.avvisi_inattivita w
                    where w.stato = 'inviato' and w.chiuso_il > now() - interval '1 day');

  return jsonb_build_object(
    'avvisi_tolti', tolti,
    'avvisi_nuovi', nuovi,
    'eliminati', eliminati,
    'non_eliminati', non_eliminati,
    'eliminazioni_sospese', not coalesce(elimina, false),
    'avvisi_in_ritardo', in_ritardo
  );
end;
$$;

revoke all on function private.gestisci_account_inattivi(boolean) from public, anon, authenticated;
