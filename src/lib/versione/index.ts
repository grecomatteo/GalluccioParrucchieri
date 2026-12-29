// Quale versione dell'app gira qui. Sono due: quella nativa, scaricata dallo store, che si confronta
// con la versione minima decisa dal server (0100); e quella del codice, che un aggiornamento rapido
// può portare più avanti e che finisce nelle segnalazioni (0101). Guida: docs/guida/rilascio.md.
import { nativeApplicationVersion } from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const formato = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

/** Quella del codice in esecuzione (app.config.ts, o l'aggiornamento rapido scaricato). */
export function versioneDelCodice(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** Quella scaricata dallo store. Sul sito non c'è: vale quella del codice. */
export function versioneNativa(): string {
  return nativeApplicationVersion ?? versioneDelCodice();
}

/** "ios 26", "android 16" o "web": del sistema basta il primo numero, il resto distinguerebbe i telefoni. */
export function sistema(): string {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return 'web';
  const numero =
    Platform.OS === 'android'
      ? (Platform.constants as { Release?: unknown }).Release
      : Platform.Version;
  return `${Platform.OS} ${/^\d+/.exec(String(numero))?.[0] ?? '1'}`;
}

/** Quello che il server dice delle versioni, per il telefono su cui gira l'app. */
export type VersioneMinima = { minima: string; store: string };

type RigaVersioni = {
  ios_versione_minima?: string | null;
  ios_store?: string | null;
  android_versione_minima?: string | null;
  android_store?: string | null;
};

const storeAmmessi = /^https:\/\/(apps\.apple\.com|play\.google\.com)\//;

/** Vuota se non c'è un minimo, sul sito, o se quello che arriva non si capisce: nel dubbio si entra. */
export function daRigaVersioni(riga: RigaVersioni): VersioneMinima | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  const minima = riga[`${Platform.OS}_versione_minima`];
  const store = riga[`${Platform.OS}_store`];
  if (!minima || !formato.test(minima) || !store || !storeAmmessi.test(store)) return null;
  return { minima, store };
}

/** Vero solo se tutte e due le versioni si leggono e quella di qui viene prima. */
export function sottoIlMinimo(qui: string, minima: string): boolean {
  const a = formato.exec(qui);
  const b = formato.exec(minima);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i += 1) {
    const differenza = Number(a[i]) - Number(b[i]);
    if (differenza !== 0) return differenza < 0;
  }
  return false;
}
