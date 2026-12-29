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
import type { DettaglioAppuntamento, SerieDelDettaglio } from './appuntamento';
import { azioniDettaglio } from './dettaglio';
import { giornoNelSalone } from './giorni';
import { istanteNelFuso } from './nuovo';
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

export type CreaSerie = RichiestaSerie & {
  chi: ChiViene;
  fuoriOrarioOk?: boolean;
  /** Il rinnovo: la serie che continua (0051). */
  rinnova?: string | null;
};
export type EsitoSerie = {
  serieId: string;
  creati: number;
  /** L'inizio del primo appuntamento creato: si torna all'agenda di quel giorno (0051). */
  primoInizio: Date | null;
};

function esitoSerie(data: unknown): EsitoSerie {
  const o = oggetto(data);
  const serieId = typeof o?.serie_id === 'string' ? o.serie_id : null;
  const creati = intero(o?.creati);
  if (!serieId || creati === null) throw new Error('Appuntamento fisso senza risposta');
  const primoInizio = typeof o?.primo_inizio === 'string' ? leggiIstante(o.primo_inizio) : null;
  return { serieId, creati, primoInizio };
}

/**
 * Le date prese nel frattempo: l'anteprima ne prometteva `promessi`, il server ne ha creati
 * `creati` (le altre le ha saltate perché prese o chiuse tra l'anteprima e il salvataggio). Il
 * testo dell'avviso, o null se sono nati tutti.
 */
export function testoDatePrese(creati: number, promessi: number): string | null {
  const prese = promessi - creati;
  if (!Number.isInteger(prese) || prese <= 0) return null;
  const salvati = `${creati === 1 ? 'Salvato' : 'Salvati'} ${creati} su ${promessi}`;
  return prese === 1
    ? `${salvati}: 1 data è stata presa nel frattempo.`
    : `${salvati}: ${prese} date sono state prese nel frattempo.`;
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
    ...(p.rinnova ? { rinnova: p.rinnova } : {}),
  });
  if (error) throw error;
  return esitoSerie(data);
}

// --- Dal dettaglio: cambiare, fermare, rinnovare ----------------------------------------------

/** Dieci giorni prima dell'ultima data il dettaglio propone di rinnovare (spec, T3-07). */
export const giorniPrimaDelRinnovo = 10;

/** `giorno` più `n` giorni (AAAA-MM-GG). */
function piuGiorni(giorno: string, n: number): string | null {
  const d = leggiData(giorno);
  if (!d || !Number.isInteger(n)) return null;
  const t = new Date(Date.UTC(d.anno, d.mese - 1, d.giorno + n));
  return testoData({ anno: t.getUTCFullYear(), mese: t.getUTCMonth() + 1, giorno: t.getUTCDate() });
}

/**
 * Attiva (ci sono date da fare), finita (non ne restano), fermata dallo staff o cambiata con
 * "Questo e i successivi" (le date nuove sono di un'altra serie).
 */
export type StatoSerie = 'attiva' | 'finita' | 'fermata' | 'cambiata';

export function statoSerie(s: SerieDelDettaglio): StatoSerie {
  if (s.sostituitaDa) return 'cambiata';
  if (s.fermata) return 'fermata';
  return s.prossimi > 0 ? 'attiva' : 'finita';
}

/** La riga "Fisso" del dettaglio: "Ogni giovedì, fino a gio 10 giu", "…, fermato", "…, rinnovato". */
export function rigaFisso(s: SerieDelDettaglio, annoDiAdesso: number): string {
  const cadenza = testoCadenza(s.ogniSettimane, s.giornoSettimana);
  // Senza id la risposta è rovinata: conteggi e fine non sono affidabili, solo la cadenza.
  if (!s.id) return cadenza;
  switch (statoSerie(s)) {
    case 'cambiata':
      return `${cadenza}, cambiato`;
    case 'fermata':
      return `${cadenza}, fermato`;
    case 'finita':
      return s.rinnovataDa ? `${cadenza}, rinnovato` : `${cadenza}, finito`;
    default:
      if (s.rinnovataDa) return `${cadenza}, rinnovato`;
      return s.finoAl
        ? `${cadenza}, fino a ${testoGiornoBreve(s.finoAl, annoDiAdesso).toLowerCase()}`
        : cadenza;
  }
}

/** I minuti dalla mezzanotte di "HH:MM". */
function minutiDi(ora: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(ora);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** I giorni da `da` ad `a` (AAAA-MM-GG); null se una delle due non è una data. */
function giorniTra(da: string, a: string): number | null {
  const x = leggiData(da);
  const y = leggiData(a);
  if (!x || !y) return null;
  return Math.round(
    (Date.UTC(y.anno, y.mese - 1, y.giorno) - Date.UTC(x.anno, x.mese - 1, x.giorno)) / 86_400_000,
  );
}

/**
 * Dove riparte il rinnovo: la prima data della griglia della serie (dal, ogni N settimane, alla
 * sua ora) dopo la fine, e se è già passata (serie finita da un pezzo) la prima ancora davanti.
 * Dalla griglia e non dall'ultimo appuntamento, che può essere stato spostato con "Solo questo" o
 * annullato: il server vuole il rinnovo dopo la fine della serie (0051). null se mancano i dati o
 * l'ora quel giorno non esiste (cambio dell'ora): la si sceglie a mano.
 */
export function inizioRinnovo(s: SerieDelDettaglio, adesso: Date, fuso: string): Date | null {
  const minuti = s.ora ? minutiDi(s.ora) : null;
  const durata = s.dal && s.finoAl ? giorniTra(s.dal, s.finoAl) : null;
  if (minuti === null || !s.dal || durata === null || durata < 0) return null;
  const passo = s.ogniSettimane * 7;
  let giorno = piuGiorni(s.dal, (Math.floor(durata / passo) + 1) * passo);
  // Al più un anno e mezzo di passi: una serie vecchia non fa girare il ciclo all'infinito.
  for (let i = 0; giorno && i < 80; i += 1) {
    const istante = istanteNelFuso(giorno, minuti, fuso);
    if (!istante) return null;
    if (istante > adesso) return istante;
    giorno = piuGiorni(giorno, passo);
  }
  return null;
}

/**
 * Da dove parte "Questo e i successivi": il giorno dell'appuntamento aperto all'ora della serie,
 * anche se questa data era stata spostata con "Solo questo" a un'altra ora (0051). Se quell'ora
 * quel giorno non c'è (cambio dell'ora) o è già passata, l'ora dell'appuntamento.
 */
export function inizioDelCambio(d: DettaglioAppuntamento, adesso: Date, fuso: string): Date {
  const minuti = d.serie?.ora ? minutiDi(d.serie.ora) : null;
  const giorno = giornoNelSalone(d.inizio, fuso);
  const istante = minuti !== null && giorno ? istanteNelFuso(giorno, minuti, fuso) : null;
  return istante && istante > adesso ? istante : d.inizio;
}

/**
 * Il giorno dell'ultima data, se va proposto il rinnovo: serie attiva o appena finita (non fermata,
 * cambiata o già rinnovata) e oggi a dieci giorni o meno dall'ultima data. Nessun rinnovo
 * automatico (spec).
 */
export function rinnovoDa(s: SerieDelDettaglio, adesso: Date, fuso: string): string | null {
  const stato = statoSerie(s);
  if ((stato !== 'attiva' && stato !== 'finita') || !s.id || !s.ultimo || s.rinnovataDa) {
    return null;
  }
  const ultimo = giornoNelSalone(s.ultimo, fuso);
  const oggi = giornoNelSalone(adesso, fuso);
  const soglia = oggi ? piuGiorni(oggi, giorniPrimaDelRinnovo) : null;
  return ultimo && soglia && ultimo <= soglia ? ultimo : null;
}

/**
 * La prossima mezzanotte del salone dopo `adesso`: il dettaglio si ridisegna anche lì, perché
 * "Rinnova" compare a dieci giorni dall'ultima data contati in giorni del salone (0051).
 */
export function prossimaMezzanotte(adesso: Date, fuso: string): Date | null {
  const oggi = giornoNelSalone(adesso, fuso);
  const domani = oggi ? piuGiorni(oggi, 1) : null;
  return domani ? istanteNelFuso(domani, 0, fuso) : null;
}

/** Dal dettaglio di un appuntamento fisso: "Questo e i successivi" o il rinnovo. */
export type ModoFisso = 'cambia' | 'rinnova';

/** La serie su cui si può agire: attiva (o finita, per il rinnovo), con id e un cliente. */
function serieDi(d: DettaglioAppuntamento): SerieDelDettaglio | null {
  return d.serie && d.serie.id && d.cliente.tipo !== 'anonimo' ? d.serie : null;
}

/** "Questo e i successivi": serie attiva e questo appuntamento ancora da fare. */
export function puoCambiareSerie(d: DettaglioAppuntamento, adesso: Date): boolean {
  const s = serieDi(d);
  return s !== null && statoSerie(s) === 'attiva' && azioniDettaglio(d, adesso).modifica;
}

/** "Ferma l'appuntamento fisso": serie attiva (anche da un appuntamento passato). */
export function puoFermareSerie(d: DettaglioAppuntamento): boolean {
  return Boolean(d.serie?.id) && d.serie !== null && statoSerie(d.serie) === 'attiva';
}

/** Il rinnovo: dieci giorni prima dell'ultima data (`rinnovoDa`) e con una data da cui ripartire. */
export function puoRinnovare(d: DettaglioAppuntamento, adesso: Date, fuso: string): boolean {
  const s = serieDi(d);
  return (
    s !== null && rinnovoDa(s, adesso, fuso) !== null && inizioRinnovo(s, adesso, fuso) !== null
  );
}

/** "Finisce il 25 giugno", "È finito il 25 giugno" (con l'anno se non è `annoDiAdesso`). */
export function testoRinnovo(ultimo: string, oggi: string, annoDiAdesso: number): string {
  const d = leggiData(ultimo);
  if (!d) return 'Finisce presto';
  const quando = `il ${d.giorno} ${nomeMese(d.mese)}${d.anno === annoDiAdesso ? '' : ` ${d.anno}`}`;
  return ultimo < oggi ? `È finito ${quando}` : `Finisce ${quando}`;
}

/**
 * Da che giorno cambia la serie con "Questo e i successivi": quello dell'appuntamento aperto. La
 * prima data nuova può venire prima, ma dopo la data precedente (`primoGiornoDelCambio`): il
 * server annulla dal primo dei due giorni, quindi mai una data che sta prima di "questo" (0051).
 */
export function giornoDelCambio(questo: Date, fuso: string): string | null {
  return giornoNelSalone(questo, fuso);
}

/**
 * Il primo giorno che "Questo e i successivi" accetta come prima data nuova: il giorno dopo la
 * data precedente del fisso (`SerieDelDettaglio.precedente`), o null se non ce n'è una. Il server
 * rifiuta un giorno prima con `prima_della_precedente`.
 */
export function primoGiornoDelCambio(s: SerieDelDettaglio, fuso: string): string | null {
  const precedente = s.precedente ? giornoNelSalone(s.precedente, fuso) : null;
  return precedente ? piuGiorni(precedente, 1) : null;
}

export type CambiaSerie = RichiestaSerie & {
  serieId: string;
  /** AAAA-MM-GG: `giornoDelCambio`, il giorno dell'appuntamento da cui si cambia. */
  daData: string;
  /** Il dettaglio da cui si è partiti, da rileggere dopo. */
  appuntamentoId: string;
  fuoriOrarioOk?: boolean;
};

export async function cambiaSerie(client: ClientSupabase, p: CambiaSerie): Promise<EsitoSerie> {
  const { data, error } = await client.rpc('cambia_serie', {
    serie_id: p.serieId,
    da_data: p.daData,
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

export type FermaSerie = { serieId: string; appuntamentoId: string };

/** Ferma la serie da oggi: annulla le date da fare con un messaggio solo. Quante ne annulla. */
export async function fermaSerie(client: ClientSupabase, p: FermaSerie): Promise<number> {
  const { data, error } = await client.rpc('ferma_serie', { serie_id: p.serieId });
  if (error) throw error;
  return typeof data === 'number' && Number.isInteger(data) && data >= 0 ? data : 0;
}

// --- Gli hook -------------------------------------------------------------------------------

/** Crea l'appuntamento fisso; dopo, come ogni modifica, si rileggono agenda e anteprime. */
export function useCreaSerie() {
  return useOperazione(creaSerie, { id: () => null });
}

/** "Questo e i successivi"; dopo si rilegge anche il dettaglio da cui si è partiti. */
export function useCambiaSerie() {
  return useOperazione(cambiaSerie, { id: (p) => p.appuntamentoId });
}

/** "Ferma l'appuntamento fisso". */
export function useFermaSerie() {
  return useOperazione(fermaSerie, { id: (p) => p.appuntamentoId });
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
