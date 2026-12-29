// La conferma di fine giornata (schermata 29, migrazione 0054): chi è venuto prende il timbro. Qui
// le letture di `giornate_da_confermare` e `fine_giornata`, i conti e i testi (puri), e le due
// scritture. Gli hook di lettura stanno in index.ts, accanto a quelli dell'agenda.
import type { QueryClient } from '@tanstack/react-query';

import type { Database } from '@/lib/database.types';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { nomeGiorno } from '@/lib/salone/fuso';
import type { ClientSupabase } from '@/lib/supabase';

import { dataValida } from './agenda';
import { chiaviGestionale } from './chiavi';
import { rifiutoLocale } from './errori';
import { giornoSettimana, numeroGiorno } from './giorni';
import { useOperazione } from './operazioni';

type Stato = Exclude<Database['public']['Enums']['stato_appuntamento'], 'annullato'>;
const stati: readonly Stato[] = ['prenotato', 'svolto', 'mancato'];

// Gli istanti restano testo ISO: così la rilettura di ogni minuto riusa gli oggetti di prima
// (confronto di TanStack Query, che non conosce `Date`) e le righe `memo` non si ridisegnano.
export type RigaFineGiornata = {
  id: string;
  inizio: string;
  fine: string;
  barbiereId: string;
  barbiere: string;
  clienteId: string | null;
  cliente: string | null;
  servizio: string;
  stato: Stato;
  confermato: boolean;
  prendeTimbro: boolean;
  cartaPiena: boolean;
  /** Come arriva dal server, microsecondi compresi: la correzione la confronta. */
  versione: string;
};

export type FineGiornata = {
  giorno: string;
  /** Falso per un giorno futuro o oltre il limite. */
  siPuo: boolean;
  giorniRimasti: number;
  nonIniziati: number;
  righe: RigaFineGiornata[];
};

export type GiornataDaConfermare = { giorno: string; daConfermare: number; giorniRimasti: number };
export type OltreLimite = {
  id: string;
  inizio: string;
  cliente: string | null;
  clienteId: string | null;
};
export type GiornateDaConfermare = { giornate: GiornataDaConfermare[]; oltreLimite: OltreLimite[] };

// --- Lettura ------------------------------------------------------------------------------

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
const testo = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
const istante = (v: unknown): string | null =>
  typeof v === 'string' && leggiIstante(v) !== null ? v : null;
const numero = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function riga(v: unknown): RigaFineGiornata | null {
  const r = oggetto(v);
  const id = testo(r?.id);
  const inizio = istante(r?.inizio);
  const fine = istante(r?.fine);
  const barbiereId = testo(r?.barbiere_id);
  const stato = stati.find((s) => s === r?.stato);
  const versione = istante(r?.versione);
  if (!r || !id || !inizio || !fine || !barbiereId || !stato || !versione) return null;
  return {
    id,
    inizio,
    fine,
    barbiereId,
    barbiere: testo(r.barbiere) ?? 'Barbiere',
    clienteId: testo(r.cliente_id),
    cliente: testo(r.cliente),
    servizio: testo(r.servizio) ?? 'Servizio',
    stato,
    confermato: r.confermato === true,
    prendeTimbro: r.prende_timbro === true,
    cartaPiena: r.carta_piena === true,
    versione,
  };
}

/**
 * Una riga rovinata si scarta (dopo la conferma il server la conta in `restano`); se non se ne
 * legge nessuna è un guasto, mai "nessun appuntamento" per sbaglio.
 */
export function daJsonFineGiornata(json: unknown): FineGiornata {
  const o = oggetto(json);
  if (!o || !dataValida(o.giorno) || !Array.isArray(o.appuntamenti)) {
    throw new Error('fine_giornata: risposta illeggibile');
  }
  const righe = o.appuntamenti.map(riga).filter((r): r is RigaFineGiornata => r !== null);
  if (o.appuntamenti.length > 0 && righe.length === 0) {
    throw new Error('fine_giornata: nessuna riga leggibile');
  }
  return {
    giorno: o.giorno,
    siPuo: o.si_puo === true,
    giorniRimasti: numero(o.giorni_rimasti),
    nonIniziati: numero(o.non_iniziati),
    righe,
  };
}

export function daJsonGiornate(json: unknown): GiornateDaConfermare {
  const o = oggetto(json);
  if (!o || !Array.isArray(o.giornate)) {
    throw new Error('giornate_da_confermare: risposta illeggibile');
  }
  return {
    giornate: o.giornate.flatMap((v) => {
      const g = oggetto(v);
      if (!g || !dataValida(g.giorno) || numero(g.da_confermare) < 1) return [];
      return [
        {
          giorno: g.giorno,
          daConfermare: numero(g.da_confermare),
          giorniRimasti: numero(g.giorni_rimasti),
        },
      ];
    }),
    oltreLimite: (Array.isArray(o.oltre_limite) ? o.oltre_limite : []).flatMap((v) => {
      const x = oggetto(v);
      const id = testo(x?.appuntamento_id);
      const inizio = istante(x?.inizio);
      if (!x || !id || !inizio) return [];
      return [{ id, inizio, cliente: testo(x.cliente), clienteId: testo(x.cliente_id) }];
    }),
  };
}

export async function leggiGiornateDaConfermare(
  client: ClientSupabase,
): Promise<GiornateDaConfermare> {
  const { data, error } = await client.rpc('giornate_da_confermare');
  if (error) throw error;
  return daJsonGiornate(data);
}

export async function leggiFineGiornata(
  client: ClientSupabase,
  giorno: string,
): Promise<FineGiornata> {
  if (!dataValida(giorno)) throw rifiutoLocale('parametri_non_validi', 'Richiesta non valida');
  const { data, error } = await client.rpc('fine_giornata', { giorno });
  if (error) throw error;
  return daJsonFineGiornata(data);
}

// --- Scelte e conti -----------------------------------------------------------------------

/** Le scelte cambiate a mano: id dell'appuntamento → è venuto. */
export type Scelte = Readonly<Record<string, boolean>>;

/** Prenotato vuol dire venuto finché non si dice altro; chi è già segnato "non venuto" resta tale. */
export function venuto(r: RigaFineGiornata, scelte: Scelte): boolean {
  if (r.confermato) return r.stato === 'svolto';
  return scelte[r.id] ?? r.stato !== 'mancato';
}

export type ContoFineGiornata = {
  timbri: number;
  cartaPiena: number;
  /** Venuti senza cliente (account eliminato), senza carta (0106) o con il timbro di quel taglio già consumato. */
  senzaTimbro: number;
  nonVenuti: number;
  totale: number;
};

export function contoFineGiornata(
  righe: readonly RigaFineGiornata[],
  scelte: Scelte,
): ContoFineGiornata {
  const conto = { timbri: 0, cartaPiena: 0, senzaTimbro: 0, nonVenuti: 0, totale: 0 };
  for (const r of righe) {
    if (r.confermato) continue;
    conto.totale += 1;
    if (!venuto(r, scelte)) conto.nonVenuti += 1;
    else if (r.prendeTimbro) conto.timbri += 1;
    else if (r.cartaPiena) conto.cartaPiena += 1;
    else conto.senzaTimbro += 1;
  }
  return conto;
}

export function daMandare(
  righe: readonly RigaFineGiornata[],
  scelte: Scelte,
): { venuti: string[]; nonVenuti: string[] } {
  const aperte = righe.filter((r) => !r.confermato);
  return {
    venuti: aperte.filter((r) => venuto(r, scelte)).map((r) => r.id),
    nonVenuti: aperte.filter((r) => !venuto(r, scelte)).map((r) => r.id),
  };
}

// --- Testi --------------------------------------------------------------------------------

const quanti = (n: number, uno: string, molti: string): string | null =>
  n === 0 ? null : n === 1 ? `1 ${uno}` : `${n} ${molti}`;
const unisci = (parti: (string | null)[]): string => parti.filter(Boolean).join(', ');

/** "24 timbri, 1 carta piena, 1 non venuto", senza gli zeri. */
export function testoConto(c: ContoFineGiornata): string {
  return unisci([
    quanti(c.timbri, 'timbro', 'timbri'),
    quanti(c.cartaPiena, 'carta piena', 'carte piene'),
    quanti(c.senzaTimbro, 'senza timbro', 'senza timbro'),
    quanti(c.nonVenuti, 'non venuto', 'non venuti'),
  ]);
}

/** "Mercoledì 9". */
export function giornoBreve(giorno: string): string {
  return `${nomeGiorno(giornoSettimana(giorno))} ${numeroGiorno(giorno)}`;
}

/** I giorni che restano si dicono solo quando sono pochi (2 o meno). */
export function testoGiorniRimasti(rimasti: number): string | null {
  if (rimasti < 0 || rimasti > 2) return null;
  if (rimasti === 0) return 'Ultimo giorno per confermare.';
  return rimasti === 1
    ? 'Resta 1 giorno per confermare.'
    : `Restano ${rimasti} giorni per confermare.`;
}

export type AvvisoGiornata = {
  /** Il giorno che si apre con "Apri". */
  giorno: string;
  testo: string;
  scadenza: string | null;
  /** Il nome del pulsante per il lettore di schermo: dice sempre quale giorno si apre. */
  apri: string;
};

/**
 * L'avviso in cima all'agenda e nella barra laterale: i giorni passati da confermare, e oggi solo
 * quando i suoi appuntamenti sono finiti. Si apre il giorno scelto in agenda, se è tra questi:
 * altrimenti il più vecchio, che scade per primo. La scadenza è sempre quella del più vecchio.
 */
export function avvisoGiornate(
  giornate: readonly GiornataDaConfermare[],
  oggi: string,
  oggiFinita: boolean,
  scelto?: string | null,
): AvvisoGiornata | null {
  const utili = giornate
    .filter((g) => g.giorno < oggi || (g.giorno === oggi && oggiFinita))
    .sort((a, b) => a.giorno.localeCompare(b.giorno));
  const prima = utili[0];
  if (!prima) return null;
  const scadenza = testoGiorniRimasti(prima.giorniRimasti);
  if (utili.length > 1) {
    const giorno = utili.find((g) => g.giorno === scelto)?.giorno ?? prima.giorno;
    const testo = `${utili.length} giorni da confermare`;
    return {
      giorno,
      testo,
      apri: `Apri ${giornoBreve(giorno).toLowerCase()}. ${testo}`,
      scadenza: scadenza
        ? `${giornoBreve(prima.giorno)}: ${scadenza.charAt(0).toLowerCase()}${scadenza.slice(1)}`
        : null,
    };
  }
  const quale = prima.giorno === oggi ? 'Oggi' : giornoBreve(prima.giorno);
  const testo = `${quale}: ${prima.daConfermare} da confermare`;
  return { giorno: prima.giorno, testo, scadenza, apri: `Apri: ${testo}` };
}

/** Nessuno deve ancora cominciare e chi è prenotato ha finito. Senza lettura non si sa: no. */
export function giornataFinita(giornata: FineGiornata | undefined, adesso: number): boolean {
  return (
    giornata !== undefined &&
    giornata.nonIniziati === 0 &&
    giornata.righe.every((r) => r.stato !== 'prenotato' || Date.parse(r.fine) <= adesso)
  );
}

// --- Scritture ----------------------------------------------------------------------------

export type ConfermaGiornata = { giorno: string; venuti: string[]; nonVenuti: string[] };
export type Saltato = { id: string; motivo: string };
export type EsitoConferma = {
  venuti: number;
  nonVenuti: number;
  timbri: number;
  premi: number;
  cartaPiena: number;
  restano: number;
  saltati: Saltato[];
};

export async function confermaGiornata(
  client: ClientSupabase,
  p: ConfermaGiornata,
): Promise<EsitoConferma> {
  const { data, error } = await client.rpc('conferma_giornata', {
    giorno: p.giorno,
    venuti: p.venuti,
    non_venuti: p.nonVenuti,
  });
  if (error) throw error;
  const o = oggetto(data);
  if (!o || typeof o.venuti !== 'number' || typeof o.non_venuti !== 'number') {
    throw new Error('conferma_giornata: risposta illeggibile');
  }
  return {
    venuti: o.venuti,
    nonVenuti: o.non_venuti,
    timbri: numero(o.timbri),
    premi: numero(o.premi),
    cartaPiena: numero(o.carta_piena),
    restano: numero(o.restano),
    saltati: (Array.isArray(o.saltati) ? o.saltati : []).flatMap((v) => {
      const s = oggetto(v);
      const id = testo(s?.id);
      return id ? [{ id, motivo: testo(s?.motivo) ?? '' }] : [];
    }),
  };
}

export function testoEsitoConferma(e: EsitoConferma): string {
  return unisci([
    quanti(e.timbri, 'timbro', 'timbri'),
    quanti(e.premi, 'sconto pronto', 'sconti pronti'),
    quanti(e.cartaPiena, 'carta piena', 'carte piene'),
    quanti(e.nonVenuti, 'non venuto', 'non venuti'),
  ]);
}

const motiviSaltati: Record<string, string> = {
  annullato: 'annullato nel frattempo',
  non_trovato: 'non c’è più',
};

/**
 * Chi è rimasto fuori e perché, una riga per persona. Chi era già confermato si conta soltanto: è
 * il caso di una conferma ripetuta dopo una risposta persa, e non c'è niente da rivedere.
 */
export function testoSaltati(
  saltati: readonly Saltato[],
  nomi: Readonly<Record<string, string>>,
): string[] {
  const gia = saltati.filter((s) => s.motivo === 'gia_confermato').length;
  return [
    ...saltati
      .filter((s) => s.motivo !== 'gia_confermato')
      .map(
        (s) => `${nomi[s.id] ?? 'Cliente'}: ${motiviSaltati[s.motivo] ?? 'cambiato nel frattempo'}`,
      ),
    ...(gia > 0 ? [gia === 1 ? '1 era già confermato' : `${gia} erano già confermati`] : []),
  ];
}

const timbri = ['dato', 'tolto', 'consumato', 'carta_piena', 'nessuno'] as const;
export type EsitoTimbro = (typeof timbri)[number];
export type CorreggiPresenza = { id: string; venuto: boolean; versione: string; giorno: string };
export type EsitoCorrezione = { timbro: EsitoTimbro; versione: string | null };

export async function correggiPresenza(
  client: ClientSupabase,
  p: CorreggiPresenza,
): Promise<EsitoCorrezione> {
  const { data, error } = await client.rpc('salone_correggi_presenza', {
    appuntamento_id: p.id,
    venuto: p.venuto,
    versione: p.versione,
  });
  if (error) throw error;
  const o = oggetto(data);
  return {
    timbro: timbri.find((t) => t === o?.timbro) ?? 'nessuno',
    versione: istante(o?.versione),
  };
}

export function testoCorrezione(
  cliente: string,
  eVenuto: boolean,
  timbro: EsitoTimbro,
  /** L'appuntamento non ha più un cliente: account eliminato, o doppione di una scheda collegata. */
  senzaCliente = false,
): string {
  const inizio = `${cliente}: segnato come ${eVenuto ? 'venuto' : 'non venuto'}`;
  switch (timbro) {
    case 'dato':
      return `${inizio}, timbro dato.`;
    case 'tolto':
      return `${inizio}, timbro tolto.`;
    case 'consumato':
      return `${inizio}. Il timbro resta: lo sconto è già stato usato.`;
    case 'carta_piena':
      return `${inizio}. La carta è piena, niente timbro.`;
    case 'nessuno':
      return eVenuto && senzaCliente
        ? `${inizio}. Qui non c’è più il cliente, quindi niente timbro: se gli spetta, aggiungilo dalla sua scheda.`
        : `${inizio}.`;
  }
}

/** Le righe appena confermate cambiano subito, senza aspettare la rilettura che parte dopo. */
function cambiaRighe(
  client: QueryClient,
  idUtente: string,
  giorno: string,
  cambia: (r: RigaFineGiornata) => RigaFineGiornata,
) {
  client.setQueryData<FineGiornata>(chiaviGestionale.fineGiornata(idUtente, giorno), (dati) =>
    dati ? { ...dati, righe: dati.righe.map(cambia) } : dati,
  );
  void client.invalidateQueries({ queryKey: chiaviGestionale.dettagli(idUtente) });
}

export function useConfermaGiornata() {
  return useOperazione(confermaGiornata, {
    id: () => null,
    subito: (client, idUtente, p, esito) => {
      const saltati = new Set(esito.saltati.map((s) => s.id));
      const si = new Set(p.venuti);
      const no = new Set(p.nonVenuti);
      cambiaRighe(client, idUtente, p.giorno, (r) =>
        saltati.has(r.id) || !(si.has(r.id) || no.has(r.id))
          ? r
          : { ...r, stato: si.has(r.id) ? 'svolto' : 'mancato', confermato: true },
      );
    },
  });
}

export function useCorreggiPresenza() {
  return useOperazione(correggiPresenza, {
    id: (p) => p.id,
    subito: (client, idUtente, p, esito) =>
      cambiaRighe(client, idUtente, p.giorno, (r) =>
        r.id === p.id
          ? {
              ...r,
              stato: p.venuto ? 'svolto' : 'mancato',
              confermato: true,
              versione: esito.versione ?? r.versione,
            }
          : r,
      ),
  });
}
