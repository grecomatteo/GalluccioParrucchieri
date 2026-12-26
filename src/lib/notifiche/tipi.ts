// Il tocco su una notifica: il messaggio porta solo `tipo` e `appuntamento_id`, oppure `giornata`
// (la fine giornata), `avviso_id` (un avviso del salone) o niente altro (la carta piena): postino, servizi/postino/src/esiti.ts. L'app
// riconosce i tipi da un elenco chiuso e apre solo il dettaglio di un appuntamento o la carta
// (cliente), l'agenda su quell'appuntamento o la fine giornata (staff): mai un percorso preso dalla
// notifica (specifica, "Notifiche"). Un avviso dello staff su un telefono dove ora c'è un
// cliente (o nessuno) si ignora: non si mostra con l'app aperta e il tocco non apre niente.
import type { Href } from 'expo-router';

import { giornoDallaRotta } from '@/lib/gestionale/giorni';
import { parametroUuid } from '@/lib/prenotazione/parametri';

/** I tipi su un appuntamento di `private.tipo_notifica` (migrazioni 0023, 0033, 0035 e 0036). */
const tipiAppuntamento = [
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
  // Gli avvisi ai barbieri (migrazione 0034, T3-11): un cliente ha prenotato, spostato o disdetto.
  'staff_nuova',
  'staff_spostata',
  'staff_disdetta',
] as const;

type TipoAppuntamento = (typeof tipiAppuntamento)[number];
/** Con i due della fedeltà, senza appuntamento (migrazione 0065). */
export type TipoNotifica = TipoAppuntamento | 'premio_pronto' | 'fine_giornata' | 'avviso';

const tipiStaff: readonly TipoNotifica[] = [
  'staff_nuova',
  'staff_spostata',
  'staff_disdetta',
  'fine_giornata',
];

/** L'avviso è per lo staff (si apre nel gestionale, solo se chi usa il telefono è dello staff)? */
export function eAvvisoStaff(tipo: TipoNotifica): boolean {
  return tipiStaff.includes(tipo);
}

// Chi usa il telefono adesso è dello staff? Lo tiene aggiornato il gestore delle notifiche dal
// ruolo letto; serve al gestore delle notifiche in arrivo, che non sta dentro React.
let staffSulTelefono = false;

export function ricordaStaffSulTelefono(staff: boolean): void {
  staffSulTelefono = staff;
}

/** I messaggi che rispondono a un'azione del cliente: l'app ha già detto l'esito. */
const esitiDelCliente: readonly TipoNotifica[] = ['confermata', 'spostata', 'disdetta'];

export type DatiNotifica =
  | { tipo: TipoAppuntamento; appuntamentoId: string }
  /** `giornata`: AAAA-MM-GG nel calendario del salone. */
  | { tipo: 'fine_giornata'; giornata: string }
  | { tipo: 'premio_pronto' }
  /**
   * Un avviso del salone, pronto o scritto a mano. `avviso_id` è l'id della riga di
   * `avvisi_ricevuti` (quello di `miei_avvisi`), non la sua colonna `avviso_id`.
   */
  | { tipo: 'avviso'; avvisoId: string };

const eTipoAppuntamento = (tipo: unknown): tipo is TipoAppuntamento =>
  (tipiAppuntamento as readonly unknown[]).includes(tipo);

/** I dati di una notifica se sono nostri e ben fatti, altrimenti null (si ignora). */
export function datiNotifica(data: unknown): DatiNotifica | null {
  if (typeof data !== 'object' || data === null) return null;
  const { tipo, appuntamento_id, avviso_id, giornata: giorno } = data as Record<string, unknown>;
  if (tipo === 'premio_pronto') return { tipo };
  if (tipo === 'fine_giornata') {
    const giornata = giornoDallaRotta(giorno);
    return giornata === null ? null : { tipo, giornata };
  }
  if (tipo === 'avviso') {
    const avvisoId = typeof avviso_id === 'string' ? parametroUuid(avviso_id) : null;
    return avvisoId === null ? null : { tipo, avvisoId };
  }
  if (!eTipoAppuntamento(tipo)) return null;
  const appuntamentoId =
    typeof appuntamento_id === 'string' ? parametroUuid(appuntamento_id) : null;
  if (appuntamentoId === null) return null;
  return { tipo, appuntamentoId };
}

/**
 * Dove porta il tocco: il dettaglio dell'appuntamento per il cliente; per lo staff l'agenda, che
 * si apre sul giorno e sul barbiere dell'appuntamento (`?apri=`), o la fine giornata di quel giorno;
 * la carta per il premio (lo staff non ce l'ha nel gestionale). Niente per un avviso dello staff se
 * chi usa il telefono non lo è più.
 */
export function percorsoDellaNotifica(
  data: unknown,
  staff: boolean = staffSulTelefono,
): Href | null {
  const dati = datiNotifica(data);
  if (!dati) return null;
  if (dati.tipo === 'premio_pronto') return staff ? null : '/carta';
  // Gli avvisi vanno ai soli clienti: su un telefono dove ora c'è lo staff non si aprono.
  if (dati.tipo === 'avviso') return staff ? null : `/i-tuoi-avvisi/${dati.avvisoId}`;
  if (dati.tipo === 'fine_giornata')
    return staff ? `/agenda/fine-giornata?giorno=${dati.giornata}` : null;
  if (eAvvisoStaff(dati.tipo)) return staff ? `/agenda?apri=${dati.appuntamentoId}` : null;
  return `/appuntamenti/${dati.appuntamentoId}`;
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
export function mostraInPrimoPiano(
  data: unknown,
  adesso: number = Date.now(),
  staff: boolean = staffSulTelefono,
): boolean {
  const dati = datiNotifica(data);
  if (dati && eAvvisoStaff(dati.tipo)) return staff;
  if (!dati || !('appuntamentoId' in dati) || !esitiDelCliente.includes(dati.tipo)) return true;
  const quando = appenaFatti.get(dati.appuntamentoId);
  return quando === undefined || adesso - quando > finestraMs;
}

/** Solo per i test. */
export function dimenticaEsitiMostrati(): void {
  appenaFatti.clear();
  staffSulTelefono = false;
}
