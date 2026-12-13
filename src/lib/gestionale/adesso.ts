// L'orologio dell'agenda: un solo timer per schermata, che scatta all'inizio di ogni minuto
// (secondo l'ora del server). Chi lo usa ridisegna una volta al minuto; i blocchi `memo` si
// ridisegnano solo se il loro stato cambia davvero (da futuro a in corso, da in corso a passato).
import { useEffect, useState } from 'react';

import { adessoServer } from '@/lib/orologio';

const minuto = 60_000;

/** Adesso, arrotondato al minuto (millisecondi). Fermo se `attivo` è falso. */
export function useMinuto(attivo: boolean): number {
  const [adesso, setAdesso] = useState(() => arrotonda(adessoServer().getTime()));
  useEffect(() => {
    if (!attivo) return;
    let timer: ReturnType<typeof setTimeout>;
    const aggiorna = () => {
      const ora = adessoServer().getTime();
      setAdesso(arrotonda(ora));
      // Al prossimo scatto del minuto, più un attimo per non arrivare un millisecondo prima.
      timer = setTimeout(aggiorna, minuto - (ora % minuto) + 50);
    };
    aggiorna();
    return () => clearTimeout(timer);
  }, [attivo]);
  return adesso;
}

function arrotonda(ms: number): number {
  return ms - (ms % minuto);
}
