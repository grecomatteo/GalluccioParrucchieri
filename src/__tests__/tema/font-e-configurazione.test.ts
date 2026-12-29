import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import pacchetto from '../../../package.json';
import config, { fileDeiFont } from '../../../app.config';
import { fontDelSito } from '@/theme/caricamento-font.web';
import { fileFont, nomeFont } from '@/theme/font';
import { token } from '@/theme/token';

const radice = join(__dirname, '..', '..', '..');
const pesi = [...Object.values(fileFont.titoli.pesi), ...Object.values(fileFont.testo.pesi)];

describe('font', () => {
  it('famiglie e pesi sono quelli dei token', () => {
    expect(fileFont.titoli.famiglia).toBe(token.font.titoli.famiglia);
    expect(fileFont.testo.famiglia).toBe(token.font.testo.famiglia);
    expect(Object.keys(fileFont.titoli.pesi)).toEqual([String(token.font.titoli.peso)]);
    expect(Object.keys(fileFont.testo.pesi).sort()).toEqual(
      Object.values(token.font.testo.pesi).map(String).sort(),
    );
  });

  it("i file inclusi nell'app sono esattamente quelli del tema, e esistono", () => {
    expect(
      fileDeiFont.map((percorso) => percorso.split('/').pop()?.replace('.ttf', '')).sort(),
    ).toEqual(pesi.map((peso) => peso.file).sort());
    for (const percorso of fileDeiFont) expect(existsSync(join(radice, percorso))).toBe(true);
  });

  it('il sito carica gli stessi file con gli stessi nomi di Android', () => {
    expect(Object.keys(fontDelSito).sort()).toEqual(pesi.map((peso) => peso.file).sort());
  });

  it('iPhone usa il nome PostScript, Android e sito il nome del file', () => {
    const medio = fileFont.testo.pesi[500];
    expect(nomeFont(medio, 'ios')).toBe('Barlow-Medium');
    expect(nomeFont(medio, 'android')).toBe('Barlow_500Medium');
    expect(nomeFont(medio, 'web')).toBe('Barlow_500Medium');
  });
});

describe('app.config.ts', () => {
  it('usa il tema scuro e i colori dei token per splash e sfondi', () => {
    expect(config.userInterfaceStyle).toBe('dark');
    expect(config.backgroundColor).toBe(token.colore.sfondo.valore);
    expect(config.web?.backgroundColor).toBe(token.colore['sfondo-profondo'].valore);
    const splash = config.plugins?.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
    ) as [string, { backgroundColor: string; image: string }];
    expect(splash[1].backgroundColor).toBe(token.colore['sfondo-profondo'].valore);
    expect(existsSync(join(radice, splash[1].image))).toBe(true);
  });

  it('non contiene colori scritti a mano', () => {
    const testo = JSON.stringify(config);
    const colori = testo.match(/#[0-9A-Fa-f]{6}/g) ?? [];
    const daiToken = new Set(Object.values(token.colore).map((voce) => voce.valore));
    expect(colori.filter((c) => !daiToken.has(c))).toEqual([]);
  });
});

describe("icone dell'app", () => {
  it('usano le immagini generate dal logo e il fondo dei token (T1-04)', () => {
    expect(config.icon).toBe('./assets/images/icon.png');
    expect(config.ios?.icon).toBeUndefined();
    for (const immagine of [
      config.icon,
      config.android?.adaptiveIcon?.foregroundImage,
      config.android?.adaptiveIcon?.monochromeImage,
      config.web?.favicon,
    ]) {
      expect(existsSync(join(radice, String(immagine)))).toBe(true);
    }
    expect(config.android?.adaptiveIcon?.backgroundColor).toBe(
      token.colore['sfondo-profondo'].valore,
    );
    expect(config.android?.adaptiveIcon?.backgroundImage).toBeUndefined();
  });
});

describe('permessi Android', () => {
  it('calendario, finestre sopra le altre app e memoria esterna tolti dal manifest', () => {
    expect(config.android?.blockedPermissions).toEqual(
      expect.arrayContaining([
        'android.permission.READ_CALENDAR',
        'android.permission.WRITE_CALENDAR',
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
      ]),
    );
  });
});

describe('fotocamera', () => {
  // La configurazione nativa come la scriverebbe il prebuild, dopo tutti i plugin.
  const nativa = JSON.parse(
    execFileSync(
      process.execPath,
      [require.resolve('expo/bin/cli'), 'config', '--type', 'introspect', '--json'],
      {
        cwd: radice,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ),
  );
  const { android } = nativa._internal.modResults;

  it('iPhone: un testo solo con i due usi, niente microfono', () => {
    const { infoPlist } = nativa.ios;
    expect(infoPlist.NSCameraUsageDescription).toMatch(
      /QR del premio.*foto dei barbieri, dei lavori e dei prodotti/,
    );
    expect(infoPlist.NSMicrophoneUsageDescription).toBeUndefined();
  });

  it('Android: fotocamera sì, microfono tolto, lettore di documenti di Google spento', () => {
    type Voce = { $: Record<string, string> };
    const permessi = android.manifest.manifest['uses-permission'] as Voce[];
    const voce = (nome: string) =>
      permessi.filter((p) => p.$['android:name'] === `android.permission.${nome}`);
    expect(voce('CAMERA')).toHaveLength(1);
    for (const p of voce('RECORD_AUDIO')) expect(p.$['tools:node']).toBe('remove');
    expect(android.gradleProperties).toContainEqual({
      type: 'property',
      key: 'expo.camera.document-scanner-enabled',
      value: 'false',
    });
    // Già compilato il modulo porta con sé il lettore di documenti e ignora la proprietà.
    expect(pacchetto.expo.autolinking.android.buildFromSource).toContain('expo-camera');
  });
});

describe('ogni schermo', () => {
  it('l’app gira in orizzontale e su iPad è un’app da iPad', () => {
    expect(config.orientation).toBe('default');
    expect(config.ios?.supportsTablet).toBe(true);
  });
});

describe('App Store', () => {
  // Vero finché si cifra solo con i moduli di sistema: una libreria con algoritmi suoi va dichiarata.
  it('dichiara che usa solo la cifratura del sistema', () => {
    expect(config.ios?.config?.usesNonExemptEncryption).toBe(false);
    const librerie = Object.keys(pacchetto.dependencies);
    expect(librerie.filter((l) => /aes|cipher|sodium|nacl|quick-crypto|forge/i.test(l))).toEqual(
      [],
    );
  });
});
