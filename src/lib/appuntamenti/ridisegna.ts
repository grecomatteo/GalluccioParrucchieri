import { useEffect, useState } from 'react';

/** Il setTimeout del sistema non va oltre ~24,8 giorni: oltre, non serve ridisegnare. */
const attesaMassima = 2 ** 31 - 1;

/**
 * Ridisegna il componente quando passa il prossimo di questi istanti (limite, inizio, fine): con
 * la schermata aperta "Disdici" e "Sposta" spariscono al limite e lo stato passa a "In corso" e
 * "Concluso". Gli istanti già passati o vuoti non contano.
 */
export function useRidisegnaAl(istanti: (Date | null | undefined)[], adesso: Date) {
  const [, ridisegna] = useState(0);
  const prossimo = istanti
    .filter((d): d is Date => d instanceof Date && d > adesso)
    .reduce<number | null>(
      (min, d) => (min === null ? d.getTime() : Math.min(min, d.getTime())),
      null,
    );
  const attesa = prossimo === null ? null : prossimo - adesso.getTime();
  useEffect(() => {
    if (attesa === null || attesa > attesaMassima) return;
    const t = setTimeout(() => ridisegna((n) => n + 1), attesa + 50);
    return () => clearTimeout(t);
  }, [attesa]);
}
