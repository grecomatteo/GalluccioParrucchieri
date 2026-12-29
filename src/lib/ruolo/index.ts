// Il ruolo dell'account collegato, letto dal database con `mio_ruolo()` (migrazione 0030): se è
// proprietario e quale scheda di barbiere ha collegata. Luigi è tutte e due le cose. Il ruolo
// nell'app decide solo cosa mostrare (gestionale o menu del cliente): i permessi restano nel
// database (ADR 0002), che li rilegge a ogni richiesta.
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { serveCodice } from '@/lib/accesso/secondo-fattore';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

export type Ruolo = {
  proprietario: boolean;
  /** La scheda del barbiere collegata e attiva, anche per il proprietario che taglia (Luigi). */
  barbiereId: string | null;
  /** Lavora nel salone ma è entrato con la sola password: il database aspetta il codice (0103). */
  mancaCodice?: true;
};

export const nessunRuolo: Ruolo = { proprietario: false, barbiereId: null };

/** Staff è chi vede il gestionale: il proprietario o un barbiere con la scheda attiva. */
export function eStaff(ruolo: Ruolo): boolean {
  return ruolo.proprietario || ruolo.barbiereId !== null;
}

export const chiaviRuolo = {
  ruolo: (idUtente: string) => ['ruolo', idUtente] as const,
};

export async function leggiRuolo(client: ClientSupabase): Promise<Ruolo> {
  const { data, error } = await client.rpc('mio_ruolo');
  if (error) throw error;
  // Una riga sempre; nessuna riga vale "nessun ruolo", come un barbiere disattivato.
  const riga = data?.[0];
  if (!riga) return nessunRuolo;
  return {
    proprietario: riga.proprietario === true,
    barbiereId: riga.barbiere_id ?? null,
    ...(riga.manca_secondo_fattore === true ? { mancaCodice: true as const } : {}),
  };
}

/**
 * - `attesa`: si legge la sessione salvata o il ruolo, non si sa ancora;
 * - `visitatore`: nessun account collegato;
 * - `cliente` e `staff`: dal database;
 * - `codice`: lavora nel salone, ma prima deve scrivere il codice (o collegare un telefono);
 * - `errore`: il ruolo non si legge (rete assente) e non c'è una lettura di prima.
 */
export type StatoRuolo =
  | { stato: 'attesa' }
  | { stato: 'visitatore' }
  | { stato: 'codice' }
  | { stato: 'errore'; riprova: () => void }
  | { stato: 'cliente'; ruolo: Ruolo }
  | { stato: 'staff'; ruolo: Ruolo };

type Lettura = {
  data: Ruolo | undefined;
  isError: boolean;
  refetch: () => unknown;
};

/** Lo stato dalla sessione e dalla lettura del ruolo; separato dall'hook per i test. */
export function statoDelRuolo(
  sessione: { caricamento: boolean; collegato: boolean; serveCodice?: boolean },
  lettura: Lettura,
): StatoRuolo {
  if (sessione.caricamento) return { stato: 'attesa' };
  if (!sessione.collegato) return { stato: 'visitatore' };
  // Il telefono collegato si sa dalla sessione: anche senza rete non si apre il gestionale.
  if (sessione.serveCodice || lettura.data?.mancaCodice) return { stato: 'codice' };
  // Una lettura riuscita prima vale anche se la rilettura fallisce: se la rete cade con l'app
  // aperta lo staff resta nel gestionale. Il ruolo non si salva sul telefono: aperta da zero senza
  // rete, l'app non lo sa (stato `errore`).
  if (lettura.data) {
    return eStaff(lettura.data)
      ? { stato: 'staff', ruolo: lettura.data }
      : { stato: 'cliente', ruolo: lettura.data };
  }
  if (lettura.isError) return { stato: 'errore', riprova: () => void lettura.refetch() };
  return { stato: 'attesa' };
}

/**
 * Il ruolo si rilegge a ogni ritorno in primo piano (app riaperta, scheda del browser tornata
 * visibile): se Luigi toglie l'accesso a un barbiere mentre l'app è aperta, alla prossima apertura
 * il barbiere torna al menu del cliente. Non si rilegge a ogni schermata montata: le guardie dei
 * gruppi lo leggono tutte, e una richiesta a ogni cambio di scheda sarebbe solo rete sprecata.
 */
export function useRuolo(): StatoRuolo {
  const { sessione, caricamento } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  const lettura = useQuery({
    queryKey: chiaviRuolo.ruolo(idUtente ?? ''),
    queryFn: () => leggiRuolo(supabase()),
    enabled: idUtente !== null,
    staleTime: 0,
    refetchOnMount: false,
    refetchOnWindowFocus: true,
  });
  const conCodice = useMemo(() => serveCodice(sessione), [sessione]);
  return statoDelRuolo(
    { caricamento, collegato: idUtente !== null, serveCodice: conCodice },
    lettura,
  );
}
