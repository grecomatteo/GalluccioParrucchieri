import {
  avvisoDentroIlLimite,
  dentroIlLimite,
  etichettaGiorno,
  limiteModifica,
  rigaConferma,
  titoloConferma,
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

describe('limite per spostare o disdire', () => {
  const inizio = new Date('2026-12-10T16:30:00Z');
  it('dentro se mancano meno ore del limite, come il server (confine escluso)', () => {
    expect(dentroIlLimite(inizio, 3, new Date('2026-12-10T13:29:59Z'))).toBe(false);
    expect(dentroIlLimite(inizio, 3, new Date('2026-12-10T13:30:00Z'))).toBe(false);
    expect(dentroIlLimite(inizio, 3, new Date('2026-12-10T13:30:01Z'))).toBe(true);
  });
  it('nessun limite (null) o limite 0: mai dentro prima dell’inizio', () => {
    expect(dentroIlLimite(inizio, null, new Date('2026-12-10T16:29:00Z'))).toBe(false);
    expect(dentroIlLimite(inizio, 0, new Date('2026-12-10T16:29:00Z'))).toBe(false);
  });
  it('frasi del limite al singolare, al plurale e senza limite', () => {
    expect(limiteModifica(3)).toBe('fino a 3 ore prima');
    expect(limiteModifica(1)).toBe('fino a un’ora prima');
    expect(limiteModifica(0)).toBe('fino all’inizio');
    expect(limiteModifica(null)).toBe('fino all’inizio');
    expect(avvisoDentroIlLimite(3)).toBe(
      'Mancano meno di 3 ore: una volta confermato, non potrai spostarlo o disdirlo dall’app.',
    );
    expect(avvisoDentroIlLimite(1)).toMatch(/^Manca meno di un’ora:/);
  });
});

describe('testi della conferma', () => {
  // Mercoledì 9 dicembre, 11:00 a Roma.
  const ora = new Date('2026-12-09T10:00:00Z');
  it('oggi, domani, un giorno della settimana, poi la data', () => {
    expect(titoloConferma(new Date('2026-12-09T17:00:00Z'), ROMA, ora)).toBe('Ci vediamo oggi.');
    expect(titoloConferma(new Date('2026-12-10T16:30:00Z'), ROMA, ora)).toBe('Ci vediamo domani.');
    expect(titoloConferma(new Date('2026-12-11T09:00:00Z'), ROMA, ora)).toBe('Ci vediamo venerdì.');
    // Martedì 15: ancora nella settimana (6 giorni); mercoledì 16 sarebbe ambiguo.
    expect(titoloConferma(new Date('2026-12-15T09:00:00Z'), ROMA, ora)).toBe('Ci vediamo martedì.');
    expect(titoloConferma(new Date('2026-12-16T09:00:00Z'), ROMA, ora)).toBe(
      'Ci vediamo il 16 dicembre.',
    );
  });
  it("davanti a 1, 8 e 11 l'articolo si elide", () => {
    expect(titoloConferma(new Date('2027-01-08T09:00:00Z'), ROMA, ora)).toBe(
      'Ci vediamo l’8 gennaio.',
    );
    expect(titoloConferma(new Date('2027-01-11T09:00:00Z'), ROMA, ora)).toBe(
      'Ci vediamo l’11 gennaio.',
    );
    expect(titoloConferma(new Date('2027-02-01T09:00:00Z'), ROMA, ora)).toBe(
      'Ci vediamo l’1 febbraio.',
    );
    expect(titoloConferma(new Date('2027-01-18T09:00:00Z'), ROMA, ora)).toBe(
      'Ci vediamo il 18 gennaio.',
    );
  });

  it('a mezzanotte conta il giorno del salone, non quello UTC', () => {
    // 23:30 UTC del 9 è già giovedì 10 a Roma.
    expect(titoloConferma(new Date('2026-12-09T23:30:00Z'), ROMA, ora)).toBe('Ci vediamo domani.');
  });
  it('la riga sotto il titolo, con data e ora del salone', () => {
    expect(
      rigaConferma(
        { servizio: 'Sfumatura', barbiere: 'Luigi G.', inizio: new Date('2026-12-10T16:30:00Z') },
        ROMA,
      ),
    ).toBe('Sfumatura con Luigi G., giovedì 10 dicembre alle 17:30.');
  });
  it('alle 8:30 si scrive "all\'8:30", come nel dettaglio', () => {
    expect(
      rigaConferma(
        { servizio: 'Barba', barbiere: 'Luigi', inizio: new Date('2026-12-10T07:30:00Z') },
        ROMA,
      ),
    ).toBe('Barba con Luigi, giovedì 10 dicembre all’8:30.');
  });
});
