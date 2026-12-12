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
