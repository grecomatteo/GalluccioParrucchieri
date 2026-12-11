// L'ultima versione dell'app che ha mostrato l'apertura, per scegliere tra completa e breve. Sul
// telefono nel salvataggio locale di expo-sqlite; il sito usa memoria.web.ts. Non è un dato
// personale: è il numero di versione dell'app.
import Storage from 'expo-sqlite/kv-store';

const chiave = 'galluccio.avvio.versione-vista';

export function leggiVersioneVista(): string | null {
  try {
    return Storage.getItemSync(chiave);
  } catch {
    return null;
  }
}

export function ricordaVersioneVista(versione: string): void {
  try {
    Storage.setItemSync(chiave, versione);
  } catch {
    // Se non si salva, alla prossima apertura si rivede la versione completa: niente di grave.
  }
}
