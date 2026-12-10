// Tempi del codice via email, uguali a quelli del server (supabase/config.jsonc, sezione
// auth.email): un test controlla che restino allineati.
import { useEffect, useState } from 'react';

/** Secondi tra un codice e il successivo per lo stesso indirizzo (`max_frequency`). */
export const attesaNuovoCodice = 60;
/** Durata del codice in minuti (`otp_expiry`, 600 secondi). */
export const durataCodiceMinuti = 10;

/** Secondi che mancano, arrotondati per eccesso, tra zero e la durata (anche se l'orologio torna indietro). */
export function secondiRimasti(partenza: number, adesso: number, durata: number): number {
  return Math.min(durata, Math.max(0, Math.ceil(durata - (adesso - partenza) / 1000)));
}

/** "0:42", "1:00": minuti e secondi come li legge il cliente. */
export function minutiESecondi(secondi: number): string {
  const intero = Math.max(0, Math.floor(secondi));
  return `${Math.floor(intero / 60)}:${String(intero % 60).padStart(2, '0')}`;
}

/**
 * Conto alla rovescia per "Invia di nuovo": parte subito (il codice è appena stato inviato) e
 * ricomincia con `riparti()`. Conta sull'orologio, non sui tic: se l'app va in sfondo e torna,
 * il tempo passato c'è tutto.
 */
export function useAttesa(durata = attesaNuovoCodice): { rimasti: number; riparti: () => void } {
  const [partenza, setPartenza] = useState(() => Date.now());
  const [adesso, setAdesso] = useState(partenza);
  const rimasti = secondiRimasti(partenza, adesso, durata);
  const finita = rimasti === 0;

  // Un tic al secondo solo mentre si aspetta; a zero l'intervallo si ferma.
  useEffect(() => {
    if (finita) return;
    const tic = setInterval(() => setAdesso(Date.now()), 1000);
    return () => clearInterval(tic);
  }, [finita, partenza]);

  function riparti() {
    const ora = Date.now();
    setPartenza(ora);
    setAdesso(ora);
  }

  return { rimasti, riparti };
}
