import { prezzoSeCe, prezzoInEuro, prezzoDiListino } from '@/lib/prezzo';

// Lo spazio prima di "€" è quello che non va a capo.
const p = (testo: string) => testo.replace(' €', '\u00a0€');

describe('prezzi', () => {
  it.each([
    [0, '0 €'],
    [5, '0,05 €'],
    [2200, '22 €'],
    [2205, '22,05 €'],
    [2450, '24,50 €'],
    [100000, '1.000 €'],
    [123456789, '1.234.567,89 €'],
    [-50, '-0,50 €'],
    [-123456, '-1.234,56 €'],
  ])('%i centesimi si scrive "%s"', (centesimi, testo) => {
    expect(prezzoInEuro(centesimi)).toBe(p(testo));
  });

  it('nei listini zero è "Gratis"', () => {
    expect(prezzoDiListino(0)).toBe('Gratis');
    expect(prezzoDiListino(1800)).toBe(p('18 €'));
  });

  it('il numero grande non si mostra senza un prezzo vero', () => {
    expect(prezzoSeCe(2800)).toBe(p('28 €'));
    expect(prezzoSeCe(0)).toBeUndefined();
    expect(prezzoSeCe(Number.NaN)).toBeUndefined();
  });
});
