import { useSegments } from 'expo-router';

import { ricordaSchermata } from '@/lib/segnalazioni';

/**
 * Tiene a mente la schermata in vista, per "Segnala il problema". La annota mentre si disegna e non in
 * un effetto: se la schermata nuova si rompe gli effetti non partono, e si segnalerebbe quella di prima.
 */
export function SeguiSchermata() {
  ricordaSchermata(useSegments());
  return null;
}
