-- 0031 · Clienti senza app e ricerca (tappa 3, PR 2; decisioni T3-06, T2-12, T3-05)
-- Chi prenota al banco o al telefono e non ha l'app aveva nome e telefono scritti
-- sull'appuntamento (nome_cliente, telefono_cliente): la seconda volta si riscrivevano (doppioni)
-- e la pulizia dei 24 mesi non sapeva chi era la stessa persona. Da qui ogni persona ha una scheda
-- (clienti_senza_app), che l'appuntamento indica con cliente_senza_app_id; la ricerca
-- (cerca_clienti) trova insieme i clienti dell'app e quelli senza app.
--
-- Contenuto:
-- - estensioni pg_trgm e unaccent (schema extensions); private.normalizza e private.cifre_telefono,
--   immutable, per gli indici;
-- - tabella clienti_senza_app (nessun accesso dall'API: solo funzioni dello staff);
-- - appuntamenti.cliente_senza_app_id, spostamento dei nomi scritti finora, colonne vecchie vuote
--   per sempre (vincolo; si tolgono nella tappa 4 dopo una release);
-- - private.crea_cliente_senza_app (telefono non unico: telefono_esistente, poi crea_comunque);
-- - public.cerca_clienti; public.elimina_cliente_senza_app (proprietario);
-- - private.pulisci_clienti_senza_app (24 mesi dall'appuntamento più lontano, pulizia notturna);
-- - agenda_salone e appuntamento_salone leggono la scheda.
--
-- Ordine dei lock: lock del telefono ('telefono:' || cifre) prima di scrivere la scheda; le
-- funzioni del salone (0032) lo prendono dopo i lock del cliente e prima di quelli dei barbieri.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Normalizzazione per la ricerca

-- Minuscole, senza accenti né apostrofi, trattini e punti come spazi, spazi semplici:
-- "  Nicolò  D'Àngelo-Rossi " -> "nicolo dangelo rossi" (chi cerca "dangelo" o "d'angelo" lo trova).
-- unaccent da solo è stable (dipende dal dizionario scelto a runtime): con il dizionario scritto
-- per esteso il risultato non cambia, quindi la funzione si può dichiarare immutable e usare negli
-- indici. Se un giorno il dizionario cambiasse, gli indici si ricostruiscono con REINDEX.
create function private.normalizza(testo text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, testo)),
    '[''’`´]', '', 'g'), '[-.,_/]', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- Le cifre "nazionali" di un telefono, per confrontare numeri scritti in modi diversi:
-- "+39 333 123 4567", "0039 3331234567" e "333 1234567" danno tutti "3331234567". Il prefisso 39
-- si toglie solo se restano almeno 9 cifre (i cellulari italiani cominciano con 3 e hanno 10
-- cifre, i fissi cominciano con 0). Gli altri prefissi restano: un numero estero non si confonde
-- con uno italiano. Null se non ci sono almeno 6 cifre.
create function private.cifre_telefono(telefono text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select case when length(c) >= 6 then c end
  from (
    select case
      when d like '0039%' and length(d) >= 13 then substr(d, 5)
      when d like '39%' and length(d) >= 11 then substr(d, 3)
      when d like '00%' then substr(d, 3)
      else d
    end as c
    from (select regexp_replace(telefono, '\D', '', 'g') as d) x
  ) y
$$;

-- Eseguibili da chi modifica un profilo (cliente, proprietario, servizi del server): Postgres
-- calcola gli indici dei profili con i permessi di chi scrive. Non leggono dati: sono pure.
revoke all on function private.normalizza(text) from public, anon;
revoke all on function private.cifre_telefono(text) from public, anon;
grant execute on function private.normalizza(text) to authenticated, service_role;
grant execute on function private.cifre_telefono(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Schede dei clienti senza app

create table public.clienti_senza_app (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = btrim(nome) and length(nome) between 1 and 80),
  cognome text check (cognome = btrim(cognome) and length(cognome) between 1 and 80),
  -- Nel formato dei contatti del salone (E.164: +39…), facoltativo e non unico: padre e figlio
  -- possono avere lo stesso numero (revisione del piano, I2).
  telefono text check (telefono ~ '^\+[1-9][0-9]{7,14}$'),
  creato_da uuid references auth.users (id) on delete set null,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  -- Per la ricerca, calcolati una volta alla scrittura (unaccent per riga a ogni ricerca costava
  -- 60 ms con 8.000 persone).
  nome_normalizzato text generated always as (private.normalizza(nome)) stored,
  cognome_normalizzato text generated always as (private.normalizza(cognome)) stored,
  telefono_cifre text generated always as (private.cifre_telefono(telefono)) stored
);

comment on table public.clienti_senza_app is
  'Persone senza l''app che il salone segna al banco o al telefono (T3-06). Si leggono e scrivono '
  'solo dalle funzioni dello staff; la pulizia notturna le toglie 24 mesi dopo l''appuntamento più '
  'lontano nel tempo (T2-12).';

-- Nessun accesso diretto: né i clienti né lo staff leggono la tabella dall'API (un barbiere
-- scaricherebbe i telefoni di tutti). Le funzioni sono security definer.
alter table public.clienti_senza_app enable row level security;
revoke all on public.clienti_senza_app from anon, authenticated;

-- Le espressioni sono scritte uguali a quelle della condizione di cerca_clienti (coalesce anche
-- sul nome, che qui non è mai null): Postgres usa un indice su espressione solo se è identica.
-- Ricerca: nome e cognome insieme, in tutti e due gli ordini ("rossi mario" trova Mario Rossi),
-- con trigrammi per "contiene" (da tre caratteri) e con indici per prefisso per le ricerche di due
-- lettere; il telefono per cifre.
create index clienti_senza_app_nome_trgm on public.clienti_senza_app
  using gin ((coalesce(nome_normalizzato, '') || ' ' || coalesce(cognome_normalizzato, '')) extensions.gin_trgm_ops);
create index clienti_senza_app_cognome_nome_trgm on public.clienti_senza_app
  using gin ((coalesce(cognome_normalizzato, '') || ' ' || coalesce(nome_normalizzato, '')) extensions.gin_trgm_ops);
create index clienti_senza_app_nome_prefisso on public.clienti_senza_app (nome_normalizzato text_pattern_ops);
create index clienti_senza_app_cognome_prefisso on public.clienti_senza_app (cognome_normalizzato text_pattern_ops);
create index clienti_senza_app_telefono_trgm on public.clienti_senza_app
  using gin (telefono_cifre extensions.gin_trgm_ops);
create index clienti_senza_app_creato_da on public.clienti_senza_app (creato_da);

-- Le stesse colonne e gli stessi indici sui profili dei clienti dell'app. Sono derivate da nome,
-- cognome e telefono, che chi legge il profilo vede già: nessun dato nuovo.
alter table public.profili
  add column nome_normalizzato text generated always as (private.normalizza(nome)) stored,
  add column cognome_normalizzato text generated always as (private.normalizza(cognome)) stored,
  add column telefono_cifre text generated always as (private.cifre_telefono(telefono)) stored;
create index profili_nome_trgm on public.profili
  using gin ((coalesce(nome_normalizzato, '') || ' ' || coalesce(cognome_normalizzato, '')) extensions.gin_trgm_ops);
create index profili_cognome_nome_trgm on public.profili
  using gin ((coalesce(cognome_normalizzato, '') || ' ' || coalesce(nome_normalizzato, '')) extensions.gin_trgm_ops);
create index profili_nome_prefisso on public.profili (nome_normalizzato text_pattern_ops);
create index profili_cognome_prefisso on public.profili (cognome_normalizzato text_pattern_ops);
create index profili_telefono_trgm on public.profili using gin (telefono_cifre extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------------------------
-- Appuntamenti: la scheda al posto di nome e telefono scritti

alter table public.appuntamenti
  add column cliente_senza_app_id uuid references public.clienti_senza_app (id) on delete set null,
  add constraint un_cliente_solo check (cliente_id is null or cliente_senza_app_id is null);

-- Due indici, pensati per la ricerca anche quando una scheda ha migliaia di appuntamenti (la
-- scheda generica "Cliente senza nome" dei nomi vecchi): l'ultimo appuntamento si legge in fondo
-- all'indice invece di contare tutto, e i tagli fatti si contano solo dall'indice. Il primo serve
-- anche al set null quando una scheda si toglie.
create index appuntamenti_cliente_senza_app on public.appuntamenti (cliente_senza_app_id, periodo)
  where cliente_senza_app_id is not null;
create index appuntamenti_cliente_senza_app_svolti on public.appuntamenti (cliente_senza_app_id)
  where stato = 'svolto' and cliente_senza_app_id is not null;

comment on column public.appuntamenti.cliente_senza_app_id is
  'La scheda di chi non ha l''app (T3-06). Con cliente_id vuoto e questa vuota l''appuntamento è '
  'anonimo: account eliminato o scheda tolta dopo 24 mesi.';

-- Spostamento dei nomi scritti finora: una scheda per coppia nome e telefono uguali. Il nome
-- intero va in nome, senza indovinare dove finisce il cognome. Il telefono passa al formato E.164
-- (senza prefisso si intende italiano); se non ci riesce resta solo il nome. Un telefono senza
-- nome diventa "Cliente senza nome". In produzione oggi queste righe non ci sono (l'app non è
-- uscita): serve ai database di prova. La scheda è sempre una sola anche con il nome scritto con
-- spazi diversi (lo spazio si normalizza), ma "Franco" e "franco" restano due: non si indovina.
create function private.telefono_vecchio_e164(x text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when t ~ '^\+[1-9][0-9]{7,14}$' then t end
  from (select case
          when btrim(x) ~ '^\+' then '+' || regexp_replace(x, '\D', '', 'g')
          when regexp_replace(x, '\D', '', 'g') like '00%'
            then '+' || substr(regexp_replace(x, '\D', '', 'g'), 3)
          else '+39' || regexp_replace(x, '\D', '', 'g')
        end as t) y
$$;

create function private.nome_vecchio(x text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(btrim(left(nullif(btrim(regexp_replace(x, '\s+', ' ', 'g')), ''), 80)),
                  'Cliente senza nome')
$$;

insert into public.clienti_senza_app (nome, telefono)
select distinct private.nome_vecchio(a.nome_cliente), private.telefono_vecchio_e164(a.telefono_cliente)
from public.appuntamenti a
where a.cliente_id is null and (a.nome_cliente is not null or a.telefono_cliente is not null);

-- Il trigger di aggiornamento resta spento per tutto lo spostamento: è un cambio di formato, non
-- una modifica dell'appuntamento (aggiornato_il, la sua versione, non cambia; nessun messaggio).
alter table public.appuntamenti disable trigger appuntamento_prima_di_aggiornare;
alter table public.appuntamenti disable trigger accoda_notifiche_aggiornamento;

update public.appuntamenti a
set cliente_senza_app_id = c.id
from public.clienti_senza_app c
where a.cliente_id is null
  and (a.nome_cliente is not null or a.telefono_cliente is not null)
  and c.nome = private.nome_vecchio(a.nome_cliente)
  and c.telefono is not distinct from private.telefono_vecchio_e164(a.telefono_cliente);

drop function private.telefono_vecchio_e164(text);
drop function private.nome_vecchio(text);

-- Svuotate su tutte le righe (anche quelle con un cliente dell'app, dove erano già vuote o
-- residui) e vuote per sempre.
update public.appuntamenti set nome_cliente = null, telefono_cliente = null
where nome_cliente is not null or telefono_cliente is not null;
alter table public.appuntamenti enable trigger appuntamento_prima_di_aggiornare;
alter table public.appuntamenti enable trigger accoda_notifiche_aggiornamento;

alter table public.appuntamenti
  add constraint senza_nomi_scritti check (nome_cliente is null and telefono_cliente is null);

comment on column public.appuntamenti.nome_cliente is
  'Vuota dalla 0031 (vincolo senza_nomi_scritti): il nome sta in clienti_senza_app. Si toglie nella tappa 4.';
comment on column public.appuntamenti.telefono_cliente is
  'Vuota dalla 0031 (vincolo senza_nomi_scritti): il telefono sta in clienti_senza_app. Si toglie nella tappa 4.';

-- Nome e telefono scritti non li scrive più nessuno. cliente_senza_app_id si scrive come
-- cliente_id: le policy lasciano inserire e modificare solo al proprietario (Studio, interventi a
-- mano; lo staff passa dalle funzioni del salone della 0032). Un cliente non può attaccarsi a una
-- scheda: la sua prenotazione ha sempre cliente_id = lui (prepara_appuntamento) e il vincolo
-- un_cliente_solo vieta i due insieme.
revoke insert (nome_cliente, telefono_cliente), update (nome_cliente, telefono_cliente)
  on public.appuntamenti from authenticated;
grant insert (cliente_senza_app_id), update (cliente_senza_app_id) on public.appuntamenti
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Creare una scheda

-- La usano le funzioni del salone (salone_nuovo_appuntamento, 0032), che controllano il ruolo:
-- qui non si controlla chi chiama, e da fuori non si esegue. Nome obbligatorio (1–80 caratteri
-- dopo aver tolto gli spazi), cognome facoltativo, telefono facoltativo nel formato dei contatti
-- (E.164; spazi tollerati). Se il telefono c'è già, tra le schede o tra i clienti dell'app, si
-- ferma con hint telefono_esistente e nel dettaglio chi l'ha (tipo, id, nome breve), così l'app
-- chiede "È Franco P.?"; con crea_comunque la crea lo stesso (padre e figlio). Due barbieri che
-- creano insieme la stessa persona si mettono in fila sul lock del telefono: il secondo riceve
-- telefono_esistente.
create function private.crea_cliente_senza_app(
  nome text,
  cognome text default null,
  telefono text default null,
  crea_comunque boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  n text := nullif(btrim(regexp_replace(nome, '\s+', ' ', 'g')), '');
  c text := nullif(btrim(regexp_replace(cognome, '\s+', ' ', 'g')), '');
  t text := nullif(regexp_replace(telefono, '[\s.()-]', '', 'g'), '');
  cifre text;
  trovati jsonb;
  nuovo uuid;
begin
  if n is null or length(n) > 80 then
    perform private.rifiuta('nome_non_valido', 'Scrivi il nome (al massimo 80 caratteri)');
  end if;
  if length(c) > 80 then
    perform private.rifiuta('cognome_non_valido', 'Il cognome è troppo lungo (al massimo 80 caratteri)');
  end if;
  if t is not null and t !~ '^\+[1-9][0-9]{7,14}$' then
    perform private.rifiuta('telefono_non_valido', 'Il telefono non è valido: scrivilo con il prefisso, per esempio +39');
  end if;

  if t is not null then
    cifre := private.cifre_telefono(t);
    perform pg_advisory_xact_lock(hashtextextended('telefono:' || cifre, 0));
    if not coalesce(crea_comunque, false) then
      select jsonb_agg(x order by x ->> 'tipo', x ->> 'nome') into trovati
      from (
        select jsonb_build_object('tipo', 'senza_app', 'id', s.id,
                 'nome', concat_ws(' ', s.nome, upper(left(s.cognome, 1)) || '.')) as x
        from public.clienti_senza_app s
        where s.telefono_cifre = cifre
        union all
        select jsonb_build_object('tipo', 'app', 'id', p.id,
                 'nome', concat_ws(' ', nullif(btrim(p.nome), ''),
                                   upper(left(nullif(btrim(p.cognome), ''), 1)) || '.'))
        from public.profili p
        where p.telefono_cifre = cifre
        limit 10
      ) r;
      if trovati is not null then
        raise exception 'Questo numero ce l''ha già un cliente'
          using errcode = 'P0001', hint = 'telefono_esistente', detail = trovati::text;
      end if;
    end if;
  end if;

  insert into public.clienti_senza_app (nome, cognome, telefono, creato_da)
  values (n, c, t, (select auth.uid()))
  returning id into nuovo;
  return nuovo;
end;
$$;

revoke all on function private.crea_cliente_senza_app(text, text, text, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Cercare i clienti

-- "Chi viene?" del nuovo appuntamento (spec, schermata 46): clienti dell'app (staff compreso, per
-- i suoi appuntamenti personali) e senza app, per nome, cognome o telefono. Solo staff.
-- testo: 2–60 caratteri. Con almeno 3 cifre e nient'altro che cifre, spazi e +()-./ cerca nel
-- telefono (le cifre nazionali, quindi +39 o no è uguale); altrimenti nel nome. Con 2 caratteri
-- cerca l'inizio del nome o del cognome, da 3 anche dentro ("ossi" trova Rossi).
-- Restituisce al più limite (1–20, predefinito 8) persone: del telefono solo le ultime tre cifre
-- (revisione del piano, I10: i suggerimenti non diventano un elenco dei numeri di tutti), i tagli
-- svolti e il giorno dell'ultimo appuntamento non annullato. Ordine: prima chi comincia con il
-- testo, poi chi ha una parola che comincia con il testo, poi gli altri; a parità chi è venuto
-- più di recente.
create function public.cerca_clienti(testo text, limite integer default 8)
returns table (
  tipo text,
  id uuid,
  nome text,
  cognome text,
  telefono_finale text,
  tagli integer,
  ultimo_appuntamento timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := private.normalizza(testo);
  cifre text := regexp_replace(coalesce(testo, ''), '\D', '', 'g');
  per_telefono boolean;
  modello text;
  condizione text;
begin
  if not (select private.e_staff()) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  if q is null or length(q) not between 2 and 60 or limite is null or limite not between 1 and 20 then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;
  per_telefono := btrim(testo) ~ '^[+0-9 ()./-]+$';
  if per_telefono then
    -- Le cifre nazionali del testo: lo stesso calcolo del telefono salvato, con sei zeri in coda
    -- perché anche "+39 333" perda il prefisso, poi tolti.
    cifre := private.cifre_telefono(cifre || '000000');
    cifre := left(cifre, length(cifre) - 6);
    if length(cifre) < 3 then
      return;
    end if;
  end if;
  -- Il testo entra nel modello di like come dato: \ % _ si proteggono.
  modello := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');

  -- Una condizione sola per tipo di ricerca, scelta qui: con execute il piano si fa con i valori
  -- veri, così il prefisso usa l'indice per prefisso e "contiene" quello dei trigrammi (un piano
  -- generico con tutte e tre le strade in OR finiva in una lettura di tutta la tabella). Il testo
  -- arriva solo come parametro ($1, $2), mai dentro l'SQL.
  condizione := case
    when per_telefono then $c$t.telefono_cifre like '%' || $2 || '%'$c$
    when length(q) < 3 then $c$(t.nome_normalizzato like $1 || '%' or t.cognome_normalizzato like $1 || '%')$c$
    else $c$((coalesce(t.nome_normalizzato, '') || ' ' || coalesce(t.cognome_normalizzato, '')) like '%' || $1 || '%'
          or (coalesce(t.cognome_normalizzato, '') || ' ' || coalesce(t.nome_normalizzato, '')) like '%' || $1 || '%')$c$
  end;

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
    select x.tipo, x.id, x.nome, x.cognome, right(regexp_replace(x.telefono, '\D', '', 'g'), 3),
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
  $q$, condizione)
  using modello, cifre, limite, per_telefono;
end;
$$;

comment on function public.cerca_clienti(text, integer) is
  'Ricerca dei clienti per lo staff (0031): app e senza app, per nome, cognome o telefono; del '
  'telefono solo le ultime tre cifre.';
revoke all on function public.cerca_clienti(text, integer) from public, anon;
grant execute on function public.cerca_clienti(text, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Togliere una scheda

-- Su richiesta della persona (GDPR art. 17), dal proprietario: la scheda sparisce e i suoi
-- appuntamenti restano anonimi per i numeri del salone (on delete set null). Gli appuntamenti
-- futuri restano in agenda senza nome: il salone decide se annullarli.
create function public.elimina_cliente_senza_app(cliente_senza_app_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.e_proprietario()) then
    raise exception 'Solo il proprietario' using errcode = '42501';
  end if;
  delete from public.clienti_senza_app s where s.id = elimina_cliente_senza_app.cliente_senza_app_id;
  if not found then
    perform private.rifiuta('non_trovato', 'Cliente non trovato');
  end if;
end;
$$;

revoke all on function public.elimina_cliente_senza_app(uuid) from public, anon;
grant execute on function public.elimina_cliente_senza_app(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Pulizia dei 24 mesi (T2-12)

-- Ogni notte (infra/scripts/pulizia-registro.sh, come postgres): via le schede il cui appuntamento
-- più lontano nel tempo (svolto, mancato, annullato o futuro) è finito da più di 24 mesi, e quelle
-- senza appuntamenti create da più di 24 mesi. Una scheda con un appuntamento futuro non si tocca
-- mai. Al più 1000 per notte, per non tenere i lock a lungo; restituisce quante ne ha tolte.
create function private.pulisci_clienti_senza_app()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  tolte integer;
  candidate uuid[];
begin
  -- Due istruzioni. La prima sceglie e blocca le candidate, con una passata sola sugli appuntamenti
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
  delete from public.clienti_senza_app s
  where s.id = any (candidate)
    and coalesce((select u.fine from ultimi u where u.id = s.id), s.creato_il)
        < now() - interval '24 months';
  get diagnostics tolte = row_count;
  return tolte;
end;
$$;

revoke all on function private.pulisci_clienti_senza_app() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Agenda e dettaglio leggono la scheda (il resto è uguale alla 0030)

create or replace function public.agenda_salone(dal date, giorni integer default 1, barbieri uuid[] default null)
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
           -- Nome e iniziale del cognome ("Luca B."), o solo il nome. Le schede senza app spostate
           -- dalla 0030 hanno nome e cognome insieme in nome: prima parola e iniziale dell'ultima
           -- ("Franco Pace" -> "Franco P."), mai il cognome intero nell'agenda.
           case when a.cliente_id is not null then
                  nullif(concat_ws(' ', nullif(btrim(p.nome), ''),
                    case when nullif(btrim(p.cognome), '') is not null
                         then upper(left(btrim(p.cognome), 1)) || '.' end), '')
                when k.cognome is not null then k.nome || ' ' || upper(left(k.cognome, 1)) || '.'
                when k.id is not null then
                  (select concat_ws(' ', m[1], upper(m[2]) || '.')
                   from regexp_match(k.nome, '^(\S+)(?:.*\s(\S))?') m)
                end as cliente,
           case when a.cliente_id is not null then 'app'
                when a.cliente_senza_app_id is not null then 'senza_app'
                else 'anonimo' end as tipo_cliente,
           null::uuid as serie_id,
           -- Fuori orario: non sta tutto dentro una fascia del giorno locale in cui comincia (le
           -- fasce non si sovrappongono, quindi al più una corrisponde).
           f.barbiere_id is null as fuori_orario
    from public.appuntamenti a
    join public.servizi s on s.id = a.servizio_id
    left join public.profili p on p.id = a.cliente_id
    left join public.clienti_senza_app k on k.id = a.cliente_senza_app_id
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


create or replace function public.appuntamento_salone(appuntamento_id uuid)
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
      when a.cliente_senza_app_id is not null then jsonb_build_object(
        'tipo', 'senza_app',
        'id', k.id,
        'nome', k.nome,
        'cognome', k.cognome,
        'telefono', k.telefono,
        'cliente_dal', k.creato_il,
        'tagli', (select count(*) from public.appuntamenti x
                  where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'svolto'),
        'mancati', (select count(*) from public.appuntamenti x
                    where x.cliente_senza_app_id = a.cliente_senza_app_id and x.stato = 'mancato'))
      else jsonb_build_object('tipo', 'anonimo')
    end,
    'storico', '[]'::jsonb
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

