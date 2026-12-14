import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  appuntamentiDelGiorno,
  condividiAgenda,
  chiusureDelGiorno,
  daJsonAgenda,
  dataValida,
  fasceDelGiorno,
  giorniDellAgenda,
  leggiAgenda,
  minutiNelGiorno,
} from '@/lib/gestionale';

function riga(campi: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    barbiere_id: 'b1',
    servizio_id: 's1',
    servizio: 'Taglio',
    inizio: '2026-12-10T16:30:00+00:00',
    fine: '2026-12-10T17:00:00+00:00',
    stato: 'prenotato',
    cliente: 'Luca B.',
    tipo_cliente: 'app',
    fuori_orario: false,
    serie_id: null,
    ...campi,
  };
}

function risposta(campi: Record<string, unknown> = {}) {
  return {
    dal: '2026-12-10',
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    barbieri: [
      { id: 'b2', nome: 'Marco', foto_percorso: null, ordine: 2, attivo: true },
      { id: 'b1', nome: 'Luigi', foto_percorso: 'b1/foto.webp', ordine: 1, attivo: true },
    ],
    appuntamenti: [riga()],
    fasce: [{ barbiere_id: 'b1', giorno: '2026-12-10', inizio: '09:00:00', fine: '13:00:00' }],
    chiusure: [],
    liberi: [{ barbiere_id: 'b1', inizio: '2026-12-10T15:00:00+00:00' }],
    ...campi,
  };
}

describe('daJsonAgenda', () => {
  it('legge barbieri in ordine, appuntamenti, fasce in minuti e primo posto libero', () => {
    const a = daJsonAgenda(risposta());
    expect(a.fuso).toBe('Europe/Rome');
    expect(a.barbieri.map((b) => b.nome)).toEqual(['Luigi', 'Marco']);
    expect(a.barbieri[0]?.fotoPercorso).toBe('b1/foto.webp');
    expect(a.appuntamenti).toEqual([
      expect.objectContaining({
        id: 'a1',
        cliente: 'Luca B.',
        tipoCliente: 'app',
        giorno: '2026-12-10',
        ultimoGiorno: '2026-12-10',
        inizio: new Date('2026-12-10T16:30:00Z'),
      }),
    ]);
    expect(a.fasce).toEqual([{ barbiereId: 'b1', giorno: '2026-12-10', inizio: 540, fine: 780 }]);
    expect(a.liberi.get('b1')).toEqual(new Date('2026-12-10T15:00:00Z'));
  });

  it('la fascia fino alle 24:00 vale fino a 1440 minuti', () => {
    const a = daJsonAgenda(
      risposta({
        fasce: [{ barbiere_id: 'b1', giorno: '2026-12-10', inizio: '18:00:00', fine: '24:00:00' }],
      }),
    );
    expect(a.fasce[0]?.fine).toBe(1440);
  });

  it('scarta le righe rovinate e tiene le altre, in ordine di inizio', () => {
    const a = daJsonAgenda(
      risposta({
        appuntamenti: [
          riga({ id: 'tardi', inizio: '2026-12-10T18:00:00Z', fine: '2026-12-10T18:30:00Z' }),
          riga({ id: 'senza-fine', fine: null }),
          riga({ id: 'rovescio', fine: '2026-12-10T16:00:00Z' }),
          riga({ id: 'stato-strano', stato: 'boh' }),
          riga({ id: 'presto' }),
          'non un oggetto',
        ],
        fasce: [
          { barbiere_id: 'b1', giorno: '2026-02-31', inizio: '09:00:00', fine: '13:00:00' },
          { barbiere_id: 'b1', giorno: '2026-12-10', inizio: '13:00:00', fine: '09:00:00' },
          { barbiere_id: 'b1', giorno: '2026-12-10', inizio: '25:00:00', fine: '26:00:00' },
        ],
      }),
    );
    expect(a.appuntamenti.map((x) => x.id)).toEqual(['presto', 'tardi']);
    expect(a.fasce).toEqual([]);
  });

  it('un tipo di cliente sconosciuto vale anonimo, un nome vuoto null: mai dati inventati', () => {
    const a = daJsonAgenda(
      risposta({ appuntamenti: [riga({ tipo_cliente: 'ospite', cliente: '  ' })] }),
    );
    expect(a.appuntamenti[0]).toMatchObject({ tipoCliente: 'anonimo', cliente: null });
  });

  it('appuntamenti che arrivano e nessuno si legge: guasto, non agenda vuota', () => {
    expect(() => daJsonAgenda(risposta({ appuntamenti: [riga({ inizio: 'ieri' })] }))).toThrow(
      'appuntamenti illeggibili',
    );
  });

  it.each([
    ['null', null],
    ['senza fuso', risposta({ fuso_orario: null })],
    ['fuso sconosciuto', risposta({ fuso_orario: 'Europe/Atlantide' })],
    ['data rovinata', risposta({ dal: '10/12/2026' })],
    ['senza appuntamenti', risposta({ appuntamenti: 'tanti' })],
  ])('risposta illeggibile (%s): errore', (_nome, json) => {
    expect(() => daJsonAgenda(json)).toThrow();
  });

  it('oltre 1000 appuntamenti (una settimana enorme) arrivano tutti: è un valore, non righe', () => {
    const inizio = Date.parse('2026-12-07T06:00:00Z');
    const tanti = Array.from({ length: 1200 }, (_, i) =>
      riga({
        id: `a${i}`,
        barbiere_id: `b${i % 50}`,
        inizio: new Date(inizio + Math.floor(i / 50) * 15 * 60_000).toISOString(),
        fine: new Date(inizio + (Math.floor(i / 50) + 1) * 15 * 60_000).toISOString(),
      }),
    );
    const a = daJsonAgenda(risposta({ dal: '2026-12-07', giorni: 7, appuntamenti: tanti }));
    expect(a.appuntamenti).toHaveLength(1200);
  });
});

describe('giorni nel fuso del salone, non del telefono', () => {
  it('un appuntamento alle 23:30 di New York è del giorno di New York (il giorno dopo in UTC)', () => {
    const a = daJsonAgenda(
      risposta({
        fuso_orario: 'America/New_York',
        appuntamenti: [riga({ inizio: '2026-12-11T04:30:00Z', fine: '2026-12-11T04:50:00Z' })],
      }),
    );
    expect(a.appuntamenti[0]).toMatchObject({ giorno: '2026-12-10', ultimoGiorno: '2026-12-10' });
    expect(appuntamentiDelGiorno(a, '2026-12-10')).toHaveLength(1);
    expect(appuntamentiDelGiorno(a, '2026-12-11')).toHaveLength(0);
    expect(minutiNelGiorno(a.appuntamenti[0]!.inizio, '2026-12-10', a.fuso)).toBe(23 * 60 + 30);
  });

  it('un appuntamento a cavallo della mezzanotte compare in tutti e due i giorni', () => {
    const a = daJsonAgenda(
      risposta({
        appuntamenti: [riga({ inizio: '2026-12-10T22:30:00Z', fine: '2026-12-10T23:30:00Z' })],
      }),
    );
    // A Roma: 23:30 – 0:30.
    expect(a.appuntamenti[0]).toMatchObject({ giorno: '2026-12-10', ultimoGiorno: '2026-12-11' });
    expect(appuntamentiDelGiorno(a, '2026-12-11')).toHaveLength(1);
    expect(minutiNelGiorno(a.appuntamenti[0]!.fine, '2026-12-10', a.fuso)).toBe(1440 + 30);
    expect(minutiNelGiorno(a.appuntamenti[0]!.inizio, '2026-12-11', a.fuso)).toBe(-30);
  });

  it('un appuntamento che finisce a mezzanotte esatta non tocca il giorno dopo', () => {
    const a = daJsonAgenda(
      risposta({
        appuntamenti: [riga({ inizio: '2026-12-10T22:30:00Z', fine: '2026-12-10T23:00:00Z' })],
      }),
    );
    expect(a.appuntamenti[0]?.ultimoGiorno).toBe('2026-12-10');
  });

  it.each([
    // Ora legale: il 28 marzo 2027 a Roma dura 23 ore, il 25 ottobre 2026 25.
    ['2027-03-28', '2027-03-28T08:00:00Z'],
    ['2026-10-25', '2026-10-25T09:00:00Z'],
  ])('il giorno del cambio dell’ora (%s) le 10:00 stanno sulla riga delle 10', (giorno, utc) => {
    expect(minutiNelGiorno(new Date(utc), giorno, 'Europe/Rome')).toBe(600);
  });

  it('le chiusure di più giorni toccano ogni giorno dentro', () => {
    const a = daJsonAgenda(
      risposta({
        dal: '2026-12-10',
        giorni: 3,
        chiusure: [
          {
            id: 'c1',
            barbiere_id: null,
            inizio: '2026-12-10T23:00:00Z',
            fine: '2026-12-12T23:00:00Z',
          },
        ],
      }),
    );
    expect(giorniDellAgenda(a)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    expect(chiusureDelGiorno(a, '2026-12-10')).toHaveLength(0);
    expect(chiusureDelGiorno(a, '2026-12-11')).toHaveLength(1);
    expect(chiusureDelGiorno(a, '2026-12-12')).toHaveLength(1);
    expect(fasceDelGiorno(a, '2026-12-10')).toHaveLength(1);
  });
});

describe('leggiAgenda', () => {
  it('manda dal, giorni e i barbieri scelti', async () => {
    const finto = clientFinto({ 'rpc:agenda_salone': { data: risposta(), error: null } });
    await leggiAgenda(finto.client, { dal: '2026-12-10', giorni: 7, barbieri: ['b1'] });
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      dal: '2026-12-10',
      giorni: 7,
      barbieri: ['b1'],
    });
  });

  it('senza filtro non manda barbieri (il server li prende tutti)', async () => {
    const finto = clientFinto({ 'rpc:agenda_salone': { data: risposta(), error: null } });
    await leggiAgenda(finto.client, { dal: '2026-12-10' });
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ dal: '2026-12-10', giorni: 1 });
  });

  it.each([
    ['data impossibile', { dal: '2026-02-30' }],
    ['data scritta male', { dal: '2026-12-1' }],
    ['zero giorni', { dal: '2026-12-10', giorni: 0 }],
    ['otto giorni', { dal: '2026-12-10', giorni: 8 }],
    ['giorni a metà', { dal: '2026-12-10', giorni: 1.5 }],
    ['51 barbieri', { dal: '2026-12-10', barbieri: Array.from({ length: 51 }, (_, i) => `b${i}`) }],
  ])('%s: rifiutata prima di partire, come farebbe il server', async (_nome, r) => {
    const finto = clientFinto({});
    await expect(leggiAgenda(finto.client, r)).rejects.toMatchObject({
      code: 'P0001',
      hint: 'parametri_non_validi',
    });
    expect(finto.chiamate).toHaveLength(0);
  });

  it('un errore del server arriva intatto (per tradurlo con erroreDelSalone)', async () => {
    const errore = { code: '42501', message: 'Solo il salone' };
    const finto = clientFinto({ 'rpc:agenda_salone': { data: null, error: errore } });
    await expect(leggiAgenda(finto.client, { dal: '2026-12-10' })).rejects.toBe(errore);
  });
});

describe('dataValida', () => {
  it.each([
    ['2026-12-10', true],
    ['2028-02-29', true],
    ['2027-02-29', false],
    ['2026-13-01', false],
    ['2026-12-10T00:00', false],
    [20261210, false],
  ])('%s → %s', (valore, atteso) => {
    expect(dataValida(valore)).toBe(atteso);
  });
});

describe('minuti per la griglia, calcolati alla lettura', () => {
  it('inizio e fine in minuti dal giorno dell’inizio, anche oltre la mezzanotte', () => {
    const a = daJsonAgenda(
      risposta({
        appuntamenti: [
          riga({ id: 'sera', inizio: '2026-12-10T22:30:00Z', fine: '2026-12-10T23:30:00Z' }),
          riga({ id: 'pomeriggio' }),
        ],
      }),
    );
    expect(a.appuntamenti.find((x) => x.id === 'pomeriggio')).toMatchObject({
      minutoInizio: 17 * 60 + 30,
      minutoFine: 18 * 60,
    });
    expect(a.appuntamenti.find((x) => x.id === 'sera')).toMatchObject({
      minutoInizio: 23 * 60 + 30,
      minutoFine: 1440 + 30,
    });
  });
});

describe('condividiAgenda: la rilettura uguale non ridisegna niente', () => {
  it('stessa risposta: restituisce proprio l’agenda di prima', () => {
    const prima = daJsonAgenda(risposta());
    expect(condividiAgenda(prima, daJsonAgenda(risposta()))).toBe(prima);
  });

  it('un appuntamento cambiato: solo lui è nuovo, gli altri sono gli stessi oggetti', () => {
    const due = [
      riga({ id: 'x' }),
      riga({ id: 'y', inizio: '2026-12-10T18:00:00Z', fine: '2026-12-10T18:30:00Z' }),
    ];
    const prima = daJsonAgenda(risposta({ appuntamenti: due }));
    const dopo = condividiAgenda(
      prima,
      daJsonAgenda(risposta({ appuntamenti: [due[0], { ...due[1], stato: 'mancato' }] })),
    );
    expect(dopo).not.toBe(prima);
    expect(dopo.appuntamenti[0]).toBe(prima.appuntamenti[0]);
    expect(dopo.appuntamenti[1]).not.toBe(prima.appuntamenti[1]);
    expect(dopo.appuntamenti[1]?.stato).toBe('mancato');
    expect(dopo.barbieri).toBe(prima.barbieri);
  });

  it('un altro giorno o niente di prima: la lettura nuova così com’è', () => {
    const nuova = daJsonAgenda(risposta());
    expect(condividiAgenda(undefined, nuova)).toBe(nuova);
    expect(condividiAgenda(daJsonAgenda(risposta({ dal: '2026-12-11' })), nuova)).toBe(nuova);
  });

  it('il primo posto libero cambiato basta per una lettura nuova', () => {
    const prima = daJsonAgenda(risposta());
    const dopo = condividiAgenda(
      prima,
      daJsonAgenda(risposta({ liberi: [{ barbiere_id: 'b1', inizio: '2026-12-10T15:30:00Z' }] })),
    );
    expect(dopo).not.toBe(prima);
    expect(dopo.appuntamenti).toBe(prima.appuntamenti);
  });
});
