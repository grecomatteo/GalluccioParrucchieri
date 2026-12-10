-- 0013 · Contatti del salone e foto dei barbieri
-- Tappa 1 (specifica, "Migrazione 0013"): la Home e il profilo mostrano i contatti del salone e le
-- foto dei barbieri presi dal database, mai scritti nel codice.
--
-- Contatti: colonne facoltative in impostazioni_salone (un contatto vuoto non compare nell'app).
-- Foto: bucket di Storage pubblico in lettura "salone-pubblico", cartella barbieri/. Lo scrive
-- solo il proprietario; tipo e misura dei file li controlla il servizio Storage al caricamento.

-- ---------------------------------------------------------------------------------------------
-- Contatti

alter table public.impostazioni_salone
  add column indirizzo text,
  add column citta text,
  add column telefono text,
  add column whatsapp text,
  add column instagram text,
  add column latitudine double precision,
  add column longitudine double precision,
  -- Una riga di testo leggibile: niente a capo, tabulazioni o altri caratteri di controllo, né
  -- caratteri invisibili (spazi di larghezza zero, separatori di riga Unicode, inversioni della
  -- direzione del testo).
  add constraint indirizzo_valido check (
    char_length(indirizzo) between 1 and 200
    and indirizzo !~ '[[:cntrl:]­​-‏ -‮⁠-⁩﻿]'
  ),
  add constraint citta_valida check (
    char_length(citta) between 1 and 80
    and citta !~ '[[:cntrl:]­​-‏ -‮⁠-⁩﻿]'
  ),
  -- Formato internazionale E.164: "+", prefisso del paese (mai 0), da 8 a 15 cifre in tutto,
  -- niente spazi. Così wa.me e tel: funzionano senza ritocchi nell'app.
  add constraint telefono_valido check (telefono ~ '^\+[1-9][0-9]{7,14}$'),
  add constraint whatsapp_valido check (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  -- Nome utente Instagram senza "@": lettere, cifre, punto e trattino basso, fino a 30; il
  -- punto non può stare all'inizio, alla fine o due volte di fila (regole di Instagram).
  add constraint instagram_valido check (
    instagram ~ '^[A-Za-z0-9._]{1,30}$' and instagram !~ '^\.|\.$|\.\.'
  ),
  -- Coordinate nei limiti (NaN e infinito sono fuori) e sempre insieme, o nessuna delle due.
  add constraint latitudine_valida check (latitudine between -90 and 90),
  add constraint longitudine_valida check (longitudine between -180 and 180),
  add constraint coordinate_insieme check ((latitudine is null) = (longitudine is null));

comment on column public.impostazioni_salone.indirizzo is
  'Via e numero civico, una riga. Facoltativo: se manca, l''app non mostra l''indirizzo.';
comment on column public.impostazioni_salone.citta is 'Città (con CAP se serve), una riga.';
comment on column public.impostazioni_salone.telefono is
  'Telefono in formato internazionale, es. +390212345678 (pulsante Chiama: tel:).';
comment on column public.impostazioni_salone.whatsapp is
  'Numero WhatsApp in formato internazionale (pulsante WhatsApp: https://wa.me/<numero>).';
comment on column public.impostazioni_salone.instagram is
  'Nome utente Instagram senza @ (pulsante Instagram: https://instagram.com/<nome>).';
comment on column public.impostazioni_salone.latitudine is
  'Posizione per le indicazioni stradali; insieme a longitudine, o nessuna delle due.';

-- I testi arrivano dal gestionale: spazi ai bordi tolti (anche quello non separabile) e testo vuoto trattato come "manca",
-- così l'app non deve distinguere tra '' e null. Resta il controllo del fuso orario di 0003.
create or replace function private.controlla_impostazioni()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.fuso_orario) then
    raise exception 'Fuso orario sconosciuto: %', new.fuso_orario using errcode = 'check_violation';
  end if;
  new.indirizzo := nullif(btrim(new.indirizzo, ' ' || chr(160)), '');
  new.citta := nullif(btrim(new.citta, ' ' || chr(160)), '');
  new.telefono := nullif(btrim(new.telefono, ' ' || chr(160)), '');
  new.whatsapp := nullif(btrim(new.whatsapp, ' ' || chr(160)), '');
  new.instagram := nullif(btrim(new.instagram, ' ' || chr(160)), '');
  new.aggiornato_il := now();
  return new;
end;
$$;

-- L'update su impostazioni_salone è concesso colonna per colonna (0003): senza questo grant
-- nemmeno il proprietario potrebbe cambiare i contatti. La policy resta "solo il proprietario".
grant update (indirizzo, citta, telefono, whatsapp, instagram, latitudine, longitudine)
  on table public.impostazioni_salone to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Foto dei barbieri

-- Il percorso è sempre un file della cartella barbieri/ del bucket, con un nome semplice
-- (niente punti nel nome, quindi niente ".."; niente sottocartelle) e un'estensione da immagine.
alter table public.barbieri
  add constraint foto_percorso_valido check (
    foto_percorso ~ '^barbieri/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|png|webp)$'
  );

comment on column public.barbieri.foto_percorso is
  'Percorso della foto nel bucket salone-pubblico, es. barbieri/3f2a9c.webp. Ogni foto nuova ha un '
  'nome nuovo: la cache di Cloudflare sui percorsi pubblici non si svuota da sola.';

-- Bucket pubblico: chiunque legge un file conoscendone il percorso (/storage/v1/object/public/…
-- e /storage/v1/render/image/public/…), ma senza una policy select nessun visitatore può
-- elencare i file. Tipo e misura li controlla il servizio Storage, non Postgres.
-- La tabella storage.buckets esiste solo dopo le migrazioni del servizio Storage: con la CLI le
-- applica già "db start"; in produzione migrazioni.sh va lanciato con lo stack avviato.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise exception 'Manca lo schema storage: avvia prima il servizio Storage, poi le migrazioni';
  end if;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('salone-pubblico', 'salone-pubblico', true, 5 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Percorso ammesso per una foto di barbiere (stessa regola del controllo su barbieri).
create function private.percorso_foto_barbiere_valido(percorso text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(percorso ~ '^barbieri/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|png|webp)$', false);
$$;

revoke all on function private.percorso_foto_barbiere_valido(text) from public;
grant execute on function private.percorso_foto_barbiere_valido(text) to authenticated;

-- Solo il proprietario carica e cancella, solo nella cartella barbieri/ e solo con un nome e
-- un'estensione ammessi; mai una foto ancora in uso. Nessuna policy update: un file non si sovrascrive (upsert rifiutato),
-- ogni foto nuova ha un nome nuovo. La select del proprietario serve al servizio Storage per
-- caricare e cancellare (insert e delete con returning) e al gestionale per elencare le foto.
create policy "salone-pubblico: il proprietario vede le foto"
on storage.objects for select to authenticated
using (bucket_id = 'salone-pubblico' and (select private.e_proprietario()));

create policy "salone-pubblico: il proprietario carica le foto dei barbieri"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'salone-pubblico'
  and (select private.e_proprietario())
  and private.percorso_foto_barbiere_valido(name)
);

create policy "salone-pubblico: il proprietario cancella le foto dei barbieri"
on storage.objects for delete to authenticated
using (
  bucket_id = 'salone-pubblico'
  and (select private.e_proprietario())
  and name like 'barbieri/%'
  -- Una foto ancora indicata da un barbiere non si cancella: prima si cambia foto_percorso.
  and not exists (select 1 from public.barbieri b where b.foto_percorso = name)
);
