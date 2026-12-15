import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { adessoServer } from '@/lib/orologio';

/** Il setTimeout del sistema non va oltre ~24,8 giorni: oltre, non serve ridisegnare. */
const attesaMassima = 2 ** 31 - 1;

/**
 * Adesso (ora del server), che si aggiorna da solo quando passa il prossimo di questi istanti
 * (limite, inizio, fine) e al ritorno dell'app in primo piano: con la schermata aperta "Disdici" e
 * "Sposta" spariscono al limite e lo stato passa a "In corso" e "Concluso". Gli istanti già
 * passati o vuoti non contano.
 *
 * L'istante sta in uno stato e chi lo usa lo prende da qui: letto durante il disegno con
 * `adessoServer()` il React Compiler lo terrebbe fermo al primo disegno (tratta le funzioni come
 * pure), e il ridisegno al limite non cambierebbe niente.
 */
export function useAdessoAl(istanti: (Date | null | undefined)[]): Date {
  const [adesso, setAdesso] = useState(adessoServer);
  const prossimo = istanti
    .filter((d): d is Date => d instanceof Date && d > adesso)
    .reduce<number | null>(
      (min, d) => (min === null ? d.getTime() : Math.min(min, d.getTime())),
      null,
    );
  const attesa = prossimo === null ? null : prossimo - adesso.getTime();
  useEffect(() => {
    if (attesa === null || attesa > attesaMassima) return;
    const t = setTimeout(() => setAdesso(adessoServer()), attesa + 50);
    return () => clearTimeout(t);
  }, [attesa]);
  useEffect(() => {
    const iscrizione = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') setAdesso(adessoServer());
    });
    return () => iscrizione.remove();
  }, []);
  return adesso;
}
