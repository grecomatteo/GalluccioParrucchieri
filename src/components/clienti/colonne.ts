// Elenco e scheda uno accanto all'altra: quando ci stanno, e quanto è larga ciascuna colonna.
import { createContext, useContext, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { tema, useFinestra } from '@/theme';

export type Colonne = { elenco: number; scheda: number };

/** Oltre, le righe dell'elenco si allungano senza dire di più: lo spazio va alla scheda. */
const elencoMassimo = 420;
const elencoMinimo = 280;
/** Un telefono comune: più stretta, la scheda si legge peggio che da sola. */
const schedaMinima = 360;

/**
 * Le due colonne, o `null` se la scheda resterebbe troppo stretta. `spazio` è quello vero, tolti la
 * barra laterale e i margini del dispositivo: un telefono grande girato supera i 900 punti, ma tra
 * barra e tacca gliene restano 550.
 */
export function colonneClienti(spazio: number): Colonne | null {
  const elenco = Math.round(Math.min(elencoMassimo, Math.max(elencoMinimo, spazio * 0.42)));
  const scheda = spazio - elenco;
  return scheda >= schedaMinima ? { elenco, scheda } : null;
}

/**
 * Per il layout di Clienti, che poi le passa alle schermate con `ColonneClienti`. Lo spazio si
 * misura (`onLayout` va sulla riga delle colonne), perché i margini di lato li toglie la zona sicura
 * più in alto; prima della misura si conta, così la prima immagine è già quella giusta quasi ovunque.
 */
export function useCalcoloColonne() {
  const { larghezza: finestra } = useFinestra();
  const [misura, setMisura] = useState<{ finestra: number; spazio: number } | null>(null);
  const onLayout = (evento: LayoutChangeEvent) => {
    const spazio = Math.round(evento.nativeEvent.layout.width);
    if (finestra === null || spazio <= 0) return;
    if (misura?.finestra !== finestra || misura.spazio !== spazio) setMisura({ finestra, spazio });
  };
  let colonne: Colonne | null = null;
  if (finestra !== null && finestra >= tema.larghezza.largaDa) {
    // Girando il telefono la misura di prima non vale più.
    const misurato = misura?.finestra === finestra ? misura.spazio : null;
    colonne = colonneClienti(misurato ?? finestra - tema.larghezza.barraLaterale);
  }
  return { colonne, onLayout };
}

export const ColonneClienti = createContext<Colonne | null>(null);

export function useColonneClienti(): Colonne | null {
  return useContext(ColonneClienti);
}
