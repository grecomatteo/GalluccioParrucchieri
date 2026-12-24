// Una versione, un numero solo: app, configurazione di Expo e postino escono insieme. Il postino
// era rimasto alla 0.2.0 quando è uscita la 0.3.0 (report di prova 0.3.0, P12).
const fs = require('node:fs');
const path = require('node:path');

const radice = path.join(__dirname, '..', '..');
const leggi = (file) => fs.readFileSync(path.join(radice, file), 'utf8');
const { version } = JSON.parse(leggi('package.json'));

it.each(['package-lock.json', 'servizi/postino/package.json', 'servizi/postino/package-lock.json'])(
  '%s ha la versione dell’app',
  (file) => {
    const contenuto = JSON.parse(leggi(file));
    expect(contenuto.version).toBe(version);
    if (contenuto.packages) expect(contenuto.packages[''].version).toBe(version);
  },
);

it('app.config.ts ha la versione dell’app', () => {
  expect(/^\s*version: '([^']+)'/m.exec(leggi('app.config.ts'))?.[1]).toBe(version);
});
