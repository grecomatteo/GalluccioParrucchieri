// Il testo di sistema ingrandito, sul sito. Sul telefono React Native fa crescere da solo misura,
// interlinea e spaziatura del testo con la dimensione scelta nelle impostazioni, fino al tetto
// `maxFontSizeMultiplier`. Sul sito la scala del testo è sempre 1 (lo ingrandisce lo zoom del
// browser) e qui non si fa nulla; la prova delle schermate (`npm run schermate`, dispositivi
// `testo-grande` e `testo-massimo`) cambia quella scala nel sito esportato per vedere com'è
// l'app con il testo ingrandito, e questa funzione fa crescere il testo come sul telefono.
import {
  Dimensions,
  Platform,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { usePaginaMontata } from './index';

const scalaSito = Platform.OS === 'web' ? Dimensions.get('window').fontScale : 1;

/** Lo stile `stile` con il testo cresciuto come sul telefono; uguale se la scala è 1. */
export function conScalaDelSito(stile: StyleProp<TextStyle>, tetto?: number): StyleProp<TextStyle> {
  if (scalaSito === 1) return stile;
  const fattore = tetto === undefined || tetto < 1 ? scalaSito : Math.min(scalaSito, tetto);
  const piatto = StyleSheet.flatten(stile);
  if (!piatto) return stile;
  const { fontSize, lineHeight, letterSpacing } = piatto;
  return {
    ...piatto,
    ...(typeof fontSize === 'number' && { fontSize: fontSize * fattore }),
    ...(typeof lineHeight === 'number' && { lineHeight: lineHeight * fattore }),
    ...(typeof letterSpacing === 'number' && { letterSpacing: letterSpacing * fattore }),
  };
}

/** La scala del testo del sito (1 fuori dalla prova delle schermate). */
export const scalaTestoSito = scalaSito;

/** Oltre questa scala del testo una riga diventa una colonna (testo sopra, azione sotto). */
export const scalaTestoInColonna = 1.3;

/**
 * Sotto questa larghezza della finestra (punti) una riga diventa una colonna anche con il testo
 * normale: è il sito su un telefono con lo zoom del browser al 200% (195 punti), più stretto di
 * qualsiasi telefono vero. In riga il testo andava a capo lettera per lettera (report di prova
 * della 0.2.0, P4).
 */
export const larghezzaInColonna = 240;

/**
 * Tetto alla crescita del testo dei controlli (pulsanti, pillole, segmenti): crescono fino al
 * 200% (WCAG 1.4.4), poi restano di quella misura. Oltre, una parola lunga ("prenotazione") non
 * sta più nella larghezza del telefono e uscirebbe dal pulsante o finirebbe sul vicino.
 */
export const scalaMassimaControlli = 2;

/**
 * La dimensione del testo scelta nel sistema (1 = normale), anche nella prova delle schermate sul
 * sito. Per i componenti che cambiano disposizione con il testo grande.
 */
export function useScalaTesto(): number {
  const { fontScale } = useWindowDimensions();
  return Platform.OS === 'web' ? scalaSito : fontScale;
}

/** Vero sotto `larghezzaInColonna`: il sito su un telefono con lo zoom del browser al 200%. */
export function useFinestraStrettissima(): boolean {
  return useFinestraSotto(larghezzaInColonna);
}

/**
 * Falso anche mentre React riprende l'HTML statico del sito, generato senza finestra (larga zero):
 * altrimenti la pagina uscirebbe in colonna per tutti e la ripresa troverebbe un HTML diverso
 * (errore 418).
 */
function useFinestraSotto(larghezza: number): boolean {
  const { width } = useWindowDimensions();
  const montata = usePaginaMontata();
  return montata && width < larghezza;
}

/**
 * Vero quando le righe "testo a sinistra, azione a destra" vanno messe in colonna: testo grande
 * (oltre `scalaTestoInColonna`) o finestra strettissima (sotto `larghezzaInColonna`).
 */
export function useInColonna(): boolean {
  const scala = useScalaTesto();
  const strettissima = useFinestraStrettissima();
  return scala > scalaTestoInColonna || strettissima;
}

/**
 * Vero quando anche una riga con solo un'icona o un'ora accanto va messa in colonna: testo oltre il
 * 200% (le dimensioni di accessibilità di iPhone) o finestra strettissima. Lì una parola come
 * "appuntamenti" occupa tutta la riga, e accanto a qualcosa si spezzava.
 */
export function useInColonnaAlMassimo(): boolean {
  const scala = useScalaTesto();
  const strettissima = useFinestraStrettissima();
  return scala > scalaMassimaControlli || strettissima;
}

/**
 * Sotto questa larghezza (punti) due riquadri affiancati, o un nome con una foto e dei comandi, non
 * hanno posto per una parola intera: pieghevole chiuso (280), iPhone piccolo o con "Zoom schermo"
 * (320).
 */
export const larghezzaPiccola = 340;

/** Vero sotto `larghezzaPiccola`. */
export function useFinestraPiccola(): boolean {
  return useFinestraSotto(larghezzaPiccola);
}
