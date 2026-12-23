// L'appuntamento fisso dal nuovo appuntamento del gestionale (schermata 28) con il router vero:
// "Si ripete" spenta senza ora, cadenza e fine proposta a sei mesi, anteprima con ogni esito e
// "Mostra tutte", "Salva N appuntamenti", date fuori orario (tutte o solo in orario), nessuna data
// libera, anteprima vecchia mentre arriva la nuova, doppio tocco, nome nuovo (anteprima senza
// cliente, telefono già noto), rifiuto `nessuna_data` dal server, ritorno a "Mai".
import { Slot, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as Nuovo from '@/app/(gestionale)/agenda/nuovo';
import {
  type ClienteTrovato,
  type DettaglioAppuntamento,
  type ModificaAppuntamentoSalone,
  type AnteprimaSerie,
  type ChiViene,
  type CreaSerie,
  type EsitoSerie,
  type NuovoAppuntamentoSalone,
  type RichiestaSerie,
  type ServiziDelSalone,
} from '@/lib/gestionale';
import { tema } from '@/theme';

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
const mockRichiesteAnteprima: { chi: ChiViene | null; r: RichiestaSerie }[] = [];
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
  useCambiaSerie: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useAnteprimaSerie: (chi: ChiViene | null, r: RichiestaSerie | null) => {
    if (r) mockRichiesteAnteprima.push({ chi, r });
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

function errore(campi: Record<string, unknown>) {
  return Object.assign(new Error('rifiuto'), campi);
}

async function scegliFranco() {
  await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Fr');
  await fireEvent.press(screen.getByTestId('suggerimento-app:cliente-franco'));
}

async function scegliTutto() {
  await scegliFranco();
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  await fireEvent.press(screen.getByTestId('servizio-taglio'));
  await fireEvent.press(screen.getByTestId('riga-barbiere'));
  await fireEvent.press(screen.getByTestId(`barbiere-${mockLuigi}`));
  await fireEvent.press(screen.getByTestId('riga-quando'));
  await fireEvent.press(screen.getByTestId('orario-17:30'));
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

const ogniEsito = anteprima([
  ['2026-12-17', 'libero', null],
  ['2026-12-24', 'chiuso', null],
  ['2026-12-31', 'assente', null],
  ['2027-01-07', 'occupato', 'Bruno V.'],
  ['2027-01-14', 'fuori_orario', null],
  ['2027-01-21', 'libero', null],
  ['2027-01-28', 'libero', null],
  ['2027-02-04', 'ora_non_valida', null],
]);

const tutteLibere = anteprima([
  ['2026-12-17', 'libero', null],
  ['2026-12-24', 'libero', null],
  ['2026-12-31', 'libero', null],
]);

async function ogni(cadenza: 'mai' | 1 | 2 | 3 | 4) {
  await fireEvent.press(screen.getByTestId('riga-ripete'));
  await fireEvent.press(screen.getByTestId(`cadenza-${cadenza}`));
}

beforeEach(() => {
  mockRichiesteOrari.length = 0;
  mockRichiesteAnteprima.length = 0;
  mockDettaglio = { isError: false };
  mockSalva.mockReset();
  mockSalva.mockResolvedValue('nuovo-id');
  mockCreaSerie.mockReset();
  mockCreaSerie.mockResolvedValue({ serieId: 'serie-1', creati: 3, primoInizio: null });
  mockAnteprima = { data: tutteLibere, isError: false, isPlaceholderData: false };
  mockInCorso = false;
  mockSoloLettura = false;
});

it('"Si ripete" è spenta finché non c’è l’ora, e parte da "Mai"', async () => {
  await apri();
  expect(screen.getByLabelText('Si ripete: Prima scegli giorno e ora')).toBeDisabled();
  await scegliTutto();
  expect(screen.getByLabelText('Si ripete: Mai')).toBeOnTheScreen();
  expect(screen.queryByTestId('riga-fino')).toBeNull();
  expect(screen.queryByTestId('prossime-date')).toBeNull();
  expect(screen.getByText('Salva appuntamento')).toBeOnTheScreen();
});

it('ogni 2 settimane: il giorno è quello scelto, fine proposta a sei mesi, anteprima chiesta', async () => {
  await apri();
  await scegliTutto();
  await ogni(2);
  expect(screen.getByLabelText('Si ripete: Ogni 2 settimane, il giovedì')).toBeOnTheScreen();
  expect(screen.getByLabelText('Fino al: Giovedì 17 giugno 2027')).toBeOnTheScreen();
  expect(mockRichiesteAnteprima.at(-1)).toEqual({
    chi: { tipo: 'app', clienteId: 'cliente-franco' },
    r: {
      servizioId: 'taglio',
      barbiereId: mockLuigi,
      inizio: new Date('2026-12-17T16:30:00Z'),
      ogniSettimane: 2,
      finoAl: '2027-06-17',
    },
  });
  expect(screen.getByText('Salva 3 appuntamenti')).toBeOnTheScreen();
});

it('la fine si sceglie sul calendario, al massimo dodici mesi dopo', async () => {
  await apri();
  await scegliTutto();
  await ogni(1);
  await fireEvent.press(screen.getByTestId('riga-fino'));
  expect(screen.getByText(/Al massimo fino a Ven 17 dic 2027/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('giorno-24'));
  expect(screen.getByLabelText('Fino al: Giovedì 24 giugno 2027')).toBeOnTheScreen();
  expect(mockRichiesteAnteprima.at(-1)?.r.finoAl).toBe('2027-06-24');
});

it('anteprima con ogni esito, il riepilogo e "Mostra tutte"', async () => {
  mockAnteprima = { data: ogniEsito, isError: false, isPlaceholderData: false };
  await apri();
  await scegliTutto();
  await ogni(1);
  expect(screen.getByTestId('riepilogo-date')).toHaveTextContent(
    '8 date: 3 libere, 1 fuori orario, 4 saltano.',
  );
  expect(screen.getByLabelText('Gio 17 dic · 17:30: Libero')).toBeOnTheScreen();
  expect(screen.getByLabelText('Gio 24 dic · 17:30: Salone chiuso: salta')).toBeOnTheScreen();
  expect(screen.getByLabelText('Gio 31 dic · 17:30: Luigi assente: salta')).toBeOnTheScreen();
  expect(
    screen.getByLabelText('Gio 7 gen 2027 · 17:30: Occupato da Bruno V.: non lo creo'),
  ).toBeOnTheScreen();
  expect(screen.getByLabelText('Gio 14 gen 2027 · 17:30: Fuori orario')).toBeOnTheScreen();
  // Fuori orario è un avviso: in oro, come nel resto del gestionale; le saltate restano nel testo.
  expect(screen.getByText('Fuori orario')).toHaveStyle({ color: tema.colori.oro });
  expect(screen.getByText('Salone chiuso: salta')).toHaveStyle({ color: tema.colori.testo });
  // Le prime sei; le altre con "Mostra tutte".
  expect(screen.queryByTestId('data-2027-02-04')).toBeNull();
  await fireEvent.press(screen.getByTestId('tutte-le-date'));
  expect(screen.getByTestId('data-2027-02-04')).toHaveTextContent(/non esiste/);
  // Tre libere e una fuori orario, se confermata.
  expect(screen.getByText('Salva 4 appuntamenti')).toBeOnTheScreen();
});

it('salva la serie con i valori giusti e torna all’agenda del primo giorno', async () => {
  await apri();
  await scegliTutto();
  await ogni(1);
  await salva();
  expect(mockSalva).not.toHaveBeenCalled();
  expect(mockCreaSerie).toHaveBeenCalledTimes(1);
  expect(mockCreaSerie.mock.calls[0]?.[0]).toEqual({
    chi: { tipo: 'app', clienteId: 'cliente-franco' },
    servizioId: 'taglio',
    barbiereId: mockLuigi,
    inizio: new Date('2026-12-17T16:30:00Z'),
    ogniSettimane: 1,
    finoAl: '2027-06-17',
    fuoriOrarioOk: undefined,
  });
  expect(await screen.findByTestId('agenda-finta')).toHaveTextContent(
    JSON.stringify({ giorno: '2026-12-17', barbiere: mockLuigi }),
  );
});

it('un doppio tocco crea una serie sola', async () => {
  let finisci: (e: EsitoSerie) => void = () => undefined;
  mockCreaSerie.mockImplementation(() => new Promise((r) => (finisci = r)));
  await apri();
  await scegliTutto();
  await ogni(1);
  await act(async () => {
    fireEvent.press(screen.getByTestId('salva-appuntamento'));
    fireEvent.press(screen.getByTestId('salva-appuntamento'));
    await Promise.resolve();
  });
  expect(mockCreaSerie).toHaveBeenCalledTimes(1);
  await act(async () => finisci({ serieId: 's', creati: 3, primoInizio: null }));
});

describe('date fuori orario', () => {
  beforeEach(() => {
    mockAnteprima = { data: ogniEsito, isError: false, isPlaceholderData: false };
  });

  it('chiede: tutte, con fuoriOrarioOk', async () => {
    await apri();
    await scegliTutto();
    await ogni(1);
    await salva();
    expect(mockCreaSerie).not.toHaveBeenCalled();
    expect(screen.getByText('1 data è fuori dall’orario di Luigi')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(screen.getByTestId('serie-tutte'));
      await Promise.resolve();
    });
    expect(mockCreaSerie.mock.calls[0]?.[0].fuoriOrarioOk).toBe(true);
  });

  it('oppure solo quelle in orario', async () => {
    await apri();
    await scegliTutto();
    await ogni(1);
    await salva();
    expect(screen.getByText('Solo le 3 in orario')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(screen.getByTestId('serie-in-orario'));
      await Promise.resolve();
    });
    expect(mockCreaSerie.mock.calls[0]?.[0].fuoriOrarioOk).toBe(false);
  });

  it('se sono tutte fuori orario non c’è "solo in orario"', async () => {
    mockAnteprima = {
      data: anteprima([['2026-12-17', 'fuori_orario', null]]),
      isError: false,
      isPlaceholderData: false,
    };
    await apri();
    await scegliTutto();
    await ogni(1);
    await salva();
    expect(screen.queryByTestId('serie-in-orario')).toBeNull();
  });
});

it('nessuna data libera: il pulsante è spento', async () => {
  mockAnteprima = {
    data: anteprima([
      ['2026-12-17', 'chiuso', null],
      ['2026-12-24', 'occupato', 'Bruno V.'],
    ]),
    isError: false,
    isPlaceholderData: false,
  };
  await apri();
  await scegliTutto();
  await ogni(1);
  expect(screen.getByTestId('salva-appuntamento')).toBeDisabled();
  expect(screen.getByText('Salva 0 appuntamenti')).toBeOnTheScreen();
});

it('mentre arriva l’anteprima nuova non promette un numero vecchio', async () => {
  mockAnteprima = { data: tutteLibere, isError: false, isPlaceholderData: true };
  await apri();
  await scegliTutto();
  await ogni(1);
  expect(screen.getByText('Salva appuntamenti')).toBeOnTheScreen();
  await salva();
  expect(mockCreaSerie).not.toHaveBeenCalled();
  expect(screen.getByText(/Stiamo controllando quali date sono libere/)).toBeOnTheScreen();
});

it('anteprima che non arriva: skeleton, poi l’errore con Riprova', async () => {
  mockAnteprima = { isError: false, isPlaceholderData: false };
  await apri();
  await scegliTutto();
  await ogni(1);
  expect(screen.getByLabelText('Caricamento delle date')).toBeOnTheScreen();
  mockAnteprima = { isError: true, isPlaceholderData: false };
  await ogni(2);
  expect(screen.getByTestId('anteprima-errore')).toBeOnTheScreen();
});

it('il server non trova più date libere: lo dice e non esce', async () => {
  mockCreaSerie.mockRejectedValueOnce(errore({ code: 'P0001', hint: 'nessuna_data' }));
  await apri();
  await scegliTutto();
  await ogni(1);
  await salva();
  expect(screen.getByText(/Nessuna data è più libera/)).toBeOnTheScreen();
  expect(screen.queryByTestId('agenda-finta')).toBeNull();
});

it('tornando a "Mai" salva un appuntamento solo', async () => {
  await apri();
  await scegliTutto();
  await ogni(3);
  await ogni('mai');
  expect(screen.queryByTestId('prossime-date')).toBeNull();
  await salva();
  expect(mockCreaSerie).not.toHaveBeenCalled();
  expect(mockSalva).toHaveBeenCalledTimes(1);
});

describe('nome nuovo', () => {
  const rifiuto = () =>
    errore({
      code: 'P0001',
      hint: 'telefono_esistente',
      details: JSON.stringify([{ tipo: 'app', id: 'cliente-franco', nome: 'Franco P.' }]),
    });

  async function nomeNuovo() {
    await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Antonio Ferrante');
    await fireEvent.press(screen.getByTestId('suggerimento-nuovo'));
    await fireEvent.changeText(screen.getByLabelText('Telefono, se lo hai'), '333 000 0000');
    await fireEvent.press(screen.getByTestId('riga-servizio'));
    await fireEvent.press(screen.getByTestId('servizio-taglio'));
    await fireEvent.press(screen.getByTestId('riga-barbiere'));
    await fireEvent.press(screen.getByTestId(`barbiere-${mockLuigi}`));
    await fireEvent.press(screen.getByTestId('riga-quando'));
    await fireEvent.press(screen.getByTestId('orario-17:30'));
    await ogni(1);
  }

  it('anteprima senza cliente e serie con il nome nuovo', async () => {
    await apri();
    await nomeNuovo();
    expect(mockRichiesteAnteprima.at(-1)?.chi).toBeNull();
    await salva();
    expect(mockCreaSerie.mock.calls[0]?.[0].chi).toEqual({
      tipo: 'nuovo',
      nome: 'Antonio',
      cognome: 'Ferrante',
      telefono: '+393330000000',
      creaComunque: false,
    });
  });

  it('telefono già noto, "Sì, è Franco P.": rifà l’anteprima per lui e non salva da solo', async () => {
    mockCreaSerie.mockRejectedValueOnce(rifiuto());
    await apri();
    await nomeNuovo();
    await salva();
    await fireEvent.press(screen.getByText('Sì, è Franco P.'));
    expect(mockCreaSerie).toHaveBeenCalledTimes(1);
    expect(mockRichiesteAnteprima.at(-1)?.chi).toEqual({
      tipo: 'app',
      clienteId: 'cliente-franco',
    });
    await salva();
    expect(mockCreaSerie.mock.calls[1]?.[0].chi).toEqual({
      tipo: 'app',
      clienteId: 'cliente-franco',
    });
  });

  it('"No, è un’altra persona" crea la serie con crea_comunque', async () => {
    mockCreaSerie.mockRejectedValueOnce(rifiuto());
    await apri();
    await nomeNuovo();
    await salva();
    await act(async () => {
      fireEvent.press(screen.getByTestId('altra-persona'));
      await Promise.resolve();
    });
    expect(mockCreaSerie.mock.calls[1]?.[0].chi).toMatchObject({
      tipo: 'nuovo',
      creaComunque: true,
    });
  });
});
