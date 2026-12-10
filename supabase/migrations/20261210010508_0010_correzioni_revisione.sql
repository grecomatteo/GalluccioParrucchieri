-- 0010 · Correzioni della revisione critica delle fondamenta
-- Ogni blocco rimanda al problema del report (handoff/fondamenta-backend/REVISIONE.md).

-- R-02 · Un cliente non può avere due appuntamenti attivi sovrapposti, neanche con barbieri
-- diversi: una persona non sta su due poltrone. Come per i barbieri, il vincolo regge anche con
-- prenotazioni simultanee e dà l'errore 23P01. Chi non ha account (cliente_id vuoto) è escluso.
alter table public.appuntamenti
  add constraint niente_sovrapposizioni_cliente exclude using gist (
    cliente_id with =,
    periodo with &&
  ) where (stato <> 'annullato' and cliente_id is not null);

-- Prepara e controlla un nuovo appuntamento (sostituisce la versione della 0004).
-- R-04 · Salta i controlli solo chi non arriva dall'API come utente (server, SQL dal salone) o il
-- proprietario. Prima bastava un utente vuoto: un token "authenticated" senza utente sarebbe
-- passato per il salone. Ora un token così è respinto.
-- R-03 · L'inizio del cliente deve cadere sul minuto esatto: un inizio come 10:00:00.4 passava
-- il controllo del passo e occupava sia le 10:00 sia le 10:30.
create or replace function private.prepara_appuntamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.servizi;
  imp public.impostazioni_salone;
  utente uuid := (select auth.uid());
  inizio timestamptz := lower(new.periodo);
  fine timestamptz;
  inizio_locale timestamp;
  fine_locale timestamp;
  inizio_fascia time;
begin
  select * into s from public.servizi where id = new.servizio_id;
  select * into imp from public.impostazioni_salone;

  if imp.id is null then
    raise exception 'Impostazioni del salone mancanti' using errcode = 'P0001';
  end if;
  if s.id is null then
    perform private.rifiuta('servizio_non_disponibile', 'Servizio inesistente');
  end if;

  new.creato_da := utente;
  new.creato_il := now();
  new.aggiornato_il := now();
  new.annullato_il := null;
  if new.prezzo_centesimi is null then
    new.prezzo_centesimi := s.prezzo_centesimi;
  end if;
  if upper(new.periodo) is null and inizio is not null then
    new.periodo := tstzrange(inizio, inizio + make_interval(mins => s.durata_minuti), '[)');
  end if;

  -- Il salone (proprietario, o chi agisce lato server senza passare dall'API come utente)
  -- inserisce liberamente: niente controlli di orario, così può gestire eccezioni.
  -- I vincoli sulle sovrapposizioni valgono comunque.
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated'
     or (select private.e_proprietario()) then
    return new;
  end if;

  -- Da qui: prenotazione del cliente dall'app.
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if inizio is null then
    perform private.rifiuta('orario_non_valido', 'Manca l''orario');
  end if;
  fine := inizio + make_interval(mins => s.durata_minuti);
  new.cliente_id := utente;
  new.nome_cliente := null;
  new.telefono_cliente := null;
  new.stato := 'prenotato';
  new.prezzo_centesimi := s.prezzo_centesimi;
  new.periodo := tstzrange(inizio, fine, '[)');

  if not s.attivo or not exists (
    select 1
    from public.barbieri b
    join public.barbieri_servizi bs on bs.barbiere_id = b.id
    where b.id = new.barbiere_id and b.attivo and bs.servizio_id = s.id
  ) then
    perform private.rifiuta('servizio_non_disponibile', 'Questo barbiere non fa questo servizio');
  end if;

  if inizio <= now() then
    perform private.rifiuta('nel_passato', 'L''orario è già passato');
  end if;
  if inizio > now() + make_interval(days => imp.giorni_prenotabili) then
    perform private.rifiuta('troppo_avanti', 'Non si può ancora prenotare così avanti');
  end if;

  inizio_locale := inizio at time zone imp.fuso_orario;
  fine_locale := fine at time zone imp.fuso_orario;

  -- La fascia oraria del barbiere che contiene tutto l'appuntamento.
  select o.inizio into inizio_fascia
  from public.orari_settimanali o
  where o.barbiere_id = new.barbiere_id
    and o.giorno_settimana = extract(isodow from inizio_locale)
    and o.inizio <= inizio_locale::time
    and o.fine >= fine_locale::time;

  if inizio_fascia is null or fine_locale::date <> inizio_locale::date then
    perform private.rifiuta('fuori_orario', 'Il barbiere non lavora in questo orario');
  end if;

  -- Gli orari partono dall'inizio della fascia, ogni passo_minuti (es. 9:00, 9:15, 9:30),
  -- al minuto esatto: niente secondi né frazioni.
  if inizio <> date_trunc('minute', inizio)
     or (extract(epoch from (inizio_locale::time - inizio_fascia))::integer % (imp.passo_minuti * 60)) <> 0 then
    perform private.rifiuta('orario_non_valido', 'Orario non previsto');
  end if;

  if exists (
    select 1
    from public.chiusure c
    where (c.barbiere_id is null or c.barbiere_id = new.barbiere_id)
      and c.periodo && new.periodo
  ) then
    perform private.rifiuta('chiuso', 'Il salone o il barbiere è chiuso in questo orario');
  end if;

  -- Un solo appuntamento futuro per servizio (proposta dei requisiti): evita i doppioni.
  -- Il lock serializza le prenotazioni dello stesso cliente.
  perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  if exists (
    select 1
    from public.appuntamenti a
    where a.cliente_id = new.cliente_id
      and a.servizio_id = new.servizio_id
      and a.stato = 'prenotato'
      and upper(a.periodo) > now()
  ) then
    perform private.rifiuta('gia_prenotato', 'Hai già un appuntamento per questo servizio');
  end if;

  return new;
end;
$$;

-- R-05 · Il consenso alle promozioni lo DÀ solo il cliente, ma chi può modificare il profilo
-- (il proprietario, il server) può registrarne la REVOCA, per esempio chiesta a voce al banco o
-- per email: il GDPR vuole che revocare sia sempre facile. La data resta una prova valida.
create or replace function private.profilo_prima_di_aggiornare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.aggiornato_il := now();
  if new.consenso_promozioni is distinct from old.consenso_promozioni then
    if new.consenso_promozioni and old.id is distinct from (select auth.uid()) then
      raise exception 'Il consenso alle promozioni lo dà solo il cliente'
        using errcode = 'insufficient_privilege';
    end if;
    new.consenso_promozioni_il := now();
  end if;
  if new.data_nascita is not null and new.data_nascita > current_date then
    raise exception 'La data di nascita non può essere nel futuro'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
