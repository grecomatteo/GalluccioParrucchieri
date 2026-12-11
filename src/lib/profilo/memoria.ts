// "Non ora" sulla card della data di nascita: ricordato per sempre su questo dispositivo, per
// account (specifica, "Profilo"). Sul telefono nel salvataggio locale di expo-sqlite; il sito usa
// memoria.web.ts. Non è un dato personale: dice solo che la card è stata chiusa.
import Storage from 'expo-sqlite/kv-store';

const chiave = (idUtente: string) => `galluccio.profilo.compleanno-non-ora.${idUtente}`;

export async function nonOraRicordato(idUtente: string): Promise<boolean> {
  try {
    return (await Storage.getItem(chiave(idUtente))) === '1';
  } catch {
    return false;
  }
}

export async function ricordaNonOra(idUtente: string): Promise<void> {
  try {
    await Storage.setItem(chiave(idUtente), '1');
  } catch {
    // Se il salvataggio non riesce la card ricompare alla prossima apertura: niente di grave.
  }
}

/** Dopo l'eliminazione dell'account: sul dispositivo non resta nulla legato al suo id. */
export async function dimenticaNonOra(idUtente: string): Promise<void> {
  try {
    await Storage.removeItem(chiave(idUtente));
  } catch {
    // niente di grave: è solo il segno che la card era stata chiusa
  }
}
