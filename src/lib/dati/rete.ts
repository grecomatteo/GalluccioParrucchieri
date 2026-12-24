// "Senza rete" secondo il browser. Sul sito si sa subito; sul telefono nessuno lo dice a TanStack
// Query (niente NetInfo) e resta sempre false: lì lo dicono le letture fallite.
import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

const iscrivi = (ascolta: () => void) => onlineManager.subscribe(ascolta);

export function useSenzaRete(): boolean {
  return useSyncExternalStore(
    iscrivi,
    () => !onlineManager.isOnline(),
    // L'HTML statico del sito si fa con la rete.
    () => false,
  );
}
