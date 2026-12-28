// "Chi viene?" del nuovo appuntamento (schermata 46): la ricerca dei clienti per lo staff con
// `cerca_clienti` (migrazione 0031) e i testi dei suggerimenti. Del telefono arrivano solo le
// ultime tre cifre: i suggerimenti non diventano un elenco dei numeri di tutti (revisione del
// piano, I10). Qui anche chi ha già il telefono di un nome nuovo (`telefono_esistente`).
import type { ClientSupabase } from '@/lib/supabase';

import { rifiutoLocale } from './errori';
import { numeroInternazionale } from './valori-salone';

export type ClienteTrovato = {
  tipo: 'app' | 'senza_app';
  id: string;
  nome: string;
  cognome: string | null;
  /** Le ultime tre cifre del telefono, o null. */
  telefonoFinale: string | null;
  tagli: number;
  ultimo: Date | null;
};

/** Al più 60 caratteri, come il database; oltre la ricerca non parte. */
export const lunghezzaMassimaRicerca = 60;
/** Quanto si aspetta dopo l'ultima lettera prima di cercare. */
export const attesaRicerca = 150;

const SOLO_TELEFONO = /^[+0-9 ()./-]+$/;

function senzaAccenti(testo: string): string {
  return testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Quante lettere restano al database, che toglie gli apostrofi e legge punti e trattini come spazi
 * (`private.normalizza`) e sotto le due rifiuta la richiesta: "D'" di D'Angelo è una sola.
 */
function lettereCheContano(testo: string): number {
  const resta = testo
    .replace(/['’`´]/g, '')
    .replace(/[-.,_/\s]+/g, ' ')
    .trim();
  return [...resta].length;
}

/**
 * Il testo da cercare, o null se non basta: dalla seconda lettera per un nome, dalla terza cifra
 * per un telefono (le cifre nazionali: "+39 3" non basta ancora), mai oltre 60 caratteri.
 */
export function testoDaCercare(grezzo: string): string | null {
  const t = grezzo.replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > lunghezzaMassimaRicerca) return null;
  if (SOLO_TELEFONO.test(t)) {
    // Il prefisso italiano scritto per intero non conta: il database cerca le cifre nazionali.
    const nazionali = t.replace(/^(\+|00)39/, '').replace(/\D/g, '');
    return nazionali.length >= 3 ? t : null;
  }
  return lettereCheContano(t) >= 2 ? t : null;
}

/** "Franco D."; solo il nome se il cognome non c'è. */
export function nomeBreve(c: Pick<ClienteTrovato, 'nome' | 'cognome'>): string {
  const iniziale = c.cognome?.trim().charAt(0).toUpperCase();
  return iniziale ? `${c.nome} ${iniziale}.` : c.nome;
}

function tagli(n: number): string {
  return n === 1 ? '1 taglio' : `${n} tagli`;
}

/** "telefono che finisce con 000": del numero l'elenco conosce solo le ultime cifre. */
export const finaleTelefono = (cifre: string | null) =>
  cifre ? `telefono che finisce con ${cifre}` : null;

/**
 * Quando servono le cifre del telefono: se nell'elenco c'è un altro con lo stesso nome (maiuscole e
 * accenti a parte), o se si sta cercando un numero. Altrimenti sono solo rumore accanto al nome.
 */
export function servonoLeCifre<C>(
  clienti: readonly C[],
  nome: (c: C) => string,
  cercato: string | null,
): (c: C) => boolean {
  if (/\d/.test(cercato ?? '')) return () => true;
  const volte = new Map<string, number>();
  for (const c of clienti)
    volte.set(chiaveNome(nome(c)), (volte.get(chiaveNome(nome(c))) ?? 0) + 1);
  return (c) => (volte.get(chiaveNome(nome(c))) ?? 0) > 1;
}

const chiaveNome = (nome: string) =>
  nome.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * La riga sotto il nome: "22 tagli", "Senza app, 1 taglio", "Nuovo"; con `conTelefono` anche
 * "telefono che finisce con 000".
 */
export function rigaTrovato(c: ClienteTrovato, conTelefono = false): string {
  const parti = [
    c.tipo === 'senza_app' ? 'Senza app' : null,
    conTelefono ? finaleTelefono(c.telefonoFinale) : null,
    c.tagli > 0 ? tagli(c.tagli) : 'Nuovo',
  ];
  return parti.filter(Boolean).join(', ');
}

export type PezzoTesto = { testo: string; evidenza: boolean };

/**
 * Il nome diviso in pezzi, con in evidenza (in oro) la prima parte che corrisponde al testo
 * cercato, senza badare ad accenti e maiuscole: "Fr" in "Franco D." → [Fr][anco D.]. Una ricerca
 * per telefono non evidenzia niente.
 */
export function pezziEvidenziati(nome: string, cercato: string): PezzoTesto[] {
  const q = senzaAccenti(cercato.trim());
  if (!q || SOLO_TELEFONO.test(q)) return [{ testo: nome, evidenza: false }];
  // Lettera per lettera: un carattere con l'accento resta un carattere solo (NFC).
  const lettere = Array.from(nome.normalize('NFC'));
  const piatto = lettere.map((l) => senzaAccenti(l));
  const unito = piatto.join('');
  const da = unito.indexOf(q);
  if (da < 0) return [{ testo: nome, evidenza: false }];
  // Da posizione nel testo piatto a posizione in lettere (una lettera può valere 0 o più).
  let conta = 0;
  let inizio = -1;
  let fine = lettere.length;
  for (let i = 0; i < lettere.length; i++) {
    if (inizio < 0 && conta >= da) inizio = i;
    conta += piatto[i]?.length ?? 0;
    if (conta >= da + q.length) {
      fine = i + 1;
      break;
    }
  }
  if (inizio < 0) return [{ testo: nome, evidenza: false }];
  return [
    { testo: lettere.slice(0, inizio).join(''), evidenza: false },
    { testo: lettere.slice(inizio, fine).join(''), evidenza: true },
    { testo: lettere.slice(fine).join(''), evidenza: false },
  ].filter((p) => p.testo.length > 0);
}

function riga(v: unknown): ClienteTrovato | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const tipo = o.tipo === 'app' || o.tipo === 'senza_app' ? o.tipo : null;
  const id = typeof o.id === 'string' && o.id ? o.id : null;
  const nome = typeof o.nome === 'string' && o.nome.trim() ? o.nome.trim() : null;
  if (!tipo || !id || !nome) return null;
  const finale =
    typeof o.telefono_finale === 'string' && /^\d{1,3}$/.test(o.telefono_finale)
      ? o.telefono_finale
      : null;
  const ultimo = typeof o.ultimo_appuntamento === 'string' ? new Date(o.ultimo_appuntamento) : null;
  return {
    tipo,
    id,
    nome,
    cognome: typeof o.cognome === 'string' && o.cognome.trim() ? o.cognome.trim() : null,
    telefonoFinale: finale,
    tagli: typeof o.tagli === 'number' && Number.isInteger(o.tagli) && o.tagli >= 0 ? o.tagli : 0,
    ultimo: ultimo && !Number.isNaN(ultimo.getTime()) ? ultimo : null,
  };
}

/**
 * Cerca i clienti. Un testo che non basta si ferma qui (nessuna richiesta); `segnale` annulla una
 * ricerca superata da quella della lettera dopo.
 */
export async function cercaClienti(
  client: ClientSupabase,
  testo: string,
  segnale?: AbortSignal,
): Promise<ClienteTrovato[]> {
  const t = testoDaCercare(testo);
  if (!t) throw rifiutoLocale('parametri_non_validi', 'Richiesta non valida');
  let richiesta = client.rpc('cerca_clienti', { testo: t, limite: 8 });
  if (segnale) richiesta = richiesta.abortSignal(segnale);
  const { data, error } = await richiesta;
  if (error) throw error;
  return (Array.isArray(data) ? data : []).map(riga).filter((x): x is ClienteTrovato => !!x);
}

export type GiaRegistrato = { tipo: 'app' | 'senza_app'; id: string; nome: string };

/**
 * Chi ha già il telefono di un nome nuovo: il dettaglio di `telefono_esistente` (0031), un JSON con
 * tipo, id e nome breve. Rovinato o assente: elenco vuoto (la schermata chiede comunque).
 */
export function giaRegistrati(errore: unknown): GiaRegistrato[] {
  const dettaglio = (errore as { details?: unknown } | null)?.details;
  if (typeof dettaglio !== 'string') return [];
  try {
    const voci: unknown = JSON.parse(dettaglio);
    if (!Array.isArray(voci)) return [];
    return voci.flatMap((v) => {
      const o = (v ?? {}) as Record<string, unknown>;
      const tipo = o.tipo === 'app' || o.tipo === 'senza_app' ? o.tipo : null;
      return tipo && typeof o.id === 'string' && typeof o.nome === 'string' && o.nome.trim()
        ? [{ tipo, id: o.id, nome: o.nome.trim() }]
        : [];
    });
  } catch {
    return [];
  }
}

// --- Nome nuovo -----------------------------------------------------------------------------

export type NomeNuovo = { nome: string; cognome: string; telefono: string };
/** La scelta di "Chi viene?": un cliente trovato (con nome breve e riga) o un nome nuovo. */
export type SceltaChi =
  | { tipo: 'app' | 'senza_app'; id: string; nome: string; riga: string }
  | { tipo: 'nuovo'; campi: NomeNuovo };

export type ErroriNomeNuovo = Partial<Record<keyof NomeNuovo, string>>;

/**
 * Dal testo cercato i campi del nome nuovo: "Antonio Ferrante" → nome "Antonio", cognome
 * "Ferrante" (la prima parola e il resto); un numero va nel telefono.
 */
export function nomeNuovoDa(cercato: string): NomeNuovo {
  const t = cercato.replace(/\s+/g, ' ').trim();
  if (SOLO_TELEFONO.test(t)) return { nome: '', cognome: '', telefono: t };
  const [nome = '', ...resto] = t.split(' ');
  return { nome, cognome: resto.join(' '), telefono: '' };
}

/** Al più 80 caratteri per nome e cognome, come il database (0031). */
export const lunghezzaMassimaNome = 80;

/**
 * Controlla il nome nuovo come il database: nome obbligatorio, cognome facoltativo (se il salone
 * non lo sa), telefono facoltativo nel formato dei contatti. Restituisce gli errori e, se va, i
 * valori da mandare (telefono già internazionale).
 */
export function controllaNomeNuovo(n: NomeNuovo): {
  errori: ErroriNomeNuovo;
  valori: { nome: string; cognome: string | null; telefono: string | null } | null;
} {
  const errori: ErroriNomeNuovo = {};
  const nome = n.nome.replace(/\s+/g, ' ').trim();
  const cognome = n.cognome.replace(/\s+/g, ' ').trim();
  const telefono = numeroInternazionale(n.telefono);
  if (!nome) errori.nome = 'Scrivi il nome.';
  else if (nome.length > lunghezzaMassimaNome) errori.nome = 'Al massimo 80 caratteri.';
  if (cognome.length > lunghezzaMassimaNome) errori.cognome = 'Al massimo 80 caratteri.';
  if (telefono === undefined) {
    errori.telefono = 'Scrivi un numero valido, per esempio 333 123 4567 o +41 79 123 45 67.';
  }
  if (Object.keys(errori).length > 0) return { errori, valori: null };
  return { errori, valori: { nome, cognome: cognome || null, telefono: telefono ?? null } };
}
