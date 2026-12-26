-- 0083 · Avvisi: tabelle, regole e funzioni di proprietario e cliente (T5-01, T5-03, T5-04, T5-06).
--
-- Gli avvisi vanno solo a chi ha acceso "Offerte e sorprese" (0080). Qui ci sono i cinque avvisi
-- pronti, quelli scritti a mano e la campanella del cliente; chi li riceve e quando partono è nella
-- 0084, e la spedizione per notifica ed email nella 0086. Finché mancano, non parte niente.

create type public.stato_avviso as enum ('programmato', 'in_invio', 'inviato', 'annullato', 'non_inviato');

-- ---------------------------------------------------------------------------------------------
-- Testi

-- Il testo con il nome del cliente al posto di [nome], sostituito in un passaggio solo: un nome che
-- contiene "[nome]" resta com'è. Senza nome si toglie anche la virgola o lo spazio prima, e quello
-- che resta comincia con la maiuscola.
create function private.con_nome(testo text, nome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when position('[nome]' in testo) = 0 then testo
    when btrim(coalesce(nome, '')) <> '' then replace(testo, '[nome]', btrim(nome))
    else (
      select upper(left(x.t, 1)) || substr(x.t, 2)
      from (select btrim(regexp_replace(regexp_replace(testo, '[,\s]*\[nome\]', '', 'g'), '^[\s,;:.!?-]+', '')) as t) x)
  end
$$;

comment on function private.con_nome(text, text) is
  'Sostituisce [nome] una volta sola; senza nome toglie anche la virgola o lo spazio che lo precede (0083).';

-- Titolo (3–40) e testo (10–160): leggibili, e con qualcosa dentro anche per chi non ha un nome.
create function private.testo_avviso_valido(testo text, minimo integer, massimo integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select private.testo_leggibile(testo, minimo, massimo)
     and coalesce(char_length(private.con_nome(testo, '')) >= minimo, false)
$$;

revoke all on function private.con_nome(text, text), private.testo_avviso_valido(text, integer, integer)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Tabelle

create table public.avvisi_automatici (
  tipo text primary key constraint tipo_valido
    check (tipo in ('compleanno', 'natale', 'pasqua', 'onomastico', 'assenza')),
  attivo boolean not null default false,
  attivo_da timestamptz,
  titolo text not null constraint titolo_valido check (private.testo_avviso_valido(titolo, 3, 40)),
  testo text not null constraint testo_valido check (private.testo_avviso_valido(testo, 10, 160)),
  azione text constraint azione_valida check (azione in ('prenota', 'vetrina')),
  ora time not null default '09:00' constraint ora_valida
    check (ora between '09:00' and '20:30' and extract(second from ora) = 0),
  email boolean not null default false,
  sconto_percento smallint constraint sconto_valido check (sconto_percento between 5 and 50),
  sconto_giorni smallint constraint giorni_validi check (sconto_giorni between 7 and 90),
  settimane smallint constraint settimane_valide check (settimane between 3 and 26),
  aggiornato_il timestamptz not null default now(),
  constraint acceso_da_quando check (attivo = (attivo_da is not null)),
  constraint sconto_del_compleanno check (
    (tipo = 'compleanno') = (sconto_percento is not null) and (tipo = 'compleanno') = (sconto_giorni is not null)),
  constraint settimane_dell_assenza check ((tipo = 'assenza') = (settimane is not null))
);

comment on table public.avvisi_automatici is
  'I cinque avvisi pronti (0083). Nascono spenti: i testi li rilegge il proprietario prima di accenderli.';
comment on column public.avvisi_automatici.attivo_da is
  'Quando è stato acceso: se l''ora di oggi era già passata, comincia domani.';

insert into public.avvisi_automatici (tipo, titolo, testo, azione, ora, sconto_percento, sconto_giorni, settimane) values
  ('compleanno', 'Tanti auguri, [nome]!', 'Buon compleanno da tutto il salone. C''è uno sconto che ti aspetta: mostra questo avviso quando vieni.', 'prenota', '09:00', 15, 30, null),
  ('natale', 'Buon Natale, [nome]!', 'Tanti auguri di buone feste a te e alla tua famiglia da tutto il salone.', null, '09:00', null, null, null),
  ('pasqua', 'Buona Pasqua, [nome]!', 'Tanti auguri di buona Pasqua a te e alla tua famiglia da tutto il salone.', null, '09:00', null, null, null),
  ('onomastico', 'Buon onomastico, [nome]!', 'Oggi è la tua festa: tanti auguri da tutto il salone.', null, '09:00', null, null, null),
  ('assenza', 'È un po'' che non ti vediamo', 'Ciao [nome], ti va di tornare? Scegli il giorno e l''ora che preferisci.', 'prenota', '11:00', null, null, 5);

create table public.avvisi (
  id uuid primary key default gen_random_uuid(),
  titolo text not null constraint titolo_valido check (private.testo_avviso_valido(titolo, 3, 40)),
  testo text not null constraint testo_valido check (private.testo_avviso_valido(testo, 10, 160)),
  azione text constraint azione_valida check (azione in ('prenota', 'vetrina')),
  email boolean not null default false,
  a_chi text not null constraint a_chi_valido check (a_chi in ('tutti', 'assenti', 'barbiere')),
  settimane smallint constraint settimane_valide check (settimane between 3 and 40),
  -- restrict: in cascata sparirebbero gli avvisi ricevuti, e con loro il conto dei due in 30 giorni.
  barbiere_id uuid references public.barbieri (id) on delete restrict,
  invia_il timestamptz not null,
  stato public.stato_avviso not null default 'programmato',
  fatti_fino_a uuid,
  accodati_il timestamptz,
  inviati integer not null default 0,
  saltati integer not null default 0,
  concluso_il timestamptz,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  richiesta uuid not null unique,
  constraint destinatari_completi check (
    (a_chi = 'assenti') = (settimane is not null) and (a_chi = 'barbiere') = (barbiere_id is not null)),
  constraint concluso_quando check ((stato in ('inviato', 'annullato', 'non_inviato')) = (concluso_il is not null))
);
create index avvisi_da_inviare_idx on public.avvisi (invia_il, id) where stato in ('programmato', 'in_invio');
create index avvisi_conclusi_idx on public.avvisi (concluso_il desc, id) where concluso_il is not null;
create index avvisi_barbiere_idx on public.avvisi (barbiere_id) where barbiere_id is not null;

comment on table public.avvisi is
  'Gli avvisi scritti dal proprietario (0083). Niente dati personali: solo quanti, mai chi.';
comment on column public.avvisi.fatti_fino_a is
  'Ultimo cliente guardato dal motore, in ordine di id: da lì riprende il lotto seguente.';
comment on column public.avvisi.aggiornato_il is
  'La versione per chi modifica: il motore non la tocca, così un avviso partito si può sempre fermare.';

create table public.avvisi_ricevuti (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profili (id) on delete cascade,
  avviso_id uuid references public.avvisi (id) on delete cascade,
  automatico text references public.avvisi_automatici (tipo),
  occorrenza date,
  titolo text not null,
  testo text not null,
  azione text,
  sconto_percento smallint,
  sconto_fino_al date,
  creato_il timestamptz not null default now(),
  scade_il timestamptz not null,
  letto_il timestamptz,
  constraint da_dove check (num_nonnulls(avviso_id, automatico) = 1 and (automatico is null) = (occorrenza is null)),
  constraint avvisi_ricevuti_una_volta unique (avviso_id, cliente_id),
  constraint avvisi_ricevuti_una_occorrenza unique (automatico, cliente_id, occorrenza)
);
create index avvisi_ricevuti_cliente_idx on public.avvisi_ricevuti (cliente_id, creato_il desc);

comment on table public.avvisi_ricevuti is
  'La campanella del cliente, il conto dei due avvisi in 30 giorni e la garanzia di non mandare due volte lo stesso (0083). Si cancella dopo 90 giorni.';
comment on column public.avvisi_ricevuti.occorrenza is
  'Il giorno della festa o del compleanno; per l''assenza il giorno dell''ultima visita.';

alter table public.avvisi_automatici enable row level security;
alter table public.avvisi enable row level security;
alter table public.avvisi_ricevuti enable row level security;
revoke all on public.avvisi_automatici, public.avvisi, public.avvisi_ricevuti from anon, authenticated;

-- In private e non sul profilo: il proprietario legge tutti i profili, e saprebbe chi l'ha ricevuto.
create table private.auguri_compleanno (
  cliente_id uuid primary key references public.profili (id) on delete cascade,
  il date not null
);
alter table private.auguri_compleanno enable row level security;
revoke all on private.auguri_compleanno from public, anon, authenticated;
comment on table private.auguri_compleanno is
  'Ultimo augurio di compleanno: per 300 giorni non ne parte un altro, anche cambiando la data di nascita (0083, T5-06). La scrive solo il motore.';

alter table public.impostazioni_salone
  add column avvisi_per_cliente smallint not null default 2
    constraint avvisi_per_cliente_validi check (avvisi_per_cliente between 1 and 2),
  -- A zero finché sito e disiscrizione non sono online (T5-04).
  add column email_promozionali_al_giorno smallint not null default 0
    constraint email_promozionali_valide check (email_promozionali_al_giorno between 0 and 30);

-- ---------------------------------------------------------------------------------------------
-- Proprietario

create function private.avviso_automatico_json(a public.avvisi_automatici)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('tipo', a.tipo, 'attivo', a.attivo, 'titolo', a.titolo, 'testo', a.testo,
    'azione', a.azione, 'ora', to_char(a.ora, 'HH24:MI'), 'email', a.email, 'sconto_percento', a.sconto_percento,
    'sconto_giorni', a.sconto_giorni, 'settimane', a.settimane, 'versione', a.aggiornato_il)
$$;

create function private.avviso_json(a public.avvisi)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', a.id, 'titolo', a.titolo, 'testo', a.testo, 'azione', a.azione, 'email', a.email,
    'a_chi', a.a_chi, 'settimane', a.settimane, 'barbiere_id', a.barbiere_id,
    'barbiere', (select b.nome from public.barbieri b where b.id = a.barbiere_id),
    'invia_il', a.invia_il, 'stato', a.stato, 'inviati', a.inviati, 'saltati', a.saltati,
    'concluso_il', a.concluso_il, 'creato_il', a.creato_il, 'versione', a.aggiornato_il)
$$;

create function public.salone_avvisi()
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
    'adesso', now());
end;
$$;

comment on function public.salone_avvisi() is
  'Avvisi pronti, programmati o in invio, e gli ultimi 50 conclusi con i totali (0083). Solo proprietario.';

-- I controlli comuni ai due tipi di avviso.
create function private.controlla_testi_avviso(titolo text, testo text, azione text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not private.testo_avviso_valido(titolo, 3, 40) then
    perform private.rifiuta('titolo_non_valido', 'Il titolo va da 3 a 40 caratteri, oltre al nome');
  end if;
  if not private.testo_avviso_valido(testo, 10, 160) then
    perform private.rifiuta('testo_non_valido', 'Il testo va da 10 a 160 caratteri, oltre al nome');
  end if;
  if azione is not null and azione not in ('prenota', 'vetrina') then
    perform private.rifiuta('parametri_non_validi', 'Pulsante sconosciuto');
  end if;
end;
$$;

create function public.salva_avviso_automatico(
  tipo text, attivo boolean, titolo text, testo text, azione text, ora time, email boolean,
  sconto_percento integer, sconto_giorni integer, settimane integer, versione timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.avvisi_automatici;
  tt text := private.nome_servizio(titolo);
  tx text := private.nome_servizio(testo);
  adesso timestamptz;
begin
  perform private.solo_proprietario();
  if attivo is null or email is null then
    perform private.rifiuta('parametri_non_validi', 'Mancano dei dati');
  end if;
  perform private.controlla_testi_avviso(tt, tx, azione);
  if ora is null or ora not between '09:00' and '20:30' or extract(second from ora) <> 0 then
    perform private.rifiuta('ora_non_valida', 'Gli avvisi partono tra le 9:00 e le 20:30');
  end if;

  select * into a from public.avvisi_automatici x where x.tipo = salva_avviso_automatico.tipo for no key update;
  if a.tipo is null then
    perform private.rifiuta('non_trovato', 'Avviso sconosciuto');
  end if;
  if a.aggiornato_il is distinct from versione then
    perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiato nel frattempo: ricarica');
  end if;
  if a.tipo = 'compleanno'
     and not coalesce(sconto_percento between 5 and 50 and sconto_giorni between 7 and 90, false) then
    perform private.rifiuta('sconto_non_valido', 'Lo sconto va dal 5 al 50 per cento, valido da 7 a 90 giorni');
  end if;
  if a.tipo = 'assenza' and not coalesce(settimane between 3 and 26, false) then
    perform private.rifiuta('settimane_non_valide', 'Le settimane vanno da 3 a 26');
  end if;

  adesso := clock_timestamp();
  update public.avvisi_automatici x
  set attivo = salva_avviso_automatico.attivo,
      -- Cambiare l'ora vale come accendere: spostarla a un'ora già passata non fa partire oggi.
      attivo_da = case when not salva_avviso_automatico.attivo then null
                       when a.attivo and a.ora = salva_avviso_automatico.ora then a.attivo_da else adesso end,
      titolo = tt, testo = tx, azione = salva_avviso_automatico.azione, ora = salva_avviso_automatico.ora,
      email = salva_avviso_automatico.email,
      sconto_percento = case when a.tipo = 'compleanno' then salva_avviso_automatico.sconto_percento end,
      sconto_giorni = case when a.tipo = 'compleanno' then salva_avviso_automatico.sconto_giorni end,
      settimane = case when a.tipo = 'assenza' then salva_avviso_automatico.settimane end,
      aggiornato_il = adesso
  where x.tipo = a.tipo
  returning * into a;
  return private.avviso_automatico_json(a);
end;
$$;

comment on function public.salva_avviso_automatico(text, boolean, text, text, text, time, boolean, integer, integer, integer, timestamptz) is
  'Cambia, accende o spegne un avviso pronto (0083). Errori: titolo_non_valido, testo_non_valido, ora_non_valida, sconto_non_valido, settimane_non_valide, contenuto_cambiato, non_trovato. Solo proprietario.';

create function public.salva_avviso(
  avviso uuid, titolo text, testo text, azione text, email boolean, a_chi text, settimane integer,
  barbiere uuid, invia_il timestamptz, richiesta uuid default null, versione timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.avvisi;
  tt text := private.nome_servizio(titolo);
  tx text := private.nome_servizio(testo);
  adesso timestamptz;
  quando timestamptz;
  ora_locale time;
begin
  perform private.solo_proprietario();
  if email is null or a_chi is null or a_chi not in ('tutti', 'assenti', 'barbiere')
     or (avviso is null and richiesta is null) then
    perform private.rifiuta('parametri_non_validi', 'Mancano dei dati');
  end if;
  perform private.controlla_testi_avviso(tt, tx, azione);
  if a_chi = 'assenti' and not coalesce(settimane between 3 and 40, false) then
    perform private.rifiuta('settimane_non_valide', 'Le settimane vanno da 3 a 40');
  end if;

  perform private.blocca_elenco('avvisi');
  adesso := clock_timestamp();
  if avviso is null then
    select * into a from public.avvisi x where x.richiesta = salva_avviso.richiesta;
    if a.id is not null then
      return private.avviso_json(a);
    end if;
  end if;
  if a_chi = 'barbiere' then
    perform 1 from public.barbieri b where b.id = barbiere for key share;
    if not found then
      perform private.rifiuta('barbiere_non_valido', 'Scegli un barbiere dell''elenco');
    end if;
  end if;
  if avviso is not null then
    -- Il motore prende la stessa riga: dopo l'attesa si vede se intanto è partito.
    select * into a from public.avvisi x where x.id = avviso for no key update;
    if a.id is null then
      perform private.rifiuta('non_trovato', 'Questo avviso non c''è più');
    end if;
    if a.stato <> 'programmato' then
      perform private.rifiuta('avviso_partito', 'L''avviso è già partito o è stato annullato');
    end if;
    if a.aggiornato_il is distinct from versione then
      perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiato nel frattempo: ricarica');
    end if;
  end if;

  -- Senza data, o con una dei prossimi cinque minuti: tra cinque minuti, il tempo per ripensarci.
  if invia_il < adesso - interval '5 minutes' then
    perform private.rifiuta('data_passata', 'Scegli un momento che deve ancora venire');
  end if;
  quando := greatest(invia_il, adesso + interval '5 minutes');
  if quando > adesso + interval '12 months' then
    perform private.rifiuta('data_troppo_lontana', 'Si programma fino a 12 mesi avanti');
  end if;
  select (quando at time zone i.fuso_orario)::time into ora_locale from public.impostazioni_salone i;
  if ora_locale not between '09:00' and '20:30' then
    perform private.rifiuta('ora_non_valida', 'Gli avvisi partono tra le 9:00 e le 20:30');
  end if;

  if avviso is null then
    if (select count(*) from public.avvisi x where x.stato = 'programmato') >= 20 then
      perform private.rifiuta('troppi_avvisi', 'Al massimo 20 avvisi in attesa');
    end if;
    insert into public.avvisi (titolo, testo, azione, email, a_chi, settimane, barbiere_id, invia_il, creato_il, aggiornato_il, richiesta)
    values (tt, tx, azione, email, a_chi, case when a_chi = 'assenti' then settimane end,
            case when a_chi = 'barbiere' then barbiere end, quando, adesso, adesso, richiesta)
    returning * into a;
  else
    update public.avvisi x
    set titolo = tt, testo = tx, azione = salva_avviso.azione, email = salva_avviso.email, a_chi = salva_avviso.a_chi,
        settimane = case when salva_avviso.a_chi = 'assenti' then salva_avviso.settimane end,
        barbiere_id = case when salva_avviso.a_chi = 'barbiere' then barbiere end,
        invia_il = quando, aggiornato_il = adesso
    where x.id = avviso
    returning * into a;
  end if;
  return private.avviso_json(a);
end;
$$;

comment on function public.salva_avviso(uuid, text, text, text, boolean, text, integer, uuid, timestamptz, uuid, timestamptz) is
  'Programma un avviso (avviso null, con richiesta: ripeterla risponde quello già salvato) o lo cambia prima che parta (con versione) (0083). invia_il null: tra cinque minuti. Errori: titolo_non_valido, testo_non_valido, settimane_non_valide, barbiere_non_valido, data_passata, data_troppo_lontana, ora_non_valida, troppi_avvisi, avviso_partito, contenuto_cambiato, non_trovato. Solo proprietario.';

create function public.annulla_avviso(avviso uuid, versione timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.avvisi;
begin
  perform private.solo_proprietario();
  select * into a from public.avvisi x where x.id = avviso for no key update;
  if a.id is null then
    perform private.rifiuta('non_trovato', 'Questo avviso non c''è più');
  end if;
  if a.stato = 'annullato' then
    return private.avviso_json(a);
  end if;
  if a.stato in ('inviato', 'non_inviato') then
    perform private.rifiuta('avviso_concluso', 'L''avviso è già concluso');
  end if;
  if a.aggiornato_il is distinct from versione then
    perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiato nel frattempo: ricarica');
  end if;
  -- Chi non l'ha ancora letto non lo trova più e non lo conta tra i due in 30 giorni. Una riga presa da
  -- altri è appena stata letta, o è di un account che si elimina: si lascia.
  delete from public.avvisi_ricevuti r where r.id in (
    select y.id from public.avvisi_ricevuti y
    where y.avviso_id = a.id and y.letto_il is null
    order by y.id for update skip locked);
  update public.avvisi x
  set stato = 'annullato', concluso_il = clock_timestamp(), aggiornato_il = clock_timestamp(),
      inviati = (select count(*) from public.avvisi_ricevuti r where r.avviso_id = a.id)
  where x.id = a.id
  returning * into a;
  return private.avviso_json(a);
end;
$$;

comment on function public.annulla_avviso(uuid, timestamptz) is
  'Annulla un avviso programmato o ferma uno in invio: sparisce dalla campanella di chi non l''ha letto (0083). Ripeterla non è un errore. Errori: avviso_concluso, contenuto_cambiato, non_trovato. Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Cliente

create function public.miei_avvisi()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  oggi date := (select (now() at time zone i.fuso_orario)::date from public.impostazioni_salone i);
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'adesso', now(),
      'da_leggere', count(*) filter (where r.letto_il is null),
      'avvisi', coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'tipo', coalesce(r.automatico, 'avviso'), 'titolo', r.titolo, 'testo', r.testo,
          'azione', r.azione, 'sconto_percento', r.sconto_percento, 'sconto_fino_al', r.sconto_fino_al,
          'creato_il', r.creato_il, 'letto', r.letto_il is not null)
        order by r.creato_il desc, r.id), '[]'))
    from (
      select x.* from public.avvisi_ricevuti x
      -- Uno sconto si usa mostrando l'avviso: resta fino all'ultimo giorno in cui vale.
      where x.cliente_id = utente and (x.creato_il > now() - interval '90 days' or x.sconto_fino_al >= oggi)
      order by x.creato_il desc, x.id
      limit 50
    ) r);
end;
$$;

comment on function public.miei_avvisi() is
  'La campanella del cliente: i suoi avvisi degli ultimi 90 giorni, o con uno sconto ancora valido, al più 50, e quanti da leggere (0083). "adesso" è l''ora del server.';

create function public.segna_avvisi_letti(ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if ids is null or cardinality(ids) > 100 then
    perform private.rifiuta('parametri_non_validi', 'Quali avvisi?');
  end if;
  update public.avvisi_ricevuti r set letto_il = now()
  where r.cliente_id = (select auth.uid()) and r.letto_il is null and r.id = any (ids);
end;
$$;

comment on function public.segna_avvisi_letti(uuid[]) is
  'Segna letti i propri avvisi mostrati, per id: con un orario diventerebbe letto anche uno scritto un attimo prima e arrivato dopo (0083). Gli id di altri si ignorano.';

-- Lo scarico dei dati (GDPR artt. 15 e 20): gli avvisi ricevuti e l'ultimo augurio.
create or replace function public.esporta_miei_dati()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  dati jsonb := private.esporta_miei_dati_base();
  utente uuid := (select auth.uid());
begin
  return dati || jsonb_build_object(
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
      from public.avvisi_ricevuti r where r.cliente_id = utente), '[]'));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Conservazione

create function private.pulisci_avvisi_ricevuti()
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
  return n;
end;
$$;

comment on function private.pulisci_avvisi_ricevuti() is
  'Toglie gli avvisi ricevuti da più di 90 giorni, con lo sconto finito (0083). La lancia infra/scripts/pulizia-registro.sh ogni notte.';

-- ---------------------------------------------------------------------------------------------
-- Permessi

revoke all on function
  private.avviso_automatico_json(public.avvisi_automatici), private.avviso_json(public.avvisi),
  private.controlla_testi_avviso(text, text, text), private.pulisci_avvisi_ricevuti()
from public, anon, authenticated;
revoke all on function
  public.salone_avvisi(),
  public.salva_avviso_automatico(text, boolean, text, text, text, time, boolean, integer, integer, integer, timestamptz),
  public.salva_avviso(uuid, text, text, text, boolean, text, integer, uuid, timestamptz, uuid, timestamptz),
  public.annulla_avviso(uuid, timestamptz), public.miei_avvisi(), public.segna_avvisi_letti(uuid[])
from public, anon;
grant execute on function
  public.salone_avvisi(),
  public.salva_avviso_automatico(text, boolean, text, text, text, time, boolean, integer, integer, integer, timestamptz),
  public.salva_avviso(uuid, text, text, text, boolean, text, integer, uuid, timestamptz, uuid, timestamptz),
  public.annulla_avviso(uuid, timestamptz), public.miei_avvisi(), public.segna_avvisi_letti(uuid[])
to authenticated;
