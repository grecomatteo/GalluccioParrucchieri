// Sul telefono il file si scrive nella cache dell'app, si apre il menu di condivisione (salva
// in File, invia per email...) e si cancella subito dopo, anche se la condivisione non riesce:
// sul dispositivo non resta una copia dei dati personali.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function consegnaFile(nome: string, testo: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('condivisione non disponibile');
  const file = new File(Paths.cache, nome);
  try {
    if (file.exists) file.delete();
    file.create();
    await file.write(testo);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: 'I tuoi dati',
    });
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // la cache la svuota comunque il sistema
    }
  }
}
