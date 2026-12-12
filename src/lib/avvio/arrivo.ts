// Il posto d'arrivo del logo dell'apertura: il logo dell'intestazione della Home (o della barra in
// alto sullo schermo largo). Quel logo si registra qui; mentre l'apertura è in corso resta nascosto,
// così non ci sono due loghi, e alla fine l'apertura si posa esattamente sopra di lui.
import { useSyncExternalStore } from 'react';

/** Rettangolo in coordinate della finestra, in punti. */
export type Rettangolo = { x: number; y: number; larghezza: number; altezza: number };
type Misuratore = () => Promise<Rettangolo | null>;

let inCorso = false;
let misuratore: Misuratore | null = null;
const ascoltatori = new Set<() => void>();

function avvisa() {
  ascoltatori.forEach((ascolta) => ascolta());
}

function iscrivi(ascolta: () => void) {
  ascoltatori.add(ascolta);
  return () => {
    ascoltatori.delete(ascolta);
  };
}

export function impostaAperturaInCorso(valore: boolean): void {
  if (inCorso === valore) return;
  inCorso = valore;
  avvisa();
}

/**
 * Vero mentre il logo dell'apertura copre la schermata. Nell'HTML statico del sito è falso, come
 * durante l'idratazione: React non corregge gli stili diversi da quelli dell'HTML, quindi il valore
 * vero arriva con il render subito dopo.
 */
export function useAperturaInCorso(): boolean {
  return useSyncExternalStore(
    iscrivi,
    () => inCorso,
    () => false,
  );
}

/** Il logo d'arrivo si registra; restituisce la funzione per togliersi. */
export function registraArrivo(misura: Misuratore): () => void {
  misuratore = misura;
  return () => {
    if (misuratore === misura) misuratore = null;
  };
}

/** Oltre questo tempo una misura si lascia perdere: l'apertura non resta mai appesa. */
export const attesaMisuraMs = 150;

/** Il risultato di `misura`, o `null` se fallisce o tarda oltre `attesaMisuraMs`. */
export async function misuraEntro(misura: Misuratore): Promise<Rettangolo | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scaduta = new Promise<null>((risolvi) => {
    timer = setTimeout(() => risolvi(null), attesaMisuraMs);
  });
  try {
    return await Promise.race([misura().catch(() => null), scaduta]);
  } finally {
    clearTimeout(timer);
  }
}

/** Dove sta ora il logo d'arrivo; `null` se la schermata aperta non ne ha uno. */
export async function misuraArrivo(): Promise<Rettangolo | null> {
  const corrente = misuratore;
  return corrente ? misuraEntro(corrente) : null;
}
