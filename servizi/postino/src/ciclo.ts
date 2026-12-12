// Quando lavora il postino: a ogni sveglia (NOTIFY dal database) e comunque ogni N secondi,
// mai due giri insieme. Una sveglia che arriva durante un giro ne fa partire un altro subito dopo,
// così un messaggio arrivato a metà giro non aspetta il timer.

export type Ciclo = {
  sveglia(): void;
  /** Smette di partire e aspetta la fine del giro in corso. */
  ferma(): Promise<void>;
};

export function creaCiclo(lavora: () => Promise<void>, intervalloMs: number): Ciclo {
  let inCorso: Promise<void> | null = null;
  let ancora = false;
  let fermo = false;

  function sveglia() {
    if (fermo) return;
    if (inCorso) {
      ancora = true;
      return;
    }
    inCorso = (async () => {
      do {
        ancora = false;
        // lavora registra da sé i suoi errori: qui si evita solo che un errore sfuggito fermi il ciclo.
        await lavora().catch(() => {});
      } while (ancora && !fermo);
    })().finally(() => {
      inCorso = null;
    });
  }

  const timer = setInterval(sveglia, intervalloMs);
  // Il primo giro subito: all'avvio possono esserci messaggi rimasti indietro.
  queueMicrotask(sveglia);

  return {
    sveglia,
    async ferma() {
      fermo = true;
      clearInterval(timer);
      await inCorso;
    },
  };
}
