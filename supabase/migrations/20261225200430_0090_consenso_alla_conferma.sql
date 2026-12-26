-- 0090: il consenso alle novità riparte da spento quando l'indirizzo viene confermato (tappa 5, T5-01).
--
-- Chiunque può registrare l'indirizzo di un altro con la spunta accesa. Se poi il titolare lo conferma,
-- con il codice o con "Password dimenticata", quel consenso diventerebbe suo senza che abbia scelto
-- niente. Il database non può distinguere i due casi, quindi il consenso nato prima della conferma non
-- vale mai: si spegne nella stessa transazione della conferma, anche se subito dopo cade la rete.
-- L'app, con la persona ormai dentro, lo riaccende con public.cambia_consenso se la spunta è la sua.
--
-- Per Google e Apple resta private.togli_consenso_mai_confermato (0080): lì il fornitore si aggancia
-- all'account prima della conferma.

create function private.togli_consenso_alla_conferma()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('galluccio.origine_consenso', 'registrazione', true);
  update public.profili p
  set consenso_promozioni = false
  where p.id = new.id and p.consenso_promozioni;
  perform set_config('galluccio.origine_consenso', '', true);
  return null;
end;
$$;

revoke all on function private.togli_consenso_alla_conferma() from public, anon, authenticated;

-- Solo la prima conferma: un cambio di indirizzo parte da una data già piena e non tocca la scelta.
create trigger togli_consenso_alla_conferma
after update of email_confirmed_at on auth.users
for each row
when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function private.togli_consenso_alla_conferma();
