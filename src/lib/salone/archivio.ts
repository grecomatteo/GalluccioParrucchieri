// Dove sta la copia dei dati pubblici del salone (vedi copia.ts): sul telefono nel salvataggio
// locale di expo-sqlite, sul sito in archivio.web.ts. Lettura sincrona, perché la Home la usa già al
// primo disegno; i valori sono piccoli (qualche KB).
import Storage from 'expo-sqlite/kv-store';

export function leggiArchivio(chiave: string): string | null {
  try {
    return Storage.getItemSync(chiave);
  } catch {
    return null;
  }
}

export function scriviArchivio(chiave: string, valore: string): void {
  try {
    Storage.setItemSync(chiave, valore);
  } catch {
    // Senza copia la prossima apertura legge dal server, con gli skeleton: niente di grave.
  }
}
