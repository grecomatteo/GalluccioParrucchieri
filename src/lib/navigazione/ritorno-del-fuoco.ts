// Sul sito, da tastiera: chiusa una schermata aperta da un elenco (il dettaglio dell'agenda), il
// fuoco torna sul controllo da cui si era partiti. Il Modal del pannello lo fa da solo solo se si
// apre nella stessa schermata: qui il dettaglio è una rotta, e quando il pannello si apre il fuoco
// è già andato perso (report di prova 0.3.0, P3). Sul telefono non fa niente.
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { Platform } from 'react-native';

type Riserva = RefObject<unknown>;

/**
 * Restituisce la funzione da chiamare appena prima di aprire l'altra schermata. Se al ritorno il
 * controllo non c'è più (l'appuntamento è stato annullato) il fuoco va a `riserva`, che deve
 * poterlo ricevere (`tabIndex={-1}`), così Tab riparte da lì e non dall'inizio della pagina.
 */
export function useRitornoDelFuoco(inVista: boolean, riserva: Riserva): () => void {
  const partenza = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const controllo = partenza.current;
    if (!inVista || !controllo) return;
    partenza.current = null;
    // Se nel frattempo il fuoco è già da qualche parte, non glielo si toglie.
    if (document.activeElement && document.activeElement !== document.body) return;
    const dove = controllo.isConnected ? controllo : (riserva.current as HTMLElement | null);
    dove?.focus?.({ preventScroll: true });
  }, [inVista, riserva]);

  return useCallback(() => {
    if (Platform.OS !== 'web') return;
    const attivo = document.activeElement;
    partenza.current = attivo instanceof HTMLElement && attivo !== document.body ? attivo : null;
  }, []);
}
