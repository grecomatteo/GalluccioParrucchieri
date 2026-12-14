-- 0041 · Servizi e prezzi dal gestionale (tappa 3, PR 20a)
-- Il proprietario cambia dall'app i servizi, il loro ordine e chi li fa, con la durata di ogni
-- barbiere (colonna barbieri_servizi.durata_minuti della 0040). Le scritture dirette sulle tabelle
-- restano possibili con la RLS di sempre, ma l'app passa da queste funzioni, che fanno tutto in una
-- transazione e tengono le regole:
-- - public.salva_servizio: crea o cambia un servizio e i barbieri che lo fanno, tutto insieme; il
--   nome non si ripete (anche con maiuscole o spazi diversi); spegnerlo o toglierlo a un barbiere
--   chiede conferma se ci sono appuntamenti futuri (hint tocca_appuntamenti, il numero nel
--   dettaglio), perché quei clienti potranno solo disdirli;
-- - public.salva_servizi_barbiere: lo stesso dal lato del barbiere (schermata dei barbieri, 20b);
-- - public.riordina_servizi e public.riordina_barbieri: l'ordine dell'elenco in un colpo solo;
-- - public.elimina_servizio: solo un servizio che non ha mai avuto appuntamenti.
-- Nessun dato personale: niente registro.

-- ---------------------------------------------------------------------------------------------
-- Nome di un servizio

-- Il nome come si salva: spazi tolti ai lati e più spazi di fila ridotti a uno.
create function private.nome_servizio(nome text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(nome, ''), '\s+', ' ', 'g'));
$$;

-- Due servizi con lo stesso nome confondono il cliente e il barbiere. I nomi già doppi (scritti a
-- mano prima di questa migrazione) prendono un numero, così l'indice si crea.
with doppi as (
  select id, row_number() over (
    partition by lower(private.nome_servizio(nome)) order by creato_il, id) as n
  from public.servizi
)
update public.servizi s
set nome = left(private.nome_servizio(s.nome), 74) || ' (' || d.n || ')'
from doppi d
where d.id = s.id and d.n > 1;

create unique index servizi_nome_unico on public.servizi (lower(private.nome_servizio(nome)));

-- ---------------------------------------------------------------------------------------------
-- Lock e controlli comuni

-- Un lock per tabella: salvataggi, riordini e cancellazioni dello stesso elenco si mettono in
-- fila (il nome doppio e l'ordine di un servizio nuovo sono esatti). Si prende prima dei lock dei
-- barbieri; nessuna altra funzione prende questi lock, quindi l'ordine resta senza cicli.
create function private.blocca_elenco(elenco text)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('elenco:' || elenco, 0));
$$;

-- I lock dei barbieri (gli stessi delle prenotazioni, 0020), in ordine di id come chiede l'ordine
-- dei lock: così una prenotazione dello stesso barbiere aspetta e il conteggio degli appuntamenti
-- toccati è esatto. Non prende il lock di nessun cliente.
create function private.blocca_barbieri(barbieri uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  b uuid;
begin
  for b in select distinct x from unnest(barbieri) x where x is not null order by x loop
    perform pg_advisory_xact_lock(hashtextextended('barbiere:' || b::text, 0));
  end loop;
end;
$$;

-- Una durata dall'app: da 5 a 480 minuti a passi di 5 (il modulo va a passi di 5).
create function private.durata_valida(minuti integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select minuti is not null and minuti between 5 and 480 and minuti % 5 = 0;
$$;

-- Legge le coppie mandate dall'app, un array di {id, durata_minuti}: id è il barbiere (dal
-- servizio) o il servizio (dal barbiere), durata vuota = quella del servizio. Al massimo 200
-- elementi, nessun id ripetuto, ogni id esiste nella tabella indicata.
create function private.leggi_coppie(coppie jsonb, tabella text)
returns table (id uuid, durata_minuti integer)
language plpgsql
stable
set search_path = ''
as $$
declare
  e jsonb;
  visti uuid[] := '{}';
  x uuid;
  d integer;
begin
  if coppie is null or jsonb_typeof(coppie) <> 'array' or jsonb_array_length(coppie) > 200 then
    perform private.rifiuta('parametri_non_validi', 'Elenco non valido');
  end if;
  for e in select value from jsonb_array_elements(coppie) loop
    begin
      if jsonb_typeof(e) <> 'object' or coalesce(jsonb_typeof(e -> 'id'), '') <> 'string' then
        raise exception using errcode = '22023';
      end if;
      x := (e ->> 'id')::uuid;
      d := case when jsonb_typeof(e -> 'durata_minuti') = 'number'
                then (e ->> 'durata_minuti')::integer end;
      if e ? 'durata_minuti' and jsonb_typeof(e -> 'durata_minuti') not in ('number', 'null') then
        raise exception using errcode = '22023';
      end if;
    exception
      when invalid_text_representation or invalid_parameter_value or numeric_value_out_of_range then
        perform private.rifiuta('parametri_non_validi', 'Elenco non valido');
    end;
    if d is not null and not private.durata_valida(d) then
      perform private.rifiuta('durata_non_valida', 'La durata va da 5 minuti a 8 ore, a passi di 5 minuti');
    end if;
    if x = any (visti) then
      perform private.rifiuta('parametri_non_validi', 'Elenco con un elemento ripetuto');
    end if;
    if (tabella = 'barbieri' and not exists (select 1 from public.barbieri b where b.id = x))
       or (tabella = 'servizi' and not exists (select 1 from public.servizi s where s.id = x)) then
      perform private.rifiuta('non_trovato', case when tabella = 'barbieri' then 'Barbiere non trovato'
                                                  else 'Servizio non trovato' end);
    end if;
    visti := visti || x;
    id := x;
    durata_minuti := d;
    return next;
  end loop;
end;
$$;

-- Quanti appuntamenti futuri ancora da fare restano senza il loro servizio (spento, o tolto al
-- loro barbiere). Senza conferma, se ce n'è almeno uno, l'errore annulla tutto (hint
-- tocca_appuntamenti, il numero nel dettaglio): l'app lo spiega e richiama con conferma vera.
create function private.conferma_appuntamenti_toccati(quanti integer, conferma boolean)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
begin
  if quanti > 0 and not coalesce(conferma, false) then
    raise exception '%', case when quanti = 1 then '1 appuntamento futuro: il cliente potrà solo disdirlo'
                              else format('%s appuntamenti futuri: i clienti potranno solo disdirli', quanti) end
      using errcode = 'P0001', hint = 'tocca_appuntamenti', detail = quanti::text;
  end if;
  return quanti;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Salvare un servizio

-- Crea (servizio vuoto) o cambia un servizio e chi lo fa, in una transazione. `barbieri` è
-- l'elenco completo dei barbieri attivi che lo fanno, ognuno con la sua durata (vuota = quella del
-- servizio); i barbieri disattivati non elencati restano come sono (si ritrovano riattivandoli).
-- Durata e prezzo nuovi valgono per gli appuntamenti presi da adesso: quelli già presi hanno il
-- loro periodo e il loro prezzo. Restituisce l'id del servizio.
create function public.salva_servizio(
  servizio uuid,
  nome text,
  descrizione text,
  durata_minuti integer,
  prezzo_centesimi integer,
  attivo boolean,
  barbieri jsonb,
  conferma boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  n text := private.nome_servizio(nome);
  d text := btrim(coalesce(descrizione, ''));
  lette jsonb;
  tolti uuid[];
  toccati uuid[];
  quanti integer := 0;
  risultato uuid;
begin
  perform private.solo_proprietario();
  if char_length(n) not between 1 and 80 then
    perform private.rifiuta('nome_non_valido', 'Il nome va da 1 a 80 caratteri');
  end if;
  if char_length(d) > 500 then
    perform private.rifiuta('descrizione_non_valida', 'La descrizione è al massimo di 500 caratteri');
  end if;
  if not private.durata_valida(durata_minuti) then
    perform private.rifiuta('durata_non_valida', 'La durata va da 5 minuti a 8 ore, a passi di 5 minuti');
  end if;
  if prezzo_centesimi is null or prezzo_centesimi not between 0 and 100000 then
    perform private.rifiuta('prezzo_non_valido', 'Il prezzo va da 0 a 1.000 euro');
  end if;
  if attivo is null then
    perform private.rifiuta('parametri_non_validi', 'Manca se il servizio è visibile');
  end if;

  perform private.blocca_elenco('servizi');
  select coalesce(jsonb_agg(to_jsonb(c)), '[]') into lette from private.leggi_coppie(barbieri, 'barbieri') c;

  if servizio is not null then
    -- no key update: non blocca le prenotazioni che intanto prendono il servizio (la chiave
    -- esterna di appuntamenti prende un key share sulla riga), così non c'è stallo con i lock dei
    -- barbieri presi dopo.
    select * into s from public.servizi x where x.id = servizio for no key update;
    if s.id is null then
      perform private.rifiuta('non_trovato', 'Servizio non trovato');
    end if;
  end if;
  if exists (select 1 from public.servizi x
             where lower(private.nome_servizio(x.nome)) = lower(n) and x.id is distinct from servizio) then
    perform private.rifiuta('nome_doppio', 'C''è già un servizio con questo nome');
  end if;

  if s.id is not null then
    -- I barbieri attivi che lo facevano e non sono più nell'elenco.
    select coalesce(array_agg(bs.barbiere_id), '{}') into tolti
    from public.barbieri_servizi bs
    join public.barbieri b on b.id = bs.barbiere_id and b.attivo
    where bs.servizio_id = s.id
      and bs.barbiere_id not in (select (x ->> 'id')::uuid from jsonb_array_elements(lette) x);

    -- Chi perde il servizio: tutti i barbieri se si spegne, altrimenti i tolti (se era spento non
    -- cambia niente per i clienti). Con i loro lock il conteggio non perde una prenotazione.
    toccati := case when s.attivo and not attivo
                    then (select coalesce(array_agg(bs.barbiere_id), '{}') from public.barbieri_servizi bs
                          where bs.servizio_id = s.id)
                    when attivo then tolti
                    else '{}' end;
    perform private.blocca_barbieri(toccati);
    if cardinality(toccati) > 0 then
      select count(*) into quanti
      from public.appuntamenti a
      where a.servizio_id = s.id
        and a.stato = 'prenotato'
        and lower(a.periodo) > now()
        and a.barbiere_id = any (toccati);
    end if;
    perform private.conferma_appuntamenti_toccati(quanti, conferma);

    begin
      update public.servizi x
      set nome = n, descrizione = d, durata_minuti = salva_servizio.durata_minuti,
          prezzo_centesimi = salva_servizio.prezzo_centesimi, attivo = salva_servizio.attivo
      where x.id = s.id;
    exception when unique_violation then
      -- Un nome uguale scritto intanto senza passare da qui (scrittura diretta sulla tabella).
      perform private.rifiuta('nome_doppio', 'C''è già un servizio con questo nome');
    end;
    risultato := s.id;

    delete from public.barbieri_servizi bs where bs.servizio_id = s.id and bs.barbiere_id = any (tolti);
  else
    begin
      insert into public.servizi (nome, descrizione, durata_minuti, prezzo_centesimi, attivo, ordine)
      values (n, d, salva_servizio.durata_minuti, salva_servizio.prezzo_centesimi, salva_servizio.attivo,
              (select coalesce(max(x.ordine), 0) + 1 from public.servizi x))
      returning id into risultato;
    exception when unique_violation then
      perform private.rifiuta('nome_doppio', 'C''è già un servizio con questo nome');
    end;
  end if;

  insert into public.barbieri_servizi (barbiere_id, servizio_id, durata_minuti)
  select (x ->> 'id')::uuid, risultato, (x ->> 'durata_minuti')::integer
  from jsonb_array_elements(lette) x
  on conflict (barbiere_id, servizio_id)
  do update set durata_minuti = excluded.durata_minuti
  where public.barbieri_servizi.durata_minuti is distinct from excluded.durata_minuti;

  return risultato;
end;
$$;

comment on function public.salva_servizio(uuid, text, text, integer, integer, boolean, jsonb, boolean) is
  'Crea o cambia un servizio con i barbieri che lo fanno e le loro durate, in una transazione; senza conferma si ferma se lascia appuntamenti futuri senza servizio (hint tocca_appuntamenti). Solo proprietario.';

-- I servizi che fa un barbiere, dal suo modulo (20b): `servizi` è l'elenco completo dei servizi
-- attivi che fa, ognuno con la sua durata; i servizi spenti non elencati restano come sono. Togliere
-- un servizio con appuntamenti futuri di quel barbiere chiede conferma, come sopra.
create function public.salva_servizi_barbiere(
  barbiere uuid,
  servizi jsonb,
  conferma boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  lette jsonb;
  tolti uuid[];
  quanti integer := 0;
begin
  perform private.solo_proprietario();
  if barbiere is null or not exists (select 1 from public.barbieri b where b.id = barbiere) then
    perform private.rifiuta('non_trovato', 'Barbiere non trovato');
  end if;

  perform private.blocca_elenco('servizi');
  select coalesce(jsonb_agg(to_jsonb(c)), '[]') into lette from private.leggi_coppie(servizi, 'servizi') c;
  perform private.blocca_barbieri(array[barbiere]);

  select coalesce(array_agg(bs.servizio_id), '{}') into tolti
  from public.barbieri_servizi bs
  join public.servizi s on s.id = bs.servizio_id and s.attivo
  where bs.barbiere_id = barbiere
    and bs.servizio_id not in (select (x ->> 'id')::uuid from jsonb_array_elements(lette) x);

  if cardinality(tolti) > 0 then
    select count(*) into quanti
    from public.appuntamenti a
    where a.barbiere_id = barbiere
      and a.servizio_id = any (tolti)
      and a.stato = 'prenotato'
      and lower(a.periodo) > now();
  end if;
  perform private.conferma_appuntamenti_toccati(quanti, conferma);

  delete from public.barbieri_servizi bs where bs.barbiere_id = barbiere and bs.servizio_id = any (tolti);
  insert into public.barbieri_servizi (barbiere_id, servizio_id, durata_minuti)
  select barbiere, (x ->> 'id')::uuid, (x ->> 'durata_minuti')::integer
  from jsonb_array_elements(lette) x
  on conflict (barbiere_id, servizio_id)
  do update set durata_minuti = excluded.durata_minuti
  where public.barbieri_servizi.durata_minuti is distinct from excluded.durata_minuti;

  return quanti;
end;
$$;

comment on function public.salva_servizi_barbiere(uuid, jsonb, boolean) is
  'Sostituisce i servizi attivi che fa un barbiere, con le durate; senza conferma si ferma se lascia appuntamenti futuri senza servizio (hint tocca_appuntamenti). Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Ordine e cancellazione

-- Il nuovo ordine dell'elenco: tutti gli id della tabella, ognuno una volta. Se l'elenco è cambiato
-- intanto (un servizio aggiunto o cancellato da un altro telefono), l'errore elenco_cambiato fa
-- ricaricare l'app invece di scrivere un ordine a metà.
create function private.riordina(elenco text, ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  tutti integer;
begin
  perform private.solo_proprietario();
  perform private.blocca_elenco(elenco);
  if elenco = 'servizi' then
    select count(*) into tutti from public.servizi;
  else
    select count(*) into tutti from public.barbieri;
  end if;
  if ids is null or array_position(ids, null) is not null
     or cardinality(ids) <> tutti
     or (select count(distinct x) from unnest(ids) x) <> tutti
     or (elenco = 'servizi' and exists (select 1 from unnest(ids) x where not exists (
           select 1 from public.servizi s where s.id = x)))
     or (elenco = 'barbieri' and exists (select 1 from unnest(ids) x where not exists (
           select 1 from public.barbieri b where b.id = x))) then
    perform private.rifiuta('elenco_cambiato', 'L''elenco è cambiato: ricaricalo');
  end if;

  -- Si scrivono solo le righe che cambiano posto.
  if elenco = 'servizi' then
    update public.servizi s set ordine = o.n
    from unnest(ids) with ordinality o (id, n)
    where s.id = o.id and s.ordine is distinct from o.n::integer;
  else
    update public.barbieri b set ordine = o.n
    from unnest(ids) with ordinality o (id, n)
    where b.id = o.id and b.ordine is distinct from o.n::integer;
  end if;
end;
$$;

create function public.riordina_servizi(servizi uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  select private.riordina('servizi', servizi);
$$;

comment on function public.riordina_servizi(uuid[]) is
  'Il nuovo ordine di tutti i servizi (elenco_cambiato se non sono esattamente quelli della tabella). Solo proprietario.';

create function public.riordina_barbieri(barbieri uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  select private.riordina('barbieri', barbieri);
$$;

comment on function public.riordina_barbieri(uuid[]) is
  'Il nuovo ordine di tutti i barbieri (elenco_cambiato se non sono esattamente quelli della tabella). Solo proprietario.';

-- Cancella un servizio che non ha mai avuto appuntamenti (nemmeno passati o annullati: sono lo
-- storico dei clienti). Con appuntamenti l'errore ha_appuntamenti: si spegne invece.
create function public.elimina_servizio(servizio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  perform private.blocca_elenco('servizi');
  if servizio is null or not exists (select 1 from public.servizi s where s.id = servizio) then
    perform private.rifiuta('non_trovato', 'Servizio non trovato');
  end if;
  if exists (select 1 from public.appuntamenti a where a.servizio_id = servizio) then
    perform private.rifiuta('ha_appuntamenti', 'Il servizio ha degli appuntamenti: spegnilo invece');
  end if;
  begin
    delete from public.servizi s where s.id = servizio;
  exception when foreign_key_violation then
    -- Un'altra tabella lo usa ancora (un appuntamento appena preso, una serie di appuntamenti).
    perform private.rifiuta('ha_appuntamenti', 'Il servizio ha degli appuntamenti: spegnilo invece');
  end;
end;
$$;

comment on function public.elimina_servizio(uuid) is
  'Cancella un servizio senza appuntamenti (ha_appuntamenti altrimenti). Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Permessi

-- nome_servizio è nell'indice dei nomi: chi scrive la tabella (il proprietario, anche con la RLS)
-- deve poterla eseguire. È solo un calcolo sul testo.
revoke all on function private.nome_servizio(text) from public, anon;
grant execute on function private.nome_servizio(text) to authenticated;
revoke all on function private.blocca_elenco(text) from public, anon, authenticated;
revoke all on function private.blocca_barbieri(uuid[]) from public, anon, authenticated;
revoke all on function private.durata_valida(integer) from public, anon, authenticated;
revoke all on function private.leggi_coppie(jsonb, text) from public, anon, authenticated;
revoke all on function private.conferma_appuntamenti_toccati(integer, boolean) from public, anon, authenticated;
revoke all on function private.riordina(text, uuid[]) from public, anon, authenticated;

revoke all on function public.salva_servizio(uuid, text, text, integer, integer, boolean, jsonb, boolean) from public, anon;
revoke all on function public.salva_servizi_barbiere(uuid, jsonb, boolean) from public, anon;
revoke all on function public.riordina_servizi(uuid[]) from public, anon;
revoke all on function public.riordina_barbieri(uuid[]) from public, anon;
revoke all on function public.elimina_servizio(uuid) from public, anon;
grant execute on function public.salva_servizio(uuid, text, text, integer, integer, boolean, jsonb, boolean) to authenticated;
grant execute on function public.salva_servizi_barbiere(uuid, jsonb, boolean) to authenticated;
grant execute on function public.riordina_servizi(uuid[]) to authenticated;
grant execute on function public.riordina_barbieri(uuid[]) to authenticated;
grant execute on function public.elimina_servizio(uuid) to authenticated;
