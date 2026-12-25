-- 0082 · Lavori, prodotti e categorie: il gestionale del proprietario (F1-15, T5-08, T5-09).
--
-- Tutte le scritture delle tabelle della 0081. Ordine dei lock: staff (solo salva_lavoro) → elenco
-- (serratura della 0041, solo quando si crea, si riordina o si toccano le categorie) → barbiere → categoria → riga. È lo stesso
-- ordine di chi elimina un barbiere o una categoria, così non ci sono stalli.

-- ---------------------------------------------------------------------------------------------
-- Controlli comuni

create function private.controlla_misure(larghezza integer, altezza integer)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(larghezza between 1 and 10000 and altezza between 1 and 10000, false) then
    perform private.rifiuta('misure_non_valide', 'Le misure della foto non sono valide');
  end if;
end;
$$;

-- Il file di una riga nuova: nella sua cartella, non già usato, e caricato da poco.
create function private.controlla_file_nuovo(cartella text, percorso text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.percorso_pubblico_valido(percorso) and starts_with(percorso, cartella || '/'), false)
     or private.file_pubblico_in_uso(percorso) then
    perform private.rifiuta('file_non_valido', 'La foto non è valida');
  end if;
  -- Dopo un'ora un file senza riga è orfano e un altro telefono può cancellarlo in questo momento:
  -- si chiede di ricaricarlo, così non resta mai una riga senza il suo file.
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'salone-pubblico' and o.name = percorso
                   and o.created_at > clock_timestamp() - interval '55 minutes') then
    perform private.rifiuta('file_mancante', 'La foto non è arrivata: caricala di nuovo');
  end if;
end;
$$;

-- La categoria scelta: dell'ambito giusto e accesa; una spenta va bene solo se era già quella.
-- key share: finché non si finisce, nessuno la elimina.
create function private.controlla_categoria(categoria uuid, ambito text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  accesa boolean;
begin
  select c.attiva into accesa from public.categorie c
  where c.id = categoria and c.ambito = controlla_categoria.ambito
  for key share;
  if not found then
    perform private.rifiuta('categoria_non_valida', 'Scegli una categoria dell''elenco');
  end if;
  return accesa;
end;
$$;

-- I file della cartella senza una riga da più di un'ora: un caricamento interrotto o una
-- cancellazione a metà. Li cancella l'app del proprietario quando apre l'elenco.
create function private.file_orfani(cartella text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.name), '[]')
  from (
    select o.name from storage.objects o
    where o.bucket_id = 'salone-pubblico'
      and starts_with(o.name, cartella || '/')
      and o.created_at < now() - interval '1 hour'
      and o.name not in (
        select l.file from public.lavori l
        union all select l.copertina from public.lavori l where l.copertina is not null
        union all select p.foto from public.prodotti p)
    order by o.created_at
    limit 100
  ) x
$$;

-- ---------------------------------------------------------------------------------------------
-- Categorie

create function private.categoria_json(c public.categorie)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', c.id, 'ambito', c.ambito, 'nome', c.nome, 'attiva', c.attiva,
                            'ordine', c.ordine, 'versione', c.aggiornata_il)
$$;

create function public.salone_categorie()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  return (
    select jsonb_build_object(
      'lavori', coalesce(jsonb_agg(x.riga order by x.ordine, x.id) filter (where x.ambito = 'lavori'), '[]'),
      'vetrina', coalesce(jsonb_agg(x.riga order by x.ordine, x.id) filter (where x.ambito = 'vetrina'), '[]'))
    from (
      select c.ambito, c.ordine, c.id, private.categoria_json(c) || jsonb_build_object('usata',
        (select count(*) from public.lavori l where l.categoria_id = c.id)
        + (select count(*) from public.prodotti p where p.categoria_id = c.id)) as riga
      from public.categorie c
    ) x);
end;
$$;

comment on function public.salone_categorie() is
  'Tipi di taglio e reparti, anche spenti, con quante volte sono usati (0082). Solo proprietario.';

create function public.salva_categoria(
  categoria uuid, ambito text, nome text, attiva boolean, versione timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.categorie;
  n text := private.nome_servizio(nome);
begin
  perform private.solo_proprietario();
  if ambito is null or ambito not in ('lavori', 'vetrina') or attiva is null then
    perform private.rifiuta('parametri_non_validi', 'Mancano dei dati');
  end if;
  if not private.testo_leggibile(n, 2, 30) then
    perform private.rifiuta('nome_non_valido', 'Il nome va da 2 a 30 caratteri');
  end if;

  perform private.blocca_elenco('categorie');
  if categoria is not null then
    select * into c from public.categorie x
    where x.id = categoria and x.ambito = salva_categoria.ambito
    for no key update;
    if c.id is null then
      perform private.rifiuta('non_trovato', 'Questa voce non c''è più');
    end if;
    if c.aggiornata_il is distinct from versione then
      perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiata nel frattempo: ricarica');
    end if;
  end if;
  if exists (select 1 from public.categorie x
             where x.ambito = salva_categoria.ambito and lower(x.nome) = lower(n)
               and x.id is distinct from categoria) then
    perform private.rifiuta('nome_doppio', 'C''è già una voce con questo nome');
  end if;

  if categoria is null then
    if (select count(*) from public.categorie x where x.ambito = salva_categoria.ambito) >= 30 then
      perform private.rifiuta('troppe_categorie', 'Al massimo 30 voci');
    end if;
    insert into public.categorie (ambito, nome, attiva, ordine, aggiornata_il)
    values (ambito, n, attiva,
            (select coalesce(max(x.ordine), 0) + 1 from public.categorie x where x.ambito = salva_categoria.ambito),
            clock_timestamp())
    returning * into c;
  else
    update public.categorie x
    set nome = n, attiva = salva_categoria.attiva, aggiornata_il = clock_timestamp()
    where x.id = categoria
    returning * into c;
  end if;
  return private.categoria_json(c);
end;
$$;

comment on function public.salva_categoria(uuid, text, text, boolean, timestamptz) is
  'Crea (categoria null) o cambia un tipo di taglio o un reparto (0082). Errori: nome_non_valido, nome_doppio, troppe_categorie, contenuto_cambiato, non_trovato. Solo proprietario.';

create function public.togli_categoria(categoria uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  perform private.blocca_elenco('categorie');
  begin
    delete from public.categorie c where c.id = categoria;
  exception when foreign_key_violation or restrict_violation then
    perform private.rifiuta('categoria_usata', 'È usata: spegnila, o sposta prima quello che contiene');
  end;
end;
$$;

comment on function public.togli_categoria(uuid) is
  'Elimina una categoria mai usata o rimasta vuota; categoria_usata altrimenti (0082). Ripeterla non è un errore. Solo proprietario.';

-- L'elenco mandato dall'app è esattamente quello di adesso?
create function private.controlla_ordine(mandati uuid[], adesso uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if mandati is null or cardinality(mandati) <> cardinality(adesso)
     or not (mandati @> adesso) or array_position(mandati, null) is not null then
    perform private.rifiuta('elenco_cambiato', 'L''elenco è cambiato: ricaricalo');
  end if;
end;
$$;

create function public.ordina_categorie(ambito text, ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  if ambito is null or ambito not in ('lavori', 'vetrina') then
    perform private.rifiuta('parametri_non_validi', 'Elenco sconosciuto');
  end if;
  perform private.blocca_elenco('categorie');
  perform private.controlla_ordine(ids, array(
    select c.id from public.categorie c where c.ambito = ordina_categorie.ambito));
  update public.categorie c set ordine = o.n
  from unnest(ids) with ordinality o (id, n)
  where c.id = o.id and c.ordine <> o.n;
end;
$$;

comment on function public.ordina_categorie(text, uuid[]) is
  'Il nuovo ordine di tutte le categorie di un ambito (0082); elenco_cambiato se non sono quelle di adesso. Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Lavori

create function private.lavoro_json(l public.lavori)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id, 'tipo', l.tipo, 'file', l.file, 'copertina', l.copertina,
    'larghezza', l.larghezza, 'altezza', l.altezza, 'durata_secondi', l.durata_secondi,
    'categoria_id', l.categoria_id, 'categoria', (select c.nome from public.categorie c where c.id = l.categoria_id),
    'barbiere_id', l.barbiere_id, 'barbiere', (select b.nome from public.barbieri b where b.id = l.barbiere_id),
    'persona', l.persona, 'consenso_il', l.consenso_il,
    'consenso_da', (select p.nome from public.profili p where p.id = l.consenso_da),
    'visibile', l.visibile, 'creato_il', l.creato_il, 'versione', l.aggiornato_il)
$$;

create function public.salone_lavori(dopo jsonb default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s record;
  righe jsonb;
begin
  perform private.solo_proprietario();
  select * into s from private.segnalibro(dopo);
  select coalesce(jsonb_agg(private.lavoro_json(r) order by r.creato_il desc, r.id desc), '[]') into righe
  from (
    select l.* from public.lavori l
    where s.riga is null or (l.creato_il, l.id) < (s.quando, s.riga)
    order by l.creato_il desc, l.id desc
    limit 25
  ) r;
  return jsonb_build_object(
    'lavori', case when jsonb_array_length(righe) > 24 then righe - 24 else righe end,
    'dopo', case when jsonb_array_length(righe) > 24
                 then jsonb_build_object('creato_il', righe #> '{23,creato_il}', 'id', righe #> '{23,id}') end,
    'totale', (select count(*) from public.lavori),
    'orfani', case when s.riga is null then private.file_orfani('lavori') end);
end;
$$;

comment on function public.salone_lavori(jsonb) is
  'Tutti i lavori, anche nascosti, 24 per volta, con il permesso e la versione; con la prima pagina i file orfani da cancellare (0082). Solo proprietario.';

create function public.salva_lavoro(
  lavoro uuid,
  file text,
  larghezza integer,
  altezza integer,
  categoria uuid,
  barbiere uuid,
  persona text,
  visibile boolean,
  richiesta uuid default null,
  versione timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.lavori;
  accesa boolean;
  lavora boolean;
  adesso timestamptz;
begin
  perform private.solo_proprietario();
  if persona is null or persona not in ('nessuno', 'consenso') then
    perform private.rifiuta('permesso_mancante', 'Scegli se nella foto si riconosce qualcuno');
  end if;
  if visibile is null or (lavoro is null and richiesta is null) then
    perform private.rifiuta('parametri_non_validi', 'Mancano dei dati');
  end if;
  -- Il permesso porta il nome di chi lo segna: se il suo account si sta eliminando si aspetta, e il
  -- ruolo si ricontrolla dopo.
  perform private.blocca_staff();
  perform private.solo_proprietario();

  if lavoro is null then
    perform private.blocca_elenco('lavori');
    select * into l from public.lavori x where x.richiesta = salva_lavoro.richiesta;
    if l.id is not null then
      return private.lavoro_json(l);
    end if;
    perform private.controlla_file_nuovo('lavori', file);
    perform private.controlla_misure(larghezza, altezza);
  end if;

  select b.attivo into lavora from public.barbieri b where b.id = barbiere for key share;
  accesa := private.controlla_categoria(categoria, 'lavori');

  if lavoro is not null then
    select * into l from public.lavori x where x.id = lavoro for no key update;
    if l.id is null then
      perform private.rifiuta('non_trovato', 'Questo lavoro non c''è più');
    end if;
    if l.aggiornato_il is distinct from versione then
      perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiato nel frattempo: ricarica');
    end if;
    -- Un'altra foto è un altro lavoro, con il suo permesso.
    if file <> l.file then
      perform private.rifiuta('file_non_valido', 'La foto di un lavoro non si cambia: pubblicane uno nuovo');
    end if;
  end if;
  -- Spenti vanno bene solo se erano già quelli.
  if not accesa and categoria is distinct from l.categoria_id then
    perform private.rifiuta('categoria_non_valida', 'Scegli una categoria accesa');
  end if;
  if barbiere is not null and not coalesce(lavora or barbiere = l.barbiere_id, false) then
    perform private.rifiuta('barbiere_non_valido', 'Scegli un barbiere che lavora in salone');
  end if;

  adesso := clock_timestamp();
  if lavoro is null then
    if (select count(*) from public.lavori) >= 500 then
      perform private.rifiuta('troppi_lavori', 'Al massimo 500 lavori: togline qualcuno');
    end if;
    insert into public.lavori (file, larghezza, altezza, categoria_id, barbiere_id, persona, consenso_da,
                               consenso_il, visibile, creato_il, aggiornato_il, richiesta)
    values (file, larghezza, altezza, categoria, barbiere, persona,
            case when persona = 'consenso' then (select auth.uid()) end,
            case when persona = 'consenso' then adesso end,
            visibile, adesso, adesso, richiesta)
    returning * into l;
  else
    update public.lavori x
    set categoria_id = categoria,
        barbiere_id = barbiere,
        persona = salva_lavoro.persona,
        consenso_da = case when salva_lavoro.persona = 'nessuno' then null
                           when l.persona = 'consenso' then l.consenso_da else (select auth.uid()) end,
        consenso_il = case when salva_lavoro.persona = 'nessuno' then null
                           when l.persona = 'consenso' then l.consenso_il else adesso end,
        visibile = salva_lavoro.visibile,
        aggiornato_il = adesso
    where x.id = lavoro
    returning * into l;
  end if;
  return private.lavoro_json(l);
end;
$$;

comment on function public.salva_lavoro(uuid, text, integer, integer, uuid, uuid, text, boolean, uuid, timestamptz) is
  'Pubblica una foto (lavoro null, con richiesta: ripeterla risponde il lavoro già salvato) o ne cambia i dati (con versione) (0082). Errori: permesso_mancante, file_non_valido, file_mancante, misure_non_valide, categoria_non_valida, barbiere_non_valido, troppi_lavori, contenuto_cambiato, non_trovato. Solo proprietario.';

create function public.togli_lavoro(lavoro uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.lavori;
begin
  perform private.solo_proprietario();
  delete from public.lavori x where x.id = lavoro returning * into l;
  return jsonb_build_object('file', to_jsonb(array_remove(array[l.file, l.copertina], null)));
end;
$$;

comment on function public.togli_lavoro(uuid) is
  'Toglie il lavoro e risponde i file da cancellare subito dopo da Storage (0082). Ripeterla risponde un elenco vuoto. Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Prodotti

create function private.prodotto_json(p public.prodotti)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'foto', p.foto, 'larghezza', p.larghezza, 'altezza', p.altezza, 'nome', p.nome,
    'descrizione', p.descrizione, 'prezzo_centesimi', p.prezzo_centesimi, 'quantita', p.quantita, 'unita', p.unita,
    'categoria_id', p.categoria_id, 'categoria', (select c.nome from public.categorie c where c.id = p.categoria_id),
    'visibile', p.visibile, 'ordine', p.ordine, 'versione', p.aggiornato_il)
$$;

create function public.salone_vetrina()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  return jsonb_build_object(
    'prodotti', (select coalesce(jsonb_agg(private.prodotto_json(p) order by p.ordine, p.id), '[]') from public.prodotti p),
    'orfani', private.file_orfani('prodotti'));
end;
$$;

comment on function public.salone_vetrina() is
  'Tutti i prodotti, anche nascosti, nell''ordine della vetrina, e i file orfani da cancellare (0082). Solo proprietario.';

create function public.salva_prodotto(
  prodotto uuid,
  foto text,
  larghezza integer,
  altezza integer,
  nome text,
  descrizione text,
  prezzo_centesimi integer,
  quantita numeric,
  unita text,
  categoria uuid,
  visibile boolean,
  richiesta uuid default null,
  versione timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.prodotti;
  n text := private.nome_servizio(nome);
  d text := private.nome_servizio(descrizione);
  q numeric := round(quantita, 2);
  accesa boolean;
  vecchia text;
begin
  perform private.solo_proprietario();
  if visibile is null or (prodotto is null and richiesta is null) then
    perform private.rifiuta('parametri_non_validi', 'Mancano dei dati');
  end if;

  if prodotto is null then
    perform private.blocca_elenco('prodotti');
    select * into p from public.prodotti x where x.richiesta = salva_prodotto.richiesta;
    if p.id is not null then
      return private.prodotto_json(p) || '{"file_da_togliere": null}';
    end if;
  end if;

  if not private.testo_leggibile(n, 2, 60) then
    perform private.rifiuta('nome_non_valido', 'Il nome va da 2 a 60 caratteri');
  end if;
  if not private.testo_leggibile(d, 0, 140) then
    perform private.rifiuta('descrizione_non_valida', 'La descrizione è al massimo di 140 caratteri');
  end if;
  if prezzo_centesimi is null or prezzo_centesimi not between 1 and 99999 then
    perform private.rifiuta('prezzo_non_valido', 'Il prezzo va da 0,01 a 999,99 euro');
  end if;
  if not coalesce(case when unita = 'pezzo' then quantita is null
                       when unita in ('ml', 'g') then q between 0.01 and 99999.99 end, false) then
    perform private.rifiuta('quantita_non_valida', 'Scrivi quanti ml o g contiene, oppure scegli "a pezzo"');
  end if;

  accesa := private.controlla_categoria(categoria, 'vetrina');
  if prodotto is not null then
    select * into p from public.prodotti x where x.id = prodotto for no key update;
    if p.id is null then
      perform private.rifiuta('non_trovato', 'Questo prodotto non c''è più');
    end if;
    if p.aggiornato_il is distinct from versione then
      perform private.rifiuta('contenuto_cambiato', 'Qualcuno l''ha cambiato nel frattempo: ricarica');
    end if;
  end if;
  if not accesa and categoria is distinct from p.categoria_id then
    perform private.rifiuta('categoria_non_valida', 'Scegli un reparto acceso');
  end if;
  if prodotto is null or foto <> p.foto then
    perform private.controlla_file_nuovo('prodotti', foto);
    perform private.controlla_misure(larghezza, altezza);
    vecchia := p.foto;
  else
    foto := p.foto;
    larghezza := p.larghezza;
    altezza := p.altezza;
  end if;

  if prodotto is null then
    if (select count(*) from public.prodotti) >= 100 then
      perform private.rifiuta('troppi_prodotti', 'Al massimo 100 prodotti: togline qualcuno');
    end if;
    insert into public.prodotti (foto, larghezza, altezza, nome, descrizione, prezzo_centesimi, quantita, unita,
                                 categoria_id, visibile, ordine, aggiornato_il, richiesta)
    values (foto, larghezza, altezza, n, d, prezzo_centesimi, q, unita, categoria, visibile,
            (select coalesce(max(x.ordine), 0) + 1 from public.prodotti x), clock_timestamp(), richiesta)
    returning * into p;
  else
    update public.prodotti x
    set foto = salva_prodotto.foto, larghezza = salva_prodotto.larghezza, altezza = salva_prodotto.altezza,
        nome = n, descrizione = d, prezzo_centesimi = salva_prodotto.prezzo_centesimi, quantita = q,
        unita = salva_prodotto.unita, categoria_id = categoria, visibile = salva_prodotto.visibile,
        aggiornato_il = clock_timestamp()
    where x.id = prodotto
    returning * into p;
  end if;
  return private.prodotto_json(p) || jsonb_build_object('file_da_togliere', vecchia);
end;
$$;

comment on function public.salva_prodotto(uuid, text, integer, integer, text, text, integer, numeric, text, uuid, boolean, uuid, timestamptz) is
  'Crea un prodotto (prodotto null, con richiesta: ripeterla risponde quello già salvato) o lo cambia (con versione); se cambia la foto risponde la vecchia da cancellare (0082). Errori: nome_non_valido, descrizione_non_valida, prezzo_non_valido, quantita_non_valida, categoria_non_valida, file_non_valido, file_mancante, misure_non_valide, troppi_prodotti, contenuto_cambiato, non_trovato. Solo proprietario.';

create function public.togli_prodotto(prodotto uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  via text;
begin
  perform private.solo_proprietario();
  delete from public.prodotti x where x.id = prodotto returning x.foto into via;
  return jsonb_build_object('file', to_jsonb(array_remove(array[via], null)));
end;
$$;

comment on function public.togli_prodotto(uuid) is
  'Toglie il prodotto e risponde il file da cancellare subito dopo da Storage (0082). Ripeterla risponde un elenco vuoto. Solo proprietario.';

create function public.ordina_prodotti(ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  perform private.blocca_elenco('prodotti');
  perform private.controlla_ordine(ids, array(select p.id from public.prodotti p));
  update public.prodotti p set ordine = o.n
  from unnest(ids) with ordinality o (id, n)
  where p.id = o.id and p.ordine <> o.n;
end;
$$;

comment on function public.ordina_prodotti(uuid[]) is
  'Il nuovo ordine di tutti i prodotti, anche nascosti (0082); elenco_cambiato se non sono quelli di adesso. Solo proprietario.';

-- ---------------------------------------------------------------------------------------------
-- Lo scarico dei dati (GDPR art. 15): chi lavora nel salone ritrova anche i permessi che ha segnato.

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
      where l.consenso_da = utente), '[]'));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Permessi

revoke all on function
  private.controlla_misure(integer, integer), private.controlla_file_nuovo(text, text),
  private.controlla_categoria(uuid, text), private.file_orfani(text), private.controlla_ordine(uuid[], uuid[]),
  private.categoria_json(public.categorie), private.lavoro_json(public.lavori), private.prodotto_json(public.prodotti)
from public, anon, authenticated;

revoke all on function
  public.salone_categorie(), public.salva_categoria(uuid, text, text, boolean, timestamptz), public.togli_categoria(uuid),
  public.ordina_categorie(text, uuid[]), public.salone_lavori(jsonb),
  public.salva_lavoro(uuid, text, integer, integer, uuid, uuid, text, boolean, uuid, timestamptz), public.togli_lavoro(uuid),
  public.salone_vetrina(),
  public.salva_prodotto(uuid, text, integer, integer, text, text, integer, numeric, text, uuid, boolean, uuid, timestamptz),
  public.togli_prodotto(uuid), public.ordina_prodotti(uuid[])
from public, anon;
grant execute on function
  public.salone_categorie(), public.salva_categoria(uuid, text, text, boolean, timestamptz), public.togli_categoria(uuid),
  public.ordina_categorie(text, uuid[]), public.salone_lavori(jsonb),
  public.salva_lavoro(uuid, text, integer, integer, uuid, uuid, text, boolean, uuid, timestamptz), public.togli_lavoro(uuid),
  public.salone_vetrina(),
  public.salva_prodotto(uuid, text, integer, integer, text, text, integer, numeric, text, uuid, boolean, uuid, timestamptz),
  public.togli_prodotto(uuid), public.ordina_prodotti(uuid[])
to authenticated;
