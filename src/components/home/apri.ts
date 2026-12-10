// Apre un collegamento dei contatti (https o tel:). Se il sistema non sa aprirlo (per esempio
// tel: su un computer senza telefono) non succede nulla: niente errori a schermo per un tocco.
import { Linking } from 'react-native';

export function apriCollegamento(url: string): void {
  Linking.openURL(url).catch(() => undefined);
}
