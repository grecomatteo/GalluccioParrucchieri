// Avvisi pronti: il nome nel testo come nel database, i controlli prima di partire, le parole.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  conNome,
  daRigaPronto,
  erroreAvviso,
  mettiNome,
  stessoAvviso,
  testoDaQuando,
  testoDaSalvare,
  testoQuandoParte,
  unisciValori,
  validaPronto,
  valoriPronto,
  type AvvisoPronto,
} from '@/lib/gestionale';

const riga = {
  tipo: 'compleanno',
  attivo: false,
  titolo: 'Tanti auguri, [nome]!',
  testo: 'Buon compleanno da tutto il salone.',
  azione: 'prenota',
  ora: '09:00',
  email: false,
  sconto_percento: 15,
  sconto_giorni: 30,
  settimane: null,
  versione: 'v1',
};
const compleanno = daRigaPronto(riga) as AvvisoPronto;
const assenza = daRigaPronto({
  ...riga,
  tipo: 'assenza',
  sconto_percento: null,
  sconto_giorni: null,
  settimane: 5,
}) as AvvisoPronto;

describe('il nome nel testo', () => {
  // Gli stessi casi della prova pgTAP di `private.con_nome`: le due funzioni non si allontanano.
  const prova = readFileSync(
    join(process.cwd(), 'supabase/tests/database/0083_avvisi.test.sql'),
    'utf8',
  );
  const tabella =
    /nome_vuoto_senza_buchi: %s[\s\S]*?from \(values([\s\S]*?)\) x \(t, n, atteso\)/.exec(
      prova,
    )?.[1];
  const valore = `(null|'(?:[^']|'')*')`;
  const casi = [
    ...(tabella ?? '').matchAll(new RegExp(`\\(${valore}, ${valore}, ${valore}\\)`, 'g')),
  ].map((m) =>
    m.slice(1, 4).map((v) => (v === 'null' ? null : (v ?? '').slice(1, -1).replaceAll("''", "'"))),
  );

  it('trova i casi del database', () => expect(casi.length).toBeGreaterThanOrEqual(10));
  it.each(casi)('%s con %s', (testo, nome, atteso) => {
    expect(conNome(testo ?? '', nome ?? null)).toBe(atteso);
  });

  it('scritto con le maiuscole o gli spazi diventa quello giusto', () => {
    expect(testoDaSalvare('  Ciao   [ Nome ], come va? ')).toBe('Ciao [nome], come va?');
  });

  it('un’emoji composta resta un segno solo', () => {
    expect(testoDaSalvare('Taglio \u{1F487}\u200D\u2642\uFE0F oggi')).toBe('Taglio \u{1F487} oggi');
  });

  it('si mette dove c’è il cursore, staccato dalle parole', () => {
    expect(mettiNome('Ciao', 4)).toBe('Ciao [nome]');
    expect(mettiNome('Ciao come va', 5)).toBe('Ciao [nome] come va');
    expect(mettiNome('Ciao , come va', 5)).toBe('Ciao [nome], come va');
    expect(mettiNome('', 0)).toBe('[nome]');
  });
});

describe('controlli prima di partire', () => {
  const v = valoriPronto(compleanno);
  it('i valori del database vanno bene e non cambiano niente', () => {
    const { dati } = validaPronto(compleanno, v);
    expect(dati && stessoAvviso(dati, compleanno)).toBe(true);
  });
  it.each([
    [{ titolo: 'a'.repeat(40) }, undefined],
    [{ titolo: 'a'.repeat(41) }, 'titolo'],
    [{ titolo: '🎂'.repeat(40) }, undefined],
    [{ titolo: '[nome]!' }, 'titolo'],
    [{ titolo: '   ' }, 'titolo'],
    [{ titolo: 'Ciao [cognome]' }, 'titolo'],
    [{ titolo: 'Ciao [nome come stai' }, 'titolo'],
    [{ titolo: 'Ciao nome], auguri' }, 'titolo'],
    [{ testo: 'b'.repeat(160) }, undefined],
    [{ testo: 'b'.repeat(161) }, 'testo'],
    [{ testo: 'Corto' }, 'testo'],
    [{ ora: 539 }, 'ora'],
    [{ ora: 1230 }, undefined],
    [{ ora: 1231 }, 'ora'],
    [{ scontoPercento: '4' }, 'scontoPercento'],
    [{ scontoPercento: '12,5' }, 'scontoPercento'],
    [{ scontoGiorni: '' }, 'scontoGiorni'],
    [{ scontoGiorni: '91' }, 'scontoGiorni'],
  ])('%j', (cambio, campo) => {
    const { errori } = validaPronto(compleanno, { ...v, ...cambio });
    expect(Object.keys(errori ?? {})).toEqual(campo ? [campo] : []);
  });
  it('le settimane contano solo per "non ti vediamo", lo sconto solo per il compleanno', () => {
    const a = validaPronto(assenza, { ...valoriPronto(assenza), settimane: '27' });
    expect(a.errori).toEqual({ settimane: 'Un numero da 3 a 26.' });
    expect(validaPronto(assenza, valoriPronto(assenza)).dati).toMatchObject({
      scontoPercento: null,
      scontoGiorni: null,
      settimane: 5,
    });
  });
});

describe('da quando parte', () => {
  // Le 9:00 a Roma sono le 8:00 UTC d'inverno e le 7:00 d'estate.
  const roma = 'Europe/Rome';
  it.each([
    ['compleanno', '2026-12-26T07:59:00Z', null],
    ['compleanno', '2026-12-26T08:00:00Z', 'Oggi le 9:00 sono già passate: comincia domani.'],
    ['assenza', '2026-07-01T07:30:00Z', 'Oggi le 9:00 sono già passate: comincia domani.'],
    ['natale', '2026-12-24T12:00:00Z', null],
    ['natale', '2026-12-25T12:00:00Z', 'Oggi le 9:00 sono già passate: parte l’anno prossimo.'],
    ['pasqua', '2026-04-04T12:00:00Z', null],
    ['pasqua', '2026-05-03T12:00:00Z', null],
    [
      'pasqua',
      '2026-04-05T12:00:00Z',
      'Se oggi è Pasqua, le 9:00 sono già passate: parte l’anno prossimo.',
    ],
  ] as const)('%s acceso il %s', (tipo, quando, atteso) => {
    expect(testoDaQuando(tipo, 540, new Date(quando), roma)).toBe(atteso);
  });
  it('senza il fuso del salone non dice niente', () => {
    expect(testoDaQuando('compleanno', 540, new Date(), undefined)).toBeNull();
  });
  it('dice il giorno a parole', () => {
    expect(testoQuandoParte(compleanno)).toBe('Il giorno del compleanno, alle 9:00');
    expect(testoQuandoParte(assenza)).toBe('Dopo 5 settimane senza venire, alle 9:00');
  });
});

it('una riga che non si capisce si salta', () => {
  expect(daRigaPronto({ ...riga, tipo: 'anniversario' })).toBeNull();
  expect(daRigaPronto({ ...riga, ora: null })).toBeNull();
  expect(daRigaPronto({ ...riga, versione: undefined })).toBeNull();
  expect(daRigaPronto('x')).toBeNull();
});

it('dopo un conflitto restano solo i campi cambiati qui', () => {
  const base = valoriPronto(compleanno);
  const nuovi = { ...base, testo: 'Testo di un altro', ora: 600 };
  expect(unisciValori({ ...base, titolo: 'Mio' }, base, nuovi)).toEqual({
    ...nuovi,
    titolo: 'Mio',
  });
});

it.each([
  [{ code: 'P0001', hint: 'titolo_non_valido' }, 'campo'],
  [{ code: 'P0001', hint: 'contenuto_cambiato' }, 'ricarica'],
  [{ code: 'P0001', hint: 'mai_visto' }, 'avviso'],
  [{ code: '42501' }, 'avviso'],
  [{ code: 'senza_rete' }, 'avviso'],
  [new TypeError('Network request failed'), 'incerto'],
])('errore %j: %s', (errore, azione) => {
  expect(erroreAvviso(errore).azione).toBe(azione);
});
