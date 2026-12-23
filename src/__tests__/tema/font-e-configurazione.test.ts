import { existsSync } from 'node:fs';
import { join } from 'node:path';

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

describe('ogni schermo', () => {
  it('l’app gira in orizzontale e su iPad è un’app da iPad', () => {
    expect(config.orientation).toBe('default');
    expect(config.ios?.supportsTablet).toBe(true);
  });
});
