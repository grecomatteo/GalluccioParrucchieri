-- 0105 · Registrazione: età minima, foto di Google e testo del consenso (revisione privacy, tappa 6).

-- ---------------------------------------------------------------------------------------------
-- Età minima (T1-11, cambiata il 28/12/2026)

-- La data di nascita resta facoltativa. Ma se è scritta e dice meno di 14 anni, il salone lo sa: la
-- registrazione si ferma, e un account che c'è già non può salvarla. Vale per ogni strada (app, API,
-- Auth), quindi sta sulla tabella. "Oggi" è quello del salone. Chi compie 14 anni oggi può; chi è
-- nato il 29 febbraio, dal primo marzo se l'anno non è bisestile. Le date future le rifiuta già il
-- vincolo della tabella, con il suo errore.
create function private.controlla_eta_minima()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  oggi date := (now() at time zone coalesce((select i.fuso_orario from public.impostazioni_salone i), 'UTC'))::date;
begin
  if tg_op = 'UPDATE' and new.data_nascita is not distinct from old.data_nascita then
    return new;
  end if;
  -- Il vincolo conta i giorni con `current_date` (UTC): stesso metro, o tra mezzanotte e le due la
  -- data di domani avrebbe due errori diversi.
  if new.data_nascita <= least(oggi, current_date) and new.data_nascita > (oggi - interval '14 years')::date then
    perform private.rifiuta('eta_minima', 'Per avere un account servono almeno 14 anni');
  end if;
  return new;
end;
$$;

revoke all on function private.controlla_eta_minima() from public, anon, authenticated;

create trigger controlla_eta_minima
before insert or update of data_nascita on public.profili
for each row
when (new.data_nascita is not null)
execute function private.controlla_eta_minima();

-- ---------------------------------------------------------------------------------------------
-- La foto del profilo di Google non si conserva

-- Auth copia nell'account e nell'identità tutto ciò che il fornitore manda, anche l'indirizzo della
-- foto (`picture`, `avatar_url`). L'app non la usa: tenerla sarebbe un dato in più senza uno scopo
-- (GDPR art. 5.1.c). Auth la riscrive a ogni accesso, quindi si toglie a ogni scrittura. Le altre
-- chiavi (nome, email, codice dell'account) restano: servono all'accesso.
create function private.togli_foto_dai_metadati()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - array['picture', 'avatar_url'];
  return new;
end;
$$;

create function private.togli_foto_dall_identita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.identity_data := new.identity_data - array['picture', 'avatar_url'];
  return new;
end;
$$;

revoke all on function private.togli_foto_dai_metadati() from public, anon, authenticated;
revoke all on function private.togli_foto_dall_identita() from public, anon, authenticated;

create trigger togli_foto_dai_metadati
before insert or update of raw_user_meta_data on auth.users
for each row
when (jsonb_typeof(new.raw_user_meta_data) = 'object'
      and new.raw_user_meta_data ?| array['picture', 'avatar_url'])
execute function private.togli_foto_dai_metadati();

create trigger togli_foto_dall_identita
before insert or update of identity_data on auth.identities
for each row
when (jsonb_typeof(new.identity_data) = 'object'
      and new.identity_data ?| array['picture', 'avatar_url'])
execute function private.togli_foto_dall_identita();

-- Gli account che ci sono già.
update auth.users
set raw_user_meta_data = raw_user_meta_data - array['picture', 'avatar_url']
where jsonb_typeof(raw_user_meta_data) = 'object'
  and raw_user_meta_data ?| array['picture', 'avatar_url'];
update auth.identities
set identity_data = identity_data - array['picture', 'avatar_url']
where jsonb_typeof(identity_data) = 'object'
  and identity_data ?| array['picture', 'avatar_url'];

-- ---------------------------------------------------------------------------------------------
-- Il testo nuovo della registrazione: dice che si può smettere, prima di spuntare (GDPR art. 7.3).
insert into private.testi_consensi (consenso, versione)
values ('promozioni', 3);
