// Orari del gestionale (schermata 38): lettura delle quattro tabelle, testi delle righe, controlli
// come il database (accavallate, 24:00, fine prima dell'inizio), formato per `salva_orario` ed
// errori del server portati sul giorno giusto.
import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  controllaNomePeriodo,
  controllaSettimana,
  eliminaPeriodo,
  erroreOrario,
  fasceDaAggiungere,
  fasceDaInviare,
  fasceMassimeAlGiorno,
  fuoriOrarioMostrati,
  leggiFuoriOrario,
  leggiOrariDelSalone,
  leggiValidita,
  minutiDa,
  righeSettimana,
  ripetiPeriodo,
  salvaOrario,
  salvaPeriodo,
  scelteOrari,
  testoDate,
  testoFuoriOrario,
  testoLasciatiFuori,
  tieniFuoriOrario,
  type Fascia,
} from '@/lib/gestionale';

const f = (giorno: Fascia['giorno'], inizio: number, fine: number): Fascia => ({
  giorno,
  inizio,
  fine,
});
const ore = (h: number, m = 0) => h * 60 + m;

describe('lettura', () => {
  it('ore del database in minuti, anche 24:00; il resto non è un orario', () => {
    expect(minutiDa('09:00:00')).toBe(540);
    expect(minutiDa('19:30')).toBe(1170);
    expect(minutiDa('24:00:00')).toBe(1440);
    expect(minutiDa('9:75')).toBeNull();
    expect(minutiDa('25:00:00')).toBeNull();
    expect(minutiDa('nove')).toBeNull();
  });

  it('daterange di Postgres in date comprese, con ogni tipo di estremo', () => {
    expect(leggiValidita('[2026-12-21,2027-01-01)')).toEqual({
      dal: '2026-12-21',
      al: '2026-12-31',
    });
    expect(leggiValidita('(2026-12-20,2026-12-31]')).toEqual({
      dal: '2026-12-21',
      al: '2026-12-31',
    });
    // Fine anno bisestile e cambio di mese.
    expect(leggiValidita('[2028-02-28,2028-03-01)')).toEqual({
      dal: '2028-02-28',
      al: '2028-02-29',
    });
    expect(leggiValidita('[2026-12-21,2026-12-21)')).toBeNull();
    expect(leggiValidita('empty')).toBeNull();
    expect(leggiValidita(null)).toBeNull();
  });

  it('quattro letture: barbieri attivi, basi per chi, periodi in corso o futuri con le loro fasce', async () => {
    const finto = clientFinto({
      barbieri: {
        data: [
          { id: 'b1', nome: ' Luigi G. ', attivo: true },
          { id: 'b2', nome: 'Spento', attivo: false },
        ],
        error: null,
      },
      orari_settimanali: {
        data: [
          {
            barbiere_id: null,
            periodo_id: null,
            giorno_settimana: 3,
            inizio: '15:00:00',
            fine: '19:30:00',
          },
          {
            barbiere_id: null,
            periodo_id: null,
            giorno_settimana: 3,
            inizio: '09:00:00',
            fine: '13:00:00',
          },
          {
            barbiere_id: 'b1',
            periodo_id: null,
            giorno_settimana: 2,
            inizio: '10:00:00',
            fine: '24:00:00',
          },
          // Righe che non si leggono: scartate, mai un orario inventato.
          {
            barbiere_id: 'b1',
            periodo_id: null,
            giorno_settimana: 9,
            inizio: '10:00:00',
            fine: '12:00:00',
          },
          {
            barbiere_id: 'b1',
            periodo_id: null,
            giorno_settimana: 4,
            inizio: 'x',
            fine: '12:00:00',
          },
          {
            barbiere_id: null,
            periodo_id: 'natale',
            giorno_settimana: 1,
            inizio: '08:30:00',
            fine: '20:30:00',
          },
          // Fasce di un periodo che non si vede (di un altro barbiere): scartate.
          {
            barbiere_id: 'b9',
            periodo_id: 'nascosto',
            giorno_settimana: 1,
            inizio: '08:30:00',
            fine: '20:30:00',
          },
        ],
        error: null,
      },
      periodi_orario: {
        data: [
          { id: 'natale', barbiere_id: null, nome: 'Natale ', validita: '[2026-12-21,2027-01-01)' },
          { id: 'vecchio', barbiere_id: null, nome: 'Estate', validita: '[2026-07-01,2026-09-01)' },
          { id: 'rotto', barbiere_id: null, nome: 'Rotto', validita: 'boh' },
        ],
        error: null,
      },
      impostazioni_salone: { data: { fuso_orario: 'Europe/Rome' }, error: null },
    });
    jest.useFakeTimers({ now: new Date('2026-12-14T10:00:00Z') });
    try {
      const dati = await leggiOrariDelSalone(finto.client);
      expect(dati.oggi).toBe('2026-12-14');
      expect(dati.barbieri).toEqual([{ id: 'b1', nome: 'Luigi G.' }]);
      expect(dati.basi.salone).toEqual([f(3, ore(9), ore(13)), f(3, ore(15), ore(19, 30))]);
      expect(dati.basi.b1).toEqual([f(2, ore(10), 1440)]);
      expect(dati.periodi).toEqual([
        {
          id: 'natale',
          barbiereId: null,
          nome: 'Natale',
          dal: '2026-12-21',
          al: '2026-12-31',
          fasce: [f(1, ore(8, 30), ore(20, 30))],
        },
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('una lettura che fallisce fa fallire tutto (niente orari a metà)', async () => {
    const finto = clientFinto({
      barbieri: { data: [], error: null },
      orari_settimanali: { data: null, error: { code: '42501', message: 'no' } },
      periodi_orario: { data: [], error: null },
      impostazioni_salone: { data: null, error: null },
    });
    await expect(leggiOrariDelSalone(finto.client)).rejects.toMatchObject({ code: '42501' });
  });
});

describe('testi', () => {
  it('giorni di fila con lo stesso orario in una riga; chiusi senza orario', () => {
    const settimana = [
      ...[2, 3, 4, 5].flatMap((g) => [
        f(g as Fascia['giorno'], ore(9), ore(13)),
        f(g as Fascia['giorno'], ore(15), ore(19, 30)),
      ]),
      f(6, ore(9), ore(19, 30)),
    ];
    expect(righeSettimana(settimana)).toEqual([
      { giorni: 'Lunedì', orario: null },
      { giorni: 'Martedì – venerdì', orario: '9:00 – 13:00 · 15:00 – 19:30' },
      { giorni: 'Sabato', orario: '9:00 – 19:30' },
      { giorni: 'Domenica', orario: null },
    ]);
  });

  it('tutta la settimana uguale: una riga; tutta chiusa: una riga', () => {
    const tutti = [1, 2, 3, 4, 5, 6, 7].map((g) => f(g as Fascia['giorno'], ore(8), 1440));
    expect(righeSettimana(tutti)).toEqual([
      { giorni: 'Lunedì – domenica', orario: '8:00 – 24:00' },
    ]);
    expect(righeSettimana([])).toEqual([{ giorni: 'Lunedì – domenica', orario: null }]);
  });

  it('date dei periodi: anno solo se non è quello di oggi', () => {
    expect(testoDate('2026-12-01', '2026-12-31', '2026-12-14')).toBe('1 – 31 dicembre');
    expect(testoDate('2026-12-24', '2027-01-06', '2026-12-14')).toBe(
      '24 dicembre – 6 gennaio 2027',
    );
    expect(testoDate('2027-12-01', '2027-12-31', '2026-12-14')).toBe('1 – 31 dicembre 2027');
    expect(testoDate('2026-12-24', '2026-12-24', '2026-12-14')).toBe('24 dicembre');
    // Stesso mese di due anni diversi: non si unisce.
    expect(testoDate('2026-12-31', '2027-12-30', '2026-12-14')).toBe(
      '31 dicembre – 30 dicembre 2027',
    );
  });

  it('appuntamenti lasciati fuori, singolare e plurale', () => {
    expect(testoLasciatiFuori(1)).toBe('1 appuntamento resta fuori dal nuovo orario');
    expect(testoLasciatiFuori(3)).toBe('3 appuntamenti restano fuori dal nuovo orario');
  });
});

describe('controlli come il database', () => {
  it('fasce che si toccano vanno bene; che si accavallano no; fine prima dell’inizio no', () => {
    expect(controllaSettimana([f(2, ore(9), ore(13)), f(2, ore(13), ore(19))])).toEqual({});
    expect(controllaSettimana([f(2, ore(14), ore(19)), f(2, ore(9), ore(14, 15))])).toEqual({
      2: 'fasce_sovrapposte',
    });
    expect(controllaSettimana([f(5, ore(13), ore(9))])).toEqual({ 5: 'fasce_non_valide' });
    expect(controllaSettimana([f(5, ore(13), ore(13))])).toEqual({ 5: 'fasce_non_valide' });
    // Giorni diversi alla stessa ora: nessun problema.
    expect(controllaSettimana([f(1, ore(9), ore(13)), f(2, ore(9), ore(13))])).toEqual({});
  });

  it('fino a mezzanotte (24:00) sì, oltre no', () => {
    expect(controllaSettimana([f(6, ore(18), 1440)])).toEqual({});
    expect(controllaSettimana([f(6, ore(18), 1441)])).toEqual({ 6: 'fasce_non_valide' });
  });

  it('il formato di salva_orario: HH:MM con lo zero, 24:00, in ordine', () => {
    expect(fasceDaInviare([f(3, ore(15), 1440), f(1, ore(9, 5), ore(13))])).toEqual([
      { giorno: 1, inizio: '09:05', fine: '13:00' },
      { giorno: 3, inizio: '15:00', fine: '24:00' },
    ]);
  });
});

describe('salvataggio ed errori', () => {
  it('salva_orario con il barbiere, senza periodo, e restituisce i lasciati fuori', async () => {
    const finto = clientFinto({ 'rpc:salva_orario': { data: 2, error: null } });
    await expect(salvaOrario(finto.client, 'b1', [f(2, ore(9), ore(13))], true)).resolves.toBe(2);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      barbiere: 'b1',
      periodo: null,
      fasce: [{ giorno: 2, inizio: '09:00', fine: '13:00' }],
      conferma: true,
    });
    await salvaOrario(finto.client, null, [], false);
    expect(finto.chiamate[1]?.argomenti[0]).toMatchObject({ barbiere: null, fasce: [] });
  });

  it('lascia_fuori diventa una domanda con il numero', () => {
    expect(erroreOrario({ code: 'P0001', hint: 'lascia_fuori', details: '3' })).toEqual({
      azione: 'conferma',
      quanti: 3,
      codice: 'lascia_fuori',
    });
    expect(erroreOrario({ code: 'P0001', hint: 'lascia_fuori', details: 'x' })).toMatchObject({
      quanti: 1,
    });
  });

  it('fasce sbagliate dal server: sul giorno indicato; senza giorno, errore generico', () => {
    expect(erroreOrario({ code: 'P0001', hint: 'fasce_sovrapposte', details: '4' })).toEqual({
      azione: 'giorno',
      giorno: 4,
      codice: 'fasce_sovrapposte',
    });
    expect(erroreOrario({ code: 'P0001', hint: 'fasce_non_valide', details: '' }).azione).toBe(
      'generico',
    );
    expect(erroreOrario({ code: 'P0001', hint: 'fasce_non_valide', details: '8' }).azione).toBe(
      'generico',
    );
  });

  it('rete, permessi e altro come nel resto del gestionale', () => {
    expect(erroreOrario({ message: 'TypeError: Network request failed' })).toMatchObject({
      azione: 'rete',
      testo: expect.stringContaining('Senza rete gli orari'),
    });
    expect(erroreOrario({ code: '42501' }).azione).toBe('ruolo');
    expect(erroreOrario(null).azione).toBe('generico');
  });
});

describe('pillole e fasce nuove', () => {
  const barbieri = [
    { id: 'b1', nome: 'Luigi' },
    { id: 'b2', nome: 'Dario' },
  ];

  it('il proprietario vede tutti, il barbiere il salone e sé stesso', () => {
    expect(scelteOrari(barbieri, { proprietario: true, barbiereId: 'b1' })).toEqual([
      { chi: null, nome: 'Salone' },
      { chi: 'b1', nome: 'Luigi' },
      { chi: 'b2', nome: 'Dario' },
    ]);
    expect(scelteOrari(barbieri, { proprietario: false, barbiereId: 'b2' })).toEqual([
      { chi: null, nome: 'Salone' },
      { chi: 'b2', nome: 'Dario' },
    ]);
    // Un barbiere disattivato (non più tra gli attivi): solo il salone.
    expect(scelteOrari(barbieri, { proprietario: false, barbiereId: 'b9' })).toEqual([
      { chi: null, nome: 'Salone' },
    ]);
  });

  it('giorno vuoto: il modello o una mattina; dopo l’ultima: un’ora dopo, fino a mezzanotte', () => {
    expect(fasceDaAggiungere([], [{ inizio: ore(8), fine: ore(12) }])).toEqual([
      { inizio: ore(8), fine: ore(12) },
    ]);
    expect(fasceDaAggiungere([])).toEqual([{ inizio: ore(9), fine: ore(13) }]);
    expect(fasceDaAggiungere([{ inizio: ore(9), fine: ore(13) }])).toEqual([
      { inizio: ore(14), fine: ore(18) },
    ]);
    expect(fasceDaAggiungere([{ inizio: ore(15), fine: ore(22) }])).toEqual([
      { inizio: ore(23), fine: 1440 },
    ]);
    expect(fasceDaAggiungere([{ inizio: ore(15), fine: ore(23, 30) }])).toEqual([
      { inizio: ore(23, 45), fine: 1440 },
    ]);
    expect(fasceDaAggiungere([{ inizio: ore(15), fine: 1440 }])).toBeNull();
    const piene = Array.from({ length: fasceMassimeAlGiorno }, (_, i) => ({
      inizio: ore(i * 2),
      fine: ore(i * 2 + 1),
    }));
    expect(fasceDaAggiungere(piene)).toBeNull();
  });
});

describe('periodi', () => {
  it('nome: pulito, non vuoto, al massimo 60 caratteri', () => {
    expect(controllaNomePeriodo('  Natale   senza pausa ')).toEqual({ nome: 'Natale senza pausa' });
    expect(controllaNomePeriodo('   ')).toEqual({
      errore: 'Dai un nome al periodo, per esempio Natale.',
    });
    expect(controllaNomePeriodo('a'.repeat(60))).toEqual({ nome: 'a'.repeat(60) });
    expect(controllaNomePeriodo('a'.repeat(61))).toEqual({ errore: 'Al massimo 60 caratteri.' });
  });

  it('salva_periodo: argomenti e risposta; risposta strana senza numeri inventati', async () => {
    const finto = clientFinto({
      'rpc:salva_periodo': { data: { id: 'p1', lasciati_fuori: 2 }, error: null },
    });
    await expect(
      salvaPeriodo(
        finto.client,
        {
          periodo: null,
          chi: 'b1',
          nome: 'Natale',
          dal: '2026-12-21',
          al: '2026-12-31',
          fasce: [f(1, ore(8, 30), 1440)],
        },
        false,
      ),
    ).resolves.toEqual({ id: 'p1', lasciatiFuori: 2 });
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      periodo: null,
      barbiere: 'b1',
      nome: 'Natale',
      dal: '2026-12-21',
      al: '2026-12-31',
      fasce: [{ giorno: 1, inizio: '08:30', fine: '24:00' }],
      conferma: false,
    });
    const strano = clientFinto({ 'rpc:ripeti_periodo': { data: null, error: null } });
    await expect(ripetiPeriodo(strano.client, 'p1', true)).resolves.toEqual({
      id: '',
      lasciatiFuori: 0,
    });
    expect(strano.chiamate[0]?.argomenti[0]).toEqual({ periodo: 'p1', conferma: true });
  });

  it('elimina_periodo restituisce i lasciati fuori; l’errore passa', async () => {
    const finto = clientFinto({ 'rpc:elimina_periodo': { data: 4, error: null } });
    await expect(eliminaPeriodo(finto.client, 'p1', true)).resolves.toBe(4);
    const rotto = clientFinto({
      'rpc:elimina_periodo': { data: null, error: { code: 'P0001', hint: 'non_trovato' } },
    });
    await expect(eliminaPeriodo(rotto.client, 'p1', false)).rejects.toMatchObject({
      hint: 'non_trovato',
    });
  });

  it('errori dei periodi con parole degli orari', () => {
    expect(erroreOrario({ code: 'P0001', hint: 'periodo_non_valido' })).toMatchObject({
      azione: 'date',
    });
    expect(erroreOrario({ code: 'P0001', hint: 'periodo_esistente' })).toMatchObject({
      azione: 'generico',
      titolo: 'C’è già il periodo dell’anno prossimo',
    });
    // Mai "questo appuntamento non c'è più" negli orari.
    expect(erroreOrario({ code: 'P0001', hint: 'non_trovato' })).toMatchObject({
      titolo: 'Qualcuno ha appena cambiato gli orari',
    });
  });
});

describe('fuori orario', () => {
  const riga = (i: number) => ({
    appuntamento_id: `a${i}`,
    barbiere_id: 'b1',
    inizio: '2026-12-19T18:45:00Z',
    fine: '2026-12-19T19:15:00Z',
    dal_salone: i % 2 === 0,
  });

  it('righe lette, rovinate scartate; oltre quelle mostrate: "altri"', async () => {
    const poche = clientFinto({
      'rpc:appuntamenti_fuori_orario': {
        data: [riga(1), { ...riga(2), barbiere_id: null }, riga(3)],
        error: null,
      },
    });
    await expect(leggiFuoriOrario(poche.client)).resolves.toEqual({
      righe: [
        {
          id: 'a1',
          barbiereId: 'b1',
          inizio: riga(1).inizio,
          fine: riga(1).fine,
          dalSalone: false,
        },
        {
          id: 'a3',
          barbiereId: 'b1',
          inizio: riga(3).inizio,
          fine: riga(3).fine,
          dalSalone: false,
        },
      ],
      altri: false,
    });
    expect(poche.chiamate[0]?.argomenti[0]).toEqual({
      giorni: 366,
      quanti: fuoriOrarioMostrati + 1,
    });
    const tante = clientFinto({
      'rpc:appuntamenti_fuori_orario': {
        data: Array.from({ length: fuoriOrarioMostrati + 1 }, (_, i) => riga(i)),
        error: null,
      },
    });
    const letti = await leggiFuoriOrario(tante.client);
    expect(letti.righe).toHaveLength(fuoriOrarioMostrati);
    expect(letti.altri).toBe(true);
  });

  it('ore nel fuso del salone, anche la notte del cambio dell’ora', () => {
    const r = { id: 'a', barbiereId: 'b', dalSalone: false };
    expect(
      testoFuoriOrario(
        { ...r, inizio: '2026-12-19T18:45:00Z', fine: '2026-12-19T19:15:00Z' },
        'Europe/Rome',
      ),
    ).toEqual({ data: 'Sabato 19 dicembre', ore: '19:45 – 20:15', giorno: '2026-12-19' });
    // 28 marzo 2027: alle 2:00 si passa alle 3:00.
    expect(
      testoFuoriOrario(
        { ...r, inizio: '2027-03-28T00:30:00Z', fine: '2027-03-28T01:30:00Z' },
        'Europe/Rome',
      ),
    ).toEqual({ data: 'Domenica 28 marzo', ore: '1:30 – 3:30', giorno: '2027-03-28' });
    // Un fuso diverso da quello del telefono: conta quello del salone.
    expect(
      testoFuoriOrario(
        { ...r, inizio: '2026-12-19T23:30:00Z', fine: '2026-12-20T00:00:00Z' },
        'Europe/Rome',
      ).giorno,
    ).toBe('2026-12-20');
  });

  it('"Tieni" manda l’id; il rifiuto passa', async () => {
    const finto = clientFinto({ 'rpc:tieni_fuori_orario': { data: null, error: null } });
    await tieniFuoriOrario(finto.client, 'a1');
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ appuntamento_id: 'a1' });
    const rotto = clientFinto({
      'rpc:tieni_fuori_orario': { data: null, error: { code: 'P0001', hint: 'non_modificabile' } },
    });
    await expect(tieniFuoriOrario(rotto.client, 'a1')).rejects.toMatchObject({
      hint: 'non_modificabile',
    });
  });
});
