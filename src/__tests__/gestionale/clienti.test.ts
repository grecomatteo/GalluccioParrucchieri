// "Chi viene?": quando parte la ricerca, cosa si scrive sotto il nome, le lettere in oro (accenti
// e maiuscole), le righe rovinate e chi ha già il telefono di un nome nuovo.
import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  cercaClienti,
  giaRegistrati,
  nomeBreve,
  pezziEvidenziati,
  rigaTrovato,
  servonoLeCifre,
  testoDaCercare,
  type ClienteTrovato,
} from '@/lib/gestionale';

describe('testoDaCercare', () => {
  it.each([
    ['F', null],
    ['  F  ', null],
    ['Fr', 'Fr'],
    ['  franco   pace ', 'franco pace'],
    ['33', null],
    ['333', '333'],
    ['+39 3', null],
    ['+39 333', '+39 333'],
    ['0039 33', null],
    ['(333) 12', '(333) 12'],
    // Contano le lettere che restano al database: "D'" di D'Angelo è ancora una lettera sola.
    ["D'", null],
    ['D’', null],
    ["D'A", "D'A"],
    ['M.', null],
    ['%_', null],
    ['🙂', null],
    ['李明', '李明'],
    ['x'.repeat(61), null],
    ['x'.repeat(60), 'x'.repeat(60)],
  ])('%j → %j', (scritto, atteso) => {
    expect(testoDaCercare(scritto)).toBe(atteso);
  });
});

const franco: ClienteTrovato = {
  tipo: 'app',
  id: 'c1',
  nome: 'Franco',
  cognome: 'Delle Donne',
  telefonoFinale: '000',
  tagli: 22,
  ultimo: null,
};

it('nome breve e riga: app, senza app, nuovo, senza telefono', () => {
  expect(nomeBreve(franco)).toBe('Franco D.');
  expect(nomeBreve({ nome: 'Antonio', cognome: null })).toBe('Antonio');
  expect(rigaTrovato(franco)).toBe('22 tagli');
  expect(rigaTrovato(franco, true)).toBe('telefono che finisce con 000, 22 tagli');
  expect(rigaTrovato({ ...franco, tipo: 'senza_app', telefonoFinale: null, tagli: 1 })).toBe(
    'Senza app, 1 taglio',
  );
  expect(rigaTrovato({ ...franco, telefonoFinale: null, tagli: 0 })).toBe('Nuovo');
});

it('le cifre del telefono solo tra omonimi, o se si cerca un numero', () => {
  const nomi = ['Anna Rossi', 'anna  ROSSI', 'Ànna Rossi', 'Bruno Neri'];
  const serve = (cercato: string | null) => nomi.filter(servonoLeCifre(nomi, (n) => n, cercato));
  expect(serve(null)).toEqual(nomi.slice(0, 3));
  expect(serve('anna')).toEqual(nomi.slice(0, 3));
  expect(serve('333 12')).toEqual(nomi);
  expect([].filter(servonoLeCifre([], String, ''))).toEqual([]);
});

describe('pezziEvidenziati', () => {
  it('l’inizio, una parola dopo, accenti e maiuscole', () => {
    expect(pezziEvidenziati('Franco D.', 'fr')).toEqual([
      { testo: 'Fr', evidenza: true },
      { testo: 'anco D.', evidenza: false },
    ]);
    expect(pezziEvidenziati('Niccolò Rossi', 'ROSS')).toEqual([
      { testo: 'Niccolò ', evidenza: false },
      { testo: 'Ross', evidenza: true },
      { testo: 'i', evidenza: false },
    ]);
    expect(pezziEvidenziati('Niccolò R.', 'colo')).toEqual([
      { testo: 'Nic', evidenza: false },
      { testo: 'colò', evidenza: true },
      { testo: ' R.', evidenza: false },
    ]);
  });

  it('nessuna corrispondenza o ricerca per telefono: niente in oro', () => {
    expect(pezziEvidenziati('Franco D.', 'zz')).toEqual([{ testo: 'Franco D.', evidenza: false }]);
    expect(pezziEvidenziati('Franco D.', '333')).toEqual([{ testo: 'Franco D.', evidenza: false }]);
  });
});

describe('cercaClienti', () => {
  it('chiede al più 8 persone e scarta le righe rovinate', async () => {
    const finto = clientFinto({
      'rpc:cerca_clienti': {
        data: [
          {
            tipo: 'app',
            id: 'c1',
            nome: ' Franco ',
            cognome: 'Pace',
            telefono_finale: '000',
            tagli: 22,
            ultimo_appuntamento: '2026-11-21T10:00:00Z',
          },
          { tipo: 'senza_app', id: 'k1', nome: 'Franco', cognome: null, tagli: -3 },
          { tipo: 'vip', id: 'x', nome: 'Altro' },
          { tipo: 'app', id: 'c2', nome: '   ' },
          {
            tipo: 'app',
            id: 'c3',
            nome: 'Fra',
            telefono_finale: '12345',
            ultimo_appuntamento: 'ieri',
          },
        ],
        error: null,
      },
    });
    const trovati = await cercaClienti(finto.client, '  Fr ');
    expect(finto.chiamate[0]).toMatchObject({
      tabella: 'rpc:cerca_clienti',
      argomenti: [{ testo: 'Fr', limite: 8 }],
    });
    expect(trovati.map((t) => t.id)).toEqual(['c1', 'k1', 'c3']);
    expect(trovati[0]).toMatchObject({ nome: 'Franco', ultimo: new Date('2026-11-21T10:00:00Z') });
    expect(trovati[1]).toMatchObject({ tagli: 0, telefonoFinale: null });
    expect(trovati[2]).toMatchObject({ telefonoFinale: null, ultimo: null });
  });

  it('un testo che non basta non arriva al database', async () => {
    const finto = clientFinto({});
    await expect(cercaClienti(finto.client, 'F')).rejects.toMatchObject({
      hint: 'parametri_non_validi',
    });
    expect(finto.chiamate).toHaveLength(0);
  });
});

it('giaRegistrati: il dettaglio di telefono_esistente, anche rovinato', () => {
  const errore = {
    code: 'P0001',
    hint: 'telefono_esistente',
    details: JSON.stringify([
      { tipo: 'senza_app', id: 'k1', nome: 'Franco P.' },
      { tipo: 'app', id: 'c1', nome: ' ' },
      { tipo: 'app', id: 'c2', nome: 'Luca P.' },
    ]),
  };
  expect(giaRegistrati(errore)).toEqual([
    { tipo: 'senza_app', id: 'k1', nome: 'Franco P.' },
    { tipo: 'app', id: 'c2', nome: 'Luca P.' },
  ]);
  expect(giaRegistrati({ details: '{rotto' })).toEqual([]);
  expect(giaRegistrati({ details: '{}' })).toEqual([]);
  expect(giaRegistrati(null)).toEqual([]);
});
