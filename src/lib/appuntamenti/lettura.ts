// Gli appuntamenti del cliente collegato, da `miei_appuntamenti()` (migrazione 0021): anche con
// servizio o barbiere disattivati (la RLS li nasconderebbe) e con `modificabile_fino`, il limite
// per spostare o disdire deciso dal server. L'app lo mostra e non lo calcola da sola.
import type { Database } from '@/lib/database.types';
import { leggiIstante } from '@/lib/salone/appuntamento';
import type { ClientSupabase } from '@/lib/supabase';

type Enums = Database['public']['Enums'];
export type StatoAppuntamento = Enums['stato_appuntamento'];
export type MotivoAnnullamento = Enums['motivo_annullamento'];

export type Appuntamento = {
  id: string;
  inizio: Date;
  fine: Date;
  stato: StatoAppuntamento;
  motivo: MotivoAnnullamento | null;
  /** true se nasce da uno spostamento (ha un appuntamento vecchio collegato). */
  spostato: boolean;
  /** L'appuntamento vecchio che questo sostituisce (spostamento), se c'è. */
  sostituisceId: string | null;
  prezzoCentesimi: number;
  servizio: { id: string; nome: string; attivo: boolean };
  barbiere: { id: string; nome: string; attivo: boolean };
  /**
   * Fino a quando si sposta o si disdice dall'app (inizio meno il limite). C'è per ogni
   * `prenotato`, anche già oltre il limite: per sapere se si può usare `modificabile()`.
   */
  modificabileFino: Date | null;
};

type Riga = Database['public']['Functions']['miei_appuntamenti']['Returns'][number];

/** Una riga che non si legge (date rovinate) si scarta, mai un appuntamento con dati inventati. */
export function daRigaMiei(riga: Riga): Appuntamento | null {
  const inizio = typeof riga.inizio === 'string' ? leggiIstante(riga.inizio) : null;
  const fine = typeof riga.fine === 'string' ? leggiIstante(riga.fine) : null;
  if (!riga.id || !inizio || !fine || fine <= inizio) return null;
  // Nei tipi generati sono tutte non vuote, ma motivo, sostituto e limite spesso lo sono.
  const limite = riga.modificabile_fino as string | null;
  return {
    id: riga.id,
    inizio,
    fine,
    stato: riga.stato,
    motivo: (riga.motivo_annullamento as MotivoAnnullamento | null) ?? null,
    spostato: Boolean(riga.sostituisce_id as string | null),
    sostituisceId: (riga.sostituisce_id as string | null) || null,
    prezzoCentesimi: riga.prezzo_centesimi,
    servizio: {
      id: riga.servizio_id,
      nome: riga.servizio_nome?.trim() || 'Servizio',
      attivo: riga.servizio_attivo,
    },
    barbiere: {
      id: riga.barbiere_id,
      nome: riga.barbiere_nome?.trim() || 'Barbiere',
      attivo: riga.barbiere_attivo,
    },
    modificabileFino: limite ? leggiIstante(limite) : null,
  };
}

export async function leggiMieiAppuntamenti(client: ClientSupabase): Promise<Appuntamento[]> {
  const { data, error } = await client.rpc('miei_appuntamenti');
  if (error) throw error;
  const righe = data ?? [];
  const appuntamenti = righe.map(daRigaMiei).filter((a): a is Appuntamento => a !== null);
  // Righe che arrivano ma nessuna si legge: è un guasto, non "nessun appuntamento".
  if (righe.length > 0 && appuntamenti.length === 0) throw new Error('appuntamenti illeggibili');
  return appuntamenti;
}

export type AppuntamentiDivisi = { prossimi: Appuntamento[]; passati: Appuntamento[] };

/**
 * Prossimi: prenotati non ancora finiti, dal più vicino. Passati: tutti gli altri, dal più
 * recente. Gli annullati per uno spostamento non compaiono: al loro posto c'è il nuovo, segnato
 * "spostato" (specifica, "nello storico il cliente vede spostato e non due appuntamenti").
 */
export function dividiAppuntamenti(
  appuntamenti: Appuntamento[],
  adesso: Date = new Date(),
): AppuntamentiDivisi {
  const prossimi: Appuntamento[] = [];
  const passati: Appuntamento[] = [];
  for (const a of appuntamenti) {
    if (a.stato === 'annullato' && a.motivo === 'spostato') continue;
    if (a.stato === 'prenotato' && a.fine > adesso) prossimi.push(a);
    else passati.push(a);
  }
  prossimi.sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
  passati.sort((a, b) => b.inizio.getTime() - a.inizio.getTime());
  return { prossimi, passati };
}

/** Si può spostare o disdire dall'app adesso? Lo dice il limite del server. */
export function modificabile(
  a: Pick<Appuntamento, 'stato' | 'modificabileFino'>,
  adesso: Date = new Date(),
): boolean {
  return a.stato === 'prenotato' && a.modificabileFino !== null && adesso < a.modificabileFino;
}

/**
 * Si può spostare dall'app adesso? Entro il limite e con il servizio ancora attivo: un servizio
 * disattivato non ha orari da offrire (si può solo disdire). La stessa regola per il dettaglio,
 * la schermata dello spostamento e la card del prossimo appuntamento.
 */
export function siPuoSpostare(
  a: Pick<Appuntamento, 'stato' | 'modificabileFino'> & { servizio: { attivo: boolean } },
  adesso: Date,
): boolean {
  return a.servizio.attivo && modificabile(a, adesso);
}

/**
 * Il limite per spostare o disdire calcolato come il server (`modificabile_fino`): l'inizio meno
 * `ore_limite_modifica` del salone (senza limite, l'inizio). Serve dove la riga del server non
 * c'è: la card della Home e l'appuntamento appena fatto. Con le regole non ancora lette si conta
 * fino all'inizio: decide comunque il server, e lo spostamento ricontrolla.
 */
export function limiteDaRegole(inizio: Date, oreLimite: number | null | undefined): Date {
  return new Date(inizio.getTime() - (oreLimite ?? 0) * 3_600_000);
}

/**
 * Per ogni servizio, il primo appuntamento prenotato non ancora finito (anche in corso), per
 * segnarlo al passo 1 ("Ne hai già uno"): è la stessa regola di `gia_prenotato` nel trigger.
 */
export function prenotatiPerServizio(appuntamenti: Appuntamento[], adesso: Date = new Date()) {
  const perServizio = new Map<string, Appuntamento>();
  for (const a of dividiAppuntamenti(appuntamenti, adesso).prossimi) {
    if (!perServizio.has(a.servizio.id)) perServizio.set(a.servizio.id, a);
  }
  return perServizio;
}

/**
 * L'appuntamento del cliente che ha fatto rifiutare una prenotazione o uno spostamento, per
 * "Vedi l'appuntamento": con `gia_prenotato` quello in programma per lo stesso servizio (la regola
 * del trigger), con `niente_sovrapposizioni_cliente` il primo, non annullato, che si sovrappone
 * all'orario scelto (come il vincolo, che conta anche quelli già segnati fatti o mancati). I
 * confini non si toccano: uno che finisce quando l'altro comincia non blocca. `escludi` è
 * l'appuntamento che si sta spostando. null se nella cache non c'è.
 */
export function appuntamentoCheBlocca(
  appuntamenti: Appuntamento[],
  codice: string,
  richiesta: { servizio: string; inizio: Date; fine: Date; escludi?: string },
  adesso: Date = new Date(),
): Appuntamento | null {
  if (codice === 'gia_prenotato') {
    return (
      dividiAppuntamenti(appuntamenti, adesso).prossimi.find(
        (a) => a.id !== richiesta.escludi && a.servizio.id === richiesta.servizio,
      ) ?? null
    );
  }
  if (codice === 'niente_sovrapposizioni_cliente') {
    return (
      [...appuntamenti]
        .sort((a, b) => a.inizio.getTime() - b.inizio.getTime())
        .find(
          (a) =>
            a.id !== richiesta.escludi &&
            a.stato !== 'annullato' &&
            a.inizio < richiesta.fine &&
            a.fine > richiesta.inizio,
        ) ?? null
    );
  }
  return null;
}

/**
 * Come si riprenota un appuntamento già fatto: lo stesso servizio con lo stesso barbiere. Senza
 * servizio si riparte dal passo 1: non si prenota più, oppure ce n'è già uno in programma e il
 * server rifiuterebbe (`gia_prenotato`); il passo 1 lo segna con "Ne hai già uno".
 */
export function comeRiprenotare(
  a: Pick<Appuntamento, 'servizio' | 'barbiere'>,
  miei: Appuntamento[],
  adesso: Date,
): { servizio: string | null; barbiere: string } {
  const giaInProgramma = miei.some(
    (x) => x.stato === 'prenotato' && x.servizio.id === a.servizio.id && x.fine > adesso,
  );
  return {
    servizio: a.servizio.attivo && !giaInProgramma ? a.servizio.id : null,
    barbiere: a.barbiere.id,
  };
}

/**
 * Quello che vale adesso al posto di uno spostato, anche dopo più spostamenti di fila; `null` se
 * non è stato spostato o se chi lo sostituisce non c'è.
 */
export function appuntamentoNuovo(
  a: Pick<Appuntamento, 'id'>,
  miei: Appuntamento[],
): Appuntamento | null {
  let ultimo: Appuntamento | null = null;
  // Al massimo un passo per appuntamento: dati rovinati che girano in tondo non bloccano la pagina.
  for (let passi = 0; passi < miei.length; passi += 1) {
    const dopo = miei.find((x) => x.sostituisceId === (ultimo ?? a).id);
    if (!dopo || dopo.id === a.id) break;
    ultimo = dopo;
  }
  return ultimo;
}

/** I tagli fatti, dal più recente: lo storico sotto la carta fedeltà. */
export function tagliFatti(appuntamenti: Appuntamento[]): Appuntamento[] {
  return appuntamenti
    .filter((a) => a.stato === 'svolto')
    .sort((a, b) => b.inizio.getTime() - a.inizio.getTime());
}
