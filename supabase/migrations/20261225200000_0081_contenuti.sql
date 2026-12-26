-- 0081 · Lavori, prodotti e categorie: tabelle, file e letture (F1-15, T5-08, T5-09).
--
-- Il salone pubblica le foto dei suoi tagli e i prodotti in vendita. Le vede chiunque, anche senza
-- account, ma solo quando sono visibili e la loro categoria è accesa. Chi si riconosce in una foto
-- deve essere d'accordo: chi ha segnato il permesso e quando resta scritto qui e non esce mai dalle
-- letture pubbliche (grant per colonna).
--
-- Si scrive solo dalle funzioni del proprietario (0082).

-- ---------------------------------------------------------------------------------------------
-- Regole comuni

-- Il percorso di un file del bucket "salone-pubblico": una regola sola per policy e vincoli.
create function private.percorso_pubblico_valido(percorso text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select percorso ~ '^(barbieri|lavori|prodotti)/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|png|webp)$'
$$;

comment on function private.percorso_pubblico_valido(text) is
  'Il percorso è una foto nella radice di una delle cartelle di salone-pubblico (0081).';

-- Una riga di testo leggibile: spazi già sistemati, niente caratteri di controllo né invisibili
-- (gli stessi vietati nei contatti del salone, 0013).
create function private.testo_leggibile(testo text, minimo integer, massimo integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    char_length(testo) between minimo and massimo
    and testo = private.nome_servizio(testo)
    and testo !~ '[[:cntrl:]\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]',
    false)
$$;

revoke all on function private.percorso_pubblico_valido(text), private.testo_leggibile(text, integer, integer)
  from public, anon, authenticated;
-- Le policy di Storage girano con i permessi di chi carica.
grant execute on function private.percorso_pubblico_valido(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Tabelle

create table public.categorie (
  id uuid primary key default gen_random_uuid(),
  ambito text not null constraint ambito_valido check (ambito in ('lavori', 'vetrina')),
  nome text not null constraint nome_valido check (private.testo_leggibile(nome, 2, 30)),
  ordine smallint not null default 0,
  attiva boolean not null default true,
  aggiornata_il timestamptz not null default now(),
  -- Per le chiavi esterne qui sotto: un tipo di taglio non diventa un reparto, né il contrario.
  constraint categorie_id_ambito_unico unique (id, ambito)
);
create unique index categorie_nome_unico on public.categorie (ambito, lower(nome));

comment on table public.categorie is
  'Tipi di taglio (ambito lavori) e reparti (ambito vetrina), scelti dal salone (0081). Una spenta nasconde quello che contiene; una usata non si elimina.';

create table public.lavori (
  id uuid primary key default gen_random_uuid(),
  tipo text not null default 'foto' constraint tipo_valido check (tipo in ('foto', 'video')),
  file text not null unique,
  copertina text unique,
  larghezza integer not null constraint larghezza_valida check (larghezza between 1 and 10000),
  altezza integer not null constraint altezza_valida check (altezza between 1 and 10000),
  durata_secondi smallint,
  categoria_id uuid not null,
  ambito text not null generated always as ('lavori') stored,
  barbiere_id uuid references public.barbieri (id) on delete set null,
  persona text not null constraint persona_valida check (persona in ('nessuno', 'consenso')),
  consenso_da uuid references auth.users (id) on delete set null,
  consenso_il timestamptz,
  visibile boolean not null default true,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  richiesta uuid not null unique,
  constraint lavori_categoria_fkey foreign key (categoria_id, ambito)
    references public.categorie (id, ambito) on delete restrict,
  constraint file_valido check (case tipo
    when 'foto' then private.percorso_pubblico_valido(file) and file like 'lavori/%'
                     and copertina is null and durata_secondi is null
    else file ~ '^lavori/[A-Za-z0-9_-]{1,100}\.mp4$'
         and copertina is not null and private.percorso_pubblico_valido(copertina) and copertina like 'lavori/%'
         and durata_secondi is not null and durata_secondi between 1 and 30
  end),
  -- consenso_da si svuota se quella persona elimina il suo account: la data resta.
  constraint consenso_scritto check (
    (persona = 'consenso') = (consenso_il is not null) and (persona = 'consenso' or consenso_da is null))
);
create index lavori_recenti_idx on public.lavori (creato_il desc, id desc);
create index lavori_categoria_idx on public.lavori (categoria_id, ambito);
create index lavori_barbiere_idx on public.lavori (barbiere_id);
create index lavori_consenso_da_idx on public.lavori (consenso_da);

comment on table public.lavori is
  'Le foto dei tagli (0081). Si scrive solo dalle funzioni del proprietario.';
comment on column public.lavori.persona is
  'nessuno: non si riconosce nessuno. consenso: si riconosce, ed è d''accordo (F1-15, T5-08). Lo legge solo il proprietario.';
comment on column public.lavori.consenso_da is
  'Chi ha segnato il permesso (non chi compare nella foto).';
comment on column public.lavori.richiesta is
  'Scelta dall''app per ogni pubblicazione: ripeterla non crea un secondo lavoro.';

create table public.prodotti (
  id uuid primary key default gen_random_uuid(),
  foto text not null unique
    constraint foto_valida check (private.percorso_pubblico_valido(foto) and foto like 'prodotti/%'),
  larghezza integer not null constraint larghezza_valida check (larghezza between 1 and 10000),
  altezza integer not null constraint altezza_valida check (altezza between 1 and 10000),
  nome text not null constraint nome_valido check (private.testo_leggibile(nome, 2, 60)),
  descrizione text not null default ''
    constraint descrizione_valida check (private.testo_leggibile(descrizione, 0, 140)),
  prezzo_centesimi integer not null constraint prezzo_valido check (prezzo_centesimi between 1 and 99999),
  quantita numeric(8, 2) constraint quantita_valida check (quantita between 0.01 and 99999.99),
  unita text not null constraint unita_valida check (unita in ('ml', 'g', 'pezzo')),
  categoria_id uuid not null,
  ambito text not null generated always as ('vetrina') stored,
  visibile boolean not null default true,
  ordine smallint not null default 0,
  aggiornato_il timestamptz not null default now(),
  richiesta uuid not null unique,
  -- Il prezzo per litro o per chilo si scrive sempre, tranne per ciò che si vende a pezzo
  -- (Codice del consumo, artt. 14 e 16; T5-09).
  constraint quantita_o_pezzo check ((unita = 'pezzo') = (quantita is null)),
  constraint prodotti_categoria_fkey foreign key (categoria_id, ambito)
    references public.categorie (id, ambito) on delete restrict
);
create index prodotti_ordine_idx on public.prodotti (ordine, id);
create index prodotti_categoria_idx on public.prodotti (categoria_id, ambito);

comment on table public.prodotti is
  'I prodotti in vetrina (0081): solo da guardare, si comprano in salone. Si scrive solo dalle funzioni del proprietario.';

-- I dati di partenza, da cambiare dal gestionale.
insert into public.categorie (ambito, nome, ordine) values
  ('lavori', 'Sfumature', 1), ('lavori', 'Barba', 2), ('lavori', 'Classici', 3), ('lavori', 'Disegni', 4),
  ('vetrina', 'Capelli', 1), ('vetrina', 'Barba', 2), ('vetrina', 'Cura', 3);

-- ---------------------------------------------------------------------------------------------
-- Eliminazione dell'account: anche i lavori di cui la persona ha segnato il permesso, che perdono
-- il suo id (set null), si bloccano prima e in ordine. Il resto è quello della 0053.

create or replace function private.blocca_appuntamenti_cliente(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tentativo integer := 0;
begin
  loop
    begin
      perform 1 from public.clienti_senza_app k
      where k.creato_da = utente
      order by k.id
      for no key update nowait;
      perform 1 from public.serie_appuntamenti s
      where s.creata_da = utente
      order by s.id
      for no key update nowait;
      perform 1 from public.appuntamenti a
      where a.cliente_id = utente or a.creato_da = utente
      order by a.id
      for no key update nowait;
      perform 1 from public.carte c where c.cliente_id = utente for update nowait;
      perform 1 from public.premi r where r.usato_da = utente order by r.id for no key update nowait;
      perform 1 from private.movimenti_carta m where m.fatto_da = utente order by m.id for no key update nowait;
      perform 1 from public.lavori l where l.consenso_da = utente order by l.id for no key update nowait;
      return;
    exception when lock_not_available then
      tentativo := tentativo + 1;
      -- 5, 10, 15 … ms: circa un secondo in tutto con 19 attese.
      exit when tentativo >= 20;
      perform pg_sleep(0.005 * tentativo);
    end;
  end loop;
  perform 1 from public.clienti_senza_app k
  where k.creato_da = utente
  order by k.id
  for no key update;
  perform 1 from public.serie_appuntamenti s
  where s.creata_da = utente
  order by s.id
  for no key update;
  perform 1 from public.appuntamenti a
  where a.cliente_id = utente or a.creato_da = utente
  order by a.id
  for no key update;
  perform 1 from public.carte c where c.cliente_id = utente for update;
  perform 1 from public.premi r where r.usato_da = utente order by r.id for no key update;
  perform 1 from private.movimenti_carta m where m.fatto_da = utente order by m.id for no key update;
  perform 1 from public.lavori l where l.consenso_da = utente order by l.id for no key update;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Chi legge: tutti, e tutti le stesse righe. Il proprietario vede il resto dalle sue funzioni.

alter table public.categorie enable row level security;
alter table public.lavori enable row level security;
alter table public.prodotti enable row level security;

revoke all on public.categorie, public.lavori, public.prodotti from anon, authenticated;
grant select on public.categorie to anon, authenticated;
grant select (id, tipo, file, copertina, larghezza, altezza, durata_secondi, categoria_id, barbiere_id, creato_il)
  on public.lavori to anon, authenticated;
grant select (id, foto, larghezza, altezza, nome, descrizione, prezzo_centesimi, quantita, unita, categoria_id, ordine)
  on public.prodotti to anon, authenticated;

create policy "categorie: tutti leggono quelle accese"
on public.categorie for select to anon, authenticated
using (attiva);

create policy "lavori: tutti leggono quelli visibili"
on public.lavori for select to anon, authenticated
using (visibile and categoria_id in (select c.id from public.categorie c where c.attiva));

create policy "prodotti: tutti leggono quelli visibili"
on public.prodotti for select to anon, authenticated
using (visibile and categoria_id in (select c.id from public.categorie c where c.attiva));

-- ---------------------------------------------------------------------------------------------
-- File: stesso bucket delle foto dei barbieri, due cartelle in più

-- Il file è indicato da una riga. Security definer: con i permessi di chi chiama un lavoro nascosto
-- non si vedrebbe, e il suo file si potrebbe cancellare.
create function private.file_pubblico_in_uso(percorso text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.barbieri b where b.foto_percorso = percorso)
      or exists (select 1 from public.lavori l where l.file = percorso)
      or exists (select 1 from public.lavori l where l.copertina = percorso)
      or exists (select 1 from public.prodotti p where p.foto = percorso)
$$;

comment on function private.file_pubblico_in_uso(text) is
  'Il file di salone-pubblico è di un barbiere, di un lavoro o di un prodotto, anche nascosto (0081).';
revoke all on function private.file_pubblico_in_uso(text) from public, anon, authenticated;
grant execute on function private.file_pubblico_in_uso(text) to authenticated;

-- I nomi delle policy restano quelli della 0013.
alter policy "salone-pubblico: il proprietario carica le foto dei barbieri" on storage.objects
with check (
  bucket_id = 'salone-pubblico'
  and (select private.e_proprietario())
  and private.percorso_pubblico_valido(name)
);

alter policy "salone-pubblico: il proprietario cancella le foto dei barbieri" on storage.objects
using (
  bucket_id = 'salone-pubblico'
  and (select private.e_proprietario())
  and (name like 'barbieri/%' or name like 'lavori/%' or name like 'prodotti/%')
  -- Prima si toglie la riga (o si cambia la foto), poi il file.
  and not private.file_pubblico_in_uso(name)
);

drop function private.percorso_foto_barbiere_valido(text);

-- ---------------------------------------------------------------------------------------------
-- Letture di tutti: security invoker, valgono le regole qui sopra

-- Il segnalibro di un elenco a pagine: l'ultima riga mostrata.
create function private.segnalibro(dopo jsonb, out quando timestamptz, out riga uuid)
language plpgsql
stable
set search_path = ''
as $$
begin
  if dopo is null or jsonb_typeof(dopo) = 'null' then
    return;
  end if;
  begin
    quando := (dopo ->> 'creato_il')::timestamptz;
    riga := (dopo ->> 'id')::uuid;
  exception when data_exception then
    quando := null;
  end;
  if quando is null or riga is null then
    raise exception 'Pagina non valida' using errcode = 'P0001', hint = 'parametri_non_validi';
  end if;
end;
$$;

comment on function private.segnalibro(jsonb) is
  'Legge {creato_il, id} dell''ultima riga mostrata; vuoto per la prima pagina, parametri_non_validi se è malformato (0081).';
revoke all on function private.segnalibro(jsonb) from public;
grant execute on function private.segnalibro(jsonb) to anon, authenticated;

create function public.elenco_lavori(
  categoria uuid default null, barbiere uuid default null, dopo jsonb default null
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  s record;
  righe jsonb;
  prima_pagina boolean;
begin
  select * into s from private.segnalibro(dopo);
  prima_pagina := s.riga is null;

  -- Una riga in più della pagina dice se ce n'è un'altra.
  select coalesce(jsonb_agg(to_jsonb(r) order by r.creato_il desc, r.id desc), '[]') into righe
  from (
    select l.id, l.tipo, l.file, l.copertina, l.larghezza, l.altezza, l.durata_secondi,
           l.categoria_id, c.nome as categoria, b.id as barbiere_id, b.nome as barbiere, l.creato_il
    from public.lavori l
    join public.categorie c on c.id = l.categoria_id
    left join public.barbieri b on b.id = l.barbiere_id and b.attivo
    where (elenco_lavori.categoria is null or l.categoria_id = elenco_lavori.categoria)
      and (elenco_lavori.barbiere is null or b.id = elenco_lavori.barbiere)
      and (prima_pagina or (l.creato_il, l.id) < (s.quando, s.riga))
    order by l.creato_il desc, l.id desc
    limit 25
  ) r;

  return jsonb_build_object(
    'lavori', case when jsonb_array_length(righe) > 24 then righe - 24 else righe end,
    'dopo', case when jsonb_array_length(righe) > 24
                 then jsonb_build_object('creato_il', righe #> '{23,creato_il}', 'id', righe #> '{23,id}') end,
    -- I filtri: solo quelli che portano a qualcosa, contando l'altro filtro già scelto.
    'categorie', case when prima_pagina then (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by c.ordine, c.id), '[]')
      from public.categorie c
      where exists (select 1 from public.lavori l
                    where l.categoria_id = c.id
                      and (elenco_lavori.barbiere is null or exists (
                        select 1 from public.barbieri b
                        where b.id = l.barbiere_id and b.id = elenco_lavori.barbiere and b.attivo)))) end,
    'barbieri', case when prima_pagina then (
      select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nome', b.nome) order by b.ordine, b.nome, b.id), '[]')
      from public.barbieri b
      where b.attivo
        and exists (select 1 from public.lavori l
                    where l.barbiere_id = b.id
                      and (elenco_lavori.categoria is null or l.categoria_id = elenco_lavori.categoria))) end);
end;
$$;

comment on function public.elenco_lavori(uuid, uuid, jsonb) is
  'I lavori visibili, 24 per volta dal più recente (0081). "dopo" è quello restituito dalla pagina prima, null alla fine; categorie e barbieri da offrire come filtri solo con la prima pagina.';

create function public.elenco_vetrina()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'reparti', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by c.ordine, c.id), '[]')
      from public.categorie c
      where exists (select 1 from public.prodotti p where p.categoria_id = c.id)),
    'prodotti', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'ordine' order by r.ordine, r.id), '[]')
      from (
        select p.id, p.foto, p.larghezza, p.altezza, p.nome, p.descrizione, p.prezzo_centesimi,
               p.quantita, p.unita, p.categoria_id, c.nome as categoria, p.ordine
        from public.prodotti p
        join public.categorie c on c.id = p.categoria_id
      ) r))
$$;

comment on function public.elenco_vetrina() is
  'I prodotti visibili nell''ordine scelto dal salone e i reparti che ne hanno (0081).';

create function public.contenuti_home()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'lavori', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.creato_il desc, r.id desc), '[]')
      from (
        select l.id, l.tipo, l.file, l.copertina, l.larghezza, l.altezza, c.nome as categoria,
               b.nome as barbiere, l.creato_il
        from public.lavori l
        join public.categorie c on c.id = l.categoria_id
        left join public.barbieri b on b.id = l.barbiere_id and b.attivo
        order by l.creato_il desc, l.id desc
        limit 10
      ) r),
    'prodotti', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'ordine' order by r.ordine, r.id), '[]')
      from (
        select p.id, p.foto, p.larghezza, p.altezza, p.nome, p.prezzo_centesimi, p.quantita, p.unita, p.ordine
        from public.prodotti p
        order by p.ordine, p.id
        limit 10
      ) r))
$$;

comment on function public.contenuti_home() is
  'Gli ultimi 10 lavori e i primi 10 prodotti visibili, in una richiesta sola (0081).';

revoke all on function public.elenco_lavori(uuid, uuid, jsonb), public.elenco_vetrina(), public.contenuti_home() from public;
grant execute on function public.elenco_lavori(uuid, uuid, jsonb), public.elenco_vetrina(), public.contenuti_home()
  to anon, authenticated;
