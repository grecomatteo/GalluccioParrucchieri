const {
  copioneTempi,
  tempiDa,
  mediana,
  soglia,
  misuraEntro,
  MARGINE_CI,
  TENTATIVI,
} = require('../stress-tempi');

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

describe('misuraEntro', () => {
  const sequenza = (...tempi) => jest.fn(() => tempi.shift());
  let pausa;

  beforeEach(() => {
    pausa = jest.fn();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('sotto il limite misura una volta sola, senza pause', () => {
    const misura = sequenza(64);
    expect(misuraEntro(100, misura, { pausa })).toEqual({
      ok: true,
      ms: 64,
      dettaglio: '64 ms, soglia 100 ms',
    });
    expect(misura).toHaveBeenCalledTimes(1);
    expect(pausa).not.toHaveBeenCalled();
  });

  it('un momento lento passa: rifà la misura e lo racconta', () => {
    const misura = sequenza(112, 87);
    expect(misuraEntro(100, misura, { pausa })).toEqual({
      ok: true,
      ms: 87,
      dettaglio: '112 ms, poi 87 ms, soglia 100 ms',
    });
    expect(misura).toHaveBeenCalledTimes(2);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('112 ms, poi 87 ms'));
  });

  it('una lentezza vera ferma: oltre il limite tutte le volte', () => {
    const misura = sequenza(130, 121, 125, 1);
    const esito = misuraEntro(100, misura, { pausa });
    expect(esito.ok).toBe(false);
    expect(esito.ms).toBe(121);
    expect(misura).toHaveBeenCalledTimes(TENTATIVI);
  });

  it('aspetta tra un tentativo e il successivo, sempre di più', () => {
    misuraEntro(1, sequenza(5, 5, 5), { pausa });
    const [[prima], [seconda]] = pausa.mock.calls;
    expect(pausa).toHaveBeenCalledTimes(TENTATIVI - 1);
    expect(prima).toBeGreaterThan(0);
    expect(seconda).toBeGreaterThan(prima);
  });

  it('un tempo uguale al limite non passa', () => {
    expect(misuraEntro(10, () => 10, { pausa }).ok).toBe(false);
  });

  it('un tempo non misurato non conta mai come veloce', () => {
    expect(() => misuraEntro(100, () => NaN, { pausa })).toThrow('tempo non valido');
    expect(() => misuraEntro(100, () => undefined, { pausa })).toThrow('tempo non valido');
  });

  it('rifiuta un limite che manca o che non ha senso', () => {
    expect(() => misuraEntro(NaN, () => 1, { pausa })).toThrow('limite non valido');
    expect(() => misuraEntro(0, () => 1, { pausa })).toThrow('limite non valido');
  });
});
