// La foto di un barbiere, scelta e preparata sul telefono o sul sito; il caricamento nel bucket
// `salone-pubblico` (migrazione 0013) è in `barbieri.ts`. Questo file si importa solo dal modulo
// del barbiere, così il selettore delle foto non entra nel resto dell'app.
// Sul telefono si scatta o si sceglie dalla galleria con il ritaglio quadrato del sistema; sul sito
// il selettore non ritaglia, quindi il quadrato al centro lo taglia sempre `preparaFoto`. Poi la
// foto si riduce a 1024 pixel e diventa WebP (JPEG su Safari, che non scrive WebP): pesa poco (circa 100–200 KB) anche se arriva da una
// fotocamera da 50 megapixel. Ogni foto ha un nome nuovo: Cloudflare tiene in cache i percorsi
// pubblici e un nome riusato mostrerebbe a lungo la foto vecchia.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { latoFotoCaricata, type FotoScelta } from './barbieri';

/**
 * Prima decodifica: un lato al massimo di 2048 pixel. Una foto da 50 megapixel aperta intera
 * occuperebbe 200 MB di memoria e chiuderebbe l'app su un Android economico.
 */
const latoDecodifica = 2048;

/** Qualità del WebP: a 1024 pixel non si vede differenza con l'originale. */
const qualita = 0.8;

/** Qualità del JPEG di ripiego (Safari): un po' più alta, il JPEG perde di più a pari peso. */
const qualitaJpeg = 0.85;

/** Da dove arriva la foto. Sul sito c'è solo il selettore dei file. */
export type OrigineFoto = 'fotocamera' | 'galleria';

/** Android 10: da qui la fotocamera del sistema non vuole il permesso di scrivere in memoria. */
const androidDieci = 29;

/**
 * Se si può proporre "Scatta una foto". Non sul sito (c'è solo il selettore dei file) e non su
 * Android 7–9: lì expo-image-picker chiede anche `WRITE_EXTERNAL_STORAGE`, che l'app toglie dal
 * manifest (app.config.ts) per non dichiararlo agli store, e la fotocamera non si aprirebbe mai.
 * Su quei telefoni la foto si scatta con la fotocamera e si sceglie dalla galleria.
 */
export function fotocameraDisponibile(): boolean {
  if (Platform.OS === 'android') return Number(Platform.Version) >= androidDieci;
  return Platform.OS === 'ios';
}

/**
 * Esito della scelta:
 * - `foto`: pronta da mostrare e caricare;
 * - `annullata`: la persona ha chiuso il selettore, non si dice niente;
 * - `permesso`: la fotocamera non è permessa (si spiega come darle il permesso);
 * - `non_letta`: il file non è un'immagine che il telefono sa aprire.
 */
export type EsitoScelta =
  | { tipo: 'foto'; foto: FotoScelta }
  | { tipo: 'annullata' }
  | { tipo: 'permesso'; perSempre: boolean }
  | { tipo: 'non_letta' };

/** Apre la fotocamera o la galleria e prepara la foto scelta. */
export async function scegliFoto(origine: OrigineFoto): Promise<EsitoScelta> {
  const opzioni: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    // Il ritaglio del sistema: quadrato (su iOS lo è sempre, su Android lo dice `aspect`).
    allowsEditing: Platform.OS !== 'web',
    aspect: [1, 1],
    // Compressione e formato li decide `preparaFoto`: qui l'originale, senza doppia perdita.
    quality: 1,
    exif: false,
    base64: false,
  };
  let risultato: ImagePicker.ImagePickerResult;
  if (origine === 'fotocamera' && Platform.OS !== 'web') {
    const permesso = await ImagePicker.requestCameraPermissionsAsync();
    if (!permesso.granted) return { tipo: 'permesso', perSempre: !permesso.canAskAgain };
    risultato = await ImagePicker.launchCameraAsync(opzioni);
  } else {
    // La galleria non chiede permessi: Android usa il selettore di sistema, iOS il PHPicker.
    risultato = await ImagePicker.launchImageLibraryAsync(opzioni);
  }
  const scelta = risultato.canceled ? undefined : risultato.assets[0];
  if (!scelta) return { tipo: 'annullata' };
  try {
    return { tipo: 'foto', foto: await preparaFoto(scelta.uri) };
  } catch {
    return { tipo: 'non_letta' };
  }
}

/** Il quadrato più grande al centro di un'immagine larga `larghezza` e alta `altezza`. */
export function quadratoAlCentro(larghezza: number, altezza: number) {
  const lato = Math.floor(Math.min(larghezza, altezza));
  return {
    originX: Math.floor((larghezza - lato) / 2),
    originY: Math.floor((altezza - lato) / 2),
    width: lato,
    height: lato,
  };
}

/**
 * Quadrata, al massimo 1024 pixel, WebP. Due passaggi: il primo decodifica già ridotta (memoria),
 * il secondo taglia il quadrato al centro sulle misure vere della foto decodificata e la riduce.
 */
export async function preparaFoto(uri: string): Promise<FotoScelta> {
  const decodificata = await ImageManipulator.manipulate(uri, {
    maxWidth: latoDecodifica,
    maxHeight: latoDecodifica,
  }).renderAsync();
  const quadrato = quadratoAlCentro(decodificata.width, decodificata.height);
  if (quadrato.width < 1) throw new Error('Immagine vuota');
  const contesto = ImageManipulator.manipulate(decodificata).crop(quadrato);
  if (quadrato.width > latoFotoCaricata) {
    contesto.resize({ width: latoFotoCaricata, height: latoFotoCaricata });
  }
  const pronta = await contesto.renderAsync();
  try {
    const salvata = await pronta.saveAsync({ format: SaveFormat.WEBP, compress: qualita });
    return { uri: salvata.uri, formato: 'webp' };
  } catch (errore) {
    // Safari (iPhone, iPad, Mac) non scrive WebP da un canvas e il manipolatore lo rifiuta: sul
    // sito si ripiega su JPEG, che il bucket accetta. Sul telefono WebP c'è sempre.
    if (Platform.OS !== 'web') throw errore;
    const salvata = await pronta.saveAsync({ format: SaveFormat.JPEG, compress: qualitaJpeg });
    return { uri: salvata.uri, formato: 'jpeg' };
  }
}
