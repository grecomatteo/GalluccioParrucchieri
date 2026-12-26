// Sito: i font si scaricano con useFonts, con il nome del file (lo stesso che usa Android, vedi font.ts).
// Si importano i pesi uno per uno: l'indice dei pacchetti porterebbe nel sito tutti i pesi. Barlow viene
// da assets/font, con la riga ribilanciata (scripts/font.js).
import { SairaSemiCondensed_900Black } from '@expo-google-fonts/saira-semi-condensed/900Black';
import { useFonts, type FontSource } from 'expo-font';

export const fontDelSito = {
  Barlow_500Medium: require('../../assets/font/Barlow_500Medium.ttf') as FontSource,
  Barlow_600SemiBold: require('../../assets/font/Barlow_600SemiBold.ttf') as FontSource,
  Barlow_700Bold: require('../../assets/font/Barlow_700Bold.ttf') as FontSource,
  Barlow_800ExtraBold: require('../../assets/font/Barlow_800ExtraBold.ttf') as FontSource,
  SairaSemiCondensed_900Black,
};

/** Vero quando i font sono pronti, o quando il caricamento è fallito: si mostra comunque l'app. */
export function useFontPronti(): boolean {
  const [caricati, errore] = useFonts(fontDelSito);
  return caricati || errore !== null;
}
