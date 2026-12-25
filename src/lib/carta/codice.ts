// Il codice con cui il cliente usa lo sconto in salone, da `mio_codice_premio()`
// (docs/spec/tappa-4-fedelta.md, "Il codice"). Funzioni pure e lettura; quando chiederlo lo decide
// `useCodicePremio`. Non si salva da nessuna parte: vale due minuti (T1-22).
import type { ClientSupabase } from '@/lib/supabase';

export type CodicePremio = {
  codice: string;
  /** Quanto vale ancora secondo il server, in millisecondi, nel momento della risposta. */
  durata: number;
};

/** Più di così il database non dà mai: un valore più grande è una risposta rovinata. */
const DURATA_MASSIMA = 10 * 60 * 1000;
const FORMA = /^[2-9A-HJ-NP-Z]{8}$/;

/** La differenza tra due ore del server: l'ora del telefono non c'entra, può essere sbagliata. */
export function leggiCodice(json: unknown): CodicePremio | null {
  if (typeof json !== 'object' || json === null) return null;
  const { codice, scade_il, adesso } = json as Record<string, unknown>;
  if (typeof codice !== 'string' || !FORMA.test(codice)) return null;
  if (typeof scade_il !== 'string' || typeof adesso !== 'string') return null;
  const durata = Date.parse(scade_il) - Date.parse(adesso);
  if (!(durata > 0 && durata <= DURATA_MASSIMA)) return null;
  return { codice, durata };
}

export async function chiediCodice(client: ClientSupabase): Promise<CodicePremio> {
  const { data, error } = await client.rpc('mio_codice_premio');
  if (error) throw error;
  const codice = leggiCodice(data);
  if (!codice) throw new Error('codice illeggibile');
  return codice;
}

/** Quello che c'è nel QR: il prefisso dice al gestionale che è una carta del salone. */
export function testoQr(codice: string): string {
  return `galluccio:${codice}`;
}

/** "ABCD 2345": con il testo ingrandito va a capo tra i due gruppi, mai dentro. */
export function codiceAGruppi(codice: string): string {
  return codice.replace(/(.{4})(?=.)/g, '$1 ');
}

/** Per lo screen reader: una lettera alla volta, non una parola senza senso. */
export function codiceLetteraPerLettera(codice: string): string {
  return `Codice: ${codice.split('').join(', ')}`;
}
