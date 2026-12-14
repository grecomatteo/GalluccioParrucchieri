-- 0046 · Eliminazione dell'account senza stallo contro gli update del salone su più appuntamenti.
--
-- Lo stallo raro di db:stress (scenario "postino, proprietario ed eliminazione dell'account
-- insieme", 1 giro su 5): il proprietario annulla con un update solo tutti gli appuntamenti di un
-- cliente mentre il cliente elimina l'account. I due update bloccano le stesse righe, ognuno
-- nell'ordine del proprio piano: scansione sequenziale (ordine fisico delle righe) o indice
-- (niente_sovrapposizioni_cliente, appuntamenti_cliente_idx), e il piano dentro cancella_account è
-- quello generico della funzione. Se gli ordini sono diversi e le corse si incrociano: 40P01.
-- Riprodotto ogni volta forzando l'incrocio (scripts/stress-notifiche.js, punto 3b).
--
-- Le funzioni del salone non c'entrano: bloccano il profilo del cliente per primo (for key share),
-- e l'eliminazione lo blocca for update, quindi si mettono in fila. Resta l'update diretto, che la
-- policy "il proprietario modifica" permette e che non segue nessun ordine. Correzione: chi elimina
-- l'account, dopo profilo e telefoni, blocca tutte le righe del cliente con nowait. Se una è già
-- presa, il tentativo si annulla (il blocco begin/exception rilascia anche le righe prese fin lì),
-- aspetta un attimo e riprova: mentre aspetta non tiene nessun appuntamento, quindi chi ha l'altra
-- riga finisce e nessuno resta in cerchio. Dopo circa un secondo di tentativi aspetta e basta, in
-- ordine di id (un update del salone che tiene le righe così a lungo non è una corsa).
--
-- Nuove righe del cliente non possono arrivare nel frattempo: un appuntamento nuovo o un
-- cliente_id cambiato verso di lui controlla il profilo (chiave esterna), che è bloccato.
--
-- Ordine dei lock dell'eliminazione, ora: profilo (for update) → telefoni (for update, in ordine
-- di id) → tutti i suoi appuntamenti (nowait con riprova) → coda e il resto (0025).

create function private.blocca_appuntamenti_cliente(utente uuid)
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
      perform 1 from public.appuntamenti a
      where a.cliente_id = utente
      order by a.id
      for no key update nowait;
      return;
    exception when lock_not_available then
      tentativo := tentativo + 1;
      -- 5, 10, 15 … ms: circa un secondo in tutto con 19 attese.
      exit when tentativo >= 20;
      perform pg_sleep(0.005 * tentativo);
    end;
  end loop;
  perform 1 from public.appuntamenti a
  where a.cliente_id = utente
  order by a.id
  for no key update;
end;
$$;

comment on function private.blocca_appuntamenti_cliente(uuid) is
  '0046: blocca tutti gli appuntamenti di un cliente senza tenerne nessuno mentre aspetta (nowait con riprova). Solo dopo il profilo bloccato.';
revoke all on function private.blocca_appuntamenti_cliente(uuid) from public, anon, authenticated;

-- Come la 0025, con gli appuntamenti bloccati subito dopo i telefoni.
create or replace function private.cancella_account(utente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ogni nuovo appuntamento per questo cliente controlla il profilo (chiave esterna) e quindi
  -- aspetta questo lock: da qui in poi nessuna prenotazione sua può arrivare di nascosto.
  -- Spostamenti e disdette bloccano il profilo per primi (for key share) e aspettano anche loro.
  perform 1 from public.profili where id = utente for update;

  -- Poi i telefoni, prima di toccare appuntamenti e coda (D-01): il postino blocca i telefoni
  -- (segna_inviata) e poi la riga della coda; qui la riga della coda si blocca annullando gli
  -- appuntamenti, quindi i telefoni vanno presi prima.
  perform 1 from public.dispositivi_notifiche where utente_id = utente order by id for update;

  -- Poi tutti i suoi appuntamenti, senza tenerne nessuno mentre aspetta (0046): un update del
  -- salone su più righe le blocca in un ordine qualsiasi.
  perform private.blocca_appuntamenti_cliente(utente);

  update public.appuntamenti
  set stato = 'annullato', motivo_annullamento = 'account_eliminato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  -- Nome e telefono scritti dal salone e i collegamenti tra spostamenti: dopo l'eliminazione gli
  -- appuntamenti restano solo come storico anonimo del salone, non ricollegabili tra loro.
  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, sostituisce_id = null
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple), profilo e ruoli, telefoni e
  -- coda (trigger togli_coda_del_profilo); negli appuntamenti cliente_id diventa vuoto. Il
  -- trigger della 0016 lo annota.
  delete from auth.users where id = utente;
end;
$$;

revoke all on function private.cancella_account(uuid) from public, anon, authenticated;

-- Lo stesso per l'account cancellato direttamente (dal pannello di Supabase): il trigger annulla
-- gli appuntamenti prima che il profilo sparisca. Il profilo qui è già bloccato dalla
-- cancellazione. Come la 0030, con gli appuntamenti bloccati dopo i telefoni.
create or replace function private.annulla_prima_di_cancellare_profilo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.dispositivi_notifiche where utente_id = old.id order by id for update;
  perform private.blocca_appuntamenti_cliente(old.id);

  update public.appuntamenti a
  set stato = case when a.stato = 'prenotato' and lower(a.periodo) > now()
                   then 'annullato'::public.stato_appuntamento else a.stato end,
      motivo_annullamento = case when a.stato = 'prenotato' and lower(a.periodo) > now()
                                 then 'account_eliminato'::public.motivo_annullamento
                                 else a.motivo_annullamento end,
      nome_cliente = null,
      telefono_cliente = null,
      sostituisce_id = null,
      creato_da = case when a.creato_da = old.id then null else a.creato_da end
  where a.cliente_id = old.id
    and ((a.stato = 'prenotato' and lower(a.periodo) > now())
         or a.nome_cliente is not null or a.telefono_cliente is not null
         or a.sostituisce_id is not null);

  return old;
end;
$$;
