// Cifratura della sessione con AES-GCM di expo-crypto (Keychain e Keystore per la chiave sono in
// archivio-sessione.native.ts). Il nome del valore entra come dato autenticato: un valore spostato
// sotto un altro nome non si decifra.
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';

import { daUtf8, inUtf8, type Cifratore } from './archivio-cifrato';

export const cifratoreAes: Cifratore = {
  async nuovaChiave() {
    const chiave = await AESEncryptionKey.generate(256);
    return chiave.encoded('base64');
  },
  async cifra(testo, chiave, nome) {
    const sigillato = await aesEncryptAsync(
      inUtf8(testo),
      await AESEncryptionKey.import(chiave, 'base64'),
      { additionalData: inUtf8(nome) },
    );
    return sigillato.combined('base64');
  },
  async decifra(cifrato, chiave, nome) {
    const byte = await aesDecryptAsync(
      AESSealedData.fromCombined(cifrato),
      await AESEncryptionKey.import(chiave, 'base64'),
      { additionalData: inUtf8(nome) },
    );
    return daUtf8(byte);
  },
};
