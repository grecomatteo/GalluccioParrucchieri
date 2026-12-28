// Le letture e i testi della scheda cliente, con risposte rovinate e casi rari.
import {
  daJsonCarta,
  daJsonScheda,
  daJsonStoria,
  quandoScheda,
  testoCarta,
  testoSenzaCarta,
  testoStoria,
  timbriDellaCarta,
  unisciStoria,
} from '@/lib/gestionale';

const adesso = new Date('2026-12-10T10:00:00Z');
const quando = '2026-12-01T10:00:00+00:00';
const carta = { numero: '482', timbri: 8, timbri_totali: 10, premi_pronti: [] as unknown[] };
const premio = { id: 'p', sconto_percento: 20, testo: 'su un prodotto' };

describe('carta', () => {
  it('numero come testo o cifra; piena con uno o più premi', () => {
    const c = daJsonCarta(carta)!;
    expect(c.numero).toBe(482);
    expect(testoCarta(c)).toBe('8 di 10');
    const piena = daJsonCarta({ ...carta, numero: 7, timbri: 0, premi_pronti: [premio] })!;
    expect([piena.numero, timbriDellaCarta(piena)]).toEqual([7, 10]);
    expect(testoCarta(piena)).toBe('Piena: 20% da usare');
    const due = daJsonCarta({ ...carta, premi_pronti: [premio, { ...premio, id: 'q' }] })!;
    expect(testoCarta(due)).toBe('Piena: 2 sconti da usare');
    // Il salone ha abbassato i timbri necessari: mai "12 di 10".
    expect(testoCarta(daJsonCarta({ ...carta, timbri: 12 })!)).toBe('10 di 10');
  });

  it.each([
    null,
    [],
    { ...carta, numero: 'abc' },
    { ...carta, timbri: -1 },
    { ...carta, timbri_totali: 0 },
    { ...carta, premi_pronti: null },
    { ...carta, premi_pronti: [{ ...premio, sconto_percento: null }] },
  ])('rovinata non si mostra: %j', (json) => expect(daJsonCarta(json)).toBeNull());
});

describe('senza carta (0106)', () => {
  const scheda = { id: 'a', tipo: 'senza_app', nome: 'Gino', carta: null, senza_carta_dal: quando };

  it('solo chi non ha l’app può essere senza, e solo se il server dice da quando', () => {
    expect(daJsonScheda(scheda)).toMatchObject({ carta: null, senzaCartaDal: quando });
    expect(daJsonScheda({ ...scheda, carta })).toMatchObject({ senzaCartaDal: null });
    expect(() => daJsonScheda({ ...scheda, tipo: 'app' })).toThrow();
    expect(() => daJsonScheda({ ...scheda, senza_carta_dal: null })).toThrow();
    expect(() => daJsonScheda({ ...scheda, senza_carta_dal: 'ieri' })).toThrow();
  });

  it('lo dice con il giorno, se c’è', () => {
    expect(testoSenzaCarta(quando, 'Europe/Rome', adesso)).toBe(
      'Non vuole la carta (mar 1 dic): i suoi tagli non danno timbri.',
    );
    expect(testoSenzaCarta(null, 'Europe/Rome', adesso)).toBe(
      'Non vuole la carta: i suoi tagli non danno timbri.',
    );
  });
});

describe('storico', () => {
  const righe = [
    {
      tipo: 'appuntamento',
      quando,
      id: 'a',
      servizio: 'Taglio',
      barbiere: 'Dario',
      stato: 'svolto',
    },
    { tipo: 'timbri_a_mano', quando, quantita: 2, chi: 'Luigi G.' },
    { tipo: 'timbri_a_mano', quando, quantita: -1, chi: null },
    { tipo: 'premio_pronto', quando, premio_id: 'p', stato: 'usato', sconto_percento: 20 },
    {
      tipo: 'premio_usato',
      quando,
      premio_id: 'p',
      modo: 'qr',
      chi: 'Luigi G.',
      sconto_percento: 20,
    },
    {
      tipo: 'premio_usato',
      quando,
      premio_id: 'q',
      modo: 'a_mano',
      chi: null,
      sconto_percento: 20,
    },
    { tipo: 'premio_tolto', quando, premio_id: 'p', chi: 'Dario R.', sconto_percento: 20 },
    {
      tipo: 'premio_usato',
      quando: '2026-12-15T09:00:00Z',
      premio_id: 'p',
      modo: 'a_mano',
      chi: 'Dario R.',
      sconto_percento: 20,
      rimesso: true,
    },
    { tipo: 'premio_rimesso', quando, premio_id: 'p', chi: 'Luigi G.', sconto_percento: 20 },
    { tipo: 'scheda_collegata', quando, chi: 'Luigi G.' },
  ];

  it('ogni tipo ha le sue parole', () => {
    const { righe: lette } = daJsonStoria({ righe, prima_di: null });
    expect(
      lette.map((r) => {
        const t = testoStoria(r, adesso);
        return [t.titolo, t.dettaglio, t.valore].filter(Boolean).join(' | ');
      }),
    ).toEqual([
      'Taglio | Dario | Venuto',
      'Timbri aggiunti a mano | da Luigi G. | +2 timbri',
      'Timbri tolti a mano | −1 timbro',
      'Carta piena: sconto pronto | già usato | 20%',
      'Sconto usato | con il QR da Luigi G. | 20%',
      'Sconto usato | senza QR | 20%',
      'Sconto tolto | da Dario R. | 20%',
      'Sconto usato | senza QR da Dario R., poi rimesso | 20%',
      'Sconto rimesso | da Luigi G. | 20%',
      'Scheda collegata all’account | da Luigi G.',
    ]);
    expect(new Set(lette.map((r) => r.chiave)).size).toBe(righe.length);
  });

  it.each([
    ['prenotato', 'no', '2026-12-17T10:00:00Z', 'Prenotato'],
    ['prenotato', 'no', quando, 'Da confermare'],
    ['svolto', 'dato', quando, '+1 timbro'],
    ['svolto', 'carta_piena', quando, 'Carta piena'],
    ['mancato', 'no', quando, 'Non venuto'],
    ['annullato', 'no', quando, 'Annullato'],
  ])('appuntamento %s, timbro %s, %s: %s', (stato, timbro, q, atteso) => {
    const [r] = daJsonStoria({ righe: [{ ...righe[0], stato, timbro, quando: q }] }).righe;
    expect(testoStoria(r!, adesso).valore).toBe(atteso);
  });

  it('un tipo nuovo si salta, tutte illeggibili è un guasto, i doppioni si uniscono', () => {
    const p = daJsonStoria({ righe: [righe[0], { tipo: 'futuro', quando }], prima_di: quando });
    expect(p.righe).toHaveLength(1);
    expect(p.primaDi).toBe(quando);
    expect(unisciStoria([p, p])).toHaveLength(1);
    expect(() => daJsonStoria({ righe: [{ tipo: 'futuro', quando }] })).toThrow();
    expect(() => daJsonStoria({})).toThrow();
  });
});

it('la data è quella del salone, con l’anno solo se è un altro', () => {
  expect(quandoScheda('2026-12-31T22:59:00Z', 'Europe/Rome', adesso, true)).toBe(
    'Gio 31 dic, 23:59',
  );
  expect(quandoScheda('2026-12-31T23:00:00Z', 'Europe/Rome', adesso)).toBe('Ven 1 gen 2027');
});
