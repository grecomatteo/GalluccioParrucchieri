// Collegare un cliente senza app al suo account (migrazione 0057): appuntamenti, timbri e premi della
// scheda passano sull'account e la scheda sparisce. Non si annulla: solo il proprietario, con la
// persona davanti. Il telefono uguale è un suggerimento, non una prova.
import { adessoServer } from '@/lib/orologio';
import type { ClientSupabase } from '@/lib/supabase';
import { leggiIstante } from '@/lib/salone/appuntamento';

import { erroreDelSalone } from './errori';
import { insisti } from './insisti';
import { useOperazione } from './operazioni';
import { leggiStoria, type CartaCliente } from './scheda-cliente';
import { esitoIncerto } from './timbri';

export type EsitoCollega = {
  appuntamenti: number;
  /** Restano senza cliente: nel passato si sovrapponevano a uno dell'account. */
  staccati: number;
  timbri: number;
  premi: number;
  persi: number;
};

const numero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;

function esito(json: unknown): EsitoCollega | null {
  const o = (json ?? {}) as Record<string, unknown>;
  const [appuntamenti, timbri, premi] = [numero(o.appuntamenti), numero(o.timbri), numero(o.premi)];
  // Riuscito ma illeggibile: non è un errore, la scheda è già passata.
  if (appuntamenti === null || timbri === null || premi === null) return null;
  return {
    appuntamenti,
    timbri,
    premi,
    staccati: numero(o.staccati) ?? 0,
    persi: numero(o.persi) ?? 0,
  };
}

export type Collega = {
  scheda: string;
  cliente: string;
  /** Un tentativo di prima, per gli stessi due, è finito senza risposta. */
  incerto?: boolean;
};

/** Più di così tra un tentativo senza risposta e il successivo non passa, neanche a mano. */
const collegamentoRecente = 15 * 60 * 1000;

/**
 * La scheda è sparita dopo un tentativo senza risposta: era arrivato quello, o l'ha tolta o
 * collegata altrove qualcun altro? Lo dice la storia dell'account.
 */
async function appenaCollegata(client: ClientSupabase, cliente: string): Promise<boolean> {
  const { righe } = await leggiStoria(client, cliente, null);
  const dopo = adessoServer().getTime() - collegamentoRecente;
  return righe.some((r) => r.tipo === 'scheda_collegata' && Date.parse(r.quando) >= dopo);
}

/**
 * Collega. Se la risposta si perde ripete da sola: la seconda volta il server dice `non_trovato`,
 * perché la scheda è già passata. Allora si guarda la storia dell'account: `null` vuol dire fatto,
 * senza numeri.
 */
export async function collegaCliente(
  client: ClientSupabase,
  { scheda, cliente, incerto = false }: Collega,
): Promise<EsitoCollega | null> {
  let volte = 0;
  return insisti(async (segnale) => {
    // Si ripete solo dopo un esito che non si sa.
    const diNuovo = volte++ > 0 || incerto;
    const { data, error } = await client
      .rpc('salone_collega_cliente', { scheda, cliente })
      .abortSignal(segnale);
    if (!error) return esito(data);
    if (diNuovo && erroreDelSalone(error).codice === 'non_trovato') {
      if (await appenaCollegata(client, cliente)) return null;
    }
    throw error;
  });
}

export function useCollegaCliente() {
  return useOperazione(collegaCliente, { id: () => null });
}

// --- Testi --------------------------------------------------------------------------------

const quanti = (n: number, uno: string, molti: string) => (n === 1 ? `1 ${uno}` : `${n} ${molti}`);
const persi = (n: number) =>
  n === 0 ? '' : n === 1 ? ' 1 timbro in più si perde.' : ` ${n} timbri in più si perdono.`;

/** Come sarà la carta dell'account, con le regole del database (`regola_premi`). */
export function anteprimaCollega(
  scheda: CartaCliente | null,
  account: CartaCliente | null,
): string {
  // Non voleva la carta (0106): non c'è niente da sommare. Un account la carta ce l'ha sempre.
  if (!scheda || !account) return 'La carta resta quella dell’account.';
  const premi = scheda.pronti.length + account.pronti.length;
  const insieme = scheda.timbri + account.timbri;
  if (premi > 0) {
    const inizio =
      account.pronti.length === 0
        ? `Passa anche ${quanti(premi, 'sconto pronto', 'sconti pronti')}: la carta diventa piena.`
        : scheda.pronti.length === 0
          ? 'La sua carta è già piena.'
          : `Le due carte sono piene: avrà ${premi} sconti da usare, uno alla volta.`;
    if (insieme === 0) return inizio;
    return `${inizio} ${insieme === 1 ? '1 timbro si perde.' : `${insieme} timbri si perdono.`}`;
  }
  if (insieme >= account.totale) {
    return `La carta si riempie e lo sconto è pronto.${persi(insieme - account.totale)}`;
  }
  return scheda.timbri === 0
    ? `La carta resta a ${insieme} su ${account.totale}.`
    : `La carta passa da ${account.timbri} a ${insieme} su ${account.totale}.`;
}

export function testoEsitoCollega(e: EsitoCollega | null, totale: number): string {
  if (!e) return 'La sua storia è sulla sua carta.';
  const passati =
    e.appuntamenti === 0
      ? e.staccati === 0
        ? 'Non c’erano appuntamenti da passare.'
        : 'Nessun appuntamento è passato.'
      : e.appuntamenti === 1
        ? 'È passato 1 appuntamento.'
        : `Sono passati ${e.appuntamenti} appuntamenti.`;
  const staccati =
    e.staccati === 0
      ? ''
      : e.staccati === 1
        ? ' 1 del passato era alla stessa ora di un altro e resta senza cliente.'
        : ` ${e.staccati} del passato erano alla stessa ora di altri e restano senza cliente.`;
  const carta =
    e.premi === 0
      ? ` La carta è a ${e.timbri} su ${totale}.`
      : e.premi === 1
        ? ' La carta è piena e lo sconto è pronto.'
        : ` La carta è piena, con ${e.premi} sconti da usare.`;
  const andati =
    e.persi === 0
      ? ''
      : e.persi === 1
        ? ' 1 timbro in più è andato perso.'
        : ` ${e.persi} timbri in più sono andati persi.`;
  return `${passati}${staccati}${carta}${andati}`;
}

/**
 * Gli appuntamenti della scheda alla stessa ora di uno dell'account. I futuri si spostano; di quelli
 * già iniziati prima si dice se la persona è venuta (0069).
 */
export type Sovrapposto = { id: string; inizio: string; cosaFare: 'sposta' | 'presenza' };

export function sovrappostiDaErrore(errore: unknown): Sovrapposto[] {
  const { codice } = erroreDelSalone(errore);
  if (codice !== 'appuntamenti_sovrapposti' && codice !== 'presenza_da_confermare') return [];
  const cosaFare = codice === 'presenza_da_confermare' ? 'presenza' : 'sposta';
  try {
    const voci: unknown = JSON.parse(String((errore as { details?: unknown }).details));
    if (!Array.isArray(voci)) return [];
    const letti = voci.flatMap((v): Sovrapposto[] => {
      const { scheda, inizio } = (v ?? {}) as Record<string, unknown>;
      return typeof scheda === 'string' && typeof inizio === 'string' && leggiIstante(inizio)
        ? [{ id: scheda, inizio, cosaFare }]
        : [];
    });
    // Uno della scheda può toccarne due dell'account: si mostra una volta.
    return [...new Map(letti.map((s) => [s.id, s])).values()];
  } catch {
    return [];
  }
}

/** I rifiuti, detti per il collegamento. */
export function testoErroreCollega(errore: unknown): string {
  if (esitoIncerto(errore)) {
    return 'Non sappiamo se è arrivato. Tocca di nuovo: non può succedere due volte.';
  }
  const e = erroreDelSalone(errore);
  if (e.codice === '42501') return 'Può collegare un cliente solo il proprietario.';
  if (e.codice === 'rete') return 'Senza rete non si può collegare. Non è cambiato niente.';
  if (e.codice === 'non_trovato') return 'La scheda o l’account non ci sono più.';
  if (e.codice === 'appuntamento_cambiato') {
    return 'Qualcuno ha appena cambiato questa scheda. Non è cambiato niente: riprova.';
  }
  return `${e.titolo}. ${e.testo}`;
}
