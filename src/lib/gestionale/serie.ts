// Gli appuntamenti fissi dal gestionale (schermata 28, migrazioni 0036 e 0048): la cadenza, fin
// quando, l'anteprima delle date con l'esito di ciascuna e le chiamate che creano, cambiano e
// fermano una serie. I conti sulle date sono puri: il giorno è sempre AAAA-MM-GG nel calendario
// del salone, come lo intende il server.
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { leggiData, testoData } from '@/components/mini-calendario/mese';
import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { useSessione } from '@/lib/sessione';
import { nomeGiorno, nomeMese, type Giorno } from '@/lib/salone/fuso';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { dataValida } from './agenda';
import { chiaviGestionale } from './chiavi';
import { segnaEsitoLettura, useOperazione, type ChiViene } from './operazioni';

/** Ogni quante settimane: 1–4 (vincolo del database). */
export type Cadenza = 1 | 2 | 3 | 4;
export const cadenze: readonly Cadenza[] = [1, 2, 3, 4];

/** "Fino a" di partenza: sei mesi dalla prima data (specifica, schermata 28). */
export const mesiProposti = 6;
/** "Fino a" al massimo: dodici mesi dalla prima data (T3-07, vincolo del database). */
export const mesiMassimi = 12;

/**
 * `giorno` più `mesi` mesi, come `date + interval 'N months'` di Postgres: se il mese d'arrivo è
 * più corto il giorno si ferma all'ultimo (31 agosto + 6 mesi = 28 o 29 febbraio). Il server
 * controlla la fine della serie con questo stesso conto: l'app non propone mai una data rifiutata.
 */
export function aggiungiMesi(giorno: string, mesi: number): string | null {
  const d = leggiData(giorno);
  if (!d || !Number.isInteger(mesi)) return null;
  const totale = d.anno * 12 + (d.mese - 1) + mesi;
  const anno = Math.floor(totale / 12);
  const mese = (totale % 12) + 1;
  const ultimo = new Date(Date.UTC(anno, mese, 0)).getUTCDate();
  return testoData({ anno, mese, giorno: Math.min(d.giorno, ultimo) });
}

/** La fine proposta per una serie che comincia il giorno `primo`. */
export function finoProposto(primo: string): string | null {
  return aggiungiMesi(primo, mesiProposti);
}

/** L'ultimo giorno che il server accetta come fine. */
export function finoMassimo(primo: string): string | null {
  return aggiungiMesi(primo, mesiMassimi);
}

/**
 * La fine da usare: quella scelta se sta tra la prima data e dodici mesi dopo, altrimenti quella
 * proposta (per esempio dopo aver spostato la prima data di qualche mese).
 */
export function finoEffettivo(scelto: string | null, primo: string): string | null {
  const massimo = finoMassimo(primo);
  if (scelto && dataValida(scelto) && massimo && scelto >= primo && scelto <= massimo) {
    return scelto;
  }
  return finoProposto(primo);
}

/** "Ogni giovedì", "Ogni 2 settimane, il giovedì" (`giornoSettimana` 1 = lunedì). */
export function testoCadenza(ogni: number, giornoSettimana: number): string {
  const giorno = nomeGiorno(giornoSettimana as Giorno).toLowerCase();
  return ogni === 1 ? `Ogni ${giorno}` : `Ogni ${ogni} settimane, il ${giorno}`;
}

/** Il nome della cadenza nella scelta: "Ogni settimana", "Ogni 2 settimane". */
export function nomeCadenza(ogni: Cadenza): string {
  return ogni === 1 ? 'Ogni settimana' : `Ogni ${ogni} settimane`;
}

/** Il giorno della settimana (1 = lunedì) di AAAA-MM-GG. */
export function giornoSettimanaDi(giorno: string): number | null {
  const d = leggiData(giorno);
  if (!d) return null;
  const g = new Date(Date.UTC(d.anno, d.mese - 1, d.giorno)).getUTCDay();
  return g === 0 ? 7 : g;
}

/** "Giovedì 25 giugno", con l'anno se non è `annoDiAdesso`. */
export function testoGiornoLungo(giorno: string, annoDiAdesso: number): string {
  const d = leggiData(giorno);
  const g = giornoSettimanaDi(giorno);
  if (!d || !g) return giorno;
  const base = `${nomeGiorno(g as Giorno)} ${d.giorno} ${nomeMese(d.mese)}`;
  return d.anno === annoDiAdesso ? base : `${base} ${d.anno}`;
}

/** "Gio 10 dic", con l'anno se non è `annoDiAdesso`. */
export function testoGiornoBreve(giorno: string, annoDiAdesso: number): string {
  const d = leggiData(giorno);
  const g = giornoSettimanaDi(giorno);
  if (!d || !g) return giorno;
  const base = `${nomeGiorno(g as Giorno).slice(0, 3)} ${d.giorno} ${nomeMese(d.mese).slice(0, 3)}`;
  return d.anno === annoDiAdesso ? base : `${base} ${d.anno}`;
}

// --- Anteprima ------------------------------------------------------------------------------

/**
 * L'esito di una data, come lo dice `anteprima_serie`. Uno che l'app non conosce (un esito nuovo
 * del server) arriva come testo e vale "salta": l'app non promette mai una data che il server
 * potrebbe non creare.
 */
export type EsitoData =
  | 'libero'
  | 'fuori_orario'
  | 'chiuso'
  | 'assente'
  | 'occupato'
  | 'ora_non_valida'
  | 'passato'
  | 'servizio_non_disponibile'
  | (string & Record<never, never>);

export type DataSerie = {
  /** AAAA-MM-GG nel calendario del salone. */
  giorno: string;
  inizio: Date;
  esito: EsitoData;
  /** Chi occupa quell'ora (nome breve), solo per `occupato`. */
  con: string | null;
};

export type AnteprimaSerie = {
  giornoSettimana: number;
  /** "12:30", l'ora locale del salone, uguale tutto l'anno. */
  ora: string;
  ogniSettimane: number;
  dal: string;
  finoAl: string;
  libere: number;
  fuoriOrario: number;
  saltate: number;
  date: DataSerie[];
};

type Oggetto = Record<string, unknown>;

function oggetto(v: unknown): Oggetto | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
}

function intero(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
}

/** Il JSON di `anteprima_serie`; senza le parti che servono a decidere è un guasto. */
export function daJsonAnteprima(json: unknown): AnteprimaSerie {
  const o = oggetto(json);
  const conti = oggetto(o?.conteggi);
  const giornoSettimana = intero(o?.giorno_settimana);
  const ogni = intero(o?.ogni_settimane);
  const libere = intero(conti?.libero);
  const fuoriOrario = intero(conti?.fuori_orario);
  const saltate = intero(conti?.saltate);
  if (
    !o ||
    giornoSettimana === null ||
    giornoSettimana < 1 ||
    giornoSettimana > 7 ||
    ogni === null ||
    typeof o.ora !== 'string' ||
    !dataValida(o.dal) ||
    !dataValida(o.fino_al) ||
    libere === null ||
    fuoriOrario === null ||
    saltate === null ||
    !Array.isArray(o.date)
  ) {
    throw new Error('anteprima_serie: risposta illeggibile');
  }
  const date: DataSerie[] = [];
  for (const v of o.date) {
    const d = oggetto(v);
    const inizio = typeof d?.inizio === 'string' ? leggiIstante(d.inizio) : null;
    if (!d || !dataValida(d.giorno) || !inizio || typeof d.esito !== 'string') {
      throw new Error('anteprima_serie: data illeggibile');
    }
    date.push({
      giorno: d.giorno,
      inizio,
      esito: d.esito,
      con: typeof d.con === 'string' && d.con.trim() ? d.con.trim() : null,
    });
  }
  return {
    giornoSettimana,
    ora: o.ora,
    ogniSettimane: ogni,
    dal: o.dal,
    finoAl: o.fino_al,
    libere,
    fuoriOrario,
    saltate,
    date,
  };
}

export type ToniEsito = 'libero' | 'avviso' | 'salta';

/**
 * Come si legge l'esito di una data: "Libero", "Salone chiuso: salta", "Luigi assente: salta",
 * "Occupato da Bruno V.: non lo creo", "Fuori orario". Il tono dice il colore (avviso in oro per
 * il fuori orario, che si crea solo con la conferma; salta in grigio forte).
 */
export function testoEsito(
  d: Pick<DataSerie, 'esito' | 'con'>,
  barbiere: string,
): { testo: string; tono: ToniEsito } {
  switch (d.esito) {
    case 'libero':
      return { testo: 'Libero', tono: 'libero' };
    case 'fuori_orario':
      return { testo: 'Fuori orario', tono: 'avviso' };
    case 'chiuso':
      return { testo: 'Salone chiuso: salta', tono: 'salta' };
    case 'assente':
      return { testo: `${barbiere} assente: salta`, tono: 'salta' };
    case 'occupato':
      return {
        testo: d.con ? `Occupato da ${d.con}: non lo creo` : 'Occupato: non lo creo',
        tono: 'salta',
      };
    case 'ora_non_valida':
      return { testo: 'Quell’ora quel giorno non esiste: salta', tono: 'salta' };
    case 'passato':
      return { testo: 'Già passato: salta', tono: 'salta' };
    case 'servizio_non_disponibile':
      return { testo: 'Servizio non disponibile: salta', tono: 'salta' };
    default:
      return { testo: 'Salta', tono: 'salta' };
  }
}

/** Quanti appuntamenti nascono: le date libere, più quelle fuori orario se confermate. */
export function quantiDaCreare(
  a: Pick<AnteprimaSerie, 'libere' | 'fuoriOrario'>,
  fuoriOk: boolean,
) {
  return a.libere + (fuoriOk ? a.fuoriOrario : 0);
}

/** "Salva 28 appuntamenti", "Salva 1 appuntamento". */
export function titoloSalvaSerie(n: number): string {
  return n === 1 ? 'Salva 1 appuntamento' : `Salva ${n} appuntamenti`;
}

/**
 * La riga sopra le date: "28 date: 25 libere, 3 saltano." con le fuori orario a parte. Solo
 * conteggi: chi occupa una data è scritto sulla sua riga.
 */
export function riepilogoAnteprima(a: Pick<AnteprimaSerie, 'libere' | 'fuoriOrario' | 'saltate'>) {
  const totale = a.libere + a.fuoriOrario + a.saltate;
  const parti = [a.libere === 1 ? '1 libera' : `${a.libere} libere`];
  if (a.fuoriOrario > 0) parti.push(`${a.fuoriOrario} fuori orario`);
  if (a.saltate > 0) parti.push(a.saltate === 1 ? '1 salta' : `${a.saltate} saltano`);
  return `${totale === 1 ? '1 data' : `${totale} date`}: ${parti.join(', ')}.`;
}

// --- Le chiamate ----------------------------------------------------------------------------

/** I parametri comuni di anteprima e creazione. */
export type RichiestaSerie = {
  servizioId: string;
  barbiereId: string;
  inizio: Date;
  ogniSettimane: Cadenza;
  /** AAAA-MM-GG. */
  finoAl: string;
};

// I tipi generati segnano come obbligatori anche gli argomenti che la funzione accetta vuoti.
const vuoto = null as unknown as string;

/**
 * Chi, per l'anteprima: un cliente dell'app o una scheda; per un nome nuovo nessuno dei due (non
 * ha ancora appuntamenti suoi da contare: 0048).
 */
function idPerAnteprima(chi: ChiViene | null) {
  return {
    cliente_id: chi?.tipo === 'app' ? chi.clienteId : vuoto,
    cliente_senza_app_id: chi?.tipo === 'senza_app' ? chi.schedaId : vuoto,
  };
}

export async function leggiAnteprimaSerie(
  client: ClientSupabase,
  chi: ChiViene | null,
  r: RichiestaSerie,
  sostituisce: string | null = null,
): Promise<AnteprimaSerie> {
  const { data, error } = await client.rpc('anteprima_serie', {
    ...idPerAnteprima(chi),
    servizio_id: r.servizioId,
    barbiere_id: r.barbiereId,
    inizio: r.inizio.toISOString(),
    ogni_settimane: r.ogniSettimane,
    fino_al: r.finoAl,
    ...(sostituisce ? { sostituisce } : {}),
  });
  if (error) throw error;
  return daJsonAnteprima(data);
}

export type CreaSerie = RichiestaSerie & { chi: ChiViene; fuoriOrarioOk?: boolean };
export type EsitoSerie = { serieId: string; creati: number };

function esitoSerie(data: unknown): EsitoSerie {
  const o = oggetto(data);
  const serieId = typeof o?.serie_id === 'string' ? o.serie_id : null;
  const creati = intero(o?.creati);
  if (!serieId || creati === null) throw new Error('Appuntamento fisso senza risposta');
  return { serieId, creati };
}

export async function creaSerie(client: ClientSupabase, p: CreaSerie): Promise<EsitoSerie> {
  const { chi } = p;
  const { data, error } = await client.rpc('crea_serie', {
    cliente_id: chi.tipo === 'app' ? chi.clienteId : vuoto,
    cliente_senza_app_id: chi.tipo === 'senza_app' ? chi.schedaId : vuoto,
    ...(chi.tipo === 'nuovo'
      ? {
          nuovo_cliente: {
            nome: chi.nome.trim(),
            cognome: chi.cognome?.trim() || null,
            telefono: chi.telefono?.trim() || null,
            crea_comunque: chi.creaComunque === true,
          },
        }
      : {}),
    servizio_id: p.servizioId,
    barbiere_id: p.barbiereId,
    inizio: p.inizio.toISOString(),
    ogni_settimane: p.ogniSettimane,
    fino_al: p.finoAl,
    fuori_orario_ok: p.fuoriOrarioOk === true,
  });
  if (error) throw error;
  return esitoSerie(data);
}

// --- Gli hook -------------------------------------------------------------------------------

/** Crea l'appuntamento fisso; dopo, come ogni modifica, si rileggono agenda e anteprime. */
export function useCreaSerie() {
  return useOperazione(creaSerie, { id: () => null });
}

/**
 * L'anteprima delle date, rifatta dal server a ogni scelta cambiata (chi, servizio, barbiere, ora,
 * cadenza, fine). Intanto restano le date di prima, attenuate: la lista non sparisce a ogni tocco.
 */
export function useAnteprimaSerie(
  chi: ChiViene | null,
  r: RichiestaSerie | null,
  sostituisce: string | null = null,
) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  const parti = r
    ? [
        chi?.tipo === 'app' ? chi.clienteId : chi?.tipo === 'senza_app' ? chi.schedaId : 'nuovo',
        r.servizioId,
        r.barbiereId,
        r.inizio.toISOString(),
        r.ogniSettimane,
        r.finoAl,
        sostituisce,
      ]
    : [];
  return useQuery({
    queryKey: chiaviGestionale.anteprimaSerie(idUtente ?? '', parti),
    queryFn: async () => {
      try {
        const a = await leggiAnteprimaSerie(supabase(), chi, r as RichiestaSerie, sostituisce);
        segnaEsitoLettura(null);
        return a;
      } catch (errore) {
        segnaEsitoLettura(errore);
        if ((errore as { code?: unknown } | null)?.code === '42501' && idUtente) {
          void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
        }
        throw errore;
      }
    },
    enabled: idUtente !== null && r !== null,
    staleTime: 30_000,
    retry: riprovaSeServe,
    placeholderData: (prima: AnteprimaSerie | undefined, letturaPrima) =>
      letturaPrima?.queryKey[1] === idUtente ? prima : undefined,
  });
}
