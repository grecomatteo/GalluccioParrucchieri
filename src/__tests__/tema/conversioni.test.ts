import {
  coloreValido,
  contrasto,
  curvaBezier,
  emInPunti,
  inCammello,
  mappaChiavi,
  ombraCss,
} from '@/theme/conversioni';

describe('inCammello e mappaChiavi', () => {
  it('trasforma i nomi dei token in camelCase', () => {
    expect(inCammello('testo-secondario')).toBe('testoSecondario');
    expect(inCammello('su-oro-secondario')).toBe('suOroSecondario');
    expect(inCammello('oro')).toBe('oro');
  });

  it('salta le chiavi di servizio che iniziano con $', () => {
    expect(mappaChiavi({ $descrizione: 'x', 'tra-gruppi': 24 }, (v) => v)).toEqual({
      traGruppi: 24,
    });
  });
});

describe('emInPunti', () => {
  it('converte la spaziatura in punti sulla misura del testo', () => {
    expect(emInPunti('-0.01em', 46)).toBe(-0.46);
    expect(emInPunti('0.2em', 12)).toBe(2.4);
    expect(emInPunti('.5em', 10)).toBe(5);
  });

  it.each(['2px', '0.2', 'em', '', 'abc em'])('rifiuta "%s"', (valore) => {
    expect(() => emInPunti(valore, 12)).toThrow();
  });
});

describe('curvaBezier', () => {
  it('legge i quattro numeri di cubic-bezier', () => {
    expect(curvaBezier('cubic-bezier(0.2, 0, 0, 1)')).toEqual([0.2, 0, 0, 1]);
    expect(curvaBezier('cubic-bezier(0.65,0,0.2,1)')).toEqual([0.65, 0, 0.2, 1]);
  });

  it.each([
    'ease-in-out',
    'cubic-bezier(0.2, 0, 0)',
    'cubic-bezier(a, 0, 0, 1)',
    'cubic-bezier(1.2, 0, 0, 1)',
    'cubic-bezier(0.2, 0, -0.1, 1)',
  ])('rifiuta "%s"', (valore) => {
    expect(() => curvaBezier(valore)).toThrow();
  });
});

describe('ombraCss', () => {
  it("converte l'ombra CSS nella forma a oggetto di boxShadow", () => {
    expect(ombraCss('0 12px 30px rgba(0,0,0,0.5)')).toEqual({
      offsetX: 0,
      offsetY: 12,
      blurRadius: 30,
      spreadDistance: 0,
      color: 'rgba(0,0,0,0.5)',
    });
    expect(ombraCss('2px -4px #000000')).toMatchObject({ offsetX: 2, offsetY: -4, blurRadius: 0 });
  });

  it.each(['0 12px 30px', 'rgba(0,0,0,0.5)', '0 a 30px #000000', '1 2 3 4 5 #000000'])(
    'rifiuta "%s"',
    (valore) => {
      expect(() => ombraCss(valore)).toThrow();
    },
  );
});

describe('coloreValido', () => {
  it.each(['#0E0E0E', 'rgba(0,0,0,0.66)', 'rgba(255,255,255,1)'])('accetta %s', (c) => {
    expect(coloreValido(c)).toBe(true);
  });

  it.each(['#0e0e0e', '#FFF', 'red', 'rgba(256,0,0,1)', 'rgba(0,0,0,1.5)', 'rgb(0,0,0)'])(
    'rifiuta %s',
    (c) => {
      expect(coloreValido(c)).toBe(false);
    },
  );
});

describe('contrasto', () => {
  it('calcola il rapporto WCAG', () => {
    expect(contrasto('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrasto('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrasto('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});
