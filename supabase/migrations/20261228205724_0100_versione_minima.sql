-- 0100 · Versione minima dell'app per iPhone e Android (tappa 6, PR 1).
--
-- L'app la legge insieme ai contatti del salone, senza una richiesta in più: sotto il minimo mostra
-- "Aggiorna l'app" con il pulsante dello store. Il sito non ha versione minima.
--
-- Un minimo sbagliato chiude fuori tutti: per questo il database accetta solo un minimo non più alto
-- dell'ultima versione dichiarata pubblicata in quello store, e solo se sa dove mandare chi aggiorna.
-- La cambia chi gestisce il server (docs/guida/produzione.md): nessun permesso di scrittura, nemmeno
-- al proprietario, perché l'update su questa tabella è concesso colonna per colonna.

alter table public.impostazioni_salone
  add column ios_versione_minima text,
  add column ios_versione_pubblicata text,
  add column ios_store text check (
    length(ios_store) <= 200
    and ios_store ~ '^https://apps\.apple\.com/([a-z]{2}/)?app/([a-z0-9-]+/)?id[0-9]{6,12}$'),
  add column android_versione_minima text,
  add column android_versione_pubblicata text,
  add column android_store text check (
    length(android_store) <= 200
    and android_store ~ '^https://play\.google\.com/store/apps/details\?id=[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$'),
  -- Tre numeri senza zeri davanti, confrontati come numeri: 1.10.0 viene dopo 1.9.0. Il case, e non due
  -- vincoli, perché la conversione in numeri si fa solo dopo aver controllato il formato.
  add constraint ios_versione_minima_pubblicata check (
    case
      when not (coalesce(ios_versione_minima, '0.0.0') ~ '^(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}$'
                and coalesce(ios_versione_pubblicata, '0.0.0') ~ '^(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}$') then false
      when ios_versione_minima is null then true
      when ios_versione_pubblicata is null or ios_store is null then false
      else string_to_array(ios_versione_minima, '.')::integer[] <= string_to_array(ios_versione_pubblicata, '.')::integer[]
    end),
  add constraint android_versione_minima_pubblicata check (
    case
      when not (coalesce(android_versione_minima, '0.0.0') ~ '^(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}$'
                and coalesce(android_versione_pubblicata, '0.0.0') ~ '^(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}$') then false
      when android_versione_minima is null then true
      when android_versione_pubblicata is null or android_store is null then false
      else string_to_array(android_versione_minima, '.')::integer[] <= string_to_array(android_versione_pubblicata, '.')::integer[]
    end);

comment on column public.impostazioni_salone.ios_versione_minima is
  '0100: sotto questa versione l''app per iPhone chiede di aggiornare; null = nessuna. Solo dal server.';
comment on column public.impostazioni_salone.ios_versione_pubblicata is
  '0100: ultima versione scaricabile dall''App Store, dichiarata da chi pubblica: il minimo non la supera.';
comment on column public.impostazioni_salone.ios_store is
  '0100: scheda nell''App Store, aperta da "Aggiorna l''app".';
comment on column public.impostazioni_salone.android_versione_minima is
  '0100: sotto questa versione l''app per Android chiede di aggiornare; null = nessuna. Solo dal server.';
comment on column public.impostazioni_salone.android_versione_pubblicata is
  '0100: ultima versione scaricabile da Google Play, dichiarata da chi pubblica: il minimo non la supera.';
comment on column public.impostazioni_salone.android_store is
  '0100: scheda in Google Play, aperta da "Aggiorna l''app".';
