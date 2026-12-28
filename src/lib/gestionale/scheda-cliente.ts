// La scheda di un cliente per lo staff (schermata 31, migrazione 0056): `scheda_cliente` e
// `storico_cliente`, letti pezzo per pezzo, e i testi. Il telefono arriva intero solo a chi può
// vederlo: agli altri restano le ultime tre cifre. Gli hook stanno in index.ts.
import type { ClientSupabase } from '@/lib/supabase';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { formattaOra, nomeGiorno, nomeMese, partiNelFuso } from '@/lib/salone/fuso';

import type { StatoAppuntamento } from './agenda';
import { rifiutoLocale } from './errori';

export type PremioPronto = { id: string; sconto: number; testo: string };

/** La carta come la vede lo staff, nella scheda e nel dettaglio di un appuntamento. */
export type CartaCliente = {
  numero: number;
  /** Zero con un premio pronto: la carta è piena (`timbriDellaCarta`). */
  timbri: number;
  totale: number;
  pronti: PremioPronto[];
};

export type SchedaCliente = {
  id: string;
  tipo: 'app' | 'senza_app';
  nome: string;
  cognome: string | null;
  telefono: string | null;
  telefonoFinale: string | null;
  /** Gli istanti restano testo ISO: la rilettura di ogni minuto riusa gli oggetti di prima. */
  clienteDal: string | null;
  tagli: number;
  mancati: number;
  prossimo: { id: string; inizio: string; barbiere: string; servizio: string } | null;
  /** Null solo per chi non ha l'app e non vuole la carta (0106). */
  carta: CartaCliente | null;
  senzaCartaDal: string | null;
  /**
   * Gli account con lo stesso telefono, per collegare la scheda. Null quando non si collega: ha già
   * l'app, o chi guarda non è il proprietario.
   */
  candidati: Candidato[] | null;
};

export type Candidato = {
  id: string;
  nome: string;
  cognome: string | null;
  telefonoFinale: string | null;
};

export type RigaStoria = { chiave: string; quando: string } & (
  | {
      tipo: 'appuntamento';
      id: string;
      /** Null se non si legge: la riga si vede e basta, senza "Correggi". */
      versione: string | null;
      confermato: boolean;
      barbiere: string;
      servizio: string;
      stato: StatoAppuntamento;
      timbro: 'dato' | 'carta_piena' | 'no';
    }
  | { tipo: 'timbri_a_mano'; quantita: number; chi: string | null }
  | { tipo: 'premio_pronto'; sconto: number; stato: 'pronto' | 'usato' | 'tolto' }
  | {
      tipo: 'premio_usato';
      premioId: string;
      sconto: number;
      modo: 'qr' | 'a_mano';
      chi: string | null;
      /** Un uso di prima, già rimesso: si legge ma non si rimette un'altra volta. */
      rimesso: boolean;
    }
  | { tipo: 'premio_tolto' | 'premio_rimesso'; sconto: number; chi: string | null }
  | { tipo: 'scheda_collegata'; chi: string | null }
);

export type PaginaStoria = { righe: RigaStoria[]; primaDi: string | null };

// --- Lettura ------------------------------------------------------------------------------

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
const testo = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
const istante = (v: unknown): string | null =>
  typeof v === 'string' && leggiIstante(v) !== null ? v : null;
const intero = (v: unknown, minimo = 0): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= minimo ? v : null;
const unoDi = <T extends string>(valori: readonly T[], v: unknown): T | null =>
  valori.find((x) => x === v) ?? null;

/** Una carta che non si legge per intero è `null`: mai numeri inventati. */
export function daJsonCarta(json: unknown): CartaCliente | null {
  const o = oggetto(json);
  const numero = typeof o?.numero === 'string' ? intero(Number(o.numero), 1) : intero(o?.numero, 1);
  const timbri = intero(o?.timbri);
  const totale = intero(o?.timbri_totali, 1);
  if (!o || numero === null || timbri === null || totale === null) return null;
  if (!Array.isArray(o.premi_pronti)) return null;
  const pronti: PremioPronto[] = [];
  for (const v of o.premi_pronti as unknown[]) {
    const p = oggetto(v);
    const id = testo(p?.id);
    const sconto = intero(p?.sconto_percento, 1);
    const cosa = testo(p?.testo);
    if (!id || sconto === null || !cosa) return null;
    pronti.push({ id, sconto, testo: cosa });
  }
  return { numero, timbri, totale, pronti };
}

function prossimo(v: unknown): SchedaCliente['prossimo'] {
  const o = oggetto(v);
  const id = testo(o?.id);
  const inizio = istante(o?.inizio);
  if (!o || !id || !inizio) return null;
  return {
    id,
    inizio,
    barbiere: testo(o.barbiere) ?? 'Barbiere',
    servizio: testo(o.servizio) ?? 'Servizio',
  };
}

function candidati(v: unknown): Candidato[] | null {
  if (!Array.isArray(v)) return null;
  return v.flatMap((x): Candidato[] => {
    const o = oggetto(x);
    const id = testo(o?.id);
    if (!o || !id) return [];
    return [
      {
        id,
        nome: testo(o.nome) ?? 'Cliente',
        cognome: testo(o.cognome),
        telefonoFinale: testo(o.telefono_finale),
      },
    ];
  });
}

export function daJsonScheda(json: unknown): SchedaCliente {
  const o = oggetto(json);
  const id = testo(o?.id);
  const tipo = unoDi(['app', 'senza_app'] as const, o?.tipo);
  const carta = daJsonCarta(o?.carta);
  const senzaCartaDal = tipo === 'senza_app' ? istante(o?.senza_carta_dal) : null;
  // Senza carta e senza il motivo è una carta che non si legge, non un cliente che non la vuole.
  if (!o || !id || !tipo || (!carta && !senzaCartaDal))
    throw new Error('scheda_cliente: risposta illeggibile');
  return {
    id,
    tipo,
    nome: testo(o.nome) ?? 'Cliente',
    cognome: testo(o.cognome),
    telefono: testo(o.telefono),
    telefonoFinale: testo(o.telefono_finale),
    clienteDal: istante(o.cliente_dal),
    tagli: intero(o.tagli) ?? 0,
    mancati: intero(o.mancati) ?? 0,
    prossimo: prossimo(o.prossimo),
    carta,
    senzaCartaDal: carta ? null : senzaCartaDal,
    candidati: tipo === 'senza_app' ? candidati(o.candidati) : null,
  };
}

function riga(v: unknown): RigaStoria | null {
  const o = oggetto(v);
  const quando = istante(o?.quando);
  if (!o || !quando) return null;
  const chi = testo(o.chi);
  if (o.tipo === 'appuntamento') {
    const id = testo(o.id);
    const stato = unoDi(['prenotato', 'svolto', 'annullato', 'mancato'] as const, o.stato);
    if (!id || !stato) return null;
    return {
      tipo: o.tipo,
      chiave: `a-${id}`,
      quando,
      id,
      versione: istante(o.versione),
      confermato: o.confermato === true,
      barbiere: testo(o.barbiere) ?? 'Barbiere',
      servizio: testo(o.servizio) ?? 'Servizio',
      stato,
      timbro: unoDi(['dato', 'carta_piena'] as const, o.timbro) ?? 'no',
    };
  }
  if (o.tipo === 'timbri_a_mano') {
    const quantita = intero(o.quantita, Number.MIN_SAFE_INTEGER);
    if (!quantita) return null;
    return { tipo: o.tipo, chiave: `t-${quando}-${quantita}`, quando, quantita, chi };
  }
  if (o.tipo === 'scheda_collegata') {
    return { tipo: o.tipo, chiave: `c-${quando}`, quando, chi };
  }
  const premio = testo(o.premio_id);
  const sconto = intero(o.sconto_percento, 1);
  if (!premio || sconto === null) return null;
  const base = { chiave: `${String(o.tipo)}-${premio}-${quando}`, quando, sconto };
  switch (o.tipo) {
    case 'premio_pronto': {
      const stato = unoDi(['pronto', 'usato', 'tolto'] as const, o.stato);
      return stato && { ...base, tipo: o.tipo, stato };
    }
    case 'premio_usato': {
      const modo = unoDi(['qr', 'a_mano'] as const, o.modo);
      return (
        modo && { ...base, tipo: o.tipo, premioId: premio, modo, chi, rimesso: o.rimesso === true }
      );
    }
    case 'premio_tolto':
    case 'premio_rimesso':
      return { ...base, tipo: o.tipo, chi };
    default:
      return null;
  }
}

/** Una riga di un tipo che questa versione non conosce si salta; se sono tutte così è un guasto. */
export function daJsonStoria(json: unknown): PaginaStoria {
  const o = oggetto(json);
  if (!o || !Array.isArray(o.righe)) throw new Error('storico_cliente: risposta illeggibile');
  const righe = o.righe.map(riga).filter((r): r is RigaStoria => r !== null);
  if (o.righe.length > 0 && righe.length === 0) {
    throw new Error('storico_cliente: nessuna riga leggibile');
  }
  return { righe, primaDi: istante(o.prima_di) };
}

/** Le pagine in un elenco solo; una riga arrivata due volte (dati cambiati nel mezzo) vale una. */
export function unisciStoria(pagine: readonly PaginaStoria[]): RigaStoria[] {
  return [...new Map(pagine.flatMap((p) => p.righe).map((r) => [r.chiave, r])).values()];
}

/** Un id che non è un uuid si ferma qui, come un cliente che non c'è: nessuna richiesta parte. */
function idValido(id: string): string {
  const valido = parametroUuid(id);
  if (!valido) throw rifiutoLocale('non_trovato', 'Cliente non trovato');
  return valido;
}

export async function leggiScheda(client: ClientSupabase, id: string): Promise<SchedaCliente> {
  const { data, error } = await client.rpc('scheda_cliente', { cliente: idValido(id) });
  if (error) throw error;
  return daJsonScheda(data);
}

export async function leggiStoria(
  client: ClientSupabase,
  id: string,
  primaDi: string | null,
): Promise<PaginaStoria> {
  const { data, error } = await client.rpc('storico_cliente', {
    cliente: idValido(id),
    ...(primaDi ? { prima_di: primaDi } : {}),
  });
  if (error) throw error;
  return daJsonStoria(data);
}

// --- Testi --------------------------------------------------------------------------------

export function nomeIntero(c: Pick<SchedaCliente, 'nome' | 'cognome'>): string {
  return c.cognome ? `${c.nome} ${c.cognome}` : c.nome;
}

/** "Cliente dal 2023, 14 tagli", "Senza app, 1 taglio". */
export function rigaScheda(s: SchedaCliente, fuso: string): string {
  const dal = s.clienteDal ? leggiIstante(s.clienteDal) : null;
  const chi =
    s.tipo === 'senza_app'
      ? 'Senza app'
      : dal
        ? `Cliente dal ${partiNelFuso(dal, fuso).anno}`
        : 'Cliente';
  const tagli = s.tagli === 0 ? 'nessun taglio' : s.tagli === 1 ? '1 taglio' : `${s.tagli} tagli`;
  return `${chi}, ${tagli}`;
}

/** Con un premio pronto la carta è piena: il database ha già tolto i timbri che lo hanno dato. */
export function timbriDellaCarta(c: CartaCliente): number {
  return c.pronti.length > 0 ? c.totale : Math.min(c.timbri, c.totale);
}

/** "8 di 10", "Piena: 20% da usare". */
export function testoCarta(c: CartaCliente): string {
  const primo = c.pronti[0];
  if (!primo) return `${timbriDellaCarta(c)} di ${c.totale}`;
  return c.pronti.length > 1
    ? `Piena: ${c.pronti.length} sconti da usare`
    : `Piena: ${primo.sconto}% da usare`;
}

/** "Gio 19 nov", con l'anno se non è quello di adesso, e l'ora se serve. */
export function quandoScheda(iso: string, fuso: string, adesso: Date, conOra = false): string {
  const p = partiNelFuso(leggiIstante(iso) ?? adesso, fuso);
  const anno = p.anno === partiNelFuso(adesso, fuso).anno ? '' : ` ${p.anno}`;
  const data = `${nomeGiorno(p.giornoSettimana).slice(0, 3)} ${p.giorno} ${nomeMese(p.mese).slice(0, 3)}${anno}`;
  return conOra ? `${data}, ${formattaOra(p.ore, p.minuti)}` : data;
}

/** "Non vuole la carta (lun 28 dic): i suoi tagli non danno timbri." */
export function testoSenzaCarta(dal: string | null, fuso: string, adesso: Date): string {
  const quando = dal ? ` (${quandoScheda(dal, fuso, adesso).toLowerCase()})` : '';
  return `Non vuole la carta${quando}: i suoi tagli non danno timbri.`;
}

export type TestoRiga = { titolo: string; dettaglio: string | null; valore?: string };

const da = (chi: string | null): string | null => (chi ? `da ${chi}` : null);

/** Una riga dello storico: cosa, chi, com'è andata. La data la aggiunge la schermata. */
export function testoStoria(r: RigaStoria, adesso: Date): TestoRiga {
  switch (r.tipo) {
    case 'appuntamento': {
      const futuro = (leggiIstante(r.quando)?.getTime() ?? 0) > adesso.getTime();
      const valore =
        r.stato === 'annullato'
          ? 'Annullato'
          : r.stato === 'mancato'
            ? 'Non venuto'
            : r.stato === 'prenotato'
              ? futuro
                ? 'Prenotato'
                : 'Da confermare'
              : r.timbro === 'dato'
                ? '+1 timbro'
                : r.timbro === 'carta_piena'
                  ? 'Carta piena'
                  : 'Venuto';
      return { titolo: r.servizio, dettaglio: r.barbiere, valore };
    }
    case 'timbri_a_mano': {
      const n = Math.abs(r.quantita);
      const quanti = n === 1 ? '1 timbro' : `${n} timbri`;
      return {
        titolo: r.quantita > 0 ? 'Timbri aggiunti a mano' : 'Timbri tolti a mano',
        dettaglio: da(r.chi),
        valore: `${r.quantita > 0 ? '+' : '−'}${quanti}`,
      };
    }
    case 'premio_pronto':
      return {
        titolo: 'Carta piena: sconto pronto',
        dettaglio: { pronto: 'da usare', usato: 'già usato', tolto: 'poi tolto' }[r.stato],
        valore: `${r.sconto}%`,
      };
    case 'premio_usato':
      return {
        titolo: 'Sconto usato',
        dettaglio:
          [r.modo === 'qr' ? 'con il QR' : 'senza QR', da(r.chi)].filter(Boolean).join(' ') +
          (r.rimesso ? ', poi rimesso' : ''),
        valore: `${r.sconto}%`,
      };
    case 'premio_tolto':
      return { titolo: 'Sconto tolto', dettaglio: da(r.chi), valore: `${r.sconto}%` };
    case 'premio_rimesso':
      return { titolo: 'Sconto rimesso', dettaglio: da(r.chi), valore: `${r.sconto}%` };
    case 'scheda_collegata':
      return { titolo: 'Scheda collegata all’account', dettaglio: da(r.chi) };
  }
}
