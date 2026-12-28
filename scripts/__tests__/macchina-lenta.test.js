const { macchinaLenta, SOGLIA_SECONDI } = require('../macchina-lenta');

const dopo = (secondi, puoPassare = true) =>
  macchinaLenta({ inizio: 1000, adesso: 1000 + secondi, puoPassare });

describe('macchina di GitHub troppo lenta', () => {
  it('i tempi visti nei job riusciti non passano la mano, quelli dei job scaduti sì', () => {
    expect([20, 91, 179, SOGLIA_SECONDI].map((s) => dopo(s))).toEqual([false, false, false, false]);
    expect([SOGLIA_SECONDI + 1, 306, 309].map((s) => dopo(s))).toEqual([true, true, true]);
  });

  it('la macchina di riserva non passa mai la mano: il gruppo va provato', () => {
    expect(dopo(3000, false)).toBe(false);
  });

  it('un inizio mancante è un errore, non una macchina veloce', () => {
    for (const inizio of [NaN, 0, 2000])
      expect(() => macchinaLenta({ inizio, adesso: 1500, puoPassare: true })).toThrow('non valido');
  });
});
