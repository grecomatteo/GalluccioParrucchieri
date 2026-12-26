// Nomi dei font per piattaforma. Nessun componente li conosce: usano gli stili di testo del tema.
//
// - iPhone: i font sono dentro l'app (plugin expo-font) e si chiamano con il nome PostScript.
// - Android: il plugin copia i file in assets/fonts e il nome è quello del file.
// - Sito: si caricano con useFonts usando come nome quello del file, come su Android.
// In nessun caso si passa fontWeight: ogni peso è un file a sé, e un peso chiesto in più
// farebbe disegnare al sistema un grassetto finto.
import { Platform } from 'react-native';

import { token } from './token';

/**
 * I file dei pesi usati: i titoli dal pacchetto @expo-google-fonts, il testo da assets/font, preparato
 * da scripts/font.js. Cambiare font = cambiare qui e nei token.
 */
export const fileFont = {
  titoli: {
    famiglia: 'Saira Semi Condensed',
    pesi: { 900: { file: 'SairaSemiCondensed_900Black', postscript: 'SairaSemiCondensed-Black' } },
  },
  testo: {
    famiglia: 'Barlow',
    pesi: {
      500: { file: 'Barlow_500Medium', postscript: 'Barlow-Medium' },
      600: { file: 'Barlow_600SemiBold', postscript: 'Barlow-SemiBold' },
      700: { file: 'Barlow_700Bold', postscript: 'Barlow-Bold' },
      800: { file: 'Barlow_800ExtraBold', postscript: 'Barlow-ExtraBold' },
    },
  },
} as const;

type Peso = { file: string; postscript: string };

/** Nome con cui una piattaforma trova il file di un peso. */
export function nomeFont(peso: Peso, sistema: typeof Platform.OS = Platform.OS): string {
  return sistema === 'ios' ? peso.postscript : peso.file;
}

/** Nome del font dei titoli (sempre peso 900). */
export const fontTitoli = nomeFont(fileFont.titoli.pesi[token.font.titoli.peso as 900]);

export type PesoTesto = keyof typeof token.font.testo.pesi;

/** Nome del font del testo per un peso dei token (`normale`, `medio`, `grassetto`, `forte`). */
export function fontTesto(peso: PesoTesto): string {
  const numero = token.font.testo.pesi[peso] as keyof typeof fileFont.testo.pesi;
  return nomeFont(fileFont.testo.pesi[numero]);
}
