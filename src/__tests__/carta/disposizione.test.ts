import { misureCarta, righeTimbri, spaziaturaNome } from '@/components/carta-fedelta/disposizione';
import {
  etichettaCarta,
  fraseSconto,
  numeroCarta,
  timbriMancanti,
} from '@/components/carta-fedelta/testi';
import { dispositivi } from '../../../scripts/dispositivi';
import { tema } from '@/theme';

describe('righeTimbri', () => {
  it.each([
    [4, [4]],
    [5, [5]],
    [6, [3, 3]],
    [7, [4, 3]],
    [8, [4, 4]],
    [9, [5, 4]],
    [10, [5, 5]],
    [11, [6, 5]],
    [12, [6, 6]],
  ])('%i timbri', (totale, righe) => {
    expect(righeTimbri(totale)).toEqual(righe);
  });

  it('senza timbri o con un numero impossibile non ci sono righe', () => {
    for (const n of [0, -3, NaN, Infinity]) expect(righeTimbri(n)).toEqual([]);
  });
});

describe('misureCarta', () => {
  it('a 350 punti sono quelle dei token, a 420 quelle della carta larga', () => {
    expect(misureCarta(350)).toMatchObject({ scala: 1, altezza: 236, raggio: 24, timbro: 40 });
    expect(misureCarta(420).altezza).toBe(tema.cartaFedelta.larga.altezza);
  });

  it.each([155, 240, 280, 320, 350, 372, 420])(
    'a %i punti logo e timbri, fino a dodici, stanno dentro la carta',
    (larghezza) => {
      const m = misureCarta(larghezza);
      const dodici = 6 * m.timbro + 5 * m.distanza.orizzontale;
      expect(dodici).toBeLessThanOrEqual(larghezza - 2 * m.margine.orizzontale);
      const due = 2 * m.timbro + m.distanza.verticale;
      expect(m.margine.verticale * 2 + m.logo.altezza + due).toBeLessThanOrEqual(m.altezza);
    },
  );

  it('il QR non scende mai sotto i 132 punti, e dove non ci sta lo dice', () => {
    expect(misureCarta(240).qr).toBe(132);
    expect(misureCarta(350).qr).toBe(132);
    expect(misureCarta(420).qr).toBeGreaterThan(132);
    // Il sito su un telefono con lo zoom al 200%: la carta è alta 105 punti.
    expect(misureCarta(155).qr).toBeNull();
  });

  it('su ogni telefono in elenco, zoom escluso, il QR sta sul retro', () => {
    for (const d of dispositivi) {
      if (d.larghezza < 280) continue;
      const larghezza = Math.min(d.larghezza - 40, 420);
      const { qr, altezza } = misureCarta(larghezza);
      expect(qr).toBeGreaterThanOrEqual(132);
      expect(qr).toBeLessThan(altezza);
    }
  });
});

describe('spaziaturaNome', () => {
  it('resta quella delle etichette se il nome ci sta', () => {
    expect(spaziaturaNome('Marco Rossi', 12, 140)).toBeCloseTo(2.4);
  });

  it('si stringe perché la parola più lunga non vada a capo a metà, mai sotto zero', () => {
    const stretta = spaziaturaNome('Massimiliano Rossi', 12, 100);
    expect(stretta).toBeGreaterThan(0);
    expect(stretta).toBeLessThan(1);
    expect(spaziaturaNome('Massimiliano', 12, 40)).toBe(0);
    expect(spaziaturaNome('', 12, 40)).toBeCloseTo(2.4);
  });
});

describe('testi della carta', () => {
  it('al singolare, al plurale, a carta piena', () => {
    expect(etichettaCarta(8, 10)).toBe(
      'Carta fedeltà, 8 timbri su 10. Mancano 2 timbri allo sconto.',
    );
    expect(etichettaCarta(9, 10)).toBe(
      'Carta fedeltà, 9 timbri su 10. Manca 1 timbro allo sconto.',
    );
    expect(etichettaCarta(1, 10)).toContain('1 timbro su 10');
    expect(etichettaCarta(10, 10)).toBe('Carta fedeltà, 10 timbri su 10. Lo sconto è pronto.');
  });

  it('i timbri che mancano non vanno sotto zero', () => {
    expect(timbriMancanti(12, 10)).toBe(0);
    expect(timbriMancanti(0, 4)).toBe(4);
  });

  it('il testo dello sconto finisce con un punto solo, comunque lo scriva il salone', () => {
    for (const testo of ['su un prodotto', 'su un prodotto.', ' su un prodotto. ']) {
      expect(fraseSconto({ sconto: 20, testo })).toBe('20% di sconto su un prodotto.');
    }
    expect(fraseSconto({ sconto: 20, testo: 'su un prodotto!' })).toBe(
      '20% di sconto su un prodotto!',
    );
  });

  it('il numero ha almeno quattro cifre', () => {
    expect(numeroCarta(482)).toBe('N° 0482');
    expect(numeroCarta(12345)).toBe('N° 12345');
  });
});
