// Gli appuntamenti del cliente con TanStack Query. Dopo una prenotazione, uno spostamento o una
// disdetta si invalida tutto ciò che parla di appuntamenti (elenco, card della Home) e gli orari
// liberi: l'orario lasciato torna libero, quello preso sparisce.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { annullaAppuntamento, spostaAppuntamento } from './azioni';
import { leggiMieiAppuntamenti, type Appuntamento } from './lettura';

export * from './azioni';
export * from './lettura';
export * from './testi';

export const chiaviAppuntamenti = {
  /** Radice comune: comprende anche `['appuntamenti', 'prossimo', idUtente]` della Home. */
  tutti: ['appuntamenti'] as const,
  miei: (idUtente: string) => ['appuntamenti', 'miei', idUtente] as const,
};

/** Dopo ogni cambio: elenco, card della Home e orari liberi si rileggono. */
export function invalidaDopoModifica(client: QueryClient): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: chiaviAppuntamenti.tutti }),
    client.invalidateQueries({ queryKey: ['prenotazione'] }),
  ]).then(() => undefined);
}

/**
 * Subito dopo una prenotazione riuscita: il nuovo appuntamento entra nella cache dei miei
 * appuntamenti, costruito con i dati che la schermata già ha, e la cache resta da rileggere.
 * Così la conferma lo mostra subito, anche se la rilettura è lenta o fallisce (la rete cade dopo
 * la prenotazione); appena la rilettura riesce, valgono i dati del server. Se la cache non c'era,
 * si lascia leggere al server l'elenco intero: un elenco con il solo nuovo sembrerebbe completo.
 */
export function ricordaAppenaPrenotato(client: QueryClient, idUtente: string, nuovo: Appuntamento) {
  const chiave = chiaviAppuntamenti.miei(idUtente);
  if (client.getQueryData(chiave) === undefined) return;
  client.setQueryData<Appuntamento[]>(chiave, (vecchi) => [
    ...(vecchi ?? []).filter((a) => a.id !== nuovo.id),
    nuovo,
  ]);
  void client.invalidateQueries({ queryKey: chiave, refetchType: 'none' });
}

/**
 * Nuovi tentativi solo quando possono servire (rete, server occupato). Un rifiuto del database
 * (`P0001` con un codice, `42501` senza accesso, `PGRST301`/`PGRST303` token scaduto) darebbe lo
 * stesso esito: si mostra subito.
 */
export function riprovaSeServe(tentativi: number, errore: unknown): boolean {
  const codice = (errore as { code?: unknown } | null)?.code;
  if (['P0001', '42501', '23P01', 'PGRST301', 'PGRST303'].includes(codice as string)) return false;
  return tentativi < 2;
}

export function useMieiAppuntamenti() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviAppuntamenti.miei(idUtente ?? ''),
    queryFn: () => leggiMieiAppuntamenti(supabase()),
    enabled: idUtente !== null,
    retry: riprovaSeServe,
  });
}

/**
 * Disdetta. Anche se il server rifiuta, si rilegge: il rifiuto dice che i dati erano vecchi. Le
 * riletture partono senza essere aspettate: l'esito arriva alla schermata subito.
 */
export function useAnnulla() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => annullaAppuntamento(supabase(), id),
    onSettled: () => {
      void invalidaDopoModifica(client);
    },
  });
}

export function useSposta() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: string; inizio: Date; barbiere?: string | null }) =>
      spostaAppuntamento(supabase(), p),
    // Le letture degli orari fatte "ignorando" il vecchio appuntamento non valgono più: ora è
    // annullato e il server le rifiuterebbe (`non_trovato`). Si tolgono prima di rileggere.
    onSuccess: (_nuovo, p) => {
      client.removeQueries({
        predicate: (q) => q.queryKey[0] === 'prenotazione' && q.queryKey[5] === p.id,
      });
    },
    onSettled: () => {
      void invalidaDopoModifica(client);
    },
  });
}
