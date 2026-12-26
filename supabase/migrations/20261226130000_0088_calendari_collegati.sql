-- 0088 · Calendari collegati (T5-11): lo staff legge i propri appuntamenti in Google, Apple o Outlook
-- da un indirizzo privato. Il file .ics lo scrive il database, dal gateway che c'è già (ADR 0008).

create table private.calendari_collegati (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references auth.users (id) on delete cascade,
  -- null = tutto il salone.
  barbiere_id uuid references public.barbieri (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 30),
  -- sha256 del gettone: 256 bit casuali, non serve un hash lento. Il gettone non si conserva.
  impronta bytea not null unique,
  mostra_nome boolean not null default false,
  creato_il timestamptz not null default now()
);
create index calendari_collegati_persona_idx on private.calendari_collegati (persona_id);
create index calendari_collegati_barbiere_idx on private.calendari_collegati (barbiere_id);
comment on table private.calendari_collegati is
  'Indirizzi privati da cui un calendario esterno legge gli appuntamenti (T5-11). Del gettone c''è solo l''impronta.';

-- Nessun accesso diretto: si passa dalle funzioni.
alter table private.calendari_collegati enable row level security;
revoke all on table private.calendari_collegati from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Il gestionale

-- Basta il ruolo: chi ha la scheda spenta deve poter ancora scollegare i suoi calendari.
create function private.solo_con_ruolo()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  io uuid := (select auth.uid());
begin
  if not exists (select 1 from public.ruoli_utente r where r.utente_id = io) then
    raise exception 'Solo il salone' using errcode = '42501';
  end if;
  return io;
end;
$$;

create function private.calendario_json(c private.calendari_collegati)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('id', c.id, 'nome', c.nome, 'tutto', c.barbiere_id is null,
                            'mostra_nome', c.mostra_nome, 'creato_il', c.creato_il)
$$;

create function private.nome_calendario(nome text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  pulito text := private.nome_servizio(nome);
begin
  if char_length(pulito) not between 1 and 30 then
    perform private.rifiuta('parametri_non_validi', 'Il nome del calendario va da 1 a 30 caratteri');
  end if;
  return pulito;
end;
$$;

-- Chi può collegare o rigenerare questo calendario adesso. `barbiere` null = tutto il salone.
create function private.controlla_calendario(tutto boolean, barbiere uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if tutto and not private.e_proprietario() then
    perform private.rifiuta('solo_proprietario', 'Tutto il salone lo vede solo il proprietario');
  elsif not tutto and (barbiere is null or barbiere is distinct from private.barbiere_corrente()) then
    perform private.rifiuta('scheda_mancante', 'Serve una scheda barbiere collegata al tuo account');
  end if;
end;
$$;

create function public.miei_calendari()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  io uuid := private.solo_con_ruolo();
begin
  return jsonb_build_object(
    'calendari', coalesce((select jsonb_agg(private.calendario_json(c) order by c.creato_il, c.id)
                           from private.calendari_collegati c where c.persona_id = io), '[]'),
    'puo_tutto', private.e_proprietario(),
    'puo_suoi', private.barbiere_corrente() is not null,
    'massimo', 5);
end;
$$;

create function public.collega_calendario(nome text, tutto boolean, mostra_nome boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  io uuid := private.solo_con_ruolo();
  scheda uuid;
  gettone text;
  nuovo private.calendari_collegati;
begin
  if tutto is null or mostra_nome is null then
    perform private.rifiuta('parametri_non_validi', 'Scegli che cosa mostrare');
  end if;
  nome := private.nome_calendario(nome);
  -- Una persona alla volta, o due richieste insieme ne farebbero sei. Poi l'account prima del ruolo,
  -- lo stesso ordine di chi lo elimina; il ruolo tenuto fermo, così toglierlo toglie anche questo.
  perform pg_advisory_xact_lock(hashtextextended('calendari:' || io, 0));
  perform 1 from auth.users u where u.id = io for key share;
  perform 1 from public.ruoli_utente r where r.utente_id = io for share;
  if not found then
    -- Mentre si aspettava, public.aggiungi_staff ha riscritto la riga: si tiene ferma quella nuova.
    perform 1 from public.ruoli_utente r where r.utente_id = io for share;
  end if;
  perform private.solo_con_ruolo();
  scheda := case when not tutto then private.barbiere_corrente() end;
  perform private.controlla_calendario(tutto, scheda);
  if (select count(*) from private.calendari_collegati c where c.persona_id = io) >= 5 then
    perform private.rifiuta('troppi_calendari', 'Hai già cinque calendari: scollegane uno');
  end if;
  gettone := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.calendari_collegati (persona_id, barbiere_id, nome, impronta, mostra_nome)
  values (io, scheda, collega_calendario.nome, sha256(convert_to(gettone, 'UTF8')), collega_calendario.mostra_nome)
  returning * into nuovo;
  return jsonb_build_object('calendario', private.calendario_json(nuovo), 'gettone', gettone);
end;
$$;

create function public.rigenera_calendario(id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  io uuid := private.solo_con_ruolo();
  gettone text := encode(extensions.gen_random_bytes(32), 'hex');
  suo private.calendari_collegati;
begin
  select * into suo from private.calendari_collegati c
  where c.id = rigenera_calendario.id and c.persona_id = io for no key update;
  if suo.id is null then
    perform private.rifiuta('calendario_non_trovato', 'Questo calendario non c''è più');
  end if;
  perform private.controlla_calendario(suo.barbiere_id is null, suo.barbiere_id);
  update private.calendari_collegati c set impronta = sha256(convert_to(gettone, 'UTF8')) where c.id = suo.id;
  return jsonb_build_object('calendario', private.calendario_json(suo), 'gettone', gettone);
end;
$$;

create function public.cambia_calendario(id uuid, nome text, mostra_nome boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  io uuid := private.solo_con_ruolo();
  suo private.calendari_collegati;
begin
  if mostra_nome is null then
    perform private.rifiuta('parametri_non_validi', 'Scegli che cosa mostrare');
  end if;
  nome := private.nome_calendario(nome);
  update private.calendari_collegati c
  set nome = cambia_calendario.nome, mostra_nome = cambia_calendario.mostra_nome
  where c.id = cambia_calendario.id and c.persona_id = io
  returning * into suo;
  if suo.id is null then
    perform private.rifiuta('calendario_non_trovato', 'Questo calendario non c''è più');
  end if;
  return private.calendario_json(suo);
end;
$$;

create function public.scollega_calendario(id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  io uuid := private.solo_con_ruolo();
begin
  delete from private.calendari_collegati c where c.id = scollega_calendario.id and c.persona_id = io;
end;
$$;

-- Ogni lettura controlla già ruolo e scheda. Qui si toglie perché un indirizzo vecchio non torni a
-- funzionare se la persona riavrà il ruolo o la scheda. Alla conferma della transazione, perché
-- public.aggiungi_staff cancella e riscrive entrambi: conta com'è alla fine.
create function private.togli_calendari_senza_permesso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.calendari_collegati c
  where c.persona_id = old.utente_id
    and case when c.barbiere_id is null
          then not exists (select 1 from public.ruoli_utente r where r.utente_id = old.utente_id and r.ruolo = 'proprietario')
          else not exists (select 1 from public.ruoli_utente r where r.utente_id = old.utente_id)
            or not exists (select 1 from private.account_barbieri ab
                           where ab.utente_id = old.utente_id and ab.barbiere_id = c.barbiere_id) end;
  return null;
end;
$$;
create constraint trigger togli_calendari_senza_ruolo
after delete or update on public.ruoli_utente
deferrable initially deferred
for each row execute function private.togli_calendari_senza_permesso();
create constraint trigger togli_calendari_senza_scheda
after delete or update on private.account_barbieri
deferrable initially deferred
for each row execute function private.togli_calendari_senza_permesso();

-- ---------------------------------------------------------------------------------------------
-- Il file (RFC 5545). Senza METHOD, che è per gli inviti: così DTSTAMP è l'ultima modifica.

create function private.testo_ical(testo text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- Barra rovesciata, punto e virgola e virgola protetti; a capo scritto \n; via gli altri caratteri di controllo.
  select regexp_replace(
    replace(regexp_replace(regexp_replace(testo, '([\\;,])', '\\\1', 'g'), '\r\n?', E'\n', 'g'), E'\n', '\n'),
    '[\x01-\x1f\x7f]', ' ', 'g')
$$;

-- Righe di 75 byte al massimo, senza tagliare una lettera a metà; le seguenti iniziano con uno spazio.
create function private.riga_ical(riga text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  fatto text := '';
  pezzo text := '';
  lettera text;
begin
  if octet_length(riga) <= 75 then
    return riga;
  end if;
  foreach lettera in array regexp_split_to_array(riga, '') loop
    if octet_length(pezzo) + octet_length(lettera) > 75 then
      fatto := fatto || pezzo || E'\r\n';
      pezzo := ' ';
    end if;
    pezzo := pezzo || lettera;
  end loop;
  return fatto || pezzo;
end;
$$;

create function private.calendario_alle(g text, adesso timestamptz)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  suo private.calendari_collegati;
  eventi text;
begin
  -- Il ruolo e la scheda si guardano a ogni lettura (chi non lavora più qui non vede più niente).
  select c.* into suo
  from private.calendari_collegati c
  where g ~ '^[0-9a-f]{64}$' and c.impronta = sha256(convert_to(g, 'UTF8'))
    and case when c.barbiere_id is null
          then exists (select 1 from public.ruoli_utente r where r.utente_id = c.persona_id and r.ruolo = 'proprietario')
          else exists (select 1 from private.account_barbieri ab
                       join public.barbieri b on b.id = ab.barbiere_id and b.attivo
                       join public.ruoli_utente r on r.utente_id = ab.utente_id
                       where ab.utente_id = c.persona_id and ab.barbiere_id = c.barbiere_id) end;
  if suo.id is null then
    return null;
  end if;

  -- Ogni nome si prepara una volta sola, non a ogni appuntamento: tutto il salone per tredici mesi
  -- sono migliaia di righe, e tre quarti del tempo andavano lì.
  with righe as materialized (
    select a.id, a.aggiornato_il, lower(a.periodo) as inizio, upper(a.periodo) as fine, a.servizio_id, a.barbiere_id,
           a.cliente_id, a.cliente_senza_app_id
    from public.appuntamenti a
    where a.stato <> 'annullato'
      and lower(a.periodo) >= adesso - interval '30 days' and lower(a.periodo) < adesso + interval '12 months'
      and (suo.barbiere_id is null or a.barbiere_id = suo.barbiere_id)
  ), servizi as materialized (
    select s.id, private.testo_ical(s.nome) as nome from public.servizi s
  ), barbieri as materialized (
    select b.id, private.testo_ical(b.nome) as nome from public.barbieri b
  ), clienti as materialized (
    select p.id, private.testo_ical(private.nome_breve_scheda(p.nome, p.cognome)) as nome
    from public.profili p
    where suo.mostra_nome and p.id in (select r.cliente_id from righe r)
    union all
    select k.id, private.testo_ical(private.nome_breve_scheda(k.nome, k.cognome))
    from public.clienti_senza_app k
    where suo.mostra_nome and k.id in (select r.cliente_senza_app_id from righe r where r.cliente_id is null)
  )
  select string_agg(concat_ws(E'\r\n', 'BEGIN:VEVENT',
           'UID:' || r.id,
           'DTSTAMP:' || to_char(r.aggiornato_il at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
           'DTSTART:' || to_char(r.inizio at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
           'DTEND:' || to_char(r.fine at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
           case when octet_length(t.titolo) <= 75 then t.titolo else private.riga_ical(t.titolo) end,
           'END:VEVENT', ''), '' order by r.inizio, r.id)
  into eventi
  from righe r
  join servizi s on s.id = r.servizio_id
  join barbieri b on b.id = r.barbiere_id
  left join clienti c on c.id = coalesce(r.cliente_id, r.cliente_senza_app_id)
  cross join lateral (select 'SUMMARY:' || concat_ws(' · ', s.nome,
      coalesce(nullif(c.nome, ''), (extract(epoch from r.fine - r.inizio) / 60)::integer || ' min'),
      case when suo.barbiere_id is null then b.nome end) as titolo offset 0) t;

  return concat_ws(E'\r\n', 'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Galluccio Parrucchieri//Agenda//IT',
    'CALSCALE:GREGORIAN', private.riga_ical('X-WR-CALNAME:' || private.testo_ical(suo.nome)),
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', '')
    || coalesce(eventi, '') || E'END:VCALENDAR\r\n';
end;
$$;
comment on function private.calendario_alle(text, timestamptz) is
  'Il file .ics di un gettone a un istante dato, null se il gettone non vale (0088).';

-- PostgREST: con questo tipo la funzione risponde a qualunque Accept e decide lei il Content-Type.
create domain public."*/*" as bytea;

create function public.calendario(g text default null)
returns public."*/*"
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  file text := private.calendario_alle(g, now());
begin
  if file is null then
    -- Sempre lo stesso 404: sbagliato, rigenerato o di chi non è più dello staff non si distinguono.
    raise sqlstate 'PT404' using message = 'Non trovato';
  end if;
  perform set_config('response.headers',
    '[{"Content-Type": "text/calendar; charset=utf-8"}, {"Cache-Control": "no-store"}]', true);
  return convert_to(file, 'UTF8');
end;
$$;
comment on function public.calendario(text) is
  'Chiunque abbia l''indirizzo: gli appuntamenti in formato iCalendar (0088). Senza chiave, da una rotta sua del gateway.';

-- ---------------------------------------------------------------------------------------------
-- Scarico dei dati: dalla 0083, più i calendari collegati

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
      from public.avvisi_ricevuti r where r.cliente_id = utente), '[]'),
    'calendari_collegati', coalesce((
      select jsonb_agg(private.calendario_json(c) - 'id' order by c.creato_il, c.id)
      from private.calendari_collegati c where c.persona_id = utente), '[]'));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Permessi

revoke all on function private.solo_con_ruolo() from public, anon, authenticated;
revoke all on function private.calendario_json(private.calendari_collegati) from public, anon, authenticated;
revoke all on function private.nome_calendario(text) from public, anon, authenticated;
revoke all on function private.controlla_calendario(boolean, uuid) from public, anon, authenticated;
revoke all on function private.togli_calendari_senza_permesso() from public, anon, authenticated;
revoke all on function private.testo_ical(text) from public, anon, authenticated;
revoke all on function private.riga_ical(text) from public, anon, authenticated;
revoke all on function private.calendario_alle(text, timestamptz) from public, anon, authenticated;

revoke all on function public.miei_calendari() from public, anon;
revoke all on function public.collega_calendario(text, boolean, boolean) from public, anon;
revoke all on function public.rigenera_calendario(uuid) from public, anon;
revoke all on function public.cambia_calendario(uuid, text, boolean) from public, anon;
revoke all on function public.scollega_calendario(uuid) from public, anon;
revoke all on function public.calendario(text) from public, authenticated;
grant execute on function public.miei_calendari() to authenticated;
grant execute on function public.collega_calendario(text, boolean, boolean) to authenticated;
grant execute on function public.rigenera_calendario(uuid) to authenticated;
grant execute on function public.cambia_calendario(uuid, text, boolean) to authenticated;
grant execute on function public.scollega_calendario(uuid) to authenticated;
grant execute on function public.calendario(text) to anon;
