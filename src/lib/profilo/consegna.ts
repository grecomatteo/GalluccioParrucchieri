// Sul telefono il file si scrive in una cartella sua dentro la cache dell'app e si apre il menu
// di condivisione (salva in File, invia per email...).
// Quando cancellarlo dipende dal sistema:
// - iPhone: la condivisione finisce quando l'altra app ha già copiato il file, che si cancella
//   subito;
// - Android: expo-sharing risponde appena si sceglie l'app, prima che Gmail o Drive leggano il
//   file. Cancellarlo lì farebbe arrivare un allegato vuoto. Resta quindi nella cartella fino
//   al prossimo scarico o alla prossima apertura dell'app (`svuotaScarichi`, da `_layout.tsx`).
// La cache è privata dell'app: altre app non la leggono senza il permesso dato dal menu.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

function cartella(): Directory {
  return new Directory(Paths.cache, 'scarico-dati');
}

/** Toglie i file degli scarichi precedenti. Non lancia mai: è solo pulizia. */
export function svuotaScarichi(): void {
  try {
    const dir = cartella();
    if (dir.exists) dir.delete();
  } catch {
    // la cache la svuota comunque il sistema quando serve spazio
  }
}

export async function consegnaFile(nome: string, testo: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('condivisione non disponibile');
  svuotaScarichi();
  const dir = cartella();
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, nome);
  let condiviso = false;
  try {
    file.create();
    await file.write(testo);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: 'I tuoi dati',
    });
    condiviso = true;
  } finally {
    // Su Android il file condiviso resta (vedi sopra); in ogni altro caso si toglie subito.
    if (!(condiviso && Platform.OS === 'android')) svuotaScarichi();
  }
}
