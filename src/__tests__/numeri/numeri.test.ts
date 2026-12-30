// I numeri del salone: periodi sul calendario, lettura di `numeri_salone` e testi.
import {
  clientiNuoviGonfi,
  confiniPeriodo,
  daJsonNumeri,
  nomeNelTempo,
  periodoVicino,
  testoConfronto,
  testoDifferenza,
  testoNonVenuti,
  titoloPeriodo,
  type TotaliNumeri,
} from '@/lib/gestionale/numeri';

import { rispostaNumeri } from '@/aiuti-test/numeri';

const oggi = '2026-12-26';
const totali = (svolti: number, mancati: number) => ({ svolti, mancati }) as TotaliNumeri;

describe('periodi', () => {
  it.each([
    ['settimana', '2026-12-26', '2026-12-21', '2026-12-27'],
    ['settimana', '2027-01-01', '2026-12-28', '2027-01-03'], // a cavallo dell'anno
    ['settimana', '2026-03-29', '2026-03-23', '2026-03-29'], // domenica dell'ora legale
    ['mese', '2028-02-10', '2028-02-01', '2028-02-29'], // bisestile
    ['mese', '2026-12-31', '2026-12-01', '2026-12-31'],
    ['anno', '2026-07-01', '2026-01-01', '2026-12-31'],
  ] as const)('%s di %s', (periodo, giorno, dal, al) => {
    expect(confiniPeriodo(periodo, giorno)).toEqual({ dal, al });
  });

  it.each([
    ['mese', '2026-03-31', -1, '2026-02-01'],
    ['mese', '2026-12-05', 1, '2027-01-01'],
    ['settimana', '2026-12-26', -1, '2026-12-14'],
    ['anno', '2026-12-26', -1, '2025-01-01'],
  ] as const)('%s vicino a %s (%i)', (periodo, giorno, verso, atteso) => {
    expect(periodoVicino(periodo, giorno, verso)).toBe(atteso);
  });

  it('i titoli dicono l’anno quando serve', () => {
    expect(titoloPeriodo('settimana', '2026-12-26', oggi)).toBe('21 – 27 dicembre');
    expect(titoloPeriodo('settimana', '2025-12-10', oggi)).toBe('8 – 14 dicembre 2025');
    expect(titoloPeriodo('settimana', '2026-12-30', '2027-01-05')).toBe('28 dicembre – 3 gennaio');
    expect(titoloPeriodo('mese', '2026-11-03', oggi)).toBe('Novembre 2026');
    expect(titoloPeriodo('anno', '2025-11-03', oggi)).toBe('2025');
  });
});

describe('lettura', () => {
  it('legge la risposta, "Altri" senza nome e i nomi puliti', () => {
    const n = daJsonNumeri(rispostaNumeri());
    expect(n.totali).toMatchObject({ appuntamenti: 42, daConfermare: 4, carteUsate: 1 });
    expect(n.nelTempo).toHaveLength(7);
    expect(n.perServizio.map((v) => v.nome)).toEqual(['Taglio', 'Barba', 'Altri']);
    expect(n.confronto).toMatchObject({ da: '2026-12-14', totali: { appuntamenti: 30 } });
  });

  it('l’anno ha dodici mesi e senza un periodo prima il confronto è nullo', () => {
    const per_mese = Array.from({ length: 12 }, (_, i) => ({ mese: i + 1, appuntamenti: i }));
    const n = daJsonNumeri(rispostaNumeri({ per_giorno: null, per_mese, confronto: null }));
    expect(n.nelTempo[11]).toEqual({ numero: 12, valore: 11 });
    expect(n.confronto).toBeNull();
  });

  it.each([
    ['niente', null],
    ['un conteggio che manca', rispostaNumeri({ totali: { appuntamenti: 3 } })],
    [
      'un conteggio negativo',
      rispostaNumeri({ per_servizio: [{ nome: 'Taglio', appuntamenti: -1 }] }),
    ],
    ['sei giorni', rispostaNumeri({ per_giorno: [] })],
    ['un confronto senza date', rispostaNumeri({ confronto: { totali: {} } })],
    ['un elenco che manca', rispostaNumeri({ per_servizio: null })],
  ])('%s è un guasto, mai uno zero', (_nome, json) => {
    expect(() => daJsonNumeri(json)).toThrow(/numeri_salone/);
  });
});

describe('testi', () => {
  it('la differenza', () => {
    expect(testoDifferenza(12, 0)).toBe('12 in più');
    expect(testoDifferenza(3, 6)).toBe('3 in meno');
    expect(testoDifferenza(1748, 0)).toBe('1.748 in più');
    expect(testoDifferenza(0, 0)).toBe('Come prima');
    expect(testoDifferenza(5, undefined)).toBeNull();
  });

  it('i non venuti: sotto i 20 mai una percentuale', () => {
    expect(testoNonVenuti(totali(0, 0))).toBeNull();
    expect(testoNonVenuti(totali(12, 2))).toBe('2 su 14');
    expect(testoNonVenuti(totali(18, 1))).toBe('1 su 19');
    expect(testoNonVenuti(totali(19, 1))).toBe('5% su 20');
    expect(testoNonVenuti(totali(300, 1))).toBe('Meno dell’1%');
    expect(testoNonVenuti(totali(300, 0))).toBe('0% su 300');
  });

  it('il confronto dice con cosa e fino a quando', () => {
    const c = { da: '2026-12-14', finoA: '2026-12-19T10:30:00+00:00', totali: totali(1, 1) };
    expect(testoConfronto('settimana', c, oggi, 'Europe/Rome')).toBe(
      'Confronto con la settimana prima, fino alla stessa ora.',
    );
    const intero = { ...c, finoA: null };
    expect(testoConfronto('mese', { ...intero, da: '2026-10-01' }, oggi, 'Europe/Rome')).toBe(
      'Confronto con ottobre.',
    );
    expect(testoConfronto('anno', { ...intero, da: '2025-01-01' }, oggi, 'Europe/Rome')).toBe(
      'Confronto con il 2025.',
    );
    expect(testoConfronto('anno', null, oggi, 'Europe/Rome')).toMatch(/^Prima non c’erano/);
  });

  it.each([
    [
      '2026-04-01',
      '2026-04-10T06:30:00Z',
      'Confronto con aprile, fino allo stesso giorno e alla stessa ora.',
    ],
    [
      '2026-08-01',
      '2026-08-04T13:00:00Z',
      'Confronto con agosto, fino allo stesso giorno e alla stessa ora.',
    ],
    // Il 31 marzo si confronta con tutto febbraio.
    ['2026-02-01', '2026-02-28T23:00:00Z', 'Confronto con febbraio.'],
    // Dicembre dell'anno prima: qui l'anno serve.
    [
      '2025-12-01',
      '2025-12-04T13:00:00Z',
      'Confronto con dicembre 2025, fino allo stesso giorno e alla stessa ora.',
    ],
  ])('il mese di confronto %s', (da, finoA, atteso) => {
    const c = { da, finoA, totali: totali(1, 1) };
    expect(testoConfronto('mese', c, oggi, 'Europe/Rome')).toBe(atteso);
  });

  it('i primi tre mesi con l’app', () => {
    expect(clientiNuoviGonfi('2026-11-30', '2027-02-22')).toBe(true);
    expect(clientiNuoviGonfi('2026-09-10', '2026-12-10')).toBe(false);
    expect(clientiNuoviGonfi(null, '2026-12-10')).toBe(false);
  });

  it('giorni e mesi per esteso e in breve', () => {
    expect(nomeNelTempo('settimana', 7)).toEqual({ esteso: 'Domenica', breve: 'Dom' });
    expect(nomeNelTempo('anno', 5)).toEqual({ esteso: 'Maggio', breve: 'Mag' });
  });
});
