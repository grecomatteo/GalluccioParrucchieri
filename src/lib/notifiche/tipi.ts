// Il tocco su una notifica: il messaggio porta solo `tipo` e `appuntamento_id` (postino,
// servizi/postino/src/esiti.ts). L'app riconosce i tipi da un elenco chiuso e apre solo il dettaglio
// di un appuntamento: mai un percorso preso dalla notifica (specifica, "Notifiche").
import type { Href } from 'expo-router';

import { parametroUuid } from '@/lib/prenotazione/parametri';

/** I tipi per il cliente di `private.tipo_notifica` (migrazioni 0023, 0033, 0035 e 0036). */
export const tipiNotifica = [
  'confermata',
  'spostata',
  'disdetta',
  'annullata_dal_salone',
  'modificata_dal_salone',
  'annullata_per_chiusura',
  'serie_creata',
  'serie_cambiata',
  'serie_fermata',
  'promemoria_giorno_prima',
  'promemoria_ora_prima',
] as const;

export type TipoNotifica = (typeof tipiNotifica)[number];

/** I messaggi che rispondono a un'azione del cliente: l'app ha già detto l'esito. */
const esitiDelCliente: readonly TipoNotifica[] = ['confermata', 'spostata', 'disdetta'];

export type DatiNotifica = { tipo: TipoNotifica; appuntamentoId: string };

/** I dati di una notifica se sono nostri e ben fatti, altrimenti null (si ignora). */
export function datiNotifica(data: unknown): DatiNotifica | null {
  if (typeof data !== 'object' || data === null) return null;
  const { tipo, appuntamento_id } = data as Record<string, unknown>;
  if (typeof tipo !== 'string' || !(tipiNotifica as readonly string[]).includes(tipo)) return null;
  const appuntamentoId =
    typeof appuntamento_id === 'string' ? parametroUuid(appuntamento_id) : null;
  if (appuntamentoId === null) return null;
  return { tipo: tipo as TipoNotifica, appuntamentoId };
}

/** Dove porta il tocco: il dettaglio dell'appuntamento, o niente. */
export function percorsoDellaNotifica(data: unknown): Href | null {
  const dati = datiNotifica(data);
  return dati ? `/appuntamenti/${dati.appuntamentoId}` : null;
}

// Gli appuntamenti appena prenotati, spostati o disdetti da questo telefono, con l'ora: la loro
// notifica, se arriva con l'app aperta, non si mostra (l'esito l'app l'ha già detto).
const appenaFatti = new Map<string, number>();
const finestraMs = 5 * 60_000;

/** Da chiamare dopo una prenotazione, uno spostamento o una disdetta riusciti. */
export function ricordaEsitoMostrato(ids: string[], adesso: number = Date.now()): void {
  for (const [id, quando] of appenaFatti) {
    if (adesso - quando > finestraMs) appenaFatti.delete(id);
  }
  for (const id of ids) appenaFatti.set(id, adesso);
}

/** Una notifica arrivata con l'app aperta si mostra? No solo per l'esito appena visto. */
export function mostraInPrimoPiano(data: unknown, adesso: number = Date.now()): boolean {
  const dati = datiNotifica(data);
  if (!dati || !esitiDelCliente.includes(dati.tipo)) return true;
  const quando = appenaFatti.get(dati.appuntamentoId);
  return quando === undefined || adesso - quando > finestraMs;
}

/** Solo per i test. */
export function dimenticaEsitiMostrati(): void {
  appenaFatti.clear();
}
