// Contatti e regole delle prenotazioni scritti nel gestionale: da testo del modulo a valori per
// `impostazioni_salone`, con gli stessi limiti del database (migrazioni 0003, 0013, 0020, 0021,
// 0022). Il database resta l'unico giudice: qui si ricontrolla solo per dire l'errore sotto il
// campo giusto prima di partire, e per accettare i modi in cui le persone scrivono davvero un
// numero ("333 123 4567"), un profilo Instagram ("@salone", il collegamento) o una posizione
// copiata dalla mappa. Nessun valore del salone è scritto qui.

/** I limiti dei controlli del database, mostrati sotto ogni campo come minimo e massimo. */
export const limitiRegole = {
  passoMinuti: { min: 5, max: 60 },
  giorniPrenotabili: { min: 1, max: 365 },
  minutiPreavviso: { min: 0, max: 10080 },
  oreLimiteModifica: { min: 0, max: 168 },
  maxModificheGiornaliere: { min: 1, max: 100 },
  minutiPromemoriaPrima: { min: 15, max: 720 },
} as const;

export const lunghezzaMassima = { indirizzo: 200, citta: 80, patrono: 60 } as const;

// --- Contatti ------------------------------------------------------------------------------

export type CampoContatti =
  | 'indirizzo'
  | 'citta'
  | 'telefono'
  | 'whatsapp'
  | 'instagram'
  | 'posizione'
  | 'patronoNome'
  | 'patronoGiorno';

export type ContattiGrezzi = Record<CampoContatti, string>;

export type ValoriContatti = {
  indirizzo: string | null;
  citta: string | null;
  telefono: string | null;
  whatsapp: string | null;
  instagram: string | null;
  latitudine: number | null;
  longitudine: number | null;
  /** Santo patrono per le festività proposte (0035): nome, giorno e mese tutti o nessuno. */
  patronoNome: string | null;
  patronoGiorno: number | null;
  patronoMese: number | null;
};

export type EsitoValidazione<V, C extends string> =
  { valori: V; errori: null } | { valori: null; errori: Partial<Record<C, string>> };

// Caratteri di controllo e invisibili che il database rifiuta (0013): a capo e tabulazioni
// diventano spazi (un indirizzo incollato su due righe), gli invisibili spariscono.
const SPAZI_DI_CONTROLLO = /[\t\n\r\v\f\u0085\u2028\u2029]+/g;
const INVISIBILI =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** Una riga di testo pulita: niente a capo, niente invisibili, spazi doppi ridotti; null se vuota. */
export function rigaPulita(testo: string): string | null {
  const pulita = testo
    .replace(SPAZI_DI_CONTROLLO, ' ')
    .replace(INVISIBILI, '')
    .replace(/[  ]{2,}/g, ' ')
    .trim();
  return pulita === '' ? null : pulita;
}

const E164 = /^\+[1-9][0-9]{7,14}$/;
// Un numero italiano scritto senza prefisso, con la lunghezza giusta: cellulare con il 3 (9 o 10
// cifre), fisso con lo 0 (da 6 a 11). Fuori da queste lunghezze non si indovina: "39 333 123 4567"
// (il prefisso senza "+") diventerebbe "+3939…", un numero valido per il database ma sbagliato.
const ITALIANO_SENZA_PREFISSO = /^(?:3\d{8,9}|0\d{5,10})$/;

/**
 * Il numero come lo vuole il database (E.164, "+393331234567") da come lo scrive una persona:
 * spazi, trattini, punti, barre e parentesi tolti, "00" davanti come "+", e senza prefisso un
 * numero italiano (cellulare con il 3, fisso con lo 0, di lunghezza italiana) prende il +39.
 * null se vuoto; undefined se non è un numero valido o non si capisce di che paese è.
 */
export function numeroInternazionale(testo: string): string | null | undefined {
  let n = testo.replace(/[\s .\-/()]/g, '');
  if (n === '') return null;
  if (n.startsWith('00')) n = `+${n.slice(2)}`;
  else if (!n.startsWith('+')) {
    if (!ITALIANO_SENZA_PREFISSO.test(n)) return undefined;
    n = `+39${n}`;
  }
  return E164.test(n) ? n : undefined;
}

const NOME_INSTAGRAM = /^[A-Za-z0-9._]{1,30}$/;
// Il primo pezzo di questi collegamenti non è un profilo: un post, un reel, le storie.
const PAGINE_INSTAGRAM = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'tv', 'accounts']);

/**
 * Il nome utente di Instagram da "@nome", "nome" o dal collegamento al profilo
 * ("https://www.instagram.com/nome/?hl=it"). null se vuoto; undefined se non è un nome valido
 * (stesse regole del database: lettere, cifre, punto e trattino basso, fino a 30, il punto mai
 * all'inizio, alla fine o due volte di fila).
 */
export function nomeInstagram(testo: string): string | null | undefined {
  let t = testo.trim();
  if (t === '') return null;
  const link = /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#\s]+)/i.exec(t);
  if (link) {
    t = link[1] ?? '';
    if (PAGINE_INSTAGRAM.has(t.toLowerCase())) return undefined;
  }
  t = t.replace(/^@/, '');
  if (!NOME_INSTAGRAM.test(t) || /^\.|\.$|\.\./.test(t)) return undefined;
  return t;
}

// Con i punti cardinali, come le copia Mappe di Apple: "40.78123° N, 14.63745° E" (in italiano
// anche con la virgola decimale e "O" per ovest). Qui la virgola non è ambigua: la lettera separa.
const CON_PUNTI_CARDINALI =
  /^(\d{1,2}(?:[.,]\d+)?)\s*°?\s*([NS])\s*[,;]?\s*(\d{1,3}(?:[.,]\d+)?)\s*°?\s*([EOW])$/i;

/**
 * Latitudine e longitudine incollate dalla mappa: "41.90278, 12.49636" (Google Maps, tenendo
 * premuto sul punto), anche separate da punto e virgola o da uno spazio, oppure con i punti
 * cardinali ("41.90278° N, 12.49636° E"). null se vuoto; undefined se non si leggono o sono fuori
 * dai limiti. Senza punti cardinali la virgola decimale non si accetta: "41,9, 12,4" non si legge
 * in un modo solo.
 */
export function posizioneDaTesto(
  testo: string,
): { latitudine: number; longitudine: number } | null | undefined {
  const t = testo.trim();
  if (t === '') return null;
  let latitudine: number;
  let longitudine: number;
  const cardinali = CON_PUNTI_CARDINALI.exec(t);
  if (cardinali) {
    const numero = (s: string | undefined) => Number((s ?? '').replace(',', '.'));
    latitudine = numero(cardinali[1]) * (cardinali[2]?.toUpperCase() === 'S' ? -1 : 1);
    longitudine = numero(cardinali[3]) * (/[OW]/i.test(cardinali[4] ?? '') ? -1 : 1);
  } else {
    const m = /^(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(t);
    if (!m) return undefined;
    latitudine = Number(m[1]);
    longitudine = Number(m[2]);
  }
  if (Math.abs(latitudine) > 90 || Math.abs(longitudine) > 180) return undefined;
  return { latitudine, longitudine };
}

/** "41.90278, 12.49636" per il campo; vuoto senza posizione. */
export function testoPosizione(latitudine: number | null, longitudine: number | null): string {
  return latitudine == null || longitudine == null ? '' : `${latitudine}, ${longitudine}`;
}

// Giorni di ogni mese con il 29 febbraio: il patrono può cadere lì (la festa si propone solo
// negli anni bisestili, 0035).
const giorniDelMese = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Giorno e mese da "19/09", "19/9", "19.09", "19-9". null se vuoto; undefined se non è una data. */
export function giornoEMese(testo: string): { giorno: number; mese: number } | null | undefined {
  const t = testo.trim();
  if (t === '') return null;
  const m = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})$/.exec(t);
  if (!m) return undefined;
  const giorno = Number(m[1]);
  const mese = Number(m[2]);
  if (mese < 1 || mese > 12 || giorno < 1 || giorno > (giorniDelMese[mese - 1] ?? 0)) {
    return undefined;
  }
  return { giorno, mese };
}

/** "19/09" per il campo; vuoto senza data. */
export function testoGiornoEMese(giorno: number | null, mese: number | null): string {
  // `== null`: anche un campo che manca nella risposta (undefined) vuol dire "nessuna data".
  if (giorno == null || mese == null) return '';
  return `${String(giorno).padStart(2, '0')}/${String(mese).padStart(2, '0')}`;
}

export const erroriContatti = {
  indirizzo: `Al massimo ${lunghezzaMassima.indirizzo} caratteri.`,
  citta: `Al massimo ${lunghezzaMassima.citta} caratteri.`,
  numero: 'Scrivi il numero con il prefisso, per esempio +39 333 123 4567.',
  instagram: 'Solo il nome del profilo: lettere, numeri, punto e trattino basso, fino a 30.',
  posizione: 'Incolla le coordinate dalla mappa, per esempio 41.90278, 12.49636.',
  patronoNome: `Al massimo ${lunghezzaMassima.patrono} caratteri.`,
  patronoGiorno: 'Giorno e mese, per esempio 19/09.',
  patronoSenzaGiorno: 'Scrivi anche il giorno della festa, o lascia vuoto il nome.',
  patronoSenzaNome: 'Scrivi anche il nome del santo, o lascia vuoto il giorno.',
} as const;

export function validaContatti(g: ContattiGrezzi): EsitoValidazione<ValoriContatti, CampoContatti> {
  const errori: Partial<Record<CampoContatti, string>> = {};
  const indirizzo = rigaPulita(g.indirizzo);
  if (indirizzo && indirizzo.length > lunghezzaMassima.indirizzo) {
    errori.indirizzo = erroriContatti.indirizzo;
  }
  const citta = rigaPulita(g.citta);
  if (citta && citta.length > lunghezzaMassima.citta) errori.citta = erroriContatti.citta;
  const telefono = numeroInternazionale(g.telefono);
  if (telefono === undefined) errori.telefono = erroriContatti.numero;
  const whatsapp = numeroInternazionale(g.whatsapp);
  if (whatsapp === undefined) errori.whatsapp = erroriContatti.numero;
  const instagram = nomeInstagram(g.instagram);
  if (instagram === undefined) errori.instagram = erroriContatti.instagram;
  const posizione = posizioneDaTesto(g.posizione);
  if (posizione === undefined) errori.posizione = erroriContatti.posizione;
  const patronoNome = rigaPulita(g.patronoNome);
  if (patronoNome && patronoNome.length > lunghezzaMassima.patrono) {
    errori.patronoNome = erroriContatti.patronoNome;
  }
  const patrono = giornoEMese(g.patronoGiorno);
  if (patrono === undefined) errori.patronoGiorno = erroriContatti.patronoGiorno;
  // Tutto o niente (vincolo patrono_completo).
  else if (patronoNome && patrono === null)
    errori.patronoGiorno = erroriContatti.patronoSenzaGiorno;
  else if (!patronoNome && patrono) errori.patronoNome = erroriContatti.patronoSenzaNome;
  if (Object.keys(errori).length > 0) return { valori: null, errori };
  return {
    valori: {
      indirizzo,
      citta,
      telefono: telefono ?? null,
      whatsapp: whatsapp ?? null,
      instagram: instagram ?? null,
      latitudine: posizione?.latitudine ?? null,
      longitudine: posizione?.longitudine ?? null,
      patronoNome: patrono ? patronoNome : null,
      patronoGiorno: patrono?.giorno ?? null,
      patronoMese: patrono?.mese ?? null,
    },
    errori: null,
  };
}

// --- Regole delle prenotazioni ---------------------------------------------------------------

export type CampoRegole =
  | 'passoMinuti'
  | 'giorniPrenotabili'
  | 'minutiPreavviso'
  | 'oreLimiteModifica'
  | 'maxModificheGiornaliere'
  | 'oraPromemoriaGiornoPrima'
  | 'minutiPromemoriaPrima';

export type RegoleGrezze = Record<CampoRegole, string>;

export type ValoriRegole = {
  passoMinuti: number;
  giorniPrenotabili: number;
  minutiPreavviso: number;
  /** null: nessun limite, si sposta e si disdice fino all'inizio (come 0). */
  oreLimiteModifica: number | null;
  maxModificheGiornaliere: number;
  /** "HH:MM". */
  oraPromemoriaGiornoPrima: string;
  minutiPromemoriaPrima: number;
};

export function intero(testo: string): number | null {
  const t = testo.trim();
  return /^\d{1,6}$/.test(t) ? Number(t) : null;
}

/** "18:00" da "18", "18:0", "18.00", "1800"; null se non è un'ora del giorno. */
export function oraDelGiorno(testo: string): string | null {
  const t = testo.trim();
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(t);
  if (!m) return null;
  const ore = Number(m[1]);
  const minuti = m[2] === undefined ? 0 : Number(m[2]);
  if (ore > 23 || minuti > 59) return null;
  return `${String(ore).padStart(2, '0')}:${String(minuti).padStart(2, '0')}`;
}

function traLimiti(nome: keyof typeof limitiRegole, unita: string) {
  const { min, max } = limitiRegole[nome];
  return `Un numero da ${min} a ${max}${unita ? ` ${unita}` : ''}.`;
}

export const erroriRegole = {
  passoMinuti: traLimiti('passoMinuti', 'minuti'),
  giorniPrenotabili: traLimiti('giorniPrenotabili', 'giorni'),
  minutiPreavviso: traLimiti('minutiPreavviso', 'minuti'),
  oreLimiteModifica: traLimiti('oreLimiteModifica', 'ore'),
  maxModificheGiornaliere: traLimiti('maxModificheGiornaliere', ''),
  minutiPromemoriaPrima: traLimiti('minutiPromemoriaPrima', 'minuti'),
  oraPromemoriaGiornoPrima: 'Un’ora del giorno, per esempio 18:00.',
  preavvisoTroppoLungo:
    'Deve essere meno dei giorni in cui si prenota, o non resterebbe nessun orario libero.',
} as const;

export function validaRegole(g: RegoleGrezze): EsitoValidazione<ValoriRegole, CampoRegole> {
  const errori: Partial<Record<CampoRegole, string>> = {};
  const numeri = {} as Record<keyof typeof limitiRegole, number | null>;
  for (const nome of Object.keys(limitiRegole) as (keyof typeof limitiRegole)[]) {
    const n = intero(g[nome]);
    const { min, max } = limitiRegole[nome];
    // Il limite di disdetta vuoto vuol dire "fino all'inizio".
    if (nome === 'oreLimiteModifica' && g[nome].trim() === '') {
      numeri[nome] = null;
      continue;
    }
    if (n === null || n < min || n > max) errori[nome] = erroriRegole[nome];
    numeri[nome] = n;
  }
  const ora = oraDelGiorno(g.oraPromemoriaGiornoPrima);
  if (ora === null) errori.oraPromemoriaGiornoPrima = erroriRegole.oraPromemoriaGiornoPrima;
  // Vincolo preavviso_entro_giorni_prenotabili (0020).
  if (
    !errori.minutiPreavviso &&
    !errori.giorniPrenotabili &&
    (numeri.minutiPreavviso ?? 0) >= (numeri.giorniPrenotabili ?? 0) * 1440
  ) {
    errori.minutiPreavviso = erroriRegole.preavvisoTroppoLungo;
  }
  if (Object.keys(errori).length > 0) return { valori: null, errori };
  return {
    valori: {
      passoMinuti: numeri.passoMinuti as number,
      giorniPrenotabili: numeri.giorniPrenotabili as number,
      minutiPreavviso: numeri.minutiPreavviso as number,
      oreLimiteModifica: numeri.oreLimiteModifica,
      maxModificheGiornaliere: numeri.maxModificheGiornaliere as number,
      oraPromemoriaGiornoPrima: ora as string,
      minutiPromemoriaPrima: numeri.minutiPromemoriaPrima as number,
    },
    errori: null,
  };
}
