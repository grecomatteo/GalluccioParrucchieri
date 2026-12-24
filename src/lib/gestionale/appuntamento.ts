// Il dettaglio di un appuntamento per lo staff, da `appuntamento_salone(id)` (migrazioni 0030 e
// 0032): servizio con il prezzo, stato, cliente con i dati che servono a chiamarlo, la versione
// per le modifiche e lo storico. Solo qui escono telefono e cognome: l'agenda non li ha.
import { leggiIstante } from '@/lib/salone/appuntamento';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import type { ClientSupabase } from '@/lib/supabase';
import type { Database } from '@/lib/database.types';

import type { StatoAppuntamento } from './agenda';
import { rifiutoLocale } from './errori';
import { daJsonCarta, type CartaCliente } from './scheda-cliente';

/**
 * I motivi noti oggi; uno nuovo del database (chiusura, serie: 0035 e 0036) arriva come testo
 * finché i tipi non si rigenerano, invece di sparire.
 */
export type MotivoAnnullamento =
  Database['public']['Enums']['motivo_annullamento'] | (string & Record<never, never>);

export type ClienteDettaglio =
  | {
      tipo: 'app' | 'senza_app';
      id: string;
      nome: string;
      cognome: string | null;
      telefono: string | null;
      clienteDal: Date | null;
      tagli: number;
      mancati: number;
    }
  /** Account eliminato o dati cancellati dopo 24 mesi: nessun dato. */
  | { tipo: 'anonimo' };

export type AzioneStorico =
  | 'creato'
  | 'spostato'
  | 'modificato'
  | 'annullato'
  | 'mancato'
  | 'svolto'
  | 'era_venuto'
  | 'riattivato'
  | 'collegato';

export type FotoStorico = {
  barbiere: string | null;
  servizio: string | null;
  inizio: Date | null;
  stato: StatoAppuntamento | null;
};

export type VoceStorico = {
  quando: Date;
  azione: AzioneStorico;
  autore: 'cliente' | 'staff' | 'sistema';
  /** "Dario R." per lo staff; null se l'account non c'è più o non è dello staff. */
  chi: string | null;
  prima: FotoStorico | null;
  dopo: FotoStorico;
};

export type DettaglioAppuntamento = {
  id: string;
  barbiereId: string;
  barbiere: string;
  servizioId: string;
  servizio: string;
  prezzoCentesimi: number;
  inizio: Date;
  fine: Date;
  stato: StatoAppuntamento;
  motivo: MotivoAnnullamento | null;
  annullatoIl: Date | null;
  creatoIl: Date | null;
  /**
   * `aggiornato_il` esattamente come l'ha scritto il server, con i microsecondi: si ripassa alle
   * modifiche e il server lo confronta con `=`. Convertito in `Date` perderebbe i microsecondi e
   * ogni modifica risulterebbe "cambiata nel frattempo".
   */
  versione: string;
  serieId: string | null;
  /** L'appuntamento fisso di cui fa parte (0036). */
  serie: SerieDelDettaglio | null;
  fuoriOrario: boolean;
  fuoriOrarioOk: boolean;
  cliente: ClienteDettaglio;
  /** La giornata è stata confermata: da qui si corregge, non si segna (0054). */
  confermato: boolean;
  /** La carta fedeltà del cliente; null senza cliente. */
  carta: CartaCliente | null;
  /** Dal più vecchio. */
  storico: VoceStorico[];
};

/**
 * L'appuntamento fisso visto dal dettaglio (0036): cadenza e giorno sono obbligatori, il resto
 * può mancare in una risposta rovinata e spegne solo le azioni che ne hanno bisogno.
 */
export type SerieDelDettaglio = {
  id: string | null;
  /** Barbiere e servizio della serie (0051): il cambio e il rinnovo partono da questi. */
  barbiereId: string | null;
  servizioId: string | null;
  ogniSettimane: number;
  /** 1 = lunedì. */
  giornoSettimana: number;
  /** "HH:MM" nel fuso del salone. */
  ora: string | null;
  /** AAAA-MM-GG. */
  dal: string | null;
  finoAl: string | null;
  /** Fermata dallo staff ("Ferma"): niente più azioni sulla serie. */
  fermata: boolean;
  /** Cambiata con "Questo e i successivi": le azioni stanno sulla serie nuova. */
  sostituitaDa: string | null;
  /** Rinnovata (0051): il rinnovo continua questa serie, non se ne propone un altro. */
  rinnovataDa: string | null;
  /** Quanti appuntamenti restano da fare in tutto il fisso, rinnovo compreso: li annulla "Ferma". */
  prossimi: number;
  /** L'inizio dell'ultimo appuntamento da fare della serie. */
  ultimo: Date | null;
  /**
   * L'inizio dell'ultima data del fisso ancora in agenda in un giorno prima di questo
   * appuntamento: "Questo e i successivi" non può cominciare quel giorno o prima (0051).
   */
  precedente: Date | null;
};

type Oggetto = Record<string, unknown>;

const stati: readonly StatoAppuntamento[] = ['prenotato', 'svolto', 'annullato', 'mancato'];
const azioni: readonly AzioneStorico[] = [
  'creato',
  'spostato',
  'modificato',
  'annullato',
  'mancato',
  'svolto',
  'era_venuto',
  'riattivato',
  'collegato',
];
const autori = ['cliente', 'staff', 'sistema'] as const;

function oggetto(v: unknown): Oggetto | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
}

function testo(v: unknown): string | null {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

function istante(v: unknown): Date | null {
  return typeof v === 'string' ? leggiIstante(v) : null;
}

function numero(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

function stato(v: unknown): StatoAppuntamento | null {
  return stati.find((s) => s === v) ?? null;
}

function cliente(v: unknown): ClienteDettaglio {
  const o = oggetto(v);
  const id = testo(o?.id);
  if (!o || (o.tipo !== 'app' && o.tipo !== 'senza_app') || !id) return { tipo: 'anonimo' };
  return {
    tipo: o.tipo,
    id,
    nome: testo(o.nome) ?? 'Cliente',
    cognome: testo(o.cognome),
    telefono: testo(o.telefono),
    clienteDal: istante(o.cliente_dal),
    tagli: numero(o.tagli),
    mancati: numero(o.mancati),
  };
}

function foto(v: unknown): FotoStorico | null {
  const o = oggetto(v);
  if (!o) return null;
  return {
    barbiere: testo(o.barbiere),
    servizio: testo(o.servizio),
    inizio: istante(o.inizio),
    stato: stato(o.stato),
  };
}

function serie(v: unknown): DettaglioAppuntamento['serie'] {
  const o = oggetto(v);
  const ogni = o?.ogni_settimane;
  const giorno = o?.giorno_settimana;
  if (typeof ogni !== 'number' || !Number.isInteger(ogni) || ogni < 1) return null;
  if (typeof giorno !== 'number' || !Number.isInteger(giorno) || giorno < 1 || giorno > 7) {
    return null;
  }
  const ora = testo(o?.ora);
  return {
    id: testo(o?.id),
    barbiereId: testo(o?.barbiere_id),
    servizioId: testo(o?.servizio_id),
    ogniSettimane: ogni,
    giornoSettimana: giorno,
    ora: ora && /^([01]\d|2[0-3]):[0-5]\d$/.test(ora) ? ora : null,
    dal: giornoValido(o?.dal),
    finoAl: giornoValido(o?.fino_al),
    fermata: typeof o?.fermata_il === 'string' && o.fermata_il.length > 0,
    sostituitaDa: testo(o?.sostituita_da),
    rinnovataDa: testo(o?.rinnovata_da),
    prossimi: numero(o?.prossimi),
    ultimo: istante(o?.ultimo),
    precedente: istante(o?.precedente),
  };
}

function giornoValido(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function voce(v: unknown): VoceStorico | null {
  const o = oggetto(v);
  const quando = istante(o?.quando);
  const azione = azioni.find((a) => a === o?.azione);
  const autore = autori.find((a) => a === o?.autore);
  const dopo = foto(o?.dopo);
  if (!o || !quando || !azione || !autore || !dopo) return null;
  return { quando, azione, autore, chi: testo(o.chi), prima: foto(o.prima), dopo };
}

/** Il JSON di `appuntamento_salone`; senza le parti che servono alle modifiche è un guasto. */
export function daJsonDettaglio(json: unknown): DettaglioAppuntamento {
  const o = oggetto(json);
  const id = testo(o?.id);
  const barbiereId = testo(o?.barbiere_id);
  const servizioId = testo(o?.servizio_id);
  const inizio = istante(o?.inizio);
  const fine = istante(o?.fine);
  const s = stato(o?.stato);
  const versione = testo(o?.aggiornato_il);
  if (
    !o ||
    !id ||
    !barbiereId ||
    !servizioId ||
    !inizio ||
    !fine ||
    fine <= inizio ||
    !s ||
    !versione ||
    !istante(versione)
  ) {
    throw new Error('appuntamento_salone: risposta illeggibile');
  }
  return {
    id,
    barbiereId,
    barbiere: testo(o.barbiere) ?? 'Barbiere',
    servizioId,
    servizio: testo(o.servizio) ?? 'Servizio',
    prezzoCentesimi: numero(o.prezzo_centesimi),
    inizio,
    fine,
    stato: s,
    motivo: testo(o.motivo_annullamento),
    annullatoIl: istante(o.annullato_il),
    creatoIl: istante(o.creato_il),
    versione,
    serieId: testo(o.serie_id),
    serie: serie(o.serie),
    fuoriOrario: o.fuori_orario === true,
    fuoriOrarioOk: o.fuori_orario_ok === true,
    cliente: cliente(o.cliente),
    confermato: istante(o.confermato_il) !== null,
    carta: daJsonCarta(o.carta),
    storico: (Array.isArray(o.storico) ? o.storico : [])
      .map(voce)
      .filter((x): x is VoceStorico => x !== null),
  };
}

/**
 * Legge il dettaglio. Un id che non è un uuid (indirizzo scritto a mano, notifica rovinata) si
 * ferma qui con `non_trovato`, come un appuntamento che non c'è: nessuna richiesta parte.
 */
export async function leggiDettaglio(
  client: ClientSupabase,
  id: string,
): Promise<DettaglioAppuntamento> {
  const valido = parametroUuid(id);
  if (!valido) throw rifiutoLocale('non_trovato', 'Appuntamento non trovato');
  const { data, error } = await client.rpc('appuntamento_salone', { appuntamento_id: valido });
  if (error) throw error;
  return daJsonDettaglio(data);
}
