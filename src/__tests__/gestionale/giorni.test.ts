import { settimanaDi, titoloGiorno, titoloSettimana } from '@/lib/gestionale/giorni';

describe('giorni dell agenda', () => {
  it('la settimana va da lunedì a domenica, anche partendo dalla domenica', () => {
    expect(settimanaDi('2026-12-13')).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(settimanaDi('2026-12-07')[0]).toBe('2026-12-07');
  });

  it('il titolo della settimana dice il mese una volta, o due se cambia', () => {
    expect(titoloSettimana(settimanaDi('2026-12-10'))).toBe('7 – 13 dicembre');
    expect(titoloSettimana(settimanaDi('2026-12-31'))).toBe('28 dicembre – 3 gennaio');
  });

  it('settimana del cambio dell ora: sempre sette giorni di calendario', () => {
    const s = settimanaDi('2027-03-28');
    expect(s).toHaveLength(7);
    expect(s[0]).toBe('2027-03-22');
    expect(titoloGiorno('2027-03-28')).toBe('Domenica 28 marzo');
  });
});
