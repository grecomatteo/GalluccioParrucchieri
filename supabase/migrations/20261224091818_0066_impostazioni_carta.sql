-- 0066 · Impostazioni della carta fedeltà (tappa 4, PR 7).
--
-- Il proprietario cambia timbri, sconto, testo del premio, giorni per confermare e ora del
-- promemoria. Le colonne sono della 0053, senza grant di scrittura: si passa solo da qui, perché
-- abbassare il numero di timbri fa nascere i premi di chi ci arriva.

-- Gli annunci dei premi (0065) si scrivono per istruzione e non per riga: abbassando il numero di
-- timbri ne nascono anche migliaia insieme.
create or replace function private.accoda_premio_pronto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quando timestamptz := private.fuori_silenzio(now() + interval '10 minutes');
begin
  insert into private.coda_notifiche (destinatario_id, tipo, canale, premio_id, invia_dopo, previsto_il)
  select c.cliente_id, 'premio_pronto', 'push', n.id, quando, quando
  from nuovi n join public.carte c on c.id = n.carta_id
  where n.stato = 'pronto' and c.cliente_id is not null;
  return null;
end;
$$;

drop trigger accoda_premio_pronto on public.premi;
create trigger accoda_premio_pronto
after insert on public.premi
referencing new table as nuovi
for each statement
execute function private.accoda_premio_pronto();

-- Le regole di private.regola_premi (0053) per tutte le carte arrivate al numero di timbri, in una
-- passata sola: un premio per carta, il resto si perde (T4-01). Una per una, con 8.000 carte, erano
-- 13 secondi con la serratura presa. Se cambia una, cambia l'altra: il test 0066 le confronta.
-- Chi ha già un premio pronto non ha timbri sulla carta: qui non arriva mai. Va chiamata con la
-- serratura del numero di timbri in esclusiva.
create function private.regola_premi_tutte(out nati integer, out persi integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.carte c, public.impostazioni_salone i
  where c.timbri >= i.carta_timbri order by c.id for no key update of c;

  with piene as (
    select c.id, c.timbri - i.carta_timbri as di_troppo, i.carta_timbri, i.carta_sconto_percento, i.carta_premio_testo
    from public.carte c, public.impostazioni_salone i
    where c.timbri >= i.carta_timbri
  ), nuovi as (
    insert into public.premi (carta_id, sconto_percento, testo, timbri_spesi)
    select p.id, p.carta_sconto_percento, p.carta_premio_testo, p.carta_timbri from piene p order by p.id
    returning id, carta_id, timbri_spesi
  ), righe as (
    insert into private.movimenti_carta (carta_id, tipo, quantita, premio_id)
    select n.carta_id, m.tipo, m.quantita, n.id
    from nuovi n join piene p on p.id = n.carta_id
    cross join lateral (values ('carta_piena', -n.timbri_spesi::integer, 1), ('persi', -p.di_troppo, 2)) m (tipo, quantita, ordine)
    where m.quantita <> 0
    order by n.carta_id, m.ordine
  ), svuotate as (
    update public.carte c set timbri = 0, aggiornata_il = now() from piene p where c.id = p.id
    returning p.di_troppo
  )
  select count(*), coalesce(sum(s.di_troppo), 0) into nati, persi from svuotate s;
end;
$$;
revoke all on function private.regola_premi_tutte() from public, anon, authenticated;

create function public.salva_carta_fedelta(
  timbri integer,
  sconto_percento integer,
  premio_testo text,
  giorni_conferma integer,
  ora_promemoria time,
  versione timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  testo text := btrim(premio_testo, ' ' || chr(160));
  nuova timestamptz;
  nati integer;
  persi integer;
begin
  perform private.solo_proprietario();
  if timbri is null or timbri not between 4 and 12 then
    perform private.rifiuta('timbri_non_validi', 'I timbri vanno da 4 a 12');
  end if;
  if sconto_percento is null or sconto_percento not between 5 and 50 then
    perform private.rifiuta('sconto_non_valido', 'Lo sconto va dal 5 al 50 per cento');
  end if;
  if testo is null or char_length(testo) not between 3 and 80 then
    perform private.rifiuta('premio_non_valido', 'Il testo del premio va da 3 a 80 caratteri');
  end if;
  if giorni_conferma is null or giorni_conferma not between 1 and 30 then
    perform private.rifiuta('giorni_non_validi', 'I giorni per confermare vanno da 1 a 30');
  end if;
  -- "24:00" per Postgres è un'ora valida, ma è già il giorno dopo.
  if ora_promemoria is null or extract(second from ora_promemoria) <> 0 or ora_promemoria = '24:00' then
    perform private.rifiuta('ora_non_valida', 'L''ora del promemoria non è valida');
  end if;

  -- L'account che si sta eliminando aspetta, e il ruolo si ricontrolla dopo l'attesa.
  perform private.blocca_staff();
  perform private.solo_proprietario();
  -- In esclusiva e prima di ogni carta: chi dà timbri aspetta, poi legge il numero nuovo.
  perform private.blocca_numero_timbri(true);

  begin
    update public.impostazioni_salone i
    set carta_timbri = timbri, carta_sconto_percento = sconto_percento, carta_premio_testo = testo,
        giorni_conferma = salva_carta_fedelta.giorni_conferma, ora_promemoria_conferma = ora_promemoria
    where i.aggiornato_il = versione
    returning i.aggiornato_il into nuova;
  exception when check_violation then
    -- Resta solo il testo: caratteri di controllo o invisibili (vincolo carta_premio_testo_valido).
    perform private.rifiuta('premio_non_valido', 'Il testo del premio ha caratteri non validi');
  end;
  if nuova is null then
    perform private.rifiuta('impostazioni_cambiate', 'Le impostazioni sono cambiate nel frattempo: ricontrolla');
  end if;

  select g.nati, g.persi into nati, persi from private.regola_premi_tutte() g;

  return jsonb_build_object('versione', nuova, 'premi_nati', nati, 'timbri_persi', persi);
end;
$$;

-- Cosa succederebbe con questo numero di timbri, da mostrare prima di salvare. È una fotografia: se
-- intanto qualcuno prende un timbro il conto vero è quello di salva_carta_fedelta.
create function public.anteprima_carta_fedelta(timbri integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.solo_proprietario();
  if timbri is null or timbri not between 4 and 12 then
    perform private.rifiuta('timbri_non_validi', 'I timbri vanno da 4 a 12');
  end if;
  return (
    select jsonb_build_object(
      'con_app', count(*) filter (where c.cliente_id is not null),
      'senza_app', count(*) filter (where c.cliente_id is null),
      'timbri_persi', coalesce(sum(c.timbri - anteprima_carta_fedelta.timbri), 0))
    from public.carte c where c.timbri >= anteprima_carta_fedelta.timbri
  );
end;
$$;

revoke all on function public.salva_carta_fedelta(integer, integer, text, integer, time, timestamptz),
  public.anteprima_carta_fedelta(integer) from public, anon;
grant execute on function public.salva_carta_fedelta(integer, integer, text, integer, time, timestamptz),
  public.anteprima_carta_fedelta(integer) to authenticated;
