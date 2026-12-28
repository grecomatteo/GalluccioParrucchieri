import {
  daJsonAgenda,
  etichettaBlocco,
  etichettaZona,
  grigliaDelGiorno,
  grigliaDellaSettimana,
  oraDaMinuti,
  statoNellaGriglia,
} from '@/lib/gestionale';

const giorno = '2026-12-10';

function app(id: string, inizio: string, fine: string, campi: Record<string, unknown> = {}) {
  return {
    id,
    barbiere_id: 'b1',
    servizio_id: 's1',
    servizio: 'Taglio',
    inizio,
    fine,
    stato: 'prenotato',
    cliente: 'Luca B.',
    tipo_cliente: 'app',
    fuori_orario: false,
    serie_id: null,
    ...campi,
  };
}

function fascia(barbiere: string, inizio: string, fine: string, g = giorno) {
  return { barbiere_id: barbiere, giorno: g, inizio, fine };
}

function agenda(campi: Record<string, unknown> = {}) {
  return daJsonAgenda({
    dal: giorno,
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    barbieri: [
      { id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true },
      { id: 'b2', nome: 'Marco', foto_percorso: null, ordine: 2, attivo: true },
    ],
    appuntamenti: [],
    fasce: [
      fascia('b1', '09:00:00', '13:00:00'),
      fascia('b1', '14:00:00', '19:30:00'),
      fascia('b2', '10:00:00', '18:00:00'),
    ],
    chiusure: [],
    liberi: [],
    ...campi,
  });
}

describe('grigliaDelGiorno', () => {
  it('va dalla prima fascia all ultima, a ore intere, con un etichetta ogni ora', () => {
    const g = grigliaDelGiorno(agenda(), giorno);
    expect(g.vuota).toBe(false);
    expect([g.da, g.a]).toEqual([540, 1200]);
    expect(g.ore[0]).toBe(540);
    expect(g.ore).toHaveLength(11);
    expect(g.colonne.map((c) => c.barbiere.nome)).toEqual(['Luigi', 'Marco']);
  });

  it('pause tra le fasce e fuori orario ai bordi, per barbiere', () => {
    const g = grigliaDelGiorno(agenda(), giorno);
    expect(g.colonne[0]?.zone).toEqual([
      { tipo: 'pausa', da: 780, a: 840 },
      { tipo: 'fuori', da: 1170, a: 1200 },
    ]);
    expect(g.colonne[1]?.zone).toEqual([
      { tipo: 'fuori', da: 540, a: 600 },
      { tipo: 'fuori', da: 1080, a: 1200 },
    ]);
  });

  it('un appuntamento fuori orario allarga la griglia di almeno un ora', () => {
    const g = grigliaDelGiorno(
      agenda({
        appuntamenti: [
          app('x', '2026-12-10T19:00:00Z', '2026-12-10T19:30:00Z', { fuori_orario: true }),
        ],
      }),
      giorno,
    );
    // 20:00 – 20:30 a Roma: la griglia arriva alle 21:30, arrotondata alle 22.
    expect(g.a).toBe(1320);
    expect(g.colonne[0]?.blocchi[0]).toMatchObject({ da: 1200, a: 1230 });
  });

  it('un barbiere a riposo ha la colonna tutta "Riposo"', () => {
    const g = grigliaDelGiorno(agenda({ fasce: [fascia('b1', '09:00:00', '13:00:00')] }), giorno);
    expect(g.colonne[1]?.zone).toEqual([{ tipo: 'riposo', da: 540, a: 780 }]);
    expect(g.colonne[1]?.blocchi).toEqual([]);
    expect(g.colonne[1]?.quanti).toBe(0);
  });

  it('senza fasce né appuntamenti la griglia è vuota (salone chiuso)', () => {
    const g = grigliaDelGiorno(agenda({ fasce: [] }), giorno);
    expect(g).toEqual({ da: 0, a: 0, ore: [], colonne: [], vuota: true });
  });

  it('assenza di mezza giornata: copre la fascia, e la pausa sotto non si ripete', () => {
    const g = grigliaDelGiorno(
      agenda({
        chiusure: [
          {
            id: 'c1',
            barbiere_id: 'b1',
            inizio: '2026-12-10T11:00:00Z',
            fine: '2026-12-10T18:30:00Z',
          },
        ],
      }),
      giorno,
    );
    // 12:00 – 19:30 a Roma.
    expect(g.colonne[0]?.zone).toEqual([
      { tipo: 'assenza', da: 720, a: 1170 },
      { tipo: 'fuori', da: 1170, a: 1200 },
    ]);
  });

  it('salone chiuso tutto il giorno vince sull assenza del barbiere', () => {
    const g = grigliaDelGiorno(
      agenda({
        chiusure: [
          {
            id: 'c1',
            barbiere_id: null,
            inizio: '2026-12-09T23:00:00Z',
            fine: '2026-12-10T23:00:00Z',
          },
          {
            id: 'c2',
            barbiere_id: 'b1',
            inizio: '2026-12-09T23:00:00Z',
            fine: '2026-12-10T23:00:00Z',
          },
        ],
      }),
      giorno,
    );
    expect(g.colonne[0]?.zone).toEqual([{ tipo: 'chiuso', da: 540, a: 1200 }]);
    expect(g.colonne[1]?.zone).toEqual([{ tipo: 'chiuso', da: 540, a: 1200 }]);
  });

  it('solo i barbieri scelti, nell ordine dell agenda', () => {
    const g = grigliaDelGiorno(agenda(), giorno, ['b2']);
    expect(g.colonne.map((c) => c.barbiere.id)).toEqual(['b2']);
    expect([g.da, g.a]).toEqual([600, 1080]);
  });

  it('un barbiere disattivato compare solo con appuntamenti quel giorno', () => {
    const barbieri = [
      { id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true },
      { id: 'b3', nome: 'Ugo', foto_percorso: null, ordine: 3, attivo: false },
    ];
    expect(grigliaDelGiorno(agenda({ barbieri }), giorno).colonne).toHaveLength(1);
    const con = agenda({
      barbieri,
      appuntamenti: [
        app('u', '2026-12-10T09:00:00Z', '2026-12-10T09:30:00Z', { barbiere_id: 'b3' }),
      ],
    });
    expect(grigliaDelGiorno(con, giorno).colonne.map((c) => c.barbiere.id)).toEqual(['b1', 'b3']);
  });

  it('appuntamento a cavallo della mezzanotte: tagliato su ognuno dei due giorni', () => {
    const due = daJsonAgenda({
      dal: giorno,
      giorni: 2,
      fuso_orario: 'Europe/Rome',
      barbieri: [{ id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true }],
      appuntamenti: [app('n', '2026-12-10T22:30:00Z', '2026-12-10T23:30:00Z')],
      fasce: [
        fascia('b1', '18:00:00', '24:00:00'),
        fascia('b1', '00:00:00', '02:00:00', '2026-12-11'),
      ],
      chiusure: [],
      liberi: [],
    });
    const primo = grigliaDelGiorno(due, giorno);
    expect(primo.colonne[0]?.blocchi[0]).toMatchObject({ da: 1410, a: 1440 });
    expect(primo.colonne[0]?.quanti).toBe(1);
    const secondo = grigliaDelGiorno(due, '2026-12-11');
    expect(secondo.colonne[0]?.blocchi[0]).toMatchObject({ da: 0, a: 30 });
    // Si conta nel giorno in cui comincia.
    expect(secondo.colonne[0]?.quanti).toBe(0);
  });

  it('il giorno del cambio dell ora un appuntamento alle 10 sta sulla riga delle 10', () => {
    const autunno = '2026-10-25';
    const g = grigliaDelGiorno(
      daJsonAgenda({
        dal: autunno,
        giorni: 1,
        fuso_orario: 'Europe/Rome',
        barbieri: [{ id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true }],
        // Dopo le 3:00 di quel giorno Roma è a UTC+1: le 10:00 sono le 9:00 UTC.
        appuntamenti: [app('d', '2026-10-25T09:00:00Z', '2026-10-25T09:45:00Z')],
        fasce: [fascia('b1', '09:00:00', '13:00:00', autunno)],
        chiusure: [],
        liberi: [],
      }),
      autunno,
    );
    expect(g.colonne[0]?.blocchi[0]).toMatchObject({ da: 600, a: 645 });
  });

  it('il primo posto libero di oggi resta per barbiere', () => {
    const g = grigliaDelGiorno(
      agenda({ liberi: [{ barbiere_id: 'b2', inizio: '2026-12-10T15:00:00Z' }] }),
      giorno,
    );
    expect(g.colonne[0]?.libero).toBeNull();
    expect(g.colonne[1]?.libero).toEqual(new Date('2026-12-10T15:00:00Z'));
  });
});

describe('testi della griglia', () => {
  it('ore dai minuti', () => {
    expect(oraDaMinuti(570)).toBe('9:30');
    expect(oraDaMinuti(1440)).toBe('24:00');
    expect(oraDaMinuti(0)).toBe('0:00');
  });

  it('etichette delle zone, con gli apostrofi giusti', () => {
    expect(etichettaZona({ tipo: 'pausa', da: 780, a: 840 })).toBe('Pausa dalle 13:00 alle 14:00');
    expect(etichettaZona({ tipo: 'assenza', da: 480, a: 660 })).toBe(
      'Assenza dalle 8:00 alle 11:00',
    );
    // Con le ore solo l'una è singolare.
    expect(etichettaZona({ tipo: 'assenza', da: 60, a: 90 })).toBe('Assenza dall’1:00 all’1:30');
    expect(etichettaZona({ tipo: 'fuori', da: 0, a: 540 })).toBeUndefined();
  });

  it('stato rispetto ad adesso', () => {
    const a = agenda({
      appuntamenti: [app('a', '2026-12-10T09:00:00Z', '2026-12-10T09:30:00Z')],
    }).appuntamenti[0]!;
    const t = (iso: string) => new Date(iso).getTime();
    expect(statoNellaGriglia(a, t('2026-12-10T08:59:59Z'))).toBe('futuro');
    expect(statoNellaGriglia(a, t('2026-12-10T09:00:00Z'))).toBe('inCorso');
    expect(statoNellaGriglia(a, t('2026-12-10T09:30:00Z'))).toBe('passato');
    expect(statoNellaGriglia({ ...a, stato: 'mancato' }, 0)).toBe('nonVenuto');
    expect(statoNellaGriglia({ ...a, stato: 'svolto' }, 0)).toBe('passato');
  });

  it('etichetta del blocco per lo screen reader', () => {
    const a = agenda({
      appuntamenti: [
        app('a', '2026-12-10T09:30:00Z', '2026-12-10T10:15:00Z', {
          serie_id: 'serie',
          fuori_orario: true,
          cliente: null,
        }),
      ],
    }).appuntamenti[0]!;
    expect(etichettaBlocco(a, 'inCorso')).toBe(
      'Cliente, Taglio, dalle 10:30 alle 11:15, in corso, fisso, fuori orario',
    );
  });
});

describe('grigliaDellaSettimana', () => {
  // Settimana dal lunedì 7 al domenica 13 dicembre 2026: Luigi lavora martedì, giovedì e sabato.
  const settimana = [
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
  ];
  function settimanale(campi: Record<string, unknown> = {}) {
    return agenda({
      dal: settimana[0],
      giorni: 7,
      fasce: [
        fascia('b1', '09:00:00', '13:00:00', '2026-12-08'),
        fascia('b1', '14:00:00', '19:00:00', '2026-12-08'),
        fascia('b1', '10:00:00', '18:00:00', '2026-12-10'),
        fascia('b1', '08:00:00', '12:00:00', '2026-12-12'),
        fascia('b2', '07:00:00', '21:00:00', '2026-12-09'),
      ],
      ...campi,
    });
  }

  it('una colonna per i giorni con una fascia, tutte con le stesse ore', () => {
    const g = grigliaDellaSettimana(settimanale(), 'b1', settimana, null);
    expect(g.colonne.map((c) => c.giorno)).toEqual(['2026-12-08', '2026-12-10', '2026-12-12']);
    // Dalle 8 del sabato alle 19 del martedì; le fasce di Marco non contano.
    expect([g.da, g.a]).toEqual([480, 1140]);
    expect(g.colonne.every((c) => c.barbiere.id === 'b1')).toBe(true);
    expect(new Set(g.colonne.map((c) => c.chiave)).size).toBe(3);
    expect(g.colonne[2]?.zone).toEqual([{ tipo: 'fuori', da: 720, a: 1140 }]);
  });

  it('un giorno senza fascia ma con un appuntamento ha la sua colonna, a riposo', () => {
    const g = grigliaDellaSettimana(
      settimanale({
        appuntamenti: [app('x', '2026-12-09T10:00:00Z', '2026-12-09T10:30:00Z')],
      }),
      'b1',
      settimana,
      null,
    );
    const mercoledi = g.colonne.find((c) => c.giorno === '2026-12-09');
    expect(mercoledi?.blocchi.map((b) => b.appuntamento.id)).toEqual(['x']);
    expect(mercoledi?.quanti).toBe(1);
    expect(mercoledi?.zone.every((z) => z.tipo === 'riposo')).toBe(true);
    expect(g.colonne.map((c) => c.giorno)).toHaveLength(4);
  });

  it('il primo posto libero solo nella colonna di oggi', () => {
    const g = grigliaDellaSettimana(
      settimanale({ liberi: [{ barbiere_id: 'b1', inizio: '2026-12-10T15:00:00Z' }] }),
      'b1',
      settimana,
      '2026-12-10',
    );
    expect(g.colonne.map((c) => c.libero !== null)).toEqual([false, true, false]);
  });

  it('vuota per un barbiere che non lavora mai o che non esiste', () => {
    expect(grigliaDellaSettimana(settimanale({ fasce: [] }), 'b1', settimana, null).vuota).toBe(
      true,
    );
    expect(grigliaDellaSettimana(settimanale(), 'nessuno', settimana, null).vuota).toBe(true);
  });

  it('la chiusura del salone copre la colonna del suo giorno, non le altre', () => {
    const g = grigliaDellaSettimana(
      settimanale({
        chiusure: [
          {
            id: 'c1',
            barbiere_id: null,
            inizio: '2026-12-09T23:00:00Z',
            fine: '2026-12-10T23:00:00Z',
          },
        ],
      }),
      'b1',
      settimana,
      null,
    );
    expect(g.colonne.find((c) => c.giorno === '2026-12-10')?.zone).toEqual([
      { tipo: 'chiuso', da: 480, a: 1140 },
    ]);
    expect(
      g.colonne.find((c) => c.giorno === '2026-12-08')?.zone.some((z) => z.tipo === 'chiuso'),
    ).toBe(false);
  });
});
