// La CI salta database e postino quando una PR tocca solo l'app, e le schermate quando tocca solo
// il backend (scripts/ci-changes.js). È sicuro solo finché i due mondi non si leggono a vicenda:
// questo test lo verifica sul codice vero, così un import nuovo non rende sbagliato il filtro
// senza che nessuno se ne accorga. I test di src/__tests__ possono leggere il backend: girano in
// Verify, che non salta mai.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { isSoloApp, isSoloBackend } = require('../ci-changes');

const radice = path.join(__dirname, '../..');
const tutti = execFileSync('git', ['ls-files'], { cwd: radice, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);
const codice = (file) => /\.(c|m)?(j|t)sx?$/.test(file);
const prova = (file) => /(^|\/)__tests__\/|\.test\.(c|m)?(j|t)sx?$/.test(file);
const CARTELLE = ['src', 'assets', 'public', 'design', 'supabase', 'servizi', 'infra', 'scripts'];

// Toglie i commenti (che citano percorsi senza leggerli) e restituisce le stringhe del codice.
function stringhe(testo) {
  const senzaCommenti = testo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');
  return [...senzaCommenti.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)]
    .filter((m) => !m[2].includes('${'))
    .map((m) => ({
      valore: m[2],
      // import, require: il percorso vale dal file che lo scrive.
      modulo: /(\bfrom|\bimport|\brequire)\s*\(?\s*$/.test(
        senzaCommenti.slice(Math.max(0, m.index - 20), m.index),
      ),
    }));
}

// I percorsi della repo a cui una stringa può portare, letta da `file`.
function percorsi(file, { valore: s, modulo }) {
  // Un pacchetto in servizi/ gira dalla sua cartella: 'src/main.ts' lì è il suo src/.
  const pacchetto = file.match(/^servizi\/[^/]+\//)?.[0] ?? '';
  // Un percorso relativo vale dal file (import, require) o dalla cartella di lavoro (fs, spawn):
  // si provano tutti e due.
  if (s.startsWith('./') || s.startsWith('../')) {
    const da = modulo ? [path.posix.dirname(file)] : [path.posix.dirname(file), pacchetto || '.'];
    return da.map((da) => path.posix.normalize(path.posix.join(da, s)));
  }
  if (s === 'app.config.ts') return [pacchetto + s];
  if (CARTELLE.includes(s)) return [`${pacchetto}${s}/`];
  if (CARTELLE.some((c) => s.startsWith(`${c}/`))) return [pacchetto + s];
  return [];
}

function riferimenti(file, vietato) {
  const testo = fs.readFileSync(path.join(radice, file), 'utf8');
  return stringhe(testo)
    .flatMap((s) => percorsi(file, s).map((p) => [s, p]))
    .filter(([, p]) => vietato(p))
    .map(([s]) => `${file}: '${s.valore}'`);
}

describe('confini tra app e backend usati dalla CI', () => {
  it("il backend non legge file che cambiano solo per l'app", () => {
    const backend = tutti.filter((f) => isSoloBackend(f) && codice(f));
    expect(backend.length).toBeGreaterThan(20);
    expect(backend.flatMap((f) => riferimenti(f, isSoloApp))).toEqual([]);
  });

  it("l'app e il sito delle schermate non leggono file che cambiano solo per il backend", () => {
    const app = tutti.filter((f) => isSoloApp(f) && codice(f) && !prova(f));
    expect(app.length).toBeGreaterThan(50);
    expect(app.flatMap((f) => riferimenti(f, isSoloBackend))).toEqual([]);
  });

  it('la configurazione di Supabase punta solo dentro supabase/', () => {
    const config = fs.readFileSync(path.join(radice, 'supabase/config.jsonc'), 'utf8');
    // I percorsi di file: non lo schema di Postgres (extra_search_path) né gli indirizzi (*_url_path).
    const valori = [...config.matchAll(/^\s*"(\w+)_paths?":\s*(\[[^\]]*\]|"[^"]*")/gm)]
      .filter((m) => !['extra_search', 'authorization_url'].includes(m[1]))
      .flatMap((m) => JSON.parse(m[2]));
    expect(valori.length).toBeGreaterThan(0);
    for (const valore of valori) {
      const interno = valore.replace(/^\.\//, '');
      expect(valore).not.toContain('..');
      expect(interno).not.toMatch(/^app\.config/);
      const fuori = CARTELLE.filter((c) => c !== 'supabase');
      expect(fuori.some((c) => interno === c || interno.startsWith(`${c}/`))).toBe(false);
    }
  });

  // Il rilevatore deve accorgersi dei casi che deve fermare.
  it.each([
    ['scripts/stress-x.js', "require('../src/lib/orari')", isSoloApp],
    ['scripts/stress-x.js', "path.join(process.cwd(), 'src', 'lib')", isSoloApp],
    ['servizi/postino/src/x.ts', "import t from '../../../design/tokens.json';", isSoloApp],
    ['src/lib/x.ts', "import s from '../../supabase/seed.sql';", isSoloBackend],
    ['servizi/postino/src/x.ts', "readFileSync('../../assets/logo.png')", isSoloApp],
    ['scripts/schermate.js', "fs.readFileSync('supabase/seed.sql')", isSoloBackend],
  ])('trova il riferimento in %s: %s', (file, riga, vietato) => {
    const trovati = stringhe(riga)
      .flatMap((s) => percorsi(file, s))
      .filter((p) => vietato(p));
    expect(trovati.length).toBeGreaterThan(0);
  });

  it.each([
    "import { createClient } from '@supabase/supabase-js';",
    '// legge src/app/informativa.tsx come esempio',
    '/** Le foto di prova del seed (`supabase/seed.sql`) */',
    "const url = 'https://example.com/src/x';",
  ])('ignora: %s', (riga) => {
    const trovati = stringhe(riga).flatMap((s) => percorsi('src/lib/x.ts', s));
    expect(trovati.filter((p) => isSoloBackend(p) || isSoloApp(p))).toEqual([]);
  });
});
