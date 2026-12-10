// Tempo massimo per ogni richiesta al backend. Né supabase-js né React Native ne mettono uno:
// con la rete "appesa" (wifi senza internet, galleria) una richiesta resterebbe aperta per
// sempre e la schermata ferma su skeleton, "Preparo il file…" o lo spinner di Salva.
// Allo scadere la richiesta si interrompe e diventa un errore di rete come gli altri.
export const tempoMassimoRichiesta = 15_000;

type Fetch = typeof fetch;

export function conTempoMassimo(
  fetchDiBase: Fetch = (...argomenti) => fetch(...argomenti),
  attesa: number = tempoMassimoRichiesta,
): Fetch {
  return async (indirizzo, opzioni) => {
    const controllo = new AbortController();
    const timer = setTimeout(
      // Stesso testo dell'errore di rete di React Native, così i messaggi per il cliente lo
      // riconoscono ("Connessione assente o lenta").
      () => controllo.abort(new TypeError('Network request failed: tempo massimo superato')),
      attesa,
    );
    // Se chi chiama interrompe la richiesta (per esempio TanStack Query), la si interrompe anche qui.
    const esterno = opzioni?.signal;
    const inoltra = () => controllo.abort(esterno?.reason);
    if (esterno) {
      if (esterno.aborted) inoltra();
      else esterno.addEventListener('abort', inoltra, { once: true });
    }
    try {
      return await fetchDiBase(indirizzo, { ...opzioni, signal: controllo.signal });
    } finally {
      clearTimeout(timer);
      esterno?.removeEventListener('abort', inoltra);
    }
  };
}
