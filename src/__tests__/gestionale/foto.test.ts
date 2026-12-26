// Una foto del salone sul telefono: permessi, selettore annullato, quadrato al centro anche per le
// foto storte o enormi, foto intera con le sue proporzioni, riduzione e WebP, troppo piccola, file
// che non si apre.
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import {
  fotocameraDisponibile,
  misuraFotoBarbiere,
  misuraFotoLavoro,
  misureRidotte,
  preparaFoto,
  quadratoAlCentro,
  scegliFoto,
} from '@/lib/gestionale/foto';

type Passo = [string, unknown];
const mockPassi: Passo[] = [];
let mockMisure = { width: 4000, height: 3000 };
// Come Safari: il canvas non scrive WebP e il manipolatore rifiuta.
let mockSenzaWebp = false;

jest.mock('expo-image-manipulator', () => {
  const contesto = (sorgente: unknown) => {
    const c = {
      crop: (r: unknown) => (mockPassi.push(['crop', r]), c),
      resize: (r: unknown) => (mockPassi.push(['resize', r]), c),
      renderAsync: () =>
        Promise.resolve({
          ...mockMisure,
          saveAsync: (o: { format: string }) => {
            mockPassi.push(['save', o]);
            if (mockSenzaWebp && o.format === 'webp') {
              return Promise.reject(new Error('The browser does not support encoding image/webp'));
            }
            return Promise.resolve({ uri: `file:///cache/pronta.${o.format}` });
          },
        }),
    };
    mockPassi.push(['manipulate', sorgente]);
    return c;
  };
  return {
    ImageManipulator: {
      manipulate: jest.fn(
        (s: unknown, o?: unknown) => (o && mockPassi.push(['carica', o]), contesto(s)),
      ),
    },
    SaveFormat: { WEBP: 'webp', JPEG: 'jpeg' },
  };
});
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const scelta = {
  canceled: false,
  assets: [{ uri: 'file:///foto.heic', width: 4000, height: 3000 }],
};

beforeEach(() => {
  mockPassi.length = 0;
  mockSenzaWebp = false;
  mockMisure = { width: 2048, height: 1536 };
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
    granted: true,
    canAskAgain: true,
  } as never);
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue(scelta as never);
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue(scelta as never);
});

describe('quadrato al centro', () => {
  it('orizzontale, verticale, già quadrata, dispari, una riga sola', () => {
    expect(quadratoAlCentro(4000, 3000)).toEqual({
      originX: 500,
      originY: 0,
      width: 3000,
      height: 3000,
    });
    expect(quadratoAlCentro(1080, 1920)).toEqual({
      originX: 0,
      originY: 420,
      width: 1080,
      height: 1080,
    });
    expect(quadratoAlCentro(1024, 1024)).toEqual({
      originX: 0,
      originY: 0,
      width: 1024,
      height: 1024,
    });
    expect(quadratoAlCentro(1001, 1000)).toEqual({
      originX: 0,
      originY: 0,
      width: 1000,
      height: 1000,
    });
    expect(quadratoAlCentro(5000, 1)).toEqual({ originX: 2499, originY: 0, width: 1, height: 1 });
  });
});

describe('preparare la foto', () => {
  it('decodifica ridotta, quadrato sulle mockMisure vere, 1024, WebP', async () => {
    const foto = await preparaFoto('file:///foto.heic', misuraFotoBarbiere);
    expect(foto).toEqual({
      uri: 'file:///cache/pronta.webp',
      formato: 'webp',
      larghezza: 1024,
      altezza: 1024,
    });
    expect(mockPassi.find((p) => p[0] === 'carica')?.[1]).toEqual({
      maxWidth: 2048,
      maxHeight: 2048,
    });
    expect(mockPassi.find((p) => p[0] === 'crop')?.[1]).toEqual({
      originX: 256,
      originY: 0,
      width: 1536,
      height: 1536,
    });
    expect(mockPassi.find((p) => p[0] === 'resize')?.[1]).toEqual({ width: 1024, height: 1024 });
    expect(mockPassi.find((p) => p[0] === 'save')?.[1]).toEqual({ format: 'webp', compress: 0.8 });
  });

  it('una foto piccola non si ingrandisce', async () => {
    mockMisure = { width: 640, height: 480 };
    await preparaFoto('file:///piccola.jpg', misuraFotoBarbiere);
    expect(mockPassi.some((p) => p[0] === 'resize')).toBe(false);
  });

  it('sul sito senza WebP (Safari) ripiega su JPEG; sul telefono l’errore resta', async () => {
    mockSenzaWebp = true;
    await expect(preparaFoto('file:///foto.jpg', misuraFotoBarbiere)).rejects.toThrow(/webp/);
    const prima = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      mockPassi.length = 0;
      await expect(preparaFoto('blob:foto', misuraFotoBarbiere)).resolves.toEqual({
        uri: 'file:///cache/pronta.jpeg',
        formato: 'jpeg',
        larghezza: 1024,
        altezza: 1024,
      });
      expect(mockPassi.filter((p) => p[0] === 'save').map((p) => p[1])).toEqual([
        { format: 'webp', compress: 0.8 },
        { format: 'jpeg', compress: 0.85 },
      ]);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: prima, configurable: true });
    }
  });

  it('un’immagine vuota non passa', async () => {
    mockMisure = { width: 0, height: 0 };
    await expect(preparaFoto('file:///vuota.png', misuraFotoBarbiere)).rejects.toThrow();
  });
});

describe('la foto di un lavoro: intera, con le sue proporzioni', () => {
  it('niente ritaglio, 1440 sul lato lungo, misure del file', async () => {
    mockMisure = { width: 1536, height: 2048 };
    expect(await preparaFoto('file:///taglio.jpg', misuraFotoLavoro)).toMatchObject({
      larghezza: 1080,
      altezza: 1440,
    });
    expect(mockPassi.some((p) => p[0] === 'crop')).toBe(false);
    expect(mockPassi.find((p) => p[0] === 'resize')?.[1]).toEqual({ width: 1080, height: 1440 });
    await scegliFoto('galleria', misuraFotoLavoro);
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ allowsEditing: false, exif: false }),
    );
  });

  it('strettissima, larghissima, già piccola: mai zero pixel, mai ingrandita', () => {
    expect(misureRidotte(2048, 1, 1440)).toEqual({ width: 1440, height: 1 });
    expect(misureRidotte(100, 2048, 1440)).toEqual({ width: 70, height: 1440 });
    expect(misureRidotte(600, 500, 1440)).toEqual({ width: 600, height: 500 });
  });

  it('troppo piccola: si dice, non si prepara', async () => {
    mockMisure = { width: 10, height: 10 };
    expect(await scegliFoto('galleria', misuraFotoLavoro)).toEqual({ tipo: 'troppo_piccola' });
    expect(mockPassi.some((p) => p[0] === 'save')).toBe(false);
  });
});

describe('scegliere', () => {
  it('galleria: nessun permesso chiesto, ritaglio quadrato del sistema', async () => {
    const esito = await scegliFoto('galleria', misuraFotoBarbiere);
    expect(esito).toEqual({
      tipo: 'foto',
      foto: { uri: 'file:///cache/pronta.webp', formato: 'webp', larghezza: 1024, altezza: 1024 },
    });
    expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        exif: false,
      }),
    );
  });

  it('fotocamera: permesso negato una volta o per sempre', async () => {
    jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: true,
    } as never);
    expect(await scegliFoto('fotocamera', misuraFotoBarbiere)).toEqual({
      tipo: 'permesso',
      perSempre: false,
    });
    jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    expect(await scegliFoto('fotocamera', misuraFotoBarbiere)).toEqual({
      tipo: 'permesso',
      perSempre: true,
    });
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('selettore chiuso, nessuna foto, foto che non si apre', async () => {
    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: true, assets: null } as never);
    expect(await scegliFoto('galleria', misuraFotoBarbiere)).toEqual({ tipo: 'annullata' });
    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: false, assets: [] } as never);
    expect(await scegliFoto('galleria', misuraFotoBarbiere)).toEqual({ tipo: 'annullata' });
    jest.mocked(ImageManipulator.ImageManipulator.manipulate).mockImplementationOnce(() => {
      throw new Error('formato sconosciuto');
    });
    expect(await scegliFoto('galleria', misuraFotoBarbiere)).toEqual({ tipo: 'non_letta' });
  });

  it('sul sito niente fotocamera e niente ritaglio del sistema: lo fa preparaFoto', async () => {
    const prima = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      await scegliFoto('fotocamera', misuraFotoBarbiere);
      expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
        expect.objectContaining({ allowsEditing: false }),
      );
      expect(mockPassi.some((p) => p[0] === 'crop')).toBe(true);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: prima, configurable: true });
    }
  });
});

describe('fotocameraDisponibile', () => {
  const su = (os: typeof Platform.OS, versione: number | string) => {
    jest.replaceProperty(Platform, 'OS', os);
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(versione as never);
    return fotocameraDisponibile();
  };
  afterEach(() => jest.restoreAllMocks());

  it('su iPhone e da Android 10 sì; su Android 7–9 e sul sito no', () => {
    expect(su('ios', '18.2')).toBe(true);
    expect(su('android', 29)).toBe(true);
    expect(su('android', 36)).toBe(true);
    // Lì il selettore chiede WRITE_EXTERNAL_STORAGE, che il manifest non ha più.
    expect(su('android', 28)).toBe(false);
    expect(su('android', 24)).toBe(false);
    expect(su('web', 0)).toBe(false);
  });
});
