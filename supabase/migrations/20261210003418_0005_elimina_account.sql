-- 0005 · Eliminazione dell'account dall'app (richiesta da App Store e Google Play, e dal GDPR)
-- Il cliente cancella da solo il proprio account: gli appuntamenti futuri si annullano (l'orario
-- torna libero), l'account e il profilo spariscono, gli appuntamenti passati restano al salone
-- senza più alcun collegamento alla persona (cliente_id vuoto).
-- Lo staff (proprietario, barbieri) non si cancella dall'app: lo fa il server, per non lasciare
-- il salone senza proprietario per sbaglio.

create function public.elimina_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;

  if exists (select 1 from public.ruoli_utente where utente_id = utente) then
    raise exception 'Gli account dello staff si eliminano dal salone, non dall''app'
      using errcode = 'P0001', hint = 'account_staff';
  end if;

  update public.appuntamenti
  set stato = 'annullato'
  where cliente_id = utente
    and stato = 'prenotato'
    and lower(periodo) > now();

  update public.appuntamenti
  set nome_cliente = null, telefono_cliente = null, note = ''
  where cliente_id = utente;

  -- Il registro degli accessi di Auth non è collegato all'account e conserva l'email: si pulisce.
  delete from auth.audit_log_entries where payload ->> 'actor_id' = utente::text;

  -- Cancella l'account: a cascata sessioni, identità (Google, Apple) e profilo;
  -- negli appuntamenti cliente_id diventa vuoto.
  delete from auth.users where id = utente;
end;
$$;

comment on function public.elimina_account() is
  'Il cliente elimina il proprio account e i suoi dati personali. Dopo, l''app chiude la sessione.';

revoke all on function public.elimina_account() from public, anon;
grant execute on function public.elimina_account() to authenticated;
