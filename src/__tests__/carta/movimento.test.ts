import {
  battito,
  freno,
  inclinazione,
  latoVisibile,
  posizioneLuce,
  posizioneOmbra,
  timbriPosati,
} from '@/components/carta-fedelta/movimento';

// I valori attesi vengono dal prototipo approvato (design/prototipi/movimento/index.html).
describe('freno', () => {
  // m · (e^(2d/m) − 1) / (e^(2d/m) + 1), come `soft` nel prototipo.
  it.each([
    [0, 120, 0],
    [30, 120, 29.39],
    [120, 120, 91.39],
    [400, 120, 119.69],
    [-120, 120, -91.39],
    [90, 90, 68.54],
  ])('%i punti con limite %i', (d, m, atteso) => {
    expect(freno(d, m)).toBeCloseTo(atteso, 1);
  });

  it('non supera il limite nemmeno con un trascinamento assurdo', () => {
    expect(freno(1e9, 120)).toBe(120);
    expect(freno(-1e9, 120)).toBe(-120);
  });
});

describe('inclinazione', () => {
  it('al centro la carta è dritta, sui bordi arriva a 15 e 13 gradi', () => {
    expect(inclinazione(175, 118, 350, 236)).toEqual({ x: -0, y: 0 });
    expect(inclinazione(350, 0, 350, 236)).toEqual({ x: 13, y: 15 });
    expect(inclinazione(0, 236, 350, 236)).toEqual({ x: -13, y: -15 });
  });

  it('con il dito fuori dalla carta si ferma, come nel prototipo, a 1,4 volte', () => {
    const { x, y } = inclinazione(5000, 5000, 350, 236);
    expect(y).toBeCloseTo(21);
    expect(x).toBeCloseTo(-18.2);
  });
});

describe('lato visibile', () => {
  it('cambia a 90 gradi, in tutti i versi', () => {
    expect([0, 89, -89, 271, 360].map(latoVisibile)).toEqual(Array(5).fill('fronte'));
    expect([91, 180, 269, -91].map(latoVisibile)).toEqual(Array(4).fill('retro'));
  });
});

describe('luce e ombra', () => {
  it('ferme: la luce a riposo, l’ombra sotto la carta', () => {
    expect(posizioneLuce(0, 0, 0)).toBeCloseTo(0.22);
    expect(posizioneOmbra(0, 0, 0, 0)).toEqual({ x: 0, y: 22, scala: 1, larga: 1 });
  });

  it('la luce scorre con l’inclinazione, l’ombra va dalla parte opposta', () => {
    expect(posizioneLuce(50, 10, 15)).toBeCloseTo(0.22 + 0.48 + 0.1 - 0.12);
    expect(posizioneOmbra(0, 0, 0, 15).x).toBeCloseTo(-19.5);
  });

  it('mentre la carta si gira l’ombra si stringe con lei', () => {
    expect(posizioneOmbra(0, 0, 0, 0, 60).larga).toBeCloseTo(0.5);
    expect(posizioneOmbra(0, 0, 0, 0, 90).larga).toBeCloseTo(0);
    expect(posizioneOmbra(0, 0, 0, 0, 180).larga).toBeCloseTo(1);
  });
});

describe('battito del timbro', () => {
  it('entra grande e ruotato, tocca la carta a poco più di metà, si posa dritto', () => {
    expect(battito(0)).toEqual({ scala: 2.3, gradi: -18, opacita: 0 });
    expect(battito(0.55)).toEqual({ scala: expect.closeTo(0.9), gradi: 4, opacita: 1 });
    expect(battito(1)).toEqual({ scala: 1, gradi: 0, opacita: 1 });
    expect(battito(-3)).toEqual(battito(0));
    expect(battito(7)).toEqual(battito(1));
  });

  it('i timbri battono uno dopo l’altro', () => {
    expect(timbriPosati(0, 3)).toBe(0);
    expect(timbriPosati(240, 3)).toBe(1);
    expect(timbriPosati(500, 3)).toBe(2);
    expect(timbriPosati(5000, 3)).toBe(3);
    expect(timbriPosati(5000, 0)).toBe(0);
  });
});
