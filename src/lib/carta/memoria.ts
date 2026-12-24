// I timbri ricevuti all'ultima visita della carta: servono a far battere quelli nuovi. È un numero
// solo con l'account a cui appartiene, eccezione voluta alla regola dei dati personali che non
// restano sul dispositivo (T1-22). Si toglie all'uscita (src/lib/dati/index.tsx).
// Lettura sincrona: la carta la usa al primo disegno. Il sito usa memoria.web.ts.
import Storage from 'expo-sqlite/kv-store';

import { chiaveVisti, leggiVisti, scriviVisti } from './visti';

export function timbriVisti(idUtente: string): number | null {
  try {
    return leggiVisti(Storage.getItemSync(chiaveVisti), idUtente);
  } catch {
    return null;
  }
}

export function ricordaTimbriVisti(idUtente: string, ricevuti: number): void {
  try {
    Storage.setItemSync(chiaveVisti, scriviVisti(idUtente, ricevuti));
  } catch {
    // Alla prossima visita i timbri nuovi non battono: sulla carta ci sono comunque.
  }
}

export function dimenticaTimbriVisti(): void {
  try {
    Storage.removeItemSync(chiaveVisti);
  } catch {
    // Un altro account non lo legge: accanto al numero c'è di chi è.
  }
}
