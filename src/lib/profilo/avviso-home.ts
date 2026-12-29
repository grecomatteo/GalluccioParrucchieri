// Un messaggio per la Home dopo un'azione che porta via dal profilo (oggi: account eliminato).
// Sta solo in memoria: dopo un'eliminazione la sessione si chiude e la guardia della scheda
// porta alla Home, che lo mostra; ricaricando la pagina o riaprendo l'app non c'è più.
import { useSyncExternalStore } from 'react';

let avviso: string | null = null;
const ascoltatori = new Set<() => void>();

function avvisa() {
  for (const ascolta of ascoltatori) ascolta();
}

export const testoAccountEliminato =
  'Account eliminato. Abbiamo cancellato i tuoi dati personali e annullato gli appuntamenti futuri.';

/** Per lo staff: la scheda del barbiere e gli appuntamenti del salone restano. */
export const testoAccountStaffEliminato =
  'Account eliminato. Abbiamo cancellato i tuoi dati personali e tolto il tuo accesso al gestionale.';

export function mostraAvvisoHome(testo: string): void {
  avviso = testo;
  avvisa();
}

export function leggiAvvisoHome(): string | null {
  return avviso;
}

export function chiudiAvvisoHome(): void {
  if (avviso === null) return;
  avviso = null;
  avvisa();
}

export function useAvvisoHome(): string | null {
  return useSyncExternalStore(
    (ascolta) => {
      ascoltatori.add(ascolta);
      return () => ascoltatori.delete(ascolta);
    },
    () => avviso,
    () => null,
  );
}
