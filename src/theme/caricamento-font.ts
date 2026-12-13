// iPhone e Android: nell'app vera i font sono già dentro (plugin expo-font in app.config.ts), non c'è
// niente da caricare. Sul sito vale caricamento-font.web.ts.
//
// Expo Go però non contiene i nostri font: senza, le prove sul telefono mostravano i caratteri di
// sistema e i titoli tagliati in alto (report di prova della 0.2.0, P14). In sviluppo, solo dentro
// Expo Go, si caricano con useFonts, con lo stesso nome che l'app usa su quel sistema (font.ts).
// `__DEV__` è falso nelle build pubblicate: Metro toglie il ramo e i file dei font non entrano due
// volte nell'app.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useFonts, type FontSource } from 'expo-font';
import { Platform } from 'react-native';

import { fileFont, nomeFont } from './font';

// Dentro `if (__DEV__)`: Metro lo valuta prima di cercare i file richiesti, quindi nelle build
// pubblicate questi `require` spariscono.
let fontExpoGo: Record<string, FontSource> | null = null;
if (__DEV__) {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    const file: Record<string, FontSource> = {
      SairaSemiCondensed_900Black: require('@expo-google-fonts/saira-semi-condensed/900Black/SairaSemiCondensed_900Black.ttf'),
      Barlow_500Medium: require('@expo-google-fonts/barlow/500Medium/Barlow_500Medium.ttf'),
      Barlow_600SemiBold: require('@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf'),
      Barlow_700Bold: require('@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf'),
      Barlow_800ExtraBold: require('@expo-google-fonts/barlow/800ExtraBold/Barlow_800ExtraBold.ttf'),
    };
    const pesi = [...Object.values(fileFont.titoli.pesi), ...Object.values(fileFont.testo.pesi)];
    fontExpoGo = Object.fromEntries(
      pesi.map((peso) => [nomeFont(peso, Platform.OS), file[peso.file] as FontSource]),
    );
  }
}

function useFontInExpoGo(): boolean {
  const [caricati, errore] = useFonts(fontExpoGo ?? {});
  return caricati || errore !== null;
}

function useFontGiaNellApp(): boolean {
  return true;
}

/** Vero quando i font sono pronti, o quando il caricamento è fallito: si mostra comunque l'app. */
export const useFontPronti: () => boolean = fontExpoGo ? useFontInExpoGo : useFontGiaNellApp;
