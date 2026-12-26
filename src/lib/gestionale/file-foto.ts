// I file delle foto nel bucket `salone-pubblico` (migrazioni 0013 e 0081): barbieri, lavori e
// prodotti, ognuno nella sua cartella. Qui si carica e si cancella; scegliere e preparare la foto è
// in `foto.ts`, che si importa solo dai moduli.
import * as Crypto from 'expo-crypto';

import type { ClientSupabase } from '@/lib/supabase';

import { rifiutoLocale } from './errori';

export const bucketFoto = 'salone-pubblico';

export type CartellaFoto = 'barbieri' | 'lavori' | 'prodotti';

export type FotoScelta = {
  /** Indirizzo locale della foto pronta, per l'anteprima e il caricamento. */
  uri: string;
  /** WebP; JPEG solo dove il browser non sa scrivere WebP (Safari). */
  formato: 'webp' | 'jpeg';
  /** Le misure del file, in pixel. */
  larghezza: number;
  altezza: number;
};

/** `lavori/<32 cifre esadecimali>.webp` (o `.jpg`): un nome che non c'è mai stato. */
export function percorsoNuovo(
  cartella: CartellaFoto,
  formato: FotoScelta['formato'] = 'webp',
): string {
  const estensione = formato === 'jpeg' ? 'jpg' : 'webp';
  return `${cartella}/${Crypto.randomUUID().replace(/-/g, '')}.${estensione}`;
}

/**
 * Carica la foto preparata con un nome nuovo e restituisce il percorso. Mai sovrascrivere: il
 * bucket non lo permette e lo Storage risponde 409 se il nome c'è già.
 */
export async function caricaFoto(
  client: ClientSupabase,
  cartella: CartellaFoto,
  foto: FotoScelta,
): Promise<string> {
  let dati: ArrayBuffer;
  try {
    dati = await (await fetch(foto.uri)).arrayBuffer();
  } catch {
    throw rifiutoLocale('foto_non_letta', 'La foto non si apre');
  }
  const percorso = percorsoNuovo(cartella, foto.formato);
  const { error } = await client.storage.from(bucketFoto).upload(percorso, dati, {
    contentType: foto.formato === 'jpeg' ? 'image/jpeg' : 'image/webp',
    upsert: false,
    // Il nome non cambia mai contenuto, ma una foto tolta deve sparire anche dalle cache
    // pubbliche (può mostrare una persona): un giorno, non un anno. Sul telefono la tiene
    // comunque la cache di expo-image.
    cacheControl: '86400',
  });
  if (error) throw error;
  return percorso;
}

/**
 * Cancella uno o più file del bucket. Fallire non è grave (resta un file che nessuno indica): non
 * lancia mai, ma l'esito torna a chi chiama per saperlo.
 */
export async function cancellaFoto(
  client: ClientSupabase,
  percorsi: string | readonly string[],
): Promise<boolean> {
  const elenco = typeof percorsi === 'string' ? [percorsi] : [...percorsi];
  if (elenco.length === 0) return true;
  try {
    const { error } = await client.storage.from(bucketFoto).remove(elenco);
    return !error;
  } catch {
    return false;
  }
}
