-- 0055 · Usare il premio, con un codice che dura due minuti o a mano (tappa 4, PR 3; decisioni
-- ST-03, T4-03, T4-05).
--
-- Il cliente gira la carta e riceve un codice di 8 caratteri per il suo premio pronto più vecchio
-- (lo stesso nel QR, "galluccio:XXXXXXXX", e scritto sotto). Lo staff lo legge, vede di chi è e
-- applica il premio. Senza telefono lo usa dalla scheda, a mano. Dalla scheda si aggiungono e si
-- tolgono anche i timbri, e si rimette un premio applicato per sbaglio.
--
-- Ordine dei lock (guida del backend): profilo o scheda -> account di chi lavora -> serratura del
-- numero di timbri -> carta -> premio -> codice. Il codice si legge prima senza lock, solo per
-- sapere quale carta prendere; dopo i lock si rilegge tutto.

create table private.codici_premio (
  -- Una riga per premio: un codice nuovo sovrascrive quello di prima, la tabella non cresce.
  premio_id uuid primary key references public.premi (id) on delete cascade,
  -- In chiaro: vive due minuti, in uno schema che l'API non legge, e lo prova solo lo staff.
  codice text not null unique check (codice ~ '^[2-9A-HJ-NP-Z]{8}$'),
  creato_il timestamptz not null default now(),
  scade_il timestamptz not null,
  letto_il timestamptz
);
create index codici_premio_scade_idx on private.codici_premio (scade_il);
alter table private.codici_premio enable row level security;
revoke all on table private.codici_premio from public, anon, authenticated;

-- 40 bit casuali in 8 caratteri, senza 0, O, 1 e I che a voce e a occhio si confondono.
create function private.codice_casuale()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(b.b, g) & 31) + 1, 1), '' order by g)
  from (select extensions.gen_random_bytes(8) as b) b, generate_series(0, 7) g
$$;

-- Quello che arriva da una fotocamera o da una tastiera: prefisso del QR, spazi, trattini e
-- minuscole non contano. Null se non è un codice nostro.
create function private.codice_pulito(testo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when length(testo) <= 64 and c ~ '^[2-9A-HJ-NP-Z]{8}$' then c end
  from (select regexp_replace(regexp_replace(upper(testo), '[\s\u00a0-]', '', 'g'), '^GALLUCCIO:', '') as c) x
$$;

-- Blocca la carta e ciò che viene prima di lei nell'ordine. La usa ogni funzione dello staff che
-- lavora su una carta sola. False se la carta non c'è (più).
create function private.blocca_carta(p_carta uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.carte;
begin
  select * into c from public.carte k where k.id = p_carta;
  perform 1 from public.profili p where p.id = c.cliente_id for key share;
  perform private.blocca_staff();
  perform 1 from public.clienti_senza_app s where s.id = c.cliente_senza_app_id for key share;
  perform private.blocca_numero_timbri();
  perform 1 from public.carte k where k.id = p_carta for no key update;
  return found;
end;
$$;

create function private.rifiuta_premio_usato(quando timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- L'ora nel dettaglio: l'app la scrive ("Premio già usato oggi alle 17:32").
  raise exception 'Questo premio è già stato usato'
    using errcode = 'P0001', hint = 'premio_gia_usato',
      detail = jsonb_build_object('usato_il', quando)::text;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Il cliente

-- Codice nuovo per il premio pronto più vecchio; quello di prima smette di valere. Unica
-- eccezione: se in salone l'hanno appena letto resta lo stesso, altrimenti il rinnovo automatico
-- del telefono lo spegnerebbe mentre stanno toccando "Applica il premio".
create function public.mio_codice_premio()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  carta uuid;
  premio uuid;
  k private.codici_premio;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  perform 1 from public.profili p where p.id = utente for key share;
  select c.id into carta from public.carte c where c.cliente_id = utente for no key update;
  select r.id into premio from public.premi r
  where r.carta_id = carta and r.stato = 'pronto'
  order by r.pronto_il, r.id limit 1;
  if premio is null then
    perform private.rifiuta('premio_non_pronto', 'La carta non è ancora piena');
  end if;

  select * into k from private.codici_premio x
  where x.premio_id = premio and x.letto_il is not null and x.scade_il > now();
  if not found then
    -- Un doppione tra i codici vivi è quasi impossibile (40 bit), ma costa un altro giro.
    for tentativo in 1..5 loop
      begin
        insert into private.codici_premio as x (premio_id, codice, scade_il)
        values (premio, private.codice_casuale(), now() + interval '2 minutes')
        on conflict (premio_id) do update
          set codice = excluded.codice, creato_il = now(), scade_il = excluded.scade_il, letto_il = null
        returning * into k;
        exit;
      exception when unique_violation then
        if tentativo = 5 then raise; end if;
      end;
    end loop;
  end if;

  return jsonb_build_object('codice', k.codice, 'scade_il', k.scade_il, 'adesso', now(), 'premio_id', premio);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lo staff: leggere e usare il codice

-- Il premio di un codice, con carta, premio e codice bloccati. Rifiuta solo un codice che non è
-- nostro: chi chiama decide cosa fare di uno usato o scaduto.
create function private.blocca_codice(p_codice text, out premio public.premi, out scaduto boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  pulito text := private.codice_pulito(p_codice);
  carta uuid;
  k private.codici_premio;
begin
  select r.carta_id into carta
  from private.codici_premio x join public.premi r on r.id = x.premio_id
  where x.codice = pulito;
  if carta is not null and private.blocca_carta(carta) then
    -- Riletto sotto il lock della carta: intanto il cliente può averne chiesto uno nuovo.
    select * into k from private.codici_premio x where x.codice = pulito for update;
    select * into premio from public.premi r where r.id = k.premio_id for no key update;
  end if;
  -- 'tolto': una correzione ha disfatto il premio dopo che il codice era nato.
  if premio.id is null or premio.stato = 'tolto' then
    perform private.rifiuta('codice_non_valido', 'Questo codice non vale: fai girare di nuovo la carta al cliente');
  end if;
  scaduto := k.scade_il <= now();
end;
$$;

create function public.salone_leggi_codice(codice text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select * into b from private.blocca_codice(salone_leggi_codice.codice);
  if (b.premio).stato = 'usato' then
    perform private.rifiuta_premio_usato((b.premio).usato_il);
  elsif b.scaduto then
    perform private.rifiuta('codice_scaduto', 'Il codice è scaduto: fai girare di nuovo la carta al cliente');
  end if;

  -- Dalla prima lettura cinque minuti per applicarlo: un codice letto all'ultimo secondo non scade
  -- in mano. Le letture dopo non allungano, o un codice fotografato vivrebbe per sempre.
  update private.codici_premio x
  set letto_il = now(), scade_il = now() + interval '5 minutes'
  where x.premio_id = (b.premio).id and x.letto_il is null;

  return (
    select jsonb_build_object(
      'premio_id', (b.premio).id,
      'sconto_percento', (b.premio).sconto_percento,
      'testo', (b.premio).testo,
      'cliente', private.nome_breve(p.nome, p.cognome),
      'numero', c.numero)
    from public.carte c left join public.profili p on p.id = c.cliente_id
    where c.id = (b.premio).carta_id);
end;
$$;

-- Usa un premio già bloccato. La stessa persona che ripete entro 5 minuti (risposta persa, doppio
-- tocco) riceve l'esito di prima, non un errore.
create function private.usa_premio(premio public.premi, p_modo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if premio.stato = 'usato' then
    if premio.usato_da = utente and premio.modo = p_modo and premio.usato_il > now() - interval '5 minutes' then
      return jsonb_build_object('usato_il', premio.usato_il, 'ripetuta', true);
    end if;
    perform private.rifiuta_premio_usato(premio.usato_il);
  end if;
  update public.premi r
  set stato = 'usato', usato_il = now(), modo = p_modo, usato_da = utente
  where r.id = premio.id;
  return jsonb_build_object('usato_il', now(), 'ripetuta', false);
end;
$$;

create function public.salone_usa_codice(codice text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  select * into b from private.blocca_codice(salone_usa_codice.codice);
  if (b.premio).stato = 'pronto' and b.scaduto then
    perform private.rifiuta('codice_scaduto', 'Il codice è scaduto: fai girare di nuovo la carta al cliente');
  end if;
  return private.usa_premio(b.premio, 'qr');
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lo staff: dalla scheda

create function private.blocca_premio(p_premio uuid)
returns public.premi
language plpgsql
security definer
set search_path = ''
as $$
declare
  carta uuid;
  premio public.premi;
begin
  if p_premio is null then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  select r.carta_id into carta from public.premi r where r.id = p_premio;
  if carta is not null and private.blocca_carta(carta) then
    select * into premio from public.premi r where r.id = p_premio for no key update;
  end if;
  if premio.id is null then
    perform private.rifiuta('non_trovato', 'Premio non trovato');
  end if;
  return premio;
end;
$$;

create function public.salone_usa_premio(premio_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  premio public.premi;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  premio := private.blocca_premio(salone_usa_premio.premio_id);
  if premio.stato = 'tolto' then
    perform private.rifiuta('premio_non_pronto', 'Una correzione ha tolto questo premio');
  end if;
  return private.usa_premio(premio, 'a_mano');
end;
$$;

-- Applicato per sbaglio: torna pronto, e la carta torna piena. I timbri presi nel frattempo si
-- perdono, come tutti quelli a carta piena (T4-01). Il barbiere entro i giorni della conferma, il proprietario
-- sempre. Il codice usato sparisce: non deve poter tornare buono.
create function public.salone_rimetti_premio(premio_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  premio public.premi;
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
  update public.premi r
  set stato = 'pronto', usato_il = null, modo = null, usato_da = null
  where r.id = premio.id;
  delete from private.codici_premio x where x.premio_id = premio.id;
  perform private.regola_premi(premio.carta_id);
end;
$$;

-- Timbri a mano, da -12 a 12. "richiesta" è un uuid dell'app, uguale tra i tentativi: due tocchi
-- contano una volta. A una carta piena si possono solo togliere (carta_piena, da muovi_carta).
-- "persi" dice quanti di questi timbri si sono persi perché la carta si è riempita prima.
create function public.salone_muovi_timbri(cliente uuid, quanti integer, richiesta uuid)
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
-- Pulizia notturna (infra/scripts/pulizia-registro.sh)

-- Via i codici scaduti da un giorno e, dopo 24 mesi, il nome di chi dello staff ha mosso timbri o
-- applicato premi (come il registro delle modifiche, T3-08). Una riga presa da un altro aspetta la
-- notte dopo. Restituisce quante righe ha toccato.
create function private.pulisci_fedelta()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  totale integer := 0;
begin
  delete from private.codici_premio x where x.premio_id in (
    select y.premio_id from private.codici_premio y
    where y.scade_il < now() - interval '1 day' for update skip locked);
  get diagnostics n = row_count;
  totale := totale + n;
  update private.movimenti_carta m set fatto_da = null where m.id in (
    select y.id from private.movimenti_carta y
    where y.fatto_da is not null and y.creato_il < now() - interval '24 months'
    order by y.id for no key update skip locked);
  get diagnostics n = row_count;
  totale := totale + n;
  update public.premi r set usato_da = null where r.id in (
    select y.id from public.premi y
    where y.usato_da is not null and y.usato_il < now() - interval '24 months'
    order by y.id for no key update skip locked);
  get diagnostics n = row_count;
  return totale + n;
end;
$$;

-- Con la scheda ora si cancellano anche carta, premi e movimenti: la pulizia notturna della 0031
-- resta la stessa, ma stacca gli appuntamenti in una volta sola per restare veloce.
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
  )
  select coalesce(array_agg(v.id), '{}') into candidate
  from (
    select s.id
    from public.clienti_senza_app s
    left join ultimi u on u.id = s.id
    where coalesce(u.fine, s.creato_il) < now() - interval '24 months'
    order by s.id
    limit 1000
    for update of s skip locked
  ) v;

  with ultimi as (
    select a.cliente_senza_app_id as id, max(upper(a.periodo)) as fine
    from public.appuntamenti a
    where a.cliente_senza_app_id = any (candidate)
    group by a.cliente_senza_app_id
  )
  select coalesce(array_agg(s.id order by s.id), '{}') into candidate
  from public.clienti_senza_app s
  where s.id = any (candidate)
    and coalesce((select u.fine from ultimi u where u.id = s.id), s.creato_il)
        < now() - interval '24 months';

  -- Gli appuntamenti si staccano tutti insieme: lasciarlo fare alla chiave esterna, una scheda per
  -- volta, ripete per ognuna anche l'avviso all'agenda e raddoppia il tempo.
  update public.appuntamenti a set cliente_senza_app_id = null
  where a.cliente_senza_app_id = any (candidate);
  delete from public.clienti_senza_app s where s.id = any (candidate);
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;

revoke all on function public.mio_codice_premio(), public.salone_leggi_codice(text),
  public.salone_usa_codice(text), public.salone_usa_premio(uuid), public.salone_rimetti_premio(uuid),
  public.salone_muovi_timbri(uuid, integer, uuid) from public, anon;
grant execute on function public.mio_codice_premio(), public.salone_leggi_codice(text),
  public.salone_usa_codice(text), public.salone_usa_premio(uuid), public.salone_rimetti_premio(uuid),
  public.salone_muovi_timbri(uuid, integer, uuid) to authenticated;
revoke all on function private.codice_casuale(), private.codice_pulito(text), private.blocca_carta(uuid),
  private.rifiuta_premio_usato(timestamptz), private.blocca_codice(text),
  private.usa_premio(public.premi, text), private.blocca_premio(uuid), private.pulisci_fedelta()
  from public, anon, authenticated;
