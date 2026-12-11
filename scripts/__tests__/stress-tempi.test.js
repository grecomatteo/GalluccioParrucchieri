const { copioneTempi, tempiDa, mediana, soglia, MARGINE_CI } = require('../stress-tempi');

describe('copioneTempi', () => {
  it('lancia la query prima a vuoto e poi la misura volta per volta', () => {
    const copione = copioneTempi('select 1', { volte: 3, riscaldamento: 2 });
    expect(copione.match(/select 1 \\g \/dev\/null/g)).toHaveLength(5);
    expect(copione.match(/clock_timestamp\(\) as t0/g)).toHaveLength(3);
    expect(copione.match(/'tempo_ms:'/g)).toHaveLength(3);
    expect(copione.indexOf('select 1')).toBeLessThan(copione.indexOf('t0'));
  });

  it('di base fa un riscaldamento e sette misure', () => {
    const copione = copioneTempi('select 2');
    expect(copione.match(/select 2 \\g/g)).toHaveLength(8);
    expect(copione.match(/'tempo_ms:'/g)).toHaveLength(7);
  });

  it('rifiuta un numero di misure pari o nullo', () => {
    expect(() => copioneTempi('select 1', { volte: 4 })).toThrow();
    expect(() => copioneTempi('select 1', { volte: 0 })).toThrow();
  });
});

describe('tempiDa', () => {
  it('prende solo le righe dei tempi, ignorando le altre', () => {
    expect(tempiDa(['INSERT 0 1', 'tempo_ms:12.5', '42', 'tempo_ms:3'])).toEqual([12.5, 3]);
  });

  it('fallisce se un tempo non è un numero', () => {
    expect(() => tempiDa(['tempo_ms:abc'])).toThrow();
  });

  it('fallisce se non trova nessun tempo', () => {
    expect(() => tempiDa(['niente'])).toThrow();
  });
});

describe('mediana', () => {
  it('è il valore centrale, senza farsi tirare dai picchi', () => {
    expect(mediana([5, 900, 6, 4, 7])).toBe(6);
  });

  it('non modifica la lista che riceve', () => {
    const lista = [3, 1, 2];
    mediana(lista);
    expect(lista).toEqual([3, 1, 2]);
  });
});

describe('soglia', () => {
  it('sul database locale è quella della specifica', () => {
    expect(soglia(300, {})).toBe(300);
  });

  it('in CI concede il margine dichiarato', () => {
    expect(soglia(300, { CI: 'true' })).toBe(300 * MARGINE_CI);
    expect(MARGINE_CI).toBe(2);
  });
});
