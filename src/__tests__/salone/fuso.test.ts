import {
  dataPerEsteso,
  formattaOra,
  partiNelFuso,
  settimanaOrari,
  siglaGiorno,
} from '@/lib/salone';

describe('date nel fuso del salone', () => {
  it('usa il fuso del salone, non quello del telefono', () => {
    // 23:30 UTC di mercoledì 9 dicembre è già giovedì 10 a Roma.
    const p = partiNelFuso(new Date('2026-12-09T23:30:00Z'), 'Europe/Rome');
    expect(p).toEqual({ anno: 2026, mese: 12, giorno: 10, ore: 0, minuti: 30, giornoSettimana: 4 });
    // Lo stesso istante a New York è ancora mercoledì sera.
    const ny = partiNelFuso(new Date('2026-12-09T23:30:00Z'), 'America/New_York');
    expect(ny).toMatchObject({ giorno: 9, ore: 18, giornoSettimana: 3 });
  });

  it('scrive la mezzanotte come 0, non 24', () => {
    expect(partiNelFuso(new Date('2026-12-09T23:00:00Z'), 'Europe/Rome')).toMatchObject({
      giorno: 10,
      ore: 0,
      minuti: 0,
    });
  });

  it("segue l'ora legale e il ritorno all'ora solare", () => {
    // 29 marzo 2026: alle 2:00 si passa alle 3:00.
    expect(partiNelFuso(new Date('2026-03-29T00:59:00Z'), 'Europe/Rome')).toMatchObject({
      ore: 1,
      minuti: 59,
    });
    expect(partiNelFuso(new Date('2026-03-29T01:00:00Z'), 'Europe/Rome')).toMatchObject({
      ore: 3,
      minuti: 0,
    });
    // 25 ottobre 2026: le 2:30 tornano due volte.
    expect(partiNelFuso(new Date('2026-10-25T00:30:00Z'), 'Europe/Rome').ore).toBe(2);
    expect(partiNelFuso(new Date('2026-10-25T01:30:00Z'), 'Europe/Rome').ore).toBe(2);
    expect(partiNelFuso(new Date('2026-10-25T01:30:00Z'), 'Europe/Rome').giornoSettimana).toBe(7);
  });

  it('"oggi" negli orari cambia alla mezzanotte del salone, anche nei giorni del cambio d\'ora', () => {
    const oggi = (iso: string) => {
      const giorno = partiNelFuso(new Date(iso), 'Europe/Rome').giornoSettimana;
      return settimanaOrari([], giorno).find((g) => g.oggi)?.nome;
    };
    // Domenica 29 marzo (ora legale da quella notte): mezzanotte a Roma è alle 22:00 UTC.
    expect(oggi('2026-03-29T21:59:59Z')).toBe('Domenica');
    expect(oggi('2026-03-29T22:00:00Z')).toBe('Lunedì');
    // Domenica 25 ottobre (si torna all'ora solare): mezzanotte a Roma è alle 23:00 UTC.
    expect(oggi('2026-10-25T22:59:59Z')).toBe('Domenica');
    expect(oggi('2026-10-25T23:00:00Z')).toBe('Lunedì');
    // Capodanno: il giorno della settimana si calcola dalla data, anche tra due anni.
    expect(oggi('2026-12-31T23:00:00Z')).toBe('Venerdì');
  });

  it('rifiuta un fuso sconosciuto invece di mostrare un orario sbagliato', () => {
    expect(() => partiNelFuso(new Date(), 'Marte/Olympus')).toThrow();
  });

  it('scrive ore, giorni e date in italiano', () => {
    expect(formattaOra(9, 0)).toBe('9:00');
    expect(formattaOra(17, 5)).toBe('17:05');
    expect(siglaGiorno(1)).toBe('Lun');
    expect(siglaGiorno(7)).toBe('Dom');
    expect(dataPerEsteso(partiNelFuso(new Date('2026-12-09T10:00:00Z'), 'Europe/Rome'))).toBe(
      'Mercoledì 9 dicembre',
    );
  });
});
