// iOS e Android: la sessione si salva cifrata (src/lib/archivio-cifrato.ts). Il valore cifrato sta
// nel localStorage che expo-sqlite installa (consigliato da Expo per Supabase), la chiave nel
// portachiavi del sistema con expo-secure-store, leggibile dopo il primo sblocco e solo su questo
// dispositivo: non passa nei backup né su un altro telefono.
import 'expo-sqlite/localStorage/install';

import * as SecureStore from 'expo-secure-store';

import { creaArchivioCifrato, type ArchivioAsincrono } from './archivio-cifrato';
import { cifratoreAes } from './cifratore-aes';

const opzioniChiave: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

let archivio: ArchivioAsincrono | null = null;

export function archivioSessione(): ArchivioAsincrono {
  archivio ??= creaArchivioCifrato({
    cassaforte: {
      leggi: (nome) => SecureStore.getItemAsync(nome, opzioniChiave),
      scrivi: (nome, valore) => SecureStore.setItemAsync(nome, valore, opzioniChiave),
    },
    deposito: globalThis.localStorage,
    cifratore: cifratoreAes,
  });
  return archivio;
}
