// App attiva sul telefono, pagina visibile sul sito: lo stesso stato che usa TanStack Query
// (`collegaPrimoPiano` in client.ts).
import { focusManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

const iscrivi = (avvisa: () => void) => focusManager.subscribe(avvisa);

export function useInPrimoPiano(): boolean {
  return useSyncExternalStore(
    iscrivi,
    () => focusManager.isFocused(),
    () => true,
  );
}
