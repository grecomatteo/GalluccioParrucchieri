const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { impronta, segni, unaVoltaSola } = require('../segni-database');

describe('impronta', () => {
  const contenuti = {
    'supabase/migrations/1.sql': 'create table a ();',
    'src/app/index.tsx': 'schermata',
    'package-lock.json': '{}',
  };
  const calcola = (cambi = {}, altro = {}) => {
    const tutti = { ...contenuti, ...cambi };
    return impronta({
      file: Object.keys(tutti),
      riguarda: (file) => file.startsWith('supabase/'),
      leggi: (file) => (tutti[file] === null ? null : Buffer.from(tutti[file])),
      migrazioni: 'abc',
      ...altro,
    });
  };

  it('non cambia se cambiano file che la prova non guarda', () => {
    expect(calcola({ 'src/app/index.tsx': 'altra', 'docs/a.md': 'testo' })).toBe(calcola());
  });

  it.each([
    ['un file cambiato', { 'supabase/migrations/1.sql': 'create table b ();' }],
    ['un file nuovo, anche fuori dal commit', { 'supabase/migrations/2.sql': '' }],
    ['un file tolto', { 'supabase/migrations/1.sql': null }],
    ['una dipendenza cambiata', { 'package-lock.json': '{"a":1}' }],
  ])('cambia con %s', (_, cambi) => {
    expect(calcola(cambi)).not.toBe(calcola());
  });

  it('cambia se il database ha altre migrazioni applicate, a file uguali', () => {
    expect(calcola({}, { migrazioni: 'def' })).not.toBe(calcola());
  });

  it('senza sapere le migrazioni applicate non c’è impronta', () => {
    expect(calcola({}, { migrazioni: null })).toBeNull();
  });
});

describe('unaVoltaSola', () => {
  let cartella;
  let registro;
  const avvisa = () => {};
  beforeEach(() => {
    cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'segni-'));
    registro = segni(path.join(cartella, 'segni.json'));
  });
  afterEach(() => fs.rmSync(cartella, { recursive: true }));

  const prova = (nome, calcola, esito = true) => {
    const lancia = jest.fn(() => esito);
    const ok = unaVoltaSola({ prova: nome, calcola, registro, lancia, avvisa });
    return { ok, lanciata: lancia.mock.calls.length === 1 };
  };

  it('la seconda volta, a impronta uguale, non la ripete', () => {
    expect(prova('db:stress', () => 'x')).toEqual({ ok: true, lanciata: true });
    expect(prova('db:stress', () => 'x')).toEqual({ ok: true, lanciata: false });
  });

  it('la ripete se l’impronta è cambiata, e ogni prova ha il suo segno', () => {
    prova('db:stress', () => 'x');
    expect(prova('db:stress', () => 'y').lanciata).toBe(true);
    expect(prova('db:test', () => 'y').lanciata).toBe(true);
    expect(prova('db:stress', () => 'y').lanciata).toBe(false);
  });

  it('una prova fallita ferma e si ripete', () => {
    expect(prova('db:stress', () => 'x', false).ok).toBe(false);
    expect(prova('db:stress', () => 'x').lanciata).toBe(true);
  });

  it('se i file cambiano mentre la prova gira, il segno non si mette', () => {
    const valori = ['x', 'y'];
    prova('db:stress', () => valori.shift());
    expect(prova('db:stress', () => 'x').lanciata).toBe(true);
    const altri = ['z', 'w'];
    prova('db:stress', () => altri.shift());
    expect(prova('db:stress', () => 'w').lanciata).toBe(true);
  });

  it('senza impronta si prova sempre', () => {
    prova('db:stress', () => null);
    expect(prova('db:stress', () => null).lanciata).toBe(true);
  });

  it('un file dei segni rovinato vale come nessun segno', () => {
    fs.writeFileSync(path.join(cartella, 'segni.json'), '{rotto');
    expect(prova('db:stress', () => 'x').lanciata).toBe(true);
    expect(prova('db:stress', () => 'x').lanciata).toBe(false);
  });
});
