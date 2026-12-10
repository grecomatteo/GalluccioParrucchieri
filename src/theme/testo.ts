// Stili di testo dai token `testo`. Misura e interlinea sono in punti: React Native le fa crescere
// da solo con la dimensione del testo scelta nel sistema (le converte in "sp" e le moltiplica per la
// scala, entrambe allo stesso modo), quindi qui non si moltiplica per la scala: si raddoppierebbe.
// Il tetto alla crescita (maxFontSizeMultiplier) c'è solo sui titoli grandi.
import type { TextStyle } from 'react-native';

import { emInPunti, inCammello, type InCammello } from './conversioni';
import { fontTesto, fontTitoli, type PesoTesto } from './font';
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
  'corpo',
  'secondario',
  'etichetta',
] as const;

export type NomeStileToken = (typeof nomiStili)[number];
export type NomeStile = InCammello<NomeStileToken>;

export type StileTesto = Pick<
  TextStyle,
  'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing' | 'textTransform'
>;

export type DefinizioneTesto = {
  stile: StileTesto;
  /** Tetto alla crescita con il testo di sistema; assente = nessun tetto. */
  scalaMassima?: number;
};

export function definizioneTesto(voce: VoceTesto): DefinizioneTesto {
  const titoli = voce.font === 'titoli';
  const spaziatura =
    voce.spaziatura ?? (titoli ? (token.font.titoli.spaziatura as string | undefined) : undefined);
  const stile: StileTesto = {
    fontFamily: titoli ? fontTitoli : fontTesto(voce.peso ?? 'normale'),
    fontSize: voce.misura,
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

/** Misura minima del testo: nessuno stile scende sotto. */
export const misuraMinimaTesto = token.testo.minimo.misura;
