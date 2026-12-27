-- 0093 · La storia dei consensi porta solo versioni del testo pubblicate (0.5.0-P1, T5-02).
--
-- La storia (0080) è la prova del consenso: insieme ai testi dell'app dice che cosa la persona aveva
-- davanti (GDPR art. 7.1). La versione la dichiara l'app, e chiamando la funzione a mano se ne poteva
-- scrivere una mai esistita. Adesso:
--
-- - private.testi_consensi elenca le versioni pubblicate. Un testo nuovo nell'app vuole qui la sua
--   riga, in una migrazione che si rilascia prima dell'app; un test confronta i due elenchi.
-- - Accendere con una versione che non c'è si rifiuta. Spegnere mai: la revoca deve essere facile
--   quanto il consenso (art. 7.3), quindi passa e la versione resta non dichiarata.
-- - Alla registrazione una versione che non c'è non ferma niente: resta non dichiarata, come già
--   quella malformata.

create table private.testi_consensi (
  consenso text not null check (consenso in ('promozioni', 'abitudini')),
  versione smallint not null check (versione > 0),
  primary key (consenso, versione)
);

comment on table private.testi_consensi is
  'Versioni pubblicate dei testi con cui si chiedono i consensi (0093). Le parole sono in src/lib/consensi/testi.ts.';
alter table private.testi_consensi enable row level security;
revoke all on table private.testi_consensi from public, anon, authenticated, service_role;

insert into private.testi_consensi (consenso, versione)
values ('promozioni', 1), ('promozioni', 2), ('abitudini', 1), ('abitudini', 2);

-- Le righe con una versione inventata tornano "non dichiarata": il consenso e la data restano.
update private.registro_consensi r
set testo = null
where r.testo is not null
  and not exists (
    select 1 from private.testi_consensi t where t.consenso = r.consenso and t.versione = r.testo
  );

-- La regola vale da qualunque strada si scriva, e una versione usata non si può togliere dall'elenco.
alter table private.registro_consensi
  add constraint registro_consensi_testo_pubblicato
  foreign key (consenso, testo) references private.testi_consensi (consenso, versione);

comment on column private.registro_consensi.testo is
  'Versione del testo mostrato, tra quelle di private.testi_consensi; vuota = non dichiarata.';

-- La versione se è pubblicata per quel consenso, altrimenti niente.
create function private.testo_pubblicato(quale text, dichiarata smallint)
returns smallint
language sql
stable
set search_path = ''
as $$
  select t.versione from private.testi_consensi t where t.consenso = quale and t.versione = dichiarata
$$;

revoke all on function private.testo_pubblicato(text, smallint) from public, anon, authenticated;

-- Come la 0080, con la versione controllata.
create or replace function private.annota_consensi()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  da text := nullif(current_setting('galluccio.origine_consenso', true), '');
  versione smallint := nullif(current_setting('galluccio.testo_consenso', true), '')::smallint;
begin
  if tg_op = 'INSERT' then
    insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
    values (new.id, 'promozioni', new.consenso_promozioni,
            coalesce(new.consenso_promozioni_il, clock_timestamp()), 'registrazione',
            private.testo_pubblicato('promozioni', versione));
    -- La registrazione non lo accende mai; se lo facesse il server, non resterebbe senza traccia.
    if new.consenso_abitudini then
      insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
      values (new.id, 'abitudini', true, coalesce(new.consenso_abitudini_il, clock_timestamp()), 'registrazione',
              private.testo_pubblicato('abitudini', versione));
    end if;
    return null;
  end if;

  da := coalesce(da, case when new.id = (select auth.uid()) then 'app' else 'salone' end);
  if new.consenso_promozioni is distinct from old.consenso_promozioni then
    insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
    values (new.id, 'promozioni', new.consenso_promozioni, new.consenso_promozioni_il, da,
            private.testo_pubblicato('promozioni', versione));
  end if;
  if new.consenso_abitudini is distinct from old.consenso_abitudini then
    insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
    values (new.id, 'abitudini', new.consenso_abitudini, new.consenso_abitudini_il, da,
            private.testo_pubblicato('abitudini', versione));
  end if;
  return null;
end;
$$;

-- Come la 0080, con il rifiuto di una versione mai pubblicata quando si accende.
create or replace function public.cambia_consenso(quale text, valore boolean, testo smallint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
  risposta jsonb;
begin
  if utente is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if quale is null or quale not in ('promozioni', 'abitudini') or valore is null or testo < 1
     or (valore and testo is not null and private.testo_pubblicato(quale, testo) is null) then
    perform private.rifiuta('parametri_non_validi', 'Richiesta non valida');
  end if;

  perform set_config('galluccio.origine_consenso', 'app', true);
  perform set_config('galluccio.testo_consenso', coalesce(testo::text, ''), true);
  update public.profili p
  set consenso_promozioni = case when quale = 'promozioni' then valore else p.consenso_promozioni end,
      consenso_abitudini = case when quale = 'abitudini' then valore else p.consenso_abitudini end
  where p.id = utente
  returning jsonb_build_object(
    'promozioni', p.consenso_promozioni, 'promozioni_il', p.consenso_promozioni_il,
    'abitudini', p.consenso_abitudini, 'abitudini_il', p.consenso_abitudini_il)
  into risposta;
  perform set_config('galluccio.origine_consenso', '', true);
  perform set_config('galluccio.testo_consenso', '', true);

  -- Token valido ma account che non c'è più (eliminato nel frattempo).
  if risposta is null then
    raise exception 'Account non trovato' using errcode = '42501';
  end if;
  return risposta;
end;
$$;

comment on function public.cambia_consenso(text, boolean, smallint) is
  '0093: accende o spegne un proprio consenso (promozioni, abitudini) con la versione del testo mostrato, tra quelle pubblicate. Errori: parametri_non_validi, serve_il_primo_consenso.';
