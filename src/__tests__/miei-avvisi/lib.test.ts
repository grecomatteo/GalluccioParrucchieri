import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  daRigaRicevuta,
  giornoSconto,
  leggiMieiAvvisi,
  nomeCampanella,
  quandoArrivato,
  scontoValido,
} from '@/lib/miei-avvisi';

const FUSO = 'Europe/Rome';
const riga = {
  id: 'a1',
  tipo: 'compleanno',
  titolo: 'Tanti auguri',
  testo: 'Ti aspettiamo.',
  azione: 'prenota',
  sconto_percento: 15,
  sconto_fino_al: '2027-01-09',
  creato_il: '2026-12-09T09:00:00+00:00',
  letto: false,
};
const leggi = (data: unknown, error: unknown = null) =>
  leggiMieiAvvisi(clientFinto({ 'rpc:miei_avvisi': { data, error } }).client);

describe('lettura', () => {
  it('legge un avviso con sconto e azione', () => {
    expect(daRigaRicevuta(riga)).toEqual({
      id: 'a1',
      titolo: 'Tanti auguri',
      testo: 'Ti aspettiamo.',
      azione: 'prenota',
      sconto: { percento: 15, finoAl: '2027-01-09' },
      arrivatoIl: new Date('2026-12-09T09:00:00Z'),
      letto: false,
    });
  });

  it('un tipo o un’azione che l’app non conosce si leggono lo stesso, senza pulsante', () => {
    expect(daRigaRicevuta({ ...riga, tipo: 'futuro', azione: 'gioca' })).toMatchObject({
      titolo: 'Tanti auguri',
      azione: null,
    });
  });

  it('senza scadenza non promette sconti', () => {
    expect(daRigaRicevuta({ ...riga, sconto_fino_al: null })?.sconto).toBeNull();
  });

  it.each([[null], ['x'], [{ ...riga, id: '' }], [{ ...riga, creato_il: 'ieri' }]])(
    'scarta una riga rovinata: %j',
    (v) => expect(daRigaRicevuta(v)).toBeNull(),
  );

  it('scarta le righe rovinate e conta i da leggere su quelle che si vedono', async () => {
    const dati = await leggi({
      da_leggere: 9,
      avvisi: [riga, { ...riga, id: 'a2', letto: true }, 3],
    });
    expect(dati.avvisi.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(dati.daLeggere).toBe(1);
  });

  it('una risposta tutta illeggibile è un errore, non un elenco vuoto', async () => {
    await expect(leggi({ avvisi: [{}] })).rejects.toThrow('illeggibili');
    await expect(leggi(null)).rejects.toThrow('illeggibili');
    await expect(leggi({ avvisi: [] })).resolves.toEqual({ avvisi: [], daLeggere: 0 });
  });
});

describe('parole', () => {
  it('la campanella dice quanti sono da leggere', () => {
    expect(nomeCampanella(0)).toBe('Novità dal salone');
    expect(nomeCampanella(2)).toBe('Novità dal salone, 2 da leggere');
  });

  it.each([
    // Mezzanotte e mezza a Roma è ancora il giorno prima in UTC.
    ['2026-12-08T23:30:00Z', '2026-12-09T10:00:00Z', 'Oggi'],
    ['2026-12-08T22:30:00Z', '2026-12-09T10:00:00Z', 'Ieri'],
    ['2026-12-01T10:00:00Z', '2026-12-09T10:00:00Z', '1º dicembre'],
    ['2026-12-31T10:00:00Z', '2027-01-01T10:00:00Z', 'Ieri'],
    ['2026-12-30T10:00:00Z', '2027-01-01T10:00:00Z', '30 dicembre 2026'],
    // Il giorno dopo il cambio dell'ora (25 ore, 25 ottobre 2026).
    ['2026-10-24T22:30:00Z', '2026-10-26T22:30:00Z', 'Ieri'],
  ])('%s visto il %s: %s', (arrivo, adesso, testo) => {
    expect(quandoArrivato(new Date(arrivo), FUSO, new Date(adesso))).toBe(testo);
  });

  it('lo sconto vale fino a mezzanotte del salone, compreso l’ultimo giorno', () => {
    expect(scontoValido('2027-01-09', FUSO, new Date('2027-01-09T22:59:00Z'))).toBe(true);
    expect(scontoValido('2027-01-09', FUSO, new Date('2027-01-09T23:00:00Z'))).toBe(false);
    expect(giornoSconto('2027-01-09', 'fino a')).toBe('fino al 9 gennaio');
    expect(giornoSconto('2027-01-08', 'fino a')).toBe('fino all’8 gennaio');
    expect(giornoSconto('2027-01-11', 'entro')).toBe('entro l’11 gennaio');
  });
});
