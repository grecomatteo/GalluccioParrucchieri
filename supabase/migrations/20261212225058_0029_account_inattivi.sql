-- 0029 · Account dei clienti inattivi (T2-13, decisione di Matteo del 12/12/2026)
--
-- GDPR art. 5.1.e (limitazione della conservazione): un account che nessuno usa più non resta per
-- sempre. Dopo 24 mesi senza attività il cliente riceve un'email di avviso; se non torna entro la
-- data scritta nell'email (almeno 30 giorni dopo l'invio), l'account si elimina come se lo facesse
-- lui dall'app (private.cancella_account): profilo, accessi e telefoni spariscono, gli appuntamenti
-- restano al salone come storico anonimo.
--
-- Chi lavora:
-- - private.gestisci_account_inattivi(): la pulizia notturna della VPS (infra/scripts/
--   pulizia-registro.sh), come postgres. Toglie gli avvisi di chi è tornato, crea quelli nuovi,
--   elimina gli account con l'avviso scaduto.
-- - private.prendi_avvisi_inattivita() e private.segna_avviso_inattivita(): il postino, che spedisce
--   le email di avviso. Con le email spente il postino non le prende: l'avviso resta in attesa e
--   nessun account si elimina senza che l'email sia almeno stata provata.
--
-- Attività (private.ultima_attivita): la più recente tra creazione dell'account, ultimo accesso,
-- ultimo aggiornamento della sessione (l'app che si apre rinnova il token), ultimo cambio
-- dell'account in Auth, ultimo cambio del profilo, ultimo uso di un telefono registrato e inizio
-- dell'appuntamento più recente (anche futuro, anche preso al banco). Lo staff (ruoli o barbiere
-- collegato) non si tocca mai.

create table private.avvisi_inattivita (
  utente_id uuid primary key references auth.users (id) on delete cascade,
  -- L'ultima attività vista quando l'avviso è nato: un'attività più recente lo toglie.
  attivita_il timestamptz not null,
  -- Da quando si può eliminare. Il postino la sposta ad almeno 30 giorni dopo l'invio vero, e la
  -- scrive nell'email.
  cancellazione_dal timestamptz not null,
  stato text not null default 'in_attesa'
    check (stato in ('in_attesa', 'in_invio', 'inviato', 'fallito')),
  tentativi smallint not null default 0 check (tentativi between 0 and 10),
  invia_dopo timestamptz not null default now(),
  preso_il timestamptz,
  presa uuid,
  chiuso_il timestamptz,
  errore text check (char_length(errore) <= 300),
  creato_il timestamptz not null default now(),
  constraint avviso_preso_se_in_invio
    check ((stato = 'in_invio') = (preso_il is not null and presa is not null)),
  constraint avviso_chiuso_se_finito check ((stato in ('inviato', 'fallito')) = (chiuso_il is not null)),
  constraint cancellazione_dopo_attivita check (cancellazione_dal > attivita_il)
);

comment on table private.avvisi_inattivita is
  'Account dei clienti inattivi da 24 mesi: avviso via email e data dalla quale si eliminano (T2-13). Nessun accesso dall''API.';

alter table private.avvisi_inattivita enable row level security;
revoke all on private.avvisi_inattivita from public, anon, authenticated;

create index avvisi_inattivita_da_spedire_idx on private.avvisi_inattivita (invia_dopo)
  where stato in ('in_attesa', 'in_invio');

-- ---------------------------------------------------------------------------------------------
-- Ultima attività di un account (null se l'account non c'è).
create function private.ultima_attivita(utente uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    u.created_at,
    u.last_sign_in_at,
    u.updated_at,
    (select max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC'))
       from auth.sessions s where s.user_id = u.id),
    (select p.aggiornato_il from public.profili p where p.id = u.id),
    (select max(d.ultimo_uso) from public.dispositivi_notifiche d where d.utente_id = u.id),
    (select max(lower(a.periodo)) from public.appuntamenti a where a.cliente_id = u.id)
  )
  from auth.users u
  where u.id = utente;
$$;

revoke all on function private.ultima_attivita(uuid) from public, anon, authenticated;

-- Lo staff non si elimina mai da qui: proprietario e barbieri si tolgono dal salone.
create function private.account_staff(utente uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.ruoli_utente r where r.utente_id = utente)
      or exists (select 1 from private.account_barbieri b where b.utente_id = utente);
$$;

revoke all on function private.account_staff(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- La pulizia notturna. Restituisce i conteggi per il registro della VPS.
create function private.gestisci_account_inattivi()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- I tempi della decisione T2-13: si cambiano qui, con una migrazione, e nell'informativa.
  inattivita constant interval := interval '24 months';
  preavviso constant interval := interval '30 days';
  r record;
  tolti integer;
  nuovi integer;
  da_spedire integer;
  eliminati integer := 0;
  non_eliminati integer := 0;
begin
  -- 1. Chi è tornato (o è diventato staff) non riceve più nulla: l'avviso si toglie, anche se
  --    l'email è già partita. Se torna inattivo, tra 24 mesi riceve un avviso nuovo.
  with via as (
    delete from private.avvisi_inattivita v
    where coalesce(private.ultima_attivita(v.utente_id) > v.attivita_il, true)
       or private.account_staff(v.utente_id)
    returning 1
  )
  select count(*) into tolti from via;

  -- 2. Avvisi nuovi, 30 giorni prima dei 24 mesi. Un indirizzo mai confermato non riceve email
  --    (potrebbe essere di un'altra persona): l'avviso nasce già chiuso come non spedito.
  with nuovi_avvisi as (
    insert into private.avvisi_inattivita
      (utente_id, attivita_il, cancellazione_dal, stato, chiuso_il, errore)
    select u.id, x.il, now() + preavviso,
      case when c.spedibile then 'in_attesa' else 'fallito' end,
      case when c.spedibile then null else now() end,
      case when c.spedibile then null else 'email assente o mai confermata' end
    from auth.users u
    cross join lateral (select private.ultima_attivita(u.id) as il) x
    cross join lateral (
      select nullif(u.email, '') is not null and u.email_confirmed_at is not null as spedibile
    ) c
    where x.il < now() - inattivita + preavviso
      and not private.account_staff(u.id)
      and not exists (select 1 from private.avvisi_inattivita v where v.utente_id = u.id)
    on conflict (utente_id) do nothing
    returning stato
  )
  select count(*), count(*) filter (where stato = 'in_attesa') into nuovi, da_spedire
  from nuovi_avvisi;
  if da_spedire > 0 then
    perform pg_notify('coda_notifiche', '');
  end if;

  -- 3. Eliminazioni: avviso chiuso (spedito, o non spedibile dopo i tentativi) e data passata.
  --    Ogni account nella sua sottotransazione: un errore (anche uno stallo con un accesso in
  --    quell'istante) lo lascia alla notte dopo senza fermare gli altri.
  for r in
    select v.utente_id from private.avvisi_inattivita v
    where v.stato in ('inviato', 'fallito') and v.cancellazione_dal <= now()
    order by v.utente_id
  loop
    begin
      -- Stesso ordine di elimina_account: prima il profilo, poi l'account. Il controllo si
      -- ripete sotto i lock: un accesso arrivato nel frattempo salva l'account.
      perform 1 from public.profili where id = r.utente_id for update;
      perform 1 from auth.users where id = r.utente_id for update;
      if exists (
        select 1 from private.avvisi_inattivita v
        where v.utente_id = r.utente_id
          and v.stato in ('inviato', 'fallito')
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

  return jsonb_build_object(
    'avvisi_tolti', tolti,
    'avvisi_nuovi', nuovi,
    'eliminati', eliminati,
    'non_eliminati', non_eliminati
  );
end;
$$;

revoke all on function private.gestisci_account_inattivi() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il postino prende gli avvisi da spedire (al massimo 20 per volta). Una presa rimasta in invio
-- da più di 10 minuti (postino caduto a metà) torna prendibile. Oltre 5 tentativi l'avviso si
-- chiude come non spedito. La data di cancellazione si sposta ad almeno 30 giorni da adesso: è
-- quella che l'email scrive.
create function private.prendi_avvisi_inattivita(quanti integer)
returns table (
  utente_id uuid,
  presa uuid,
  email text,
  nome text,
  cancellazione_dal timestamptz,
  tentativi smallint,
  fuso_orario text,
  salone_indirizzo text,
  salone_citta text,
  salone_telefono text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.avvisi_inattivita v
  set stato = 'fallito', preso_il = null, presa = null, chiuso_il = now(),
      errore = coalesce(v.errore, 'tentativi esauriti')
  where v.stato = 'in_invio' and v.preso_il < now() - interval '10 minutes' and v.tentativi >= 5;

  return query
  with pronti as (
    select v.utente_id from private.avvisi_inattivita v
    where (v.stato = 'in_attesa' and v.invia_dopo <= now())
       or (v.stato = 'in_invio' and v.preso_il < now() - interval '10 minutes')
    order by v.invia_dopo, v.utente_id
    limit least(greatest(coalesce(quanti, 0), 0), 20)
    for update skip locked
  ),
  presi as (
    update private.avvisi_inattivita v
    set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid(),
        tentativi = v.tentativi + 1,
        cancellazione_dal = greatest(v.cancellazione_dal, now() + interval '30 days')
    from pronti
    where v.utente_id = pronti.utente_id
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

revoke all on function private.prendi_avvisi_inattivita(integer) from public, anon, authenticated;
grant execute on function private.prendi_avvisi_inattivita(integer) to postino;

-- Chiude una presa: 'inviato', 'definitivo' (indirizzo rifiutato o assente: non si riprova) o
-- 'temporaneo' (si riprova dopo 1, 5, 15, 60 minuti; al quinto tentativo si chiude come non
-- spedito). Restituisce il nuovo stato, o null se la presa non vale più (scaduta e ripresa,
-- avviso tolto perché il cliente è tornato o l'account è stato eliminato).
create function private.segna_avviso_inattivita(
  utente uuid,
  presa uuid,
  esito text,
  errore text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuovo text;
begin
  if esito is null or esito not in ('inviato', 'temporaneo', 'definitivo') then
    raise exception 'Esito non valido' using errcode = 'P0001', hint = 'parametri_non_validi';
  end if;

  update private.avvisi_inattivita v
  set stato = case
        when esito = 'inviato' then 'inviato'
        when esito = 'definitivo' or v.tentativi >= 5 then 'fallito'
        else 'in_attesa'
      end,
      invia_dopo = case
        when esito = 'temporaneo' then
          now() + make_interval(mins => (array[1, 5, 15, 60, 60])[least(greatest(v.tentativi, 1), 5)])
        else v.invia_dopo
      end,
      chiuso_il = case when esito = 'inviato' or esito = 'definitivo' or v.tentativi >= 5 then now() end,
      preso_il = null,
      presa = null,
      errore = case when esito = 'inviato' then null
                    else private.pulisci_errore(coalesce(segna_avviso_inattivita.errore, esito)) end
  where v.utente_id = utente
    and v.stato = 'in_invio'
    and v.presa = segna_avviso_inattivita.presa
  returning v.stato into nuovo;
  return nuovo;
end;
$$;

revoke all on function private.segna_avviso_inattivita(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function private.segna_avviso_inattivita(uuid, uuid, text, text) to postino;
