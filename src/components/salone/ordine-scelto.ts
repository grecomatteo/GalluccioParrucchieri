// L'ordine appena scelto trascinando una riga (servizi, barbieri): si vede subito e si salva dopo.
import { notifyManager } from '@tanstack/react-query';
import { useRef, useState } from 'react';

/**
 * `ordine` è quello da mostrare finché la rilettura non lo conferma o lo smentisce; `null` se vale
 * quello del server. `salva` si chiude dopo la rilettura; `onErrore` riceve solo gli errori
 * dell'ultimo ordine.
 */
export function useOrdineScelto(
  salva: (ids: string[]) => Promise<unknown>,
  onErrore: (errore: unknown) => void,
): { ordine: readonly string[] | null; scegli: (ids: string[]) => void } {
  const [ordine, setOrdine] = useState<readonly string[] | null>(null);
  const giro = useRef(0);
  // Una richiesta alla volta: spostamenti rapidi (tre "Sposta giù" di fila, VoiceOver) mandati
  // insieme potrebbero arrivare al server in un altro ordine e lasciare salvato uno vecchio. Mentre
  // una è in volo si tiene solo l'ultimo ordine scelto, che parte appena quella finisce.
  const inVolo = useRef(false);
  const prossimo = useRef<string[] | null>(null);

  function manda(ids: string[]) {
    const questo = ++giro.current;
    inVolo.current = true;
    salva(ids)
      .catch((errore: unknown) => {
        // Un ordine più nuovo in coda prende il suo posto: l'errore di questo non conta più.
        if (prossimo.current !== null || questo !== giro.current) return;
        onErrore(errore);
      })
      .finally(() => {
        inVolo.current = false;
        const dopo = prossimo.current;
        prossimo.current = null;
        if (dopo !== null) return manda(dopo);
        // La promessa si chiude prima che TanStack Query consegni alle schermate i dati riletti:
        // togliendo subito l'ordine scelto si rivedeva per un attimo quello vecchio (0.3.0-P29).
        // `schedule` mette la richiesta in fila dietro quella consegna.
        notifyManager.schedule(() => {
          if (questo === giro.current) setOrdine(null);
        });
      });
  }

  function scegli(ids: string[]) {
    setOrdine(ids);
    if (inVolo.current) prossimo.current = ids;
    else manda(ids);
  }

  return { ordine, scegli };
}
