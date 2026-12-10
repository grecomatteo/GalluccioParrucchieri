// Sito: i font si scaricano con useFonts, con il nome del file (lo stesso che usa Android, vedi font.ts).
// Si importano i pesi uno per uno: l'indice dei pacchetti porterebbe nel sito tutti i pesi.
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { Barlow_800ExtraBold } from '@expo-google-fonts/barlow/800ExtraBold';
import { SairaSemiCondensed_900Black } from '@expo-google-fonts/saira-semi-condensed/900Black';
import { useFonts } from 'expo-font';

export const fontDelSito = {
  Barlow_500Medium,
  Barlow_600SemiBold,
  Barlow_700Bold,
  Barlow_800ExtraBold,
  SairaSemiCondensed_900Black,
};

/** Vero quando i font sono pronti, o quando il caricamento è fallito: si mostra comunque l'app. */
export function useFontPronti(): boolean {
  const [caricati, errore] = useFonts(fontDelSito);
  return caricati || errore !== null;
}
