// Archivio della sessione cifrato, per iOS e Android. Il valore (token di accesso e di rinnovo) sta
// nel localStorage di expo-sqlite cifrato con AES-GCM; la chiave sta nel portachiavi del sistema
// (Keychain su iPhone, Keystore su Android) con accesso "solo questo dispositivo".
// Perché: su iPhone il file SQLite sta nella cartella Documents, che finisce nei backup di iCloud e
// del computer. Senza cifratura un backup ripristinato su un altro telefono riporterebbe la sessione
// (e chi ha il backup potrebbe leggere il token). La chiave invece non lascia il dispositivo: dopo un
// ripristino il valore non si decifra più, si cancella e il cliente rientra con le sue credenziali.
// La logica è qui, separata dai moduli nativi, per poterla provare nei test con finti equivalenti.

/** Dove sta la chiave: il portachiavi del sistema. */
export type Cassaforte = {
  leggi(nome: string): Promise<string | null>;
  scrivi(nome: string, valore: string): Promise<void>;
};

/** Dove stanno i valori cifrati: il localStorage di expo-sqlite. */
export type Deposito = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Cifratura autenticata: `decifra` lancia un errore se chiave, dato o nome non corrispondono. */
export type Cifratore = {
  nuovaChiave(): Promise<string>;
  cifra(testo: string, chiave: string, nome: string): Promise<string>;
  decifra(cifrato: string, chiave: string, nome: string): Promise<string>;
};

/** L'archivio che vuole Supabase (`auth.storage`): metodi asincroni con chiavi e valori di testo. */
export type ArchivioAsincrono = {
  getItem(nome: string): Promise<string | null>;
  setItem(nome: string, valore: string): Promise<void>;
  removeItem(nome: string): Promise<void>;
};

export const nomeChiaveSessione = 'galluccio.chiave-sessione';
/** Davanti a ogni valore cifrato: se un giorno cambia il formato, si riconosce quello vecchio. */
export const prefissoCifrato = 'c1:';

export function creaArchivioCifrato({
  cassaforte,
  deposito,
  cifratore,
}: {
  cassaforte: Cassaforte;
  deposito: Deposito;
  cifratore: Cifratore;
}): ArchivioAsincrono {
  // Una sola lettura (o creazione) della chiave anche se Supabase scrive più valori insieme:
  // due chiavi create in parallelo renderebbero illeggibile uno dei due valori.
  let chiave: Promise<string> | null = null;

  function chiaveSessione(): Promise<string> {
    chiave ??= (async () => {
      const salvata = await cassaforte.leggi(nomeChiaveSessione);
      if (salvata) return salvata;
      const nuova = await cifratore.nuovaChiave();
      await cassaforte.scrivi(nomeChiaveSessione, nuova);
      return nuova;
    })();
    // Se il portachiavi non risponde, si riprova alla prossima operazione invece di restare bloccati.
    chiave.catch(() => {
      chiave = null;
    });
    return chiave;
  }

  /** Chiave nuova al posto di una che non si usa più (rovinata nel portachiavi). */
  async function rinnovaChiave(): Promise<string> {
    const nuova = await cifratore.nuovaChiave();
    await cassaforte.scrivi(nomeChiaveSessione, nuova);
    chiave = Promise.resolve(nuova);
    return nuova;
  }

  return {
    async getItem(nome) {
      const valore = deposito.getItem(nome);
      if (valore === null) return null;
      // Portachiavi momentaneamente non leggibile: per ora non collegati, ma il valore resta.
      const chiaveLetta = await chiaveSessione().catch(() => null);
      if (chiaveLetta === null) return null;
      try {
        if (!valore.startsWith(prefissoCifrato)) throw new Error('Valore non cifrato');
        return await cifratore.decifra(valore.slice(prefissoCifrato.length), chiaveLetta, nome);
      } catch {
        // Valore in chiaro, di un altro dispositivo (backup ripristinato) o alterato: non si usa e si
        // toglie. Il cliente risulta non collegato e rientra. Si toglie solo se è ancora quello letto:
        // nel frattempo Supabase può averne scritto uno nuovo e valido.
        if (deposito.getItem(nome) === valore) deposito.removeItem(nome);
        return null;
      }
    },
    async setItem(nome, valore) {
      let cifrato: string;
      try {
        cifrato = await cifratore.cifra(valore, await chiaveSessione(), nome);
      } catch (errore) {
        // Portachiavi che non risponde: l'errore risale a Supabase, si riprova al prossimo salvataggio.
        // Chiave letta ma inutilizzabile (rovinata): se ne crea una nuova e si riprova una volta.
        const chiaveLetta = await chiaveSessione().catch(() => null);
        if (chiaveLetta === null) throw errore;
        cifrato = await cifratore.cifra(valore, await rinnovaChiave(), nome);
      }
      deposito.setItem(nome, prefissoCifrato + cifrato);
    },
    async removeItem(nome) {
      deposito.removeItem(nome);
    },
  };
}

/** Testo → byte UTF-8, senza dipendere da TextEncoder (non garantito su ogni motore JavaScript). */
export function inUtf8(testo: string): Uint8Array {
  const codificato = encodeURIComponent(testo);
  const byte: number[] = [];
  for (let i = 0; i < codificato.length; i++) {
    if (codificato[i] === '%') {
      byte.push(parseInt(codificato.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      byte.push(codificato.charCodeAt(i));
    }
  }
  return Uint8Array.from(byte);
}

/** Byte UTF-8 → testo; lancia un errore se i byte non sono UTF-8 valido. */
export function daUtf8(byte: Uint8Array): string {
  let percentuali = '';
  for (const b of byte) percentuali += `%${b.toString(16).padStart(2, '0')}`;
  return decodeURIComponent(percentuali);
}
