// Gli appuntamenti del cliente con TanStack Query. Dopo una prenotazione, uno spostamento o una
// disdetta si invalida tutto ciò che parla di appuntamenti (elenco, card della Home) e gli orari
// liberi: l'orario lasciato torna libero, quello preso sparisce.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { annullaAppuntamento, spostaAppuntamento } from './azioni';
import { leggiMieiAppuntamenti } from './lettura';

export * from './azioni';
export * from './lettura';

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

export function useMieiAppuntamenti() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviAppuntamenti.miei(idUtente ?? ''),
    queryFn: () => leggiMieiAppuntamenti(supabase()),
    enabled: idUtente !== null,
  });
}

/** Disdetta. Anche se il server rifiuta, si rilegge: il rifiuto dice che i dati erano vecchi. */
export function useAnnulla() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => annullaAppuntamento(supabase(), id),
    onSettled: () => invalidaDopoModifica(client),
  });
}

export function useSposta() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: string; inizio: Date; barbiere?: string | null }) =>
      spostaAppuntamento(supabase(), p),
    onSettled: () => invalidaDopoModifica(client),
  });
}
