-- T1-18 (revisione delle schermate di accesso, M5): i dati della registrazione non restano nei
-- metadati dell'account dopo la copia nel profilo.
--
-- Con email e password l'app manda nome, cognome, data di nascita e consenso ad Auth come
-- metadati; il trigger della 0002 li copia nel profilo. La copia nei metadati restava per sempre:
-- se il cliente poi correggeva la data di nascita o toglieva il consenso, il valore vecchio
-- restava (GDPR art. 5, esattezza e minimizzazione) e viaggiava in ogni token di accesso
-- (user_metadata). Da qui il profilo è l'unico posto dove stanno.
--
-- Si tolgono solo le chiavi che l'app scrive (nome, cognome, data_nascita, consenso_promozioni). Quelle di Google e Apple (given_name, full_name,
-- picture, email_verified, ...) le riscrive Auth a ogni accesso con il fornitore: toglierle non
-- servirebbe; il profilo le usa solo come valori iniziali.

-- Ogni scrittura dei metadati (Auth che salva l'utente, il cliente con updateUser, l'admin) perde
-- le chiavi della registrazione. Così nessuna strada le riporta, nemmeno Auth che riscrive i
-- metadati che aveva in memoria dalla registrazione.
-- security definer: le scritture arrivano soprattutto da Auth, che si collega con un suo ruolo
-- (supabase_auth_admin) senza accesso allo schema private (trovato dalla prova con Auth vero).
create function private.togli_metadati_registrazione()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni'];
  return new;
end;
$$;

create trigger togli_metadati_registrazione
before update of raw_user_meta_data on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni'])
execute function private.togli_metadati_registrazione();

-- Alla registrazione: prima crea_profilo (0002) copia i dati nel profilo, poi questo trigger li
-- toglie dall'account. I trigger after dello stesso evento partono in ordine di nome:
-- crea_profilo_alla_registrazione viene prima di svuota_metadati_registrazione.
create function private.svuota_metadati_registrazione()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update auth.users
  set raw_user_meta_data = raw_user_meta_data - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni']
  where id = new.id;
  return null;
end;
$$;

create trigger svuota_metadati_registrazione
after insert on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni'])
execute function private.svuota_metadati_registrazione();

-- Gli account già registrati: si svuotano ora. Il profilo ha già i valori (e quelli corretti dal
-- cliente dopo la registrazione).
update auth.users
set raw_user_meta_data = raw_user_meta_data - array['nome', 'cognome', 'data_nascita', 'consenso_promozioni']
where jsonb_typeof(raw_user_meta_data) = 'object'
  and raw_user_meta_data ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni'];

revoke all on function array['nome', 'cognome', 'data_nascita', 'consenso_promozioni'] from public, anon, authenticated;
revoke all on function private.togli_metadati_registrazione() from public, anon, authenticated;
revoke all on function private.svuota_metadati_registrazione() from public, anon, authenticated;
