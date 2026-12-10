// Il cifratore vero, con l'implementazione web di expo-crypto (WebCrypto, la stessa AES-GCM delle
// versioni native): nei test il modulo nativo non c'è.
import { cifratoreAes } from '@/lib/cifratore-aes';

jest.mock('../../../node_modules/expo-crypto/build/aes/ExpoCryptoAES', () =>
  jest.requireActual('../../../node_modules/expo-crypto/build/aes/ExpoCryptoAES.web'),
);

describe('cifratore AES-GCM', () => {
  it('cifra e decifra con la stessa chiave e lo stesso nome', async () => {
    const chiave = await cifratoreAes.nuovaChiave();
    const testo = '{"refresh_token":"abc","nome":"Niccolò ✂️"}';
    const cifrato = await cifratoreAes.cifra(testo, chiave, 'sb-auth-token');
    expect(cifrato).not.toContain('refresh_token');
    expect(await cifratoreAes.decifra(cifrato, chiave, 'sb-auth-token')).toBe(testo);
  });

  it('due cifrature dello stesso testo sono diverse (vettore iniziale casuale)', async () => {
    const chiave = await cifratoreAes.nuovaChiave();
    const a = await cifratoreAes.cifra('uguale', chiave, 'n');
    const b = await cifratoreAes.cifra('uguale', chiave, 'n');
    expect(a).not.toBe(b);
  });

  it("fallisce con un'altra chiave, un altro nome o un dato alterato", async () => {
    const chiave = await cifratoreAes.nuovaChiave();
    const altra = await cifratoreAes.nuovaChiave();
    const cifrato = await cifratoreAes.cifra('segreto', chiave, 'n');
    await expect(cifratoreAes.decifra(cifrato, altra, 'n')).rejects.toBeDefined();
    await expect(cifratoreAes.decifra(cifrato, chiave, 'altro')).rejects.toBeDefined();
    const alterato = cifrato[5] === 'A' ? 'B' : 'A';
    await expect(
      cifratoreAes.decifra(cifrato.slice(0, 5) + alterato + cifrato.slice(6), chiave, 'n'),
    ).rejects.toBeDefined();
  });
});
