import { Platform, type ViewStyle } from 'react-native';

/**
 * Sul sito dice al browser che la View si muove: la tiene come un'immagine a sé e a ogni fotogramma
 * la sposta senza ridisegnarla (misurato: un terzo del lavoro di disegno). Il telefono lo fa già.
 */
export const strato: ViewStyle | null =
  Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : null;
