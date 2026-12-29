// L'elenco dei clienti (schermata 30, migrazione 0056): `elenco_clienti` a pagine di 50, con la
// ricerca di "Chi viene?" e tre filtri. Del telefono solo le ultime tre cifre. L'hook sta in
// index.ts.
import type { ClientSupabase } from '@/lib/supabase';
import type { Json } from '@/lib/database.types';

import { finaleTelefono } from './clienti';

export const filtriClienti = [
  { id: 'tutti', nome: 'Tutti' },
  { id: 'premio_pronto', nome: 'Sconto pronto' },
  { id: 'senza_app', nome: 'Senza app' },
] as const;
/** `con_app` non è una pillola: serve a scegliere l'account a cui collegare una scheda. */
export type FiltroClienti = (typeof filtriClienti)[number]['id'] | 'con_app';

/** Quanto si aspetta dopo l'ultima lettera: di più che in "Chi viene?", qui si rilegge una pagina. */
export const attesaElenco = 300;

// Campi semplici e basta: la rilettura riusa gli oggetti di prima e le righe `memo` non si ridisegnano.
export type ClienteInElenco = {
  id: string;
  senzaApp: boolean;
  nome: string;
  telefonoFinale: string | null;
  tagli: number;
  mancati: number;
  timbri: number;
  premi: number;
};

export type PaginaClienti = {
  clienti: ClienteInElenco[];
  /** Da ripassare tale e quale per la pagina dopo; null alla fine. */
  dopo: Json;
  /** Solo nella prima pagina. */
  totale: number | null;
};

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
const testo = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
const intero = (v: unknown): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;

function cliente(v: unknown): ClienteInElenco | null {
  const o = oggetto(v);
  const id = testo(o?.id);
  if (!o || !id) return null;
  return {
    id,
    senzaApp: o.tipo === 'senza_app',
    nome: [testo(o.nome), testo(o.cognome)].filter(Boolean).join(' ') || 'Senza nome',
    telefonoFinale: testo(o.telefono_finale),
    tagli: intero(o.tagli),
    mancati: intero(o.mancati),
    timbri: intero(o.timbri),
    premi: intero(o.premi_pronti),
  };
}

export function daJsonElenco(json: unknown): PaginaClienti {
  const o = oggetto(json);
  if (!o || !Array.isArray(o.clienti)) throw new Error('elenco_clienti: risposta illeggibile');
  const clienti = o.clienti.map(cliente).filter((c): c is ClienteInElenco => c !== null);
  if (o.clienti.length > 0 && clienti.length === 0) {
    throw new Error('elenco_clienti: nessuna riga leggibile');
  }
  return {
    clienti,
    dopo: oggetto(o.dopo) ? (o.dopo as Json) : null,
    totale: typeof o.totale === 'number' ? intero(o.totale) : null,
  };
}

/** Le pagine in un elenco solo: chi cambia nome tra una pagina e l'altra non compare due volte. */
export function unisciClienti(pagine: readonly PaginaClienti[]): ClienteInElenco[] {
  return [...new Map(pagine.flatMap((p) => p.clienti).map((c) => [c.id, c])).values()];
}

export async function leggiElenco(
  client: ClientSupabase,
  r: { testo: string | null; filtro: FiltroClienti; dopo: Json },
  segnale?: AbortSignal,
): Promise<PaginaClienti> {
  // Vuoto vuol dire tutti: i tipi generati non ammettono null.
  let richiesta = client.rpc('elenco_clienti', {
    testo: r.testo ?? '',
    filtro: r.filtro,
    dopo: r.dopo,
  });
  if (segnale) richiesta = richiesta.abortSignal(segnale);
  const { data, error } = await richiesta;
  if (error) throw error;
  return daJsonElenco(data);
}

const quanti = (n: number, uno: string, molti: string) => (n === 1 ? `1 ${uno}` : `${n} ${molti}`);

/** "Senza app, 14 tagli, 8 timbri"; le cifre del telefono solo se servono (`servonoLeCifre`). */
export function rigaElenco(c: ClienteInElenco, conTelefono = false): string {
  return [
    c.senzaApp ? 'Senza app' : null,
    conTelefono ? finaleTelefono(c.telefonoFinale) : null,
    c.tagli === 0 ? 'nessun taglio' : quanti(c.tagli, 'taglio', 'tagli'),
    c.premi === 0 && c.timbri > 0 ? quanti(c.timbri, 'timbro', 'timbri') : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** La scritta a destra: prima il premio, che si usa adesso; poi le volte che non è venuto. */
export function segnoElenco(
  c: ClienteInElenco,
): { testo: string; colore: 'oro' | 'pericolo' } | null {
  if (c.premi > 0) return { testo: 'Sconto pronto', colore: 'oro' };
  if (c.mancati > 0) {
    return { testo: quanti(c.mancati, 'mancato', 'mancati'), colore: 'pericolo' };
  }
  return null;
}

/** "412 clienti", "1 cliente"; per una ricerca o un filtro è il numero di chi corrisponde. */
export function testoTotale(n: number): string {
  return quanti(n, 'cliente', 'clienti');
}

export function testoElencoVuoto(cercato: string | null, filtro: FiltroClienti): string {
  if (cercato)
    return `Nessun cliente con «${cercato}»${filtro === 'tutti' ? '' : ' in questo filtro'}.`;
  if (filtro === 'premio_pronto') return 'Nessuno ha uno sconto da usare.';
  if (filtro === 'senza_app') return 'Nessun cliente senza app.';
  return 'Ancora nessun cliente: compaiono qui quando si registrano o quando segni un appuntamento.';
}
