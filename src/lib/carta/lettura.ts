// La carta fedeltà di chi è entrato, da `mia_carta()` (docs/spec/tappa-4-fedelta.md). La funzione
// risponde con un json: qui si controlla pezzo per pezzo. Una carta che non si legge per intero è
// un errore da mostrare, mai una carta con numeri inventati.
import type { ClientSupabase } from '@/lib/supabase';

export type Sconto = { sconto: number; testo: string };

export type Carta = {
  /** Il numero stampato sulla carta. */
  numero: number;
  /** Timbri sulla carta: 0 con uno sconto pronto (vedi `timbriMostrati`). */
  timbri: number;
  /** Timbri per lo sconto, scelti dal salone. */
  totale: number;
  /** Lo sconto che si guadagna adesso, dalle impostazioni del salone. */
  sconto: Sconto;
  /** Sconti guadagnati e non ancora usati, dal più vecchio. Ognuno resta com'era quando è nato. */
  pronti: (Sconto & { id: string })[];
  /** Tutti i timbri mai ricevuti: non riparte da zero quando la carta si riempie. */
  ricevuti: number;
  /** Quando è stato usato l'ultimo sconto (ora del server), o `null`. */
  ultimoUso: string | null;
};

function oggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === 'object' && valore !== null && !Array.isArray(valore);
}

function intero(valore: unknown, minimo: number): valore is number {
  return typeof valore === 'number' && Number.isSafeInteger(valore) && valore >= minimo;
}

function leggiSconto(percento: unknown, testo: unknown): Sconto | null {
  if (!intero(percento, 1) || percento > 100) return null;
  if (typeof testo !== 'string' || !testo.trim()) return null;
  return { sconto: percento, testo: testo.trim() };
}

export function leggiCarta(json: unknown): Carta | null {
  if (!oggetto(json)) return null;
  const { numero, timbri, timbri_totali: totale, timbri_ricevuti: ricevuti } = json;
  if (!intero(numero, 1) || !intero(timbri, 0) || !intero(totale, 1) || !intero(ricevuti, 0)) {
    return null;
  }
  const sconto = leggiSconto(json.sconto_percento, json.premio_testo);
  if (!sconto || !Array.isArray(json.premi_pronti)) return null;
  const pronti: Carta['pronti'] = [];
  for (const riga of json.premi_pronti as unknown[]) {
    if (!oggetto(riga) || typeof riga.id !== 'string') return null;
    const pronto = leggiSconto(riga.sconto_percento, riga.testo);
    // Saltare uno sconto illeggibile farebbe sembrare vuota una carta piena.
    if (!pronto) return null;
    pronti.push({ id: riga.id, ...pronto });
  }
  const uso = json.ultimo_uso;
  const ultimoUso = oggetto(uso) && typeof uso.usato_il === 'string' ? uso.usato_il : null;
  return { numero, timbri, totale, sconto, pronti, ricevuti, ultimoUso };
}

export async function leggiMiaCarta(client: ClientSupabase): Promise<Carta> {
  const { data, error } = await client.rpc('mia_carta');
  if (error) throw error;
  const carta = leggiCarta(data);
  if (!carta) throw new Error('carta illeggibile');
  return carta;
}

export type RegoleCarta = Pick<Carta, 'totale' | 'sconto'>;

/** Quanti timbri servono e per cosa: dati pubblici, per i termini d'uso. */
export async function leggiRegoleCarta(client: ClientSupabase): Promise<RegoleCarta> {
  const { data, error } = await client
    .from('impostazioni_salone')
    .select('carta_timbri, carta_sconto_percento, carta_premio_testo')
    .maybeSingle();
  if (error) throw error;
  const sconto = leggiSconto(data?.carta_sconto_percento, data?.carta_premio_testo);
  if (!data || !intero(data.carta_timbri, 1) || !sconto) throw new Error('regole illeggibili');
  return { totale: data.carta_timbri, sconto };
}

/** Con uno sconto pronto la carta è piena: il database ha già tolto i timbri che lo hanno dato. */
export function timbriMostrati(carta: Carta): number {
  return carta.pronti.length > 0 ? carta.totale : Math.min(carta.timbri, carta.totale);
}

/** Lo sconto scritto sulla carta: quello pronto, con le condizioni di allora, o il prossimo. */
export function scontoMostrato(carta: Carta): Sconto {
  return carta.pronti[0] ?? carta.sconto;
}

/**
 * Tra due letture lo sconto in cima è stato usato. Se è solo sparito l'ha tolto una correzione del
 * salone: dire "Sconto usato" sarebbe falso.
 */
export function scontoAppenaUsato(prima: Carta, dopo: Carta): boolean {
  const era = prima.pronti[0];
  if (!era || dopo.pronti.some((p) => p.id === era.id)) return false;
  return dopo.ultimoUso !== null && dopo.ultimoUso !== prima.ultimoUso;
}

/**
 * Quanti timbri battono sulla carta: quelli arrivati dopo `visti`, il numero dell'ultima visita.
 * Senza un'ultima visita (primo accesso su questo dispositivo) nessuno: la carta si mostra com'è.
 */
export function timbriNuovi(carta: Carta, visti: number | null): number {
  if (visti === null) return 0;
  return Math.min(Math.max(0, carta.ricevuti - visti), timbriMostrati(carta));
}
