// "Questo e i successivi" e il rinnovo di un appuntamento fisso (PR 17) con il router vero:
// valori di partenza della serie, anteprima che conta come libere le date vecchie, `cambia_serie`
// dal giorno dell'appuntamento, doppio tocco, rifiuti, serie che non si cambia più (fermata,
// cambiata, già iniziato), rinnovo dalla data dopo l'ultima con la stessa cadenza, scheda senza app.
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
  mockCreaSerie.mockResolvedValue({ serieId: 'serie-1', creati: 3 });
  mockCambiaSerie.mockReset();
  mockCambiaSerie.mockResolvedValue({ serieId: 'serie-2', creati: 3 });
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
    await act(async () => finisci({ serieId: 's', creati: 3 }));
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
    expect(screen.getByText('Rinnova')).toBeOnTheScreen();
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

  it('troppo presto (ultima data a più di dieci giorni) o serie fermata: non si rinnova', async () => {
    await apriFisso('rinnova', dettaglio());
    expect(screen.getByText('Non si cambia più.')).toBeOnTheScreen();
    screen.unmount();
    await apriFisso('rinnova', dettaglio({}, { ...vicina, fermata_il: '2026-12-10T10:00:00Z' }));
    expect(screen.getByText('Non si cambia più.')).toBeOnTheScreen();
  });
});
