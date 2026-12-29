// Il giro automatico della guida (scripts/giro.js): le parti che si provano senza database.
const fs = require('node:fs');
const path = require('node:path');

const { A_MANO, rapporto, righeDellaGuida } = require('../giro');
const { configurazione } = require('../giro/ambiente');
const { eta, giornoAperto, giornoLungo } = require('../giro/passi');
const { seiCifre } = require('../giro/salone');

const leggi = (...pezzi) => fs.readFileSync(path.join(__dirname, '..', ...pezzi), 'utf8');
const guida = righeDellaGuida(leggi('..', 'docs', 'guida', 'prova-tappa-6.md'));

describe('la guida e le prove', () => {
  const provate = ['cliente', 'salone', 'guasti'].flatMap((f) =>
    [...leggi('giro', `${f}.js`).matchAll(/riga\((\d+),/g)].map((m) => Number(m[1])),
  );

  it('ogni riga della guida ha la sua prova, o il motivo per cui resta a mano', () => {
    const coperte = [...provate, ...Object.keys(A_MANO).map(Number)].sort((a, b) => a - b);
    expect(coperte).toEqual([...guida.keys()]);
  });
});

describe('configurazione', () => {
  const testo = configurazione(leggi('..', 'supabase', 'config.jsonc'));

  it('ha un nome suo e nessuna porta del database di sviluppo', () => {
    expect(testo).toContain('"project_id": "galluccio-giro"');
    expect(testo).not.toMatch(/\b5432\d\b/);
  });

  it('apre la porta SMTP, che serve al postino', () => {
    expect(testo).toMatch(/^\s*"smtp_port": 56325/m);
  });
});

describe('i passi', () => {
  it('le sei cifre sono quelle della RFC 6238', () => {
    // Appendice B, SHA-1: segreto "12345678901234567890", secondo 59 e 1111111109.
    const chiave = 'GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ';
    expect(seiCifre(chiave, 59_000)).toBe('287082');
    expect(seiCifre(chiave, 1_111_111_109_000)).toBe('081804');
  });

  it('i giorni di prova sono di apertura, in ordine e scritti come nell’app', () => {
    const giorni = [0, 1, 2, 3, 4].map(giornoAperto);
    expect(new Set(giorni).size).toBe(5);
    expect([...giorni].sort()).toEqual(giorni);
    for (const g of giorni) expect(new Date(`${g}T12:00:00Z`).getUTCDay()).toBeGreaterThan(1);
    expect(giornoLungo('2027-01-06')).toBe('Mercoledì 6 gennaio');
  });

  it('la data di nascita si scrive come nel campo', () => {
    expect(eta(13)).toMatch(/^\d{8}$/);
    expect(eta(16, true)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('rapporto', () => {
  it('dice l’esito di ogni riga, anche di quelle non provate e di quelle a mano', () => {
    const righe = new Map([
      [1, 'Apri'],
      [2, 'Chiudi'],
      [37, 'Tastiera'],
    ]);
    const testo = rapporto(righe, new Map([[1, { stato: 'NON VA', nota: 'a | b\nc' }]]));
    expect(testo).toContain('| 1 | Apri | NON VA | a / b c |');
    expect(testo).toContain('| 2 | Chiudi | non provata |  |');
    expect(testo).toContain('| 37 | Tastiera | a mano |');
  });
});
