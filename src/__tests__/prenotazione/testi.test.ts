import {
  etichettaGiorno,
  etichettaOrario,
  postiDelGiorno,
  quandoBreve,
  quandoInFrase,
  quandoPostoLibero,
} from '@/lib/prenotazione';
import { partiNelFuso } from '@/lib/salone/fuso';

const ROMA = 'Europe/Rome';
// Mercoledì 9 dicembre 2026, 23:30 a Roma (22:30 UTC).
const adesso = new Date('2026-12-09T22:30:00Z');

describe('testi dei passi', () => {
  it('oggi, domani e gli altri giorni nel calendario del salone', () => {
    expect(quandoPostoLibero(new Date('2026-12-09T22:45:00Z'), ROMA, adesso)).toBe('Oggi · 23:45');
    // 00:15 a Roma è già giovedì, anche se in UTC è ancora mercoledì.
    expect(quandoPostoLibero(new Date('2026-12-09T23:15:00Z'), ROMA, adesso)).toBe(
      'Domani, giovedì · 0:15',
    );
    expect(quandoPostoLibero(new Date('2026-12-11T14:00:00Z'), ROMA, adesso)).toBe(
      'Venerdì 11 · 15:00',
    );
  });

  it('la frase della card usa le minuscole', () => {
    expect(quandoInFrase(new Date('2026-12-10T08:30:00Z'), ROMA, adesso)).toBe('domani alle 9:30');
    expect(quandoInFrase(new Date('2026-12-11T14:00:00Z'), ROMA, adesso)).toBe(
      'venerdì 11 alle 15:00',
    );
  });

  it('il giorno del cambio dell’ora: le 3:00 locali restano 3:00', () => {
    // 28 marzo 2027, a Roma si passa da +1 a +2 alle 2:00.
    const inizio = new Date('2027-03-28T01:00:00Z');
    expect(quandoBreve(inizio, ROMA)).toBe('Dom 28 · 3:00');
  });

  it('un telefono in un altro fuso vede le ore del salone', () => {
    // Le 9:30 di Roma sono le 3:30 a New York: si scrive 9:30.
    expect(quandoBreve(new Date('2026-12-10T08:30:00Z'), ROMA)).toBe('Gio 10 · 9:30');
  });

  it('etichette per lo screen reader e conteggi al singolare', () => {
    const p = partiNelFuso(new Date('2026-12-10T16:30:00Z'), ROMA);
    expect(etichettaGiorno(p, 6)).toBe('Giovedì 10 dicembre, 6 orari liberi');
    expect(etichettaGiorno(p, 1)).toBe('Giovedì 10 dicembre, 1 orario libero');
    expect(etichettaOrario(p)).toBe('Giovedì 10 dicembre, 17:30, libero');
    expect(postiDelGiorno(p, 6)).toBe('6 posti liberi giovedì');
    expect(postiDelGiorno(p, 1)).toBe('1 posto libero giovedì');
  });
});
