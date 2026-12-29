// A quali build arriva una correzione rapida (docs/guida/rilascio.md): l'impronta vera, calcolata con
// il nostro fingerprint.config.js su un'app piccola. Se cambia per un comando nuovo in package.json,
// nessuna build già installata riceve più niente; se non cambia per una libreria nativa, l'app si rompe.
const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const radice = join(__dirname, '../..');
const pacchetto = {
  name: 'prova',
  version: '1.0.0',
  scripts: { test: 'jest' },
  dependencies: { expo: '*', 'expo-constants': '*' },
};
const app = { name: 'Prova', slug: 'prova', version: '1.0.0' };

const casi = {
  partenza: {},
  comando: { pacchetto: { ...pacchetto, scripts: { test: 'jest', nuovo: 'node nuovo.js' } } },
  gitignore: { gitignore: 'node_modules\nschermate\n' },
  eas: { eas: { build: { prova: {} } } },
  versione: { app: { ...app, version: '1.0.1' } },
  libreria: {
    pacchetto: {
      ...pacchetto,
      dependencies: { ...pacchetto.dependencies, 'expo-application': '*' },
    },
  },
  permesso: {
    app: {
      ...app,
      ios: { infoPlist: { NSCameraUsageDescription: 'x' } },
      android: { permissions: ['CAMERA'] },
    },
  },
};

const cartelle = [];
afterAll(() => cartelle.forEach((c) => rmSync(c, { recursive: true, force: true })));

function progetto(caso) {
  const cartella = mkdtempSync(join(tmpdir(), 'impronta-'));
  cartelle.push(cartella);
  const scrivi = (nome, dati) => writeFileSync(join(cartella, nome), JSON.stringify(dati));
  scrivi('package.json', caso.pacchetto ?? pacchetto);
  scrivi('app.json', { expo: caso.app ?? app });
  scrivi('eas.json', caso.eas ?? {});
  writeFileSync(join(cartella, '.gitignore'), caso.gitignore ?? 'node_modules\n');
  copyFileSync(join(radice, 'fingerprint.config.js'), join(cartella, 'fingerprint.config.js'));
  symlinkSync(join(radice, 'node_modules'), join(cartella, 'node_modules'));
  return cartella;
}

// In un processo a parte, tutte insieme: lo strumento vero, senza i finti moduli di Jest.
const calcola = `
  const { createFingerprintAsync } = require('@expo/fingerprint');
  const [cartelle] = process.argv.slice(1).map((x) => JSON.parse(x));
  Promise.all(['ios', 'android'].map(async (p) => [p, Object.fromEntries(await Promise.all(
    Object.entries(cartelle).map(async ([caso, c]) =>
      [caso, (await createFingerprintAsync(c, { platforms: [p], silent: true })).hash])))]))
    .then((x) => console.log('ESITO' + JSON.stringify(Object.fromEntries(x))));
`;

describe('impronta della parte nativa', () => {
  let impronte;
  beforeAll(() => {
    const dove = Object.fromEntries(Object.entries(casi).map(([n, c]) => [n, progetto(c)]));
    const uscita = execFileSync('node', ['-e', calcola, JSON.stringify(dove)], {
      cwd: radice,
      encoding: 'utf8',
      env: { ...process.env, EXPO_OFFLINE: '1' },
    });
    impronte = JSON.parse(uscita.split('ESITO')[1]);
  }, 120_000);

  describe.each(['ios', 'android'])('%s', (piattaforma) => {
    it.each(['comando', 'gitignore', 'eas', 'versione'])('non cambia con: %s', (caso) => {
      expect(impronte[piattaforma][caso]).toBe(impronte[piattaforma].partenza);
    });
    it.each(['libreria', 'permesso'])('cambia con: %s', (caso) => {
      expect(impronte[piattaforma][caso]).not.toBe(impronte[piattaforma].partenza);
    });
  });
});
