// Righe più basse del font. I titoli hanno l'interlinea stretta (0,88 – 1 volte la misura), ma il
// loro font chiede 1,57 volte la misura: le lettere sporgono dalla riga. Il browser le disegna lo
// stesso; iPhone e Android disegnano solo dentro il riquadro del testo, e la prima e l'ultima riga
// si tagliano. In più ognuno mette le lettere a un'altezza diversa:
// - sito e Android dividono a metà sopra e sotto quello che manca alla riga;
// - iPhone lo toglie tutto da sopra (`RCTApplyBaselineOffset` in React Native 0.88 non fa niente
//   quando la riga è più bassa del font): le lettere stanno più in alto e la prima riga perdeva un
//   terzo dell'altezza (report di prova 0.3.0, P13).
// Qui si calcola quanto allargare il riquadro perché le lettere ci stiano, togliendo lo stesso
// spazio da fuori: l'ingombro resta quello del disegno, uguale sul sito, su iPhone e su Android.
import type { Platform, TextStyle, ViewStyle } from 'react-native';

import { fontTitoli } from './font';

/**
 * Misure verticali dei font, in frazioni della misura del testo. Un test le confronta con i file
 * dei font: cambiando font vanno aggiornate.
 */
export const misureVerticali = {
  /** `ascendente` e `discendente` fanno l'altezza naturale; `alto` e `basso` sono le lettere più sporgenti (È, Ç). */
  titoli: { ascendente: 1.135, discendente: 0.439, alto: 0.92, basso: 0.2 },
  testo: { ascendente: 0.96, discendente: 0.24, alto: 0.92, basso: 0.2 },
} as const;

type Sistema = typeof Platform.OS;
type Riga = Pick<TextStyle, 'fontFamily' | 'fontSize' | 'lineHeight'>;

/** Dove stanno le lettere rispetto alla riga, in punti; `null` se la riga non è stretta. */
export function letterePerRiga({ fontFamily, fontSize, lineHeight }: Riga, sistema: Sistema) {
  if (fontSize === undefined || lineHeight === undefined) return null;
  const m = fontFamily === fontTitoli ? misureVerticali.titoli : misureVerticali.testo;
  const mancante = (m.ascendente + m.discendente) * fontSize - lineHeight;
  if (mancante <= 0) return null;
  // Distanza tra la cima della riga e la base delle lettere, come la vuole il disegno.
  const voluta = lineHeight + mancante / 2 - m.discendente * fontSize;
  const giu = sistema === 'ios' ? mancante / 2 : 0;
  const base = voluta - giu;
  return {
    /** Di quanto le lettere sporgono sopra la prima riga e sotto l'ultima. */
    sopra: Math.max(0, m.alto * fontSize - base),
    sotto: Math.max(0, m.basso * fontSize - (lineHeight - base)),
    /** Di quanto vanno abbassate per stare dove le mette il sito. */
    giu,
  };
}

/**
 * Lo spazio da aggiungere allo stile di un testo perché le lettere non si taglino; `undefined` se
 * non serve. `scala` è la crescita del testo di sistema già limitata dal tetto: i margini, a
 * differenza della misura, non crescono da soli.
 */
export function spazioRigaStretta(
  stile: TextStyle,
  sistema: Sistema,
  scala = 1,
): ViewStyle | undefined {
  if (sistema === 'web') return undefined;
  const lettere = letterePerRiga(stile, sistema);
  if (!lettere) return undefined;
  const sopra = Math.ceil(lettere.sopra * scala);
  const sotto = Math.ceil(lettere.sotto * scala);
  const giu = lettere.giu * scala;
  return {
    paddingTop: lato(stile, 'padding', 'Top') + sopra,
    paddingBottom: lato(stile, 'padding', 'Bottom') + sotto,
    marginTop: lato(stile, 'margin', 'Top') + giu - sopra,
    marginBottom: lato(stile, 'margin', 'Bottom') - giu - sotto,
  };
}

/** Il margine o lo spazio interno già chiesto per un lato, in punti. */
function lato(stile: TextStyle, cosa: 'margin' | 'padding', dove: 'Top' | 'Bottom'): number {
  const valore = stile[`${cosa}${dove}`] ?? stile[`${cosa}Vertical`] ?? stile[cosa];
  return typeof valore === 'number' ? valore : 0;
}
