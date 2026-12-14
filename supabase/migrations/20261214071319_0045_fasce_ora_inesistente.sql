-- Fasce che cominciano o finiscono in un'ora locale che non esiste (tappa 3, correzione della 0040).
--
-- private.fascia_istanti (0040) convertiva inizio e fine della fascia con "at time zone". Un'ora
-- locale che il cambio dell'ora salta (a Roma le 2:30 dell'ultima domenica di marzo, a
-- America/Santiago le 0:30 della prima domenica di settembre, ad Australia/Lord_Howe le 2:15 di
-- ottobre, che sposta di 30 minuti) Postgres la converte con lo scostamento di prima del salto:
-- cade dopo il salto, più avanti di ore locali vere che vengono dopo. Una fascia 0:30–1:15 a
-- Santiago diventava [4:30, 4:15) UTC e orari_liberi andava in errore ("range lower bound must be
-- less than or equal to range upper bound"); l'ha trovato la prova di robustezza con fusi a caso.
--
-- La correzione: un'ora locale che non esiste vale il primo istante in cui l'orologio la supera,
-- cioè il momento del salto. Così la fascia contiene esattamente gli istanti la cui ora locale sta
-- fra inizio e fine (0:30–1:15 a Santiago diventa 1:00–1:15, [4:00, 4:15) UTC), i due estremi
-- restano in ordine e gli orari dopo il salto restano prenotabili con la regola dei buchi.
-- Le ore che esistono, anche quelle ripetute quando l'ora torna indietro, si convertono come prima:
-- orari_liberi, trigger e agenda continuano a usare la stessa conversione.
--
-- Le altre conversioni da ora locale a istante costruiscono intervalli da mezzanotte a mezzanotte
-- (giorni interi: nessun salto dura un giorno) o partono da un istante e aggiungono la durata:
-- non possono rovesciarsi.

-- Il primo istante in cui l'orologio del fuso segna almeno p_locale. Per un'ora che esiste è la
-- conversione di sempre; per una saltata è il momento del salto, cercato minuto per minuto fra la
-- conversione con lo scostamento di dopo e quella di Postgres (al massimo la durata del salto: di
-- solito 60 o 30 minuti, e solo nei giorni del cambio).
-- In plpgsql e non in SQL: una funzione SQL con search_path fisso non viene espansa, e chiamata da
-- un'altra (fascia_istanti) ripianificava la ricerca a ogni chiamata, 25 volte più lenta della
-- conversione semplice (orari_liberi la chiama per ogni fascia di ogni barbiere e giorno).
create function private.istante_locale(p_locale timestamp, p_fuso text)
returns timestamptz
language plpgsql
immutable
set search_path = ''
as $$
declare
  i timestamptz := p_locale at time zone p_fuso;
  salto interval := (i at time zone p_fuso) - p_locale;
  t timestamptz;
begin
  if salto = interval '0' then
    return i;
  end if;
  t := i - salto;
  while (t at time zone p_fuso) < p_locale loop
    t := t + interval '1 minute';
  end loop;
  return t;
end;
$$;
revoke all on function private.istante_locale(timestamp, text) from public, anon, authenticated;

-- Come la 0040, con gli estremi convertiti da private.istante_locale (anche lei in plpgsql, per lo
-- stesso motivo).
create or replace function private.fascia_istanti(p_giorno date, p_inizio time, p_fine time, p_fuso text)
returns tstzrange
language plpgsql
immutable
set search_path = ''
as $$
begin
  return tstzrange(private.istante_locale(p_giorno + p_inizio, p_fuso),
                   private.istante_locale(p_giorno + p_fine, p_fuso), '[)');
end;
$$;
