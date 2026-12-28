// Una lettura che non finisce. Sul telefono nessuno dice all'app se la rete c'è (vedi rete.ts): con
// la rete caduta una richiesta può restare appesa a lungo prima di fallire, e la rotella girava
// senza spiegazioni (report di prova 0.5.1, P8). La lettura va avanti lo stesso: appena riesce,
// l'avviso sparisce.
import { useEffect, useState } from 'react';

/** Dopo quanto (ms) si smette di aspettare in silenzio. */
export const attesaLettura = 5000;

/** Vero quando `inLettura` dura da più di `attesaLettura`; torna falso appena la lettura finisce. */
export function useLetturaLenta(inLettura: boolean): boolean {
  const [lenta, setLenta] = useState(false);
  useEffect(() => {
    if (!inLettura) return;
    const attesa = setTimeout(() => setLenta(true), attesaLettura);
    return () => {
      clearTimeout(attesa);
      setLenta(false);
    };
  }, [inLettura]);
  return inLettura && lenta;
}

/**
 * "Trascina per aggiornare": la rotella gira finché le letture finiscono, al massimo
 * `attesaLettura`. Dopo parla l'avviso, e si può trascinare di nuovo.
 */
export function useAggiornamento(rileggi: () => Promise<unknown>[]) {
  const [inCorso, setInCorso] = useState(false);
  async function aggiorna() {
    setInCorso(true);
    let attesa: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled(rileggi()),
      new Promise((fine) => {
        attesa = setTimeout(fine, attesaLettura);
      }),
    ]);
    clearTimeout(attesa);
    setInCorso(false);
  }
  return { inCorso, onAggiorna: () => void aggiorna() };
}
