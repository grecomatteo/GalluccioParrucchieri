// "Questo e i successivi" e il rinnovo di un appuntamento fisso (PR 17) con il router vero:
// valori di partenza della serie, anteprima che conta come libere le date vecchie, `cambia_serie`
// dal giorno dell'appuntamento, doppio tocco, rifiuti, serie che non si cambia più (fermata,
// cambiata, già iniziato), rinnovo dalla data dopo l'ultima con la stessa cadenza, scheda senza app.
// Dalla revisione finale (0051): cambio e rinnovo dai valori della serie anche dopo un "Solo
// questo", rinnovo collegato alla serie vecchia, niente rinnovo dopo un rinnovo, cambio che non
// torna fino alla data precedente (prima e dal server), `non_trovato` che non blocca il modulo,
// risposta persa, date prese nel frattempo con il ritorno al giorno del primo creato.
import { Slot, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as Nuovo from '@/app/(gestionale)/agenda/nuovo';
import {
  daJsonDettaglio,
  rifiutoLocale,
  type ClienteTrovato,
  type DettaglioAppuntamento,
  type ModificaAppuntamentoSalone,
  type AnteprimaSerie,
  type ChiViene,
  type CambiaSerie,
  type CreaSerie,
  type EsitoSerie,
  type NuovoAppuntamentoSalone,
  type RichiestaSerie,
  type ServiziDelSalone,
} from '@/lib/gestionale';

const mockLuigi = '1b6c3f8e-6a5e-4c3a-9a4e-2f1d0c9b8a71';
const mockDario = '2c7d4a9f-7b6f-4d4b-8b5f-3a2e1d0c9b82';

const mockCatalogo: ServiziDelSalone = {
  servizi: [
    {
      id: 'taglio',
      nome: 'Taglio',
      descrizione: '',
      durataMinuti: 30,
      prezzoCentesimi: 1800,
      attivo: true,
      barbieri: [
        { id: mockLuigi, durataMinuti: null },
        { id: mockDario, durataMinuti: 45 },
      ],
    },
    {
      id: 'barba',
      nome: 'Barba',
      descrizione: '',
      durataMinuti: 20,
      prezzoCentesimi: 1000,
      attivo: true,
      barbieri: [{ id: mockDario, durataMinuti: null }],
    },
    {
      id: 'spento',
      nome: 'Colore',
      descrizione: '',
      durataMinuti: 60,
      prezzoCentesimi: 4000,
      attivo: false,
      barbieri: [{ id: mockLuigi, durataMinuti: null }],
    },
  ],
  barbieri: [
    { id: mockLuigi, nome: 'Luigi', fotoPercorso: null, attivo: true, ordine: 1 },
    { id: mockDario, nome: 'Dario', fotoPercorso: null, attivo: true, ordine: 2 },
  ],
};

const mockTrovati: ClienteTrovato[] = [
  {
    tipo: 'app',
    id: 'cliente-franco',
    nome: 'Franco',
    cognome: 'Di Stefano',
    telefonoFinale: '000',
    tagli: 22,
    ultimo: null,
  },
  {
    tipo: 'senza_app',
    id: 'scheda-gino',
    nome: 'Gino',
    cognome: null,
    telefonoFinale: null,
    tagli: 3,
    ultimo: null,
  },
];

const mockSalva = jest.fn<Promise<string>, [NuovoAppuntamentoSalone]>();
const mockCreaSerie = jest.fn<Promise<EsitoSerie>, [CreaSerie]>();
const mockCambiaSerie = jest.fn<Promise<EsitoSerie>, [CambiaSerie]>();
const mockRichiesteAnteprima: {
  chi: ChiViene | null;
  r: RichiestaSerie;
  sostituisce: string | null;
}[] = [];
let mockAnteprima: {
  data?: AnteprimaSerie;
  isError: boolean;
  isPlaceholderData: boolean;
} = { isError: false, isPlaceholderData: false };
const mockModifica = jest.fn<Promise<void>, [ModificaAppuntamentoSalone]>();
const mockRichiesteOrari: unknown[] = [];
let mockDettaglio: { data?: DettaglioAppuntamento; isError: boolean; error?: unknown } = {
  isError: false,
};
// Il dettaglio riletto (tempo reale, ogni minuto): `rileggiDettaglio` fa ridisegnare chi lo legge.
const mockAscoltatori = new Set<() => void>();
let mockInCorso = false;
let mockSoloLettura = false;
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useServiziDelSalone: () => ({ data: mockCatalogo, isError: false, refetch: jest.fn() }),
  useNuovoAppuntamentoSalone: () => ({ mutateAsync: mockSalva, isPending: mockInCorso }),
  useModificaAppuntamentoSalone: () => ({ mutateAsync: mockModifica, isPending: false }),
  useCreaSerie: () => ({ mutateAsync: mockCreaSerie, isPending: false }),
  useCambiaSerie: () => ({ mutateAsync: mockCambiaSerie, isPending: false }),
  useAnteprimaSerie: (chi: ChiViene | null, r: RichiestaSerie | null, sostituisce = null) => {
    if (r) mockRichiesteAnteprima.push({ chi, r, sostituisce });
    return { ...mockAnteprima, data: r ? mockAnteprima.data : undefined, refetch: jest.fn() };
  },
  useDettaglioAppuntamento: () => ({
    ...jest.requireActual<typeof import('react')>('react').useSyncExternalStore(
      (a: () => void) => {
        mockAscoltatori.add(a);
        return () => mockAscoltatori.delete(a);
      },
      () => mockDettaglio,
    ),
    refetch: jest.fn(),
  }),
  useSoloLettura: () => mockSoloLettura,
  // Il tempo reale (nel layout dell'agenda) ha i suoi test.
  useAgendaInTempoReale: () => undefined,
  useCercaClienti: (scritto: string) => ({
    cercato: scritto.length >= 2 ? scritto : null,
    inAttesa: false,
    lettura: {
      data: scritto.length >= 2 ? mockTrovati : undefined,
      isError: false,
      refetch: jest.fn(),
    },
    attiva: scritto.length >= 2,
  }),
  useOrariLiberiSalone: (r: unknown) => {
    mockRichiesteOrari.push(r);
    return {
      data: [
        { barbiereId: mockLuigi, inizio: new Date('2026-12-17T16:30:00Z'), lasciaBuco: false },
        { barbiereId: mockLuigi, inizio: new Date('2026-12-17T17:00:00Z'), lasciaBuco: true },
      ],
      isError: false,
      refetch: jest.fn(),
    };
  },
}));
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => ({ stato: 'staff', ruolo: { proprietario: true, barbiereId: null } }),
}));
// Lunedì 14 dicembre 2026, 11:00 a Roma.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-14T10:00:00Z'),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));

function Radice() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Slot />
    </GestureHandlerRootView>
  );
}

function AgendaFinta() {
  const p = useLocalSearchParams();
  return <Text testID="agenda-finta">{JSON.stringify(p)}</Text>;
}

const rotte = {
  _layout: Radice,
  '(gestionale)/agenda/_layout': LayoutAgenda,
  '(gestionale)/agenda/index': AgendaFinta,
  '(gestionale)/agenda/nuovo': Nuovo,
};

async function apri(indirizzo = '/agenda/nuovo') {
  await renderRouter(rotte, { initialUrl: indirizzo });
}

async function salva() {
  await act(async () => {
    fireEvent.press(screen.getByTestId('salva-appuntamento'));
    await Promise.resolve();
  });
}

const anteprima = (date: [string, string, string | null][], ora = '17:30'): AnteprimaSerie => ({
  giornoSettimana: 4,
  ora,
  ogniSettimane: 1,
  dal: date[0]?.[0] ?? '2026-12-17',
  finoAl: date.at(-1)?.[0] ?? '2026-12-17',
  libere: date.filter((d) => d[1] === 'libero').length,
  fuoriOrario: date.filter((d) => d[1] === 'fuori_orario').length,
  saltate: date.filter((d) => d[1] !== 'libero' && d[1] !== 'fuori_orario').length,
  date: date.map(([giorno, esito, con]) => ({
    giorno,
    inizio: new Date(`${giorno}T16:30:00Z`),
    esito,
    con,
  })),
});

const tutteLibere = anteprima([
  ['2026-12-17', 'libero', null],
  ['2026-12-24', 'libero', null],
  ['2026-12-31', 'libero', null],
]);

beforeEach(() => {
  mockRichiesteOrari.length = 0;
  mockRichiesteAnteprima.length = 0;
  mockDettaglio = { isError: false };
  mockSalva.mockReset();
  mockSalva.mockResolvedValue('nuovo-id');
  mockCreaSerie.mockReset();
  mockCreaSerie.mockResolvedValue({ serieId: 'serie-1', creati: 3, primoInizio: null });
  mockCambiaSerie.mockReset();
  mockCambiaSerie.mockResolvedValue({ serieId: 'serie-2', creati: 3, primoInizio: null });
  mockAnteprima = { data: tutteLibere, isError: false, isPlaceholderData: false };
  mockInCorso = false;
  mockSoloLettura = false;
});

const idApp = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';
const serieId = '2b6f5c3e-8a7d-4e1f-9c0b-1a2b3c4d5e6f';

/** Giovedì 17 dicembre 2026 alle 17:30 con Luigi, ogni 2 settimane fino al 27 maggio 2027. */
function dettaglio(campi: Record<string, unknown> = {}, serie: Record<string, unknown> = {}) {
  return daJsonDettaglio({
    id: idApp,
    barbiere_id: mockLuigi,
    barbiere: 'Luigi',
    servizio_id: 'taglio',
    servizio: 'Taglio',
    prezzo_centesimi: 1800,
    inizio: '2026-12-17T16:30:00+00:00',
    fine: '2026-12-17T17:00:00+00:00',
    stato: 'prenotato',
    aggiornato_il: '2026-12-02T17:04:05.123456+00:00',
    serie_id: serieId,
    serie: {
      id: serieId,
      giorno_settimana: 4,
      ora: '17:30',
      ogni_settimane: 2,
      dal: '2026-12-03',
      fino_al: '2027-05-27',
      fermata_il: null,
      sostituita_da: null,
      prossimi: 12,
      ultimo: '2027-05-27T15:30:00+00:00',
      ...serie,
    },
    cliente: { tipo: 'app', id: 'cliente-marco', nome: 'Marco', cognome: 'Rossi' },
    storico: [],
    ...campi,
  });
}

async function apriFisso(modo: 'cambia' | 'rinnova', d = dettaglio()) {
  mockDettaglio = { data: d, isError: false };
  await apri(`/agenda/nuovo?fisso=${idApp}&modo=${modo}`);
}

describe('questo e i successivi', () => {
  it('parte dai valori della serie e chiede l’anteprima che ignora le date vecchie', async () => {
    await apriFisso('cambia');
    expect(screen.getByText('Cosa cambia?')).toBeOnTheScreen();
    expect(screen.getByTestId('stai-spostando')).toHaveTextContent(/Cambi da questo in poi/);
    expect(screen.queryByLabelText('Chi viene')).toBeNull();
    expect(screen.getByLabelText('Si ripete: Ogni 2 settimane, il giovedì')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fino al: Giovedì 27 maggio 2027')).toBeOnTheScreen();
    expect(mockRichiesteAnteprima.at(-1)).toEqual({
      chi: { tipo: 'app', clienteId: 'cliente-marco' },
      r: {
        servizioId: 'taglio',
        barbiereId: mockLuigi,
        inizio: new Date('2026-12-17T16:30:00Z'),
        ogniSettimane: 2,
        finoAl: '2027-05-27',
      },
      sostituisce: serieId,
    });
    // Nessun "Mai": per smettere c'è "Ferma" nel dettaglio.
    await fireEvent.press(screen.getByTestId('riga-ripete'));
    expect(screen.queryByTestId('cadenza-mai')).toBeNull();
    // Nessuna nota "senza app" né scelta del cliente.
    expect(screen.queryByTestId('nota-senza-app')).toBeNull();
  });

  it('cambia la cadenza e salva con cambia_serie dal giorno dell’appuntamento', async () => {
    await apriFisso('cambia');
    await fireEvent.press(screen.getByTestId('riga-ripete'));
    await fireEvent.press(screen.getByTestId('cadenza-1'));
    expect(screen.getByText('Cambia: 3 appuntamenti')).toBeOnTheScreen();
    await salva();
    expect(mockCreaSerie).not.toHaveBeenCalled();
    expect(mockCambiaSerie.mock.calls[0]?.[0]).toEqual({
      serieId,
      daData: '2026-12-17',
      appuntamentoId: idApp,
      servizioId: 'taglio',
      barbiereId: mockLuigi,
      inizio: new Date('2026-12-17T16:30:00Z'),
      ogniSettimane: 1,
      finoAl: '2027-05-27',
      fuoriOrarioOk: undefined,
    });
    expect(await screen.findByTestId('agenda-finta')).toHaveTextContent(
      JSON.stringify({ giorno: '2026-12-17', barbiere: mockLuigi }),
    );
  });

  it('un doppio tocco cambia una volta sola', async () => {
    let finisci: (e: EsitoSerie) => void = () => undefined;
    mockCambiaSerie.mockImplementation(() => new Promise((r) => (finisci = r)));
    await apriFisso('cambia');
    await act(async () => {
      fireEvent.press(screen.getByTestId('salva-appuntamento'));
      fireEvent.press(screen.getByTestId('salva-appuntamento'));
      await Promise.resolve();
    });
    expect(mockCambiaSerie).toHaveBeenCalledTimes(1);
    await act(async () => finisci({ serieId: 's', creati: 3, primoInizio: null }));
  });

  it('la serie cambiata nel frattempo da un altro: lo dice e non esce', async () => {
    mockCambiaSerie.mockRejectedValue(rifiutoLocale('serie_sostituita', 'Cambiata'));
    await apriFisso('cambia');
    await salva();
    expect(await screen.findByText(/cambiato/i)).toBeOnTheScreen();
    expect(screen.queryByTestId('agenda-finta')).toBeNull();
  });

  it.each([
    ['fermata', {}, { fermata_il: '2026-12-10T10:00:00Z', prossimi: 0 }],
    ['cambiata', {}, { sostituita_da: 'a1b2c3d4-0000-4000-8000-000000000001' }],
    [
      'già iniziato',
      { inizio: '2026-12-14T09:30:00+00:00', fine: '2026-12-14T10:30:00+00:00' },
      {},
    ],
    ['senza cliente', { cliente: null }, {}],
  ])('serie %s: non si cambia più', async (_nome, campi, serie) => {
    await apriFisso('cambia', dettaglio(campi, serie));
    expect(screen.getByText('Non si cambia più.')).toBeOnTheScreen();
    expect(mockRichiesteAnteprima).toHaveLength(0);
  });

  it('senza rete il pulsante è spento', async () => {
    mockSoloLettura = true;
    await apriFisso('cambia');
    expect(screen.getByTestId('salva-appuntamento')).toBeDisabled();
  });
});

describe('rinnovo', () => {
  // Lunedì 14 dicembre: l'ultima data è giovedì 17, a tre giorni.
  const vicina = { prossimi: 1, ultimo: '2026-12-17T16:30:00+00:00', fino_al: '2026-12-17' };

  it('riparte dalla data dopo l’ultima, stessa ora e cadenza, fine a sei mesi', async () => {
    await apriFisso('rinnova', dettaglio({}, vicina));
    expect(screen.getByText('Rinnova.')).toBeOnTheScreen();
    expect(screen.getByTestId('stai-spostando')).toHaveTextContent(/Rinnovi/);
    expect(screen.getByLabelText('Fino al: Mercoledì 30 giugno 2027')).toBeOnTheScreen();
    expect(mockRichiesteAnteprima.at(-1)).toEqual({
      chi: { tipo: 'app', clienteId: 'cliente-marco' },
      r: {
        servizioId: 'taglio',
        barbiereId: mockLuigi,
        inizio: new Date('2026-12-31T16:30:00Z'),
        ogniSettimane: 2,
        finoAl: '2027-06-30',
      },
      sostituisce: null,
    });
    await salva();
    expect(mockCambiaSerie).not.toHaveBeenCalled();
    expect(mockCreaSerie.mock.calls[0]?.[0]).toMatchObject({
      chi: { tipo: 'app', clienteId: 'cliente-marco' },
      inizio: new Date('2026-12-31T16:30:00Z'),
      ogniSettimane: 2,
    });
  });

  it('per una scheda senza app crea la serie per la scheda', async () => {
    await apriFisso(
      'rinnova',
      dettaglio({ cliente: { tipo: 'senza_app', id: 'scheda-gino', nome: 'Gino' } }, vicina),
    );
    await salva();
    expect(mockCreaSerie.mock.calls[0]?.[0]).toMatchObject({
      chi: { tipo: 'senza_app', schedaId: 'scheda-gino' },
    });
  });

  // Un test per caso: smontare e rimontare il router nello stesso test lascia vuoti i test dopo.
  it('troppo presto (ultima data a più di dieci giorni): non si rinnova', async () => {
    await apriFisso('rinnova', dettaglio());
    expect(screen.getByText('Non si cambia più.')).toBeOnTheScreen();
  });

  it('serie fermata: non si rinnova', async () => {
    await apriFisso('rinnova', dettaglio({}, { ...vicina, fermata_il: '2026-12-10T10:00:00Z' }));
    expect(screen.getByText('Non si cambia più.')).toBeOnTheScreen();
  });
});

describe('dopo la revisione finale (0051)', () => {
  // L'appuntamento di giovedì 17 spostato con "Solo questo" alle 10 con Dario, per la barba.
  const spostato = {
    inizio: '2026-12-17T09:00:00+00:00',
    fine: '2026-12-17T09:20:00+00:00',
    barbiere_id: mockDario,
    barbiere: 'Dario',
    servizio_id: 'barba',
    servizio: 'Barba',
  };
  const dellaSerie = { barbiere_id: mockLuigi, servizio_id: 'taglio' };

  it('il cambio parte da barbiere, servizio e ora della serie, non dalla data spostata', async () => {
    await apriFisso('cambia', dettaglio(spostato, dellaSerie));
    expect(mockRichiesteAnteprima.at(-1)?.r).toEqual({
      servizioId: 'taglio',
      barbiereId: mockLuigi,
      inizio: new Date('2026-12-17T16:30:00Z'),
      ogniSettimane: 2,
      finoAl: '2027-05-27',
    });
    await salva();
    expect(mockCambiaSerie.mock.calls[0]?.[0]).toMatchObject({
      daData: '2026-12-17',
      barbiereId: mockLuigi,
      servizioId: 'taglio',
    });
  });

  it('il rinnovo parte dalla griglia e dai valori della serie, ed è collegato a quella vecchia', async () => {
    // L'ultima data (17 dicembre) spostata a sabato 19 alle 10 con Dario: il rinnovo resta giovedì
    // 31 alle 17:30 con Luigi, e porta l'id della serie che continua.
    await apriFisso(
      'rinnova',
      dettaglio(spostato, {
        ...dellaSerie,
        prossimi: 1,
        ultimo: '2026-12-19T09:00:00+00:00',
        fino_al: '2026-12-17',
      }),
    );
    expect(mockRichiesteAnteprima.at(-1)?.r).toMatchObject({
      servizioId: 'taglio',
      barbiereId: mockLuigi,
      inizio: new Date('2026-12-31T16:30:00Z'),
    });
    await salva();
    expect(mockCreaSerie.mock.calls[0]?.[0]).toMatchObject({
      inizio: new Date('2026-12-31T16:30:00Z'),
      barbiereId: mockLuigi,
      rinnova: serieId,
    });
  });

  it('una serie già rinnovata non si rinnova più (da qui si cambia ancora)', async () => {
    const rinnovata = {
      prossimi: 5,
      ultimo: '2026-12-17T16:30:00+00:00',
      fino_al: '2026-12-17',
      rinnovata_da: 'a1b2c3d4-0000-4000-8000-000000000009',
    };
    await apriFisso('rinnova', dettaglio({}, rinnovata));
    expect(screen.getByText('Non si cambia più.')).toBeOnTheScreen();
    expect(mockRichiesteAnteprima).toHaveLength(0);
  });

  it('una serie già rinnovata si cambia ancora', async () => {
    await apriFisso(
      'cambia',
      dettaglio(
        {},
        { rinnovata_da: 'a1b2c3d4-0000-4000-8000-000000000009', fino_al: '2026-12-17' },
      ),
    );
    expect(screen.getByText('Cosa cambia?')).toBeOnTheScreen();
  });

  it('non torna fino alla data precedente: lo dice prima di salvare', async () => {
    // La data precedente della serie è lo stesso giovedì 17, alle 9 (spostata con "Solo questo").
    await apriFisso('cambia', dettaglio({}, { precedente: '2026-12-17T08:00:00+00:00' }));
    await salva();
    expect(mockCambiaSerie).not.toHaveBeenCalled();
    expect(screen.getByText(/Scegli un giorno più avanti/)).toBeOnTheScreen();
    expect(screen.getByText(/Giovedì 17 dicembre c’è già un appuntamento fisso/)).toBeOnTheScreen();
  });

  it('e se lo rifiuta il server, si sceglie di nuovo giorno e ora', async () => {
    mockCambiaSerie.mockRejectedValue(rifiutoLocale('prima_della_precedente', 'Prima'));
    await apriFisso('cambia');
    await salva();
    expect(screen.getByText(/Scegli un giorno dopo la data precedente/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Giorno e ora: Scegli')).toBeOnTheScreen();
  });

  it('`non_trovato` nel cambio: lo dice, non svuota il cliente e offre il ritorno all’agenda', async () => {
    mockCambiaSerie.mockRejectedValue(rifiutoLocale('non_trovato', 'Sparito'));
    await apriFisso('cambia');
    await salva();
    expect(screen.getByText(/Questo appuntamento fisso non c’è più/)).toBeOnTheScreen();
    expect(screen.getByTestId('stai-spostando')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Chi viene')).toBeNull();
    expect(screen.getByTestId('salva-appuntamento')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('torna-agenda'));
    expect(await screen.findByTestId('agenda-finta')).toBeOnTheScreen();
  });

  it('rinnovato da un altro nel frattempo: lo dice e porta all’agenda', async () => {
    mockCreaSerie.mockRejectedValue(rifiutoLocale('serie_rinnovata', 'Già rinnovata'));
    await apriFisso(
      'rinnova',
      dettaglio({}, { prossimi: 1, ultimo: '2026-12-17T16:30:00+00:00', fino_al: '2026-12-17' }),
    );
    await salva();
    expect(screen.getByText(/già stato rinnovato/)).toBeOnTheScreen();
    expect(screen.getByTestId('torna-agenda')).toBeOnTheScreen();
  });

  it('risposta persa: avverte che il cambio potrebbe essere arrivato', async () => {
    mockCambiaSerie.mockRejectedValue(
      Object.assign(new Error('rifiuto'), { message: 'Network request failed' }),
    );
    await apriFisso('cambia');
    await salva();
    expect(screen.getByText(/potrebbe essere arrivato lo stesso/)).toBeOnTheScreen();
    expect(screen.queryByTestId('agenda-finta')).toBeNull();
  });

  it('date prese nel frattempo: lo dice e torna al giorno del primo creato', async () => {
    // L'anteprima prometteva 3 date; nel frattempo è stata presa la prima.
    mockCambiaSerie.mockResolvedValue({
      serieId: 'serie-2',
      creati: 2,
      primoInizio: new Date('2026-12-24T16:30:00Z'),
    });
    await apriFisso('cambia');
    await fireEvent.press(screen.getByTestId('riga-ripete'));
    await fireEvent.press(screen.getByTestId('cadenza-1'));
    await salva();
    expect(screen.getByTestId('fisso-salvato')).toHaveTextContent(
      /Salvati 2 su 3: 1 data è stata presa nel frattempo\./,
    );
    expect(screen.queryByTestId('agenda-finta')).toBeNull();
    // Da qui non si salva una seconda volta.
    await salva();
    expect(mockCambiaSerie).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('vai-agenda'));
    expect(await screen.findByTestId('agenda-finta')).toHaveTextContent(
      JSON.stringify({ giorno: '2026-12-24', barbiere: mockLuigi }),
    );
  });
});
