// Lo stato del permesso delle notifiche per la schermata "Notifiche" del profilo, riletto quando
// l'app torna in primo piano: il cliente può averlo cambiato dalle impostazioni del telefono. La
// registrazione (o la cancellazione) del telefono sul server qui non si fa: la fa il gestore
// (gestore.tsx) a ogni ritorno in primo piano, subito se il permesso è cambiato. Farla anche qui
// metterebbe in coda una seconda registrazione per lo stesso cambio.
// Sul sito `statoPermesso` (telefono.web.ts) risponde sempre "negato", ma la schermata non lo usa.
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { statoPermesso, type StatoPermesso } from './telefono';

/** undefined mentre si legge. `aggiorna` dopo una richiesta fatta dalla schermata. */
export function useStatoPermesso(): {
  stato: StatoPermesso | undefined;
  aggiorna: (nuovo: StatoPermesso) => void;
} {
  const [stato, setStato] = useState<StatoPermesso | undefined>(undefined);
  useEffect(() => {
    let attivo = true;
    const leggi = () =>
      void statoPermesso().then((s) => {
        if (attivo) setStato(s);
      });
    leggi();
    const sotto = AppState.addEventListener('change', (s) => {
      if (s === 'active') leggi();
    });
    return () => {
      attivo = false;
      sotto.remove();
    };
  }, []);
  const aggiorna = useCallback((nuovo: StatoPermesso) => setStato(nuovo), []);
  return { stato, aggiorna };
}
