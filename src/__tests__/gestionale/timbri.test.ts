// Timbri e premi a mano: limiti, anteprime, esiti e rifiuti detti a parole.
import {
  anteprimaRimetti,
  anteprimaSenzaCarta,
  anteprimaTimbri,
  esitoIncerto,
  massimoDaAggiungere,
  massimoDaTogliere,
  rifiutoLocale,
  testoErroreCarta,
  testoEsitoTimbri,
  type CartaCliente,
} from '@/lib/gestionale';

const carta = (timbri: number, premi = 0, totale = 10): CartaCliente => ({
  numero: 1,
  timbri,
  totale,
  pronti: Array.from({ length: premi }, (_, i) => ({ id: `p${i}`, sconto: 20, testo: 'x' })),
});

it.each([
  [carta(8), 12, 8],
  [carta(0), 12, 0],
  [carta(0, 1), 0, 10],
  [carta(0, 2, 4), 0, 4],
  [carta(15, 0, 20), 12, 12],
])('limiti di %j', (c, aggiungi, togli) => {
  expect(massimoDaAggiungere(c)).toBe(aggiungi);
  expect(massimoDaTogliere(c)).toBe(togli);
});

it.each([
  [carta(8), 1, 'La carta passa da 8 a 9 su 10.'],
  [carta(8), -8, 'La carta passa da 8 a 0 su 10.'],
  [carta(8), 2, 'La carta si riempie e lo sconto è pronto.'],
  [carta(8), 3, 'La carta si riempie e lo sconto è pronto. 1 timbro in più si perde.'],
  [carta(8), 5, 'La carta si riempie e lo sconto è pronto. 3 timbri in più si perdono.'],
])('anteprima di %j con %i', (c, quanti, atteso) => {
  expect(anteprimaTimbri(c, quanti)).toBe(atteso);
});

it('anteprime a carta piena e per rimettere un premio', () => {
  expect(anteprimaTimbri(carta(0, 1), -1)).toMatch(/^La carta è piena\./);
  const inizio = 'Lo sconto torna da usare e la carta torna piena.';
  expect(anteprimaRimetti(carta(0))).toBe(inizio);
  expect(anteprimaRimetti(carta(0, 1))).toBe(inizio);
  expect(anteprimaRimetti(carta(1))).toBe(`${inizio} Il timbro preso dopo si perde.`);
  expect(anteprimaRimetti(carta(3))).toBe(`${inizio} I 3 timbri presi dopo si perdono.`);
});

it.each([
  [1, { timbri: 9, pronti: 0, persi: 0 }, '1 timbro aggiunto. La carta è a 9 su 10.'],
  [-2, { timbri: 6, pronti: 0, persi: 0 }, '2 timbri tolti. La carta è a 6 su 10.'],
  [-1, { timbri: 0, pronti: 1, persi: 0 }, '1 timbro tolto. La carta resta piena.'],
  [
    5,
    { timbri: 0, pronti: 1, persi: 3 },
    '5 timbri aggiunti. La carta è piena e lo sconto è pronto. 3 timbri in più si perdono.',
  ],
  [3, null, '3 timbri aggiunti.'],
])('esito di %i', (quanti, esito, atteso) => {
  expect(testoEsitoTimbri(quanti, esito, 10)).toBe(atteso);
});

describe('errori', () => {
  const adesso = new Date('2026-12-10T10:00:00Z');
  const rifiuto = (hint: string, details?: string) => ({ code: 'P0001', hint, details });
  const dice = (e: unknown) => testoErroreCarta(e, 'Europe/Rome', adesso);

  it('incerto solo quando la richiesta può essere arrivata', () => {
    expect(esitoIncerto(new TypeError('Failed to fetch'))).toBe(true);
    expect(esitoIncerto({ code: '57014' })).toBe(true);
    expect(esitoIncerto(rifiutoLocale('senza_rete', 'x'))).toBe(false);
    for (const h of ['carta_piena', 'nessun_timbro', 'premio_gia_usato', 'premio_non_pronto']) {
      expect(esitoIncerto(rifiuto(h))).toBe(false);
    }
    expect(esitoIncerto({ code: '42501' })).toBe(false);
  });

  it('premio già usato: dice quando, nel fuso del salone; dettagli rovinati non rompono', () => {
    const quando = JSON.stringify({ usato_il: '2026-12-10T08:05:00.123456+00:00' });
    expect(dice(rifiuto('premio_gia_usato', quando))).toBe('Sconto già usato oggi alle 9:05.');
    const ieri = JSON.stringify({ usato_il: '2026-12-09T22:59:00+00:00' });
    expect(dice(rifiuto('premio_gia_usato', ieri))).toBe('Sconto già usato mer 9 dic alle 23:59.');
    for (const d of [undefined, '{', 'null', '{"usato_il":7}', '{"usato_il":"boh"}']) {
      expect(dice(rifiuto('premio_gia_usato', d))).toBe('Questo sconto è già stato usato.');
    }
  });

  it('i testi parlano della carta, non di appuntamenti', () => {
    expect(dice(rifiuto('non_trovato'))).toMatch(/cliente non c’è più/);
    expect(dice(rifiuto('oltre_limite'))).toMatch(/solo il proprietario/);
    expect(dice(rifiutoLocale('senza_rete', 'x'))).toMatch(/Senza rete|Connessione/);
  });
});

it.each([
  [carta(0), 'La carta si cancella e'],
  [carta(1), 'Il suo timbro si cancella e'],
  [carta(3), 'I 3 timbri si cancellano e'],
  [carta(8), 'Gli 8 timbri si cancellano e'],
  [carta(0, 1), 'Lo sconto pronto si cancella e'],
  [carta(0, 2), 'I 2 sconti pronti si cancellano e'],
])('togliere la carta %j dice cosa si perde', (c, inizio) => {
  expect(anteprimaSenzaCarta(c).startsWith(inizio)).toBe(true);
});
