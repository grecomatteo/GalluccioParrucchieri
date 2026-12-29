import { Platform } from 'react-native';

import { eDatiSalone } from '@/lib/salone/copia';
import { daRigaVersioni, sistema, sottoIlMinimo } from '@/lib/versione';

const suPiattaforma = (os: string) => jest.replaceProperty(Platform, 'OS', os as never);
afterEach(() => jest.restoreAllMocks());

const apple = 'https://apps.apple.com/it/app/id1';
const google = 'https://play.google.com/store/apps/details?id=x';
const riga = {
  ios_versione_minima: '1.2.0',
  ios_store: apple,
  android_versione_minima: '1.10.0',
  android_store: google,
};

it.each([
  ['1.9.9', '1.10.0', true],
  ['1.10.0', '1.10.0', false],
  ['1.10.1', '1.10.0', false],
  ['2.0.0', '1.10.0', false],
  ['0.9.0', '1.0.0', true],
  // Nel dubbio non si blocca nessuno.
  ['', '1.0.0', false],
  ['1.0', '2.0.0', false],
  ['01.0.0', '2.0.0', false],
  ['1.0.0-beta', '2.0.0', false],
  ['1.0.0', '2', false],
])('%s con minimo %s: da aggiornare %s', (qui, minima, atteso) => {
  expect(sottoIlMinimo(qui, minima)).toBe(atteso);
});

it('ogni telefono legge il suo minimo; il sito non ne ha', () => {
  suPiattaforma('ios');
  expect(daRigaVersioni(riga)).toEqual({ minima: '1.2.0', store: apple });
  suPiattaforma('android');
  expect(daRigaVersioni(riga)).toEqual({ minima: '1.10.0', store: google });
  suPiattaforma('web');
  expect(daRigaVersioni(riga)).toBeNull();
});

it.each([
  ['senza minimo', { ...riga, ios_versione_minima: null }],
  ['minimo rotto', { ...riga, ios_versione_minima: 'ultima' }],
  ['senza store', { ...riga, ios_store: null }],
  ['store di un altro sito', { ...riga, ios_store: 'https://apps.apple.com.esempio.it/app' }],
  ['colonne mancanti', {}],
])('%s: nessun blocco', (_nome, rotta) => {
  suPiattaforma('ios');
  expect(daRigaVersioni(rotta)).toBeNull();
});

it('del sistema si dice solo il primo numero', () => {
  suPiattaforma('ios');
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue('26.1.2');
  expect(sistema()).toBe('ios 26');
  suPiattaforma('android');
  jest.spyOn(Platform, 'constants', 'get').mockReturnValue({ Release: '16' } as never);
  expect(sistema()).toBe('android 16');
  suPiattaforma('web');
  expect(sistema()).toBe('web');
});

it('la copia salvata prima di questa versione si legge ancora', () => {
  const contatti = {
    indirizzo: null,
    citta: null,
    telefono: null,
    whatsapp: null,
    instagram: null,
    posizione: null,
  };
  expect(eDatiSalone({ fuso: 'Europe/Rome', contatti, orari: [] })).toBe(true);
});
