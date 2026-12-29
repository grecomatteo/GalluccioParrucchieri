// Stili di testo dai token `testo`. Misura e interlinea sono in punti: React Native le fa crescere
// da solo con la dimensione del testo scelta nel sistema (le converte in "sp" e le moltiplica per la
// scala, entrambe allo stesso modo), quindi qui non si moltiplica per la scala: si raddoppierebbe.
// Il tetto alla crescita (maxFontSizeMultiplier) c'è solo sui titoli grandi.
import { Platform, type TextStyle } from 'react-native';

import { emInPunti, inCammello, type InCammello } from './conversioni';
import { fontTesto, fontTitoli, type PesoTesto } from './font';
import { misureVerticali } from './riga-stretta';
import { token } from './token';

type VoceTesto = {
  font: 'titoli' | 'testo';
  peso?: PesoTesto;
  misura: number;
  interlinea?: number;
  'scala-massima'?: number;
  maiuscolo?: boolean;
  spaziatura?: string;
};

const nomiStili = [
  'titolo-xl',
  'titolo-l',
  'titolo-m',
  'titolo-s',
  'numero',
  'riga',
  'pulsante',
  'pulsante-grande',
  'corpo',
  'secondario',
  'nome-in-fila',
  'blocco',
  'blocco-dettaglio',
  'etichetta',
] as const;

export type NomeStileToken = (typeof nomiStili)[number];
export type NomeStile = InCammello<NomeStileToken>;

export type StileTesto = Pick<
  TextStyle,
  | 'fontFamily'
  | 'fontSize'
  | 'lineHeight'
  | 'letterSpacing'
  | 'textTransform'
  | 'includeFontPadding'
>;

export type DefinizioneTesto = {
  stile: StileTesto;
  /** Tetto alla crescita con il testo di sistema; assente = nessun tetto. */
  scalaMassima?: number;
};

/**
 * Android, senza un'interlinea, dà alla riga lo spazio della lettera più alta e più bassa di tutto il
 * font: più sopra che sotto, e il testo di pulsanti e campi scendeva. Spento, la riga è quella del
 * font, come su iPhone e sul sito.
 */
const soloAndroid = Platform.OS === 'android' ? { includeFontPadding: false } : undefined;

export function definizioneTesto(voce: VoceTesto): DefinizioneTesto {
  const titoli = voce.font === 'titoli';
  const spaziatura =
    voce.spaziatura ?? (titoli ? (token.font.titoli.spaziatura as string | undefined) : undefined);
  const stile: StileTesto = {
    fontFamily: titoli ? fontTitoli : fontTesto(voce.peso ?? 'normale'),
    fontSize: voce.misura,
    ...soloAndroid,
    ...(voce.interlinea !== undefined && { lineHeight: Math.round(voce.misura * voce.interlinea) }),
    ...(spaziatura && { letterSpacing: emInPunti(spaziatura, voce.misura) }),
    ...((voce.maiuscolo || (titoli && token.font.titoli.maiuscolo)) && {
      textTransform: 'uppercase' as const,
    }),
  };
  return voce['scala-massima'] === undefined
    ? { stile }
    : { stile, scalaMassima: voce['scala-massima'] };
}

const voci = token.testo as unknown as Record<NomeStileToken, VoceTesto>;

export const testo = Object.fromEntries(
  nomiStili.map((nome) => [inCammello(nome), definizioneTesto(voci[nome])]),
) as Record<NomeStile, DefinizioneTesto>;

/** Quanto è alta una riga dello stile `nome`, in punti, con il testo di sistema normale. */
export function altezzaRiga(nome: NomeStile): number {
  const { fontFamily, fontSize = 0, lineHeight } = testo[nome].stile;
  const { ascendente, discendente } =
    misureVerticali[fontFamily === fontTitoli ? 'titoli' : 'testo'];
  return lineHeight ?? fontSize * (ascendente + discendente);
}

/** Misura minima del testo: nessuno stile scende sotto. */
export const misuraMinimaTesto = token.testo.minimo.misura;

/**
 * Larghezza di un carattere maiuscolo del font dei titoli, in frazioni della misura, con un po' di
 * margine: "PRENOTA" a 82 punti misura 318 (0,55 per lettera). Le lettere larghe (M, W) contano
 * di più: con una stima uguale per tutte "MARCO" a 195 punti stava al pelo e a volte andava a capo
 * a metà (prova della 0.2.0, P4). Le strette non contano di meno: la stima resta prudente.
 */
const larghezzaLettera = 0.6;
const lettereLarghe = new Set(['M', 'W']);
const larghezzaLetteraLarga = 0.8;

/** Larghezza stimata di una parola maiuscola, in misure del font dei titoli. */
function larghezzaParola(parola: string): number {
  let totale = 0;
  for (const c of parola.toUpperCase()) {
    totale += lettereLarghe.has(c) ? larghezzaLetteraLarga : larghezzaLettera;
  }
  return totale;
}

/**
 * Di quanto ridurre un titolo perché la sua parola più lunga stia nella larghezza disponibile:
 * 1 se ci sta già. Le parole unite da uno spazio che non si spezza (il giorno dell'agenda) sono una
 * sola, che altrimenti andrebbe a capo a metà. `scala` è la crescita del testo di sistema che il titolo subirà (con il tetto).
 */
export function riduzioneTitolo(
  titolo: string,
  misura: number,
  disponibile: number,
  scala = 1,
): number {
  const parola = Math.max(0, ...titolo.split(/[^\S\u00a0]+/).map(larghezzaParola));
  const necessaria = parola * misura * Math.max(scala, 1);
  if (necessaria <= 0 || disponibile <= 0 || necessaria <= disponibile) return 1;
  return disponibile / necessaria;
}

/** Lo stile di testo `nome` rimpicciolito di `fattore`, con interlinea e spaziatura in proporzione. */
export function stileTestoRidotto(nome: NomeStile, fattore: number): StileTesto {
  const { fontSize = 0, lineHeight, letterSpacing } = testo[nome].stile;
  return {
    fontSize: Math.floor(fontSize * fattore),
    ...(lineHeight !== undefined && { lineHeight: Math.floor(lineHeight * fattore) }),
    ...(letterSpacing !== undefined && { letterSpacing: letterSpacing * fattore }),
  };
}

/** L'etichetta senza la spaziatura larga, per la finestra strettissima (zoom al 200%, testo molto grande). */
export const senzaSpaziatura = { letterSpacing: 0 } as const;
