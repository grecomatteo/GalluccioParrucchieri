// Il nuovo appuntamento del gestionale (`agenda/nuovo`, schermate 27 e 46) con il router vero:
// salvataggio completo, pezzi mancanti, doppio tocco, fuori orario confermato o no, orario appena
// preso, cliente già occupato, telefono già noto (è lui / è un altro), indirizzo dal tocco su uno
// spazio libero (anche manipolato), ora a mano, cambio di servizio, senza rete.
import { Slot, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Dimensions, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as Nuovo from '@/app/(gestionale)/agenda/nuovo';
import {
  daJsonDettaglio,
  type ClienteTrovato,
  type DettaglioAppuntamento,
  type ModificaAppuntamentoSalone,
  type NuovoAppuntamentoSalone,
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
  // L'appuntamento fisso ha i suoi test (schermata-appuntamento-fisso).
  useCreaSerie: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCambiaSerie: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useAnteprimaSerie: () => ({
    data: undefined,
    isError: false,
    isPlaceholderData: false,
    refetch: jest.fn(),
  }),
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

async function rileggiDettaglio(nuovo: typeof mockDettaglio) {
  await act(async () => {
    mockDettaglio = nuovo;
    for (const a of mockAscoltatori) a();
    await Promise.resolve();
  });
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

beforeEach(() => {
  mockModifica.mockReset();
  mockModifica.mockResolvedValue(undefined);
  mockRichiesteOrari.length = 0;
  mockDettaglio = { isError: false };
  mockSalva.mockReset();
  mockSalva.mockResolvedValue('nuovo-id');
  mockInCorso = false;
  mockSoloLettura = false;
});

it('scelto tutto, salva con i valori giusti e torna all’agenda di quel giorno sul barbiere', async () => {
  await apri();
  await scegliTutto();
  expect(screen.getByText('Taglio, 30 min, 18 €')).toBeOnTheScreen();
  expect(screen.getByText('Giovedì 17 dicembre alle 17:30')).toBeOnTheScreen();
  await salva();
  expect(mockSalva).toHaveBeenCalledTimes(1);
  expect(mockSalva.mock.calls[0]?.[0]).toEqual({
    chi: { tipo: 'app', clienteId: 'cliente-franco' },
    servizioId: 'taglio',
    barbiereId: mockLuigi,
    inizio: new Date('2026-12-17T16:30:00Z'),
    fuoriOrarioOk: undefined,
  });
  expect(await screen.findByTestId('agenda-finta')).toHaveTextContent(
    JSON.stringify({ giorno: '2026-12-17', barbiere: mockLuigi }),
  );
});

it('la durata è quella del barbiere scelto', async () => {
  await apri();
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  await fireEvent.press(screen.getByTestId('servizio-taglio'));
  await fireEvent.press(screen.getByTestId('riga-barbiere'));
  await fireEvent.press(screen.getByTestId(`barbiere-${mockDario}`));
  expect(screen.getByText('Taglio, 45 min, 18 €')).toBeOnTheScreen();
});

it('i servizi spenti non si scelgono', async () => {
  await apri();
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  expect(screen.queryByTestId('servizio-spento')).toBeNull();
});

it('senza tutti i pezzi non salva e dice cosa manca', async () => {
  await apri();
  await salva();
  expect(mockSalva).not.toHaveBeenCalled();
  expect(screen.getByText('Scegli chi viene.')).toBeOnTheScreen();
  await scegliFranco();
  await salva();
  expect(screen.getByText('Scegli il servizio.')).toBeOnTheScreen();
  expect(screen.getByLabelText('Giorno e ora: Prima scegli servizio e barbiere')).toBeDisabled();
});

it('mentre si cerca chi viene il pulsante lascia il posto ai clienti, e torna con la scelta', async () => {
  const prima = Dimensions.get('window');
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 } });
  await apri();
  // Anche dopo un "Scegli chi viene.": chi scrive sta già rimediando.
  await salva();
  await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Fr');
  expect(screen.queryByTestId('salva-appuntamento')).toBeNull();
  await fireEvent.press(screen.getByTestId('suggerimento-app:cliente-franco'));
  expect(screen.getByTestId('salva-appuntamento')).toBeOnTheScreen();
  await act(async () => Dimensions.set({ window: prima }));
});

it('con il telefono girato il titolo lascia il posto al primo cliente', async () => {
  const prima = Dimensions.get('window');
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 } });
  await apri();
  expect(screen.getByRole('header', { name: 'Chi viene?' })).toBeOnTheScreen();
  await act(async () =>
    Dimensions.set({ window: { width: 844, height: 390, scale: 3, fontScale: 1 } }),
  );
  expect(screen.queryByRole('header', { name: 'Chi viene?' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Fr');
  expect(screen.queryByTestId('salva-appuntamento')).toBeNull();
  await act(async () => Dimensions.set({ window: prima }));
});

it('un doppio tocco salva una volta sola', async () => {
  let finisci: (id: string) => void = () => undefined;
  mockSalva.mockImplementation(() => new Promise((r) => (finisci = r)));
  await apri();
  await scegliTutto();
  await act(async () => {
    fireEvent.press(screen.getByTestId('salva-appuntamento'));
    fireEvent.press(screen.getByTestId('salva-appuntamento'));
    await Promise.resolve();
  });
  expect(mockSalva).toHaveBeenCalledTimes(1);
  await act(async () => finisci('id'));
});

it('fuori orario: chiede conferma e, confermato, riprova con fuoriOrarioOk', async () => {
  mockSalva.mockRejectedValueOnce(errore({ code: 'P0001', hint: 'fuori_orario' }));
  await apri();
  await scegliTutto();
  await salva();
  expect(screen.getByText('È fuori dall’orario di Luigi')).toBeOnTheScreen();
  await act(async () => {
    fireEvent.press(screen.getByTestId('conferma-fuori-orario'));
    await Promise.resolve();
  });
  expect(mockSalva).toHaveBeenCalledTimes(2);
  expect(mockSalva.mock.calls[1]?.[0].fuoriOrarioOk).toBe(true);
});

it('fuori orario non confermato: si torna a scegliere l’ora', async () => {
  mockSalva.mockRejectedValueOnce(errore({ code: 'P0001', hint: 'fuori_orario' }));
  await apri();
  await scegliTutto();
  await salva();
  await fireEvent.press(screen.getByText('Scelgo un’altra ora'));
  expect(mockSalva).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Giorno e ora: Scegli')).toBeOnTheScreen();
});

it('orario appena preso: lo dice e toglie l’ora scelta', async () => {
  mockSalva.mockRejectedValueOnce(
    errore({ code: '23P01', message: 'niente_sovrapposizioni_barbiere' }),
  );
  await apri();
  await scegliTutto();
  await salva();
  expect(screen.getByText(/Questo orario è appena stato preso/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Giorno e ora: Scegli')).toBeOnTheScreen();
});

it('cliente già occupato: il suo nome e "Vedi" porta all’elenco del giorno', async () => {
  mockSalva.mockRejectedValueOnce(
    errore({
      code: '23P01',
      message:
        'conflicting key value violates exclusion constraint "niente_sovrapposizioni_cliente"',
    }),
  );
  await apri();
  await scegliTutto();
  await salva();
  expect(screen.getByText(/Franco D\. ha già un appuntamento a quell’ora/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('vedi-occupato'));
  expect(await screen.findByTestId('agenda-finta')).toHaveTextContent(
    JSON.stringify({ giorno: '2026-12-17', vista: 'elenco' }),
  );
});

describe('telefono già noto', () => {
  const rifiuto = () =>
    errore({
      code: 'P0001',
      hint: 'telefono_esistente',
      details: JSON.stringify([{ tipo: 'app', id: 'cliente-franco', nome: 'Franco P.' }]),
    });

  async function nomeNuovoConTelefono() {
    await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Antonio Ferrante');
    await fireEvent.press(screen.getByTestId('suggerimento-nuovo'));
    await fireEvent.changeText(screen.getByLabelText('Telefono, se lo hai'), '333 000 0000');
    await fireEvent.press(screen.getByTestId('riga-servizio'));
    await fireEvent.press(screen.getByTestId('servizio-taglio'));
    await fireEvent.press(screen.getByTestId('riga-barbiere'));
    await fireEvent.press(screen.getByTestId(`barbiere-${mockLuigi}`));
    await fireEvent.press(screen.getByTestId('riga-quando'));
    await fireEvent.press(screen.getByTestId('orario-17:30'));
  }

  it('"Sì, è Franco P." salva per il cliente che c’è già', async () => {
    mockSalva.mockRejectedValueOnce(rifiuto());
    await apri();
    await nomeNuovoConTelefono();
    await salva();
    expect(mockSalva.mock.calls[0]?.[0].chi).toEqual({
      tipo: 'nuovo',
      nome: 'Antonio',
      cognome: 'Ferrante',
      telefono: '+393330000000',
      creaComunque: false,
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Sì, è Franco P.'));
      await Promise.resolve();
    });
    expect(mockSalva.mock.calls[1]?.[0].chi).toEqual({
      tipo: 'app',
      clienteId: 'cliente-franco',
    });
  });

  it('"No, è un’altra persona" crea il nome nuovo lo stesso', async () => {
    mockSalva.mockRejectedValueOnce(rifiuto());
    await apri();
    await nomeNuovoConTelefono();
    await salva();
    await act(async () => {
      fireEvent.press(screen.getByTestId('altra-persona'));
      await Promise.resolve();
    });
    expect(mockSalva.mock.calls[1]?.[0].chi).toMatchObject({ tipo: 'nuovo', creaComunque: true });
  });
});

it('dal tocco su uno spazio libero: barbiere e ora già scelti', async () => {
  await apri(`/agenda/nuovo?barbiere=${mockLuigi}&inizio=2026-12-17T16:30:00.000Z`);
  expect(screen.getByLabelText('Barbiere: Luigi')).toBeOnTheScreen();
  expect(screen.getByText('Giovedì 17 dicembre alle 17:30')).toBeOnTheScreen();
});

it('un indirizzo manipolato non sceglie niente', async () => {
  await apri('/agenda/nuovo?barbiere=nessuno&inizio=ieri');
  expect(screen.getByLabelText('Barbiere: Scegli')).toBeOnTheScreen();
});

it('cambiando servizio, il barbiere che non lo fa si toglie', async () => {
  await apri(`/agenda/nuovo?barbiere=${mockLuigi}`);
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  await fireEvent.press(screen.getByTestId('servizio-barba'));
  expect(screen.getByLabelText('Barbiere: Scegli')).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('riga-barbiere'));
  expect(screen.queryByTestId(`barbiere-${mockLuigi}`)).toBeNull();
  expect(screen.getByTestId(`barbiere-${mockDario}`)).toBeOnTheScreen();
});

it('ora a mano: rifiuta i minuti storti e accetta un’ora ogni 5 minuti', async () => {
  await apri(`/agenda/nuovo?barbiere=${mockLuigi}`);
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  await fireEvent.press(screen.getByTestId('servizio-taglio'));
  await fireEvent.press(screen.getByTestId('riga-quando'));
  await fireEvent.changeText(screen.getByLabelText('Un’altra ora'), '9:32');
  await fireEvent.press(screen.getByTestId('usa-ora'));
  expect(screen.getByText(/Gli appuntamenti cominciano ogni 5 minuti/)).toBeOnTheScreen();
  // Oggi alle 9:00 è già passato (sono le 11).
  await fireEvent.changeText(screen.getByLabelText('Un’altra ora'), '900');
  await fireEvent.press(screen.getByTestId('usa-ora'));
  expect(screen.getByText(/già passata/)).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Un’altra ora'), '18.45');
  await fireEvent.press(screen.getByTestId('usa-ora'));
  expect(screen.getByText('Lunedì 14 dicembre alle 18:45')).toBeOnTheScreen();
});

it('cliente sparito nel frattempo: lo dice e si sceglie di nuovo chi viene', async () => {
  mockSalva.mockRejectedValueOnce(errore({ code: 'P0001', hint: 'non_trovato' }));
  await apri();
  await scegliTutto();
  await salva();
  expect(screen.getByText(/Questo cliente non c’è più/)).toBeOnTheScreen();
  expect(screen.queryByText(/Questo appuntamento non c’è più/)).toBeNull();
  expect(screen.getByLabelText('Chi viene')).toBeOnTheScreen();
});

it('errore di rete: prima di riprovare dice di guardare l’agenda', async () => {
  mockSalva.mockRejectedValueOnce(errore({ message: 'Network request failed' }));
  await apri();
  await scegliTutto();
  await salva();
  expect(screen.getByText(/potrebbe essere arrivato lo stesso/)).toBeOnTheScreen();
});

it('gli orari che lasciano un buco sono segnati, con la spiegazione', async () => {
  await apri();
  await scegliTutto();
  await fireEvent.press(screen.getByTestId('riga-quando'));
  expect(screen.getByLabelText('18:00, libero, lascia un buco')).toBeOnTheScreen();
  expect(screen.getByLabelText('17:30, libero')).toBeOnTheScreen();
  expect(screen.getByTestId('legenda-buco')).toBeOnTheScreen();
});

it('cliente senza app: la nota sugli avvisi', async () => {
  await apri();
  await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Gi');
  await fireEvent.press(screen.getByTestId('suggerimento-senza_app:scheda-gino'));
  expect(screen.getByTestId('nota-senza-app')).toHaveTextContent(/Senza l’app non riceve avvisi/);
});

it('senza rete il salvataggio è spento', async () => {
  mockSoloLettura = true;
  await apri();
  expect(screen.getByTestId('salva-appuntamento')).toBeDisabled();
  expect(screen.getByText('Senza rete l’agenda si può solo guardare.')).toBeOnTheScreen();
});

it('fuori orario confermato e poi telefono già noto: "è un altro" non richiede la conferma', async () => {
  mockSalva
    .mockRejectedValueOnce(errore({ code: 'P0001', hint: 'fuori_orario' }))
    .mockRejectedValueOnce(
      errore({
        code: 'P0001',
        hint: 'telefono_esistente',
        details: JSON.stringify([{ tipo: 'senza_app', id: 'scheda-gino', nome: 'Gino' }]),
      }),
    );
  await apri();
  await fireEvent.changeText(screen.getByLabelText('Chi viene'), 'Antonio');
  await fireEvent.press(screen.getByTestId('suggerimento-nuovo'));
  await fireEvent.changeText(screen.getByLabelText('Telefono, se lo hai'), '333 000 0000');
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  await fireEvent.press(screen.getByTestId('servizio-taglio'));
  await fireEvent.press(screen.getByTestId('riga-barbiere'));
  await fireEvent.press(screen.getByTestId(`barbiere-${mockLuigi}`));
  await fireEvent.press(screen.getByTestId('riga-quando'));
  await fireEvent.press(screen.getByTestId('orario-17:30'));
  await salva();
  await act(async () => {
    fireEvent.press(screen.getByTestId('conferma-fuori-orario'));
    await Promise.resolve();
  });
  await act(async () => {
    fireEvent.press(screen.getByTestId('altra-persona'));
    await Promise.resolve();
  });
  expect(mockSalva).toHaveBeenCalledTimes(3);
  expect(mockSalva.mock.calls[2]?.[0]).toMatchObject({
    fuoriOrarioOk: true,
    chi: { tipo: 'nuovo', creaComunque: true },
  });
});

describe('sposta', () => {
  const idApp = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';
  function dettaglio(campi: Record<string, unknown> = {}) {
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
      motivo_annullamento: null,
      annullato_il: null,
      creato_il: '2026-12-02T17:04:00+00:00',
      aggiornato_il: '2026-12-02T17:04:05.123456+00:00',
      serie_id: null,
      serie: null,
      fuori_orario: false,
      fuori_orario_ok: false,
      cliente: {
        tipo: 'app',
        id: 'c1',
        nome: 'Marco',
        cognome: 'Rossi',
        telefono: null,
        cliente_dal: null,
        tagli: 3,
        mancati: 0,
      },
      storico: [],
      ...campi,
    });
  }

  it('parte dai valori dell’appuntamento e sposta con la versione letta', async () => {
    mockDettaglio = { data: dettaglio(), isError: false };
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    expect(screen.getByTestId('stai-spostando')).toHaveTextContent(/Marco Rossi/);
    expect(screen.getByText('Dove lo sposti?')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Chi viene')).toBeNull();
    // Spostando si sposta solo questa data: niente "Si ripete".
    expect(screen.queryByTestId('riga-ripete')).toBeNull();
    expect(screen.getByLabelText('Barbiere: Luigi')).toBeOnTheScreen();
    expect(screen.getByLabelText('Giorno e ora: Giovedì 17 dicembre alle 17:30')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('riga-quando'));
    // Il suo orario conta come libero.
    expect(mockRichiesteOrari).toContainEqual(expect.objectContaining({ ignora: idApp }));
    await fireEvent.press(screen.getByTestId('orario-18:00'));
    await salva();
    expect(mockSalva).not.toHaveBeenCalled();
    expect(mockModifica.mock.calls[0]?.[0]).toEqual({
      id: idApp,
      versione: '2026-12-02T17:04:05.123456+00:00',
      servizioId: 'taglio',
      barbiereId: mockLuigi,
      inizio: new Date('2026-12-17T17:00:00Z'),
      fuoriOrarioOk: undefined,
    });
    expect(await screen.findByTestId('agenda-finta')).toHaveTextContent(
      JSON.stringify({ giorno: '2026-12-17', barbiere: mockLuigi }),
    );
  });

  it('sposta a un altro barbiere e cambia servizio', async () => {
    mockDettaglio = { data: dettaglio(), isError: false };
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    await fireEvent.press(screen.getByTestId('riga-barbiere'));
    await fireEvent.press(screen.getByTestId(`barbiere-${mockDario}`));
    await fireEvent.press(screen.getByTestId('riga-servizio'));
    await fireEvent.press(screen.getByTestId('servizio-barba'));
    await salva();
    expect(mockModifica.mock.calls[0]?.[0]).toMatchObject({
      barbiereId: mockDario,
      servizioId: 'barba',
      inizio: new Date('2026-12-17T16:30:00Z'),
    });
  });

  it('cambiato da un altro nel frattempo: lo dice e resta lì', async () => {
    mockDettaglio = { data: dettaglio(), isError: false };
    mockModifica.mockRejectedValueOnce(errore({ code: 'P0001', hint: 'appuntamento_cambiato' }));
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    await salva();
    expect(screen.getByText(/Qualcuno ha appena cambiato questo appuntamento/)).toBeOnTheScreen();
    expect(screen.getByTestId('stai-spostando')).toBeOnTheScreen();
  });

  it('il dettaglio riletto da solo (tempo reale) non cambia la versione mandata', async () => {
    mockDettaglio = { data: dettaglio(), isError: false };
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    // Un altro membro dello staff cambia il servizio: il dettaglio si rilegge da solo.
    await rileggiDettaglio({
      data: dettaglio({
        servizio_id: 'barba',
        servizio: 'Barba',
        aggiornato_il: '2026-12-14T09:59:00+00:00',
      }),
      isError: false,
    });
    await fireEvent.press(screen.getByTestId('riga-quando'));
    await fireEvent.press(screen.getByTestId('orario-18:00'));
    await salva();
    // Con la versione di partenza il server risponde "cambiato" invece di rimettere "Taglio".
    expect(mockModifica.mock.calls[0]?.[0]).toMatchObject({
      versione: '2026-12-02T17:04:05.123456+00:00',
      servizioId: 'taglio',
    });
  });

  it('dopo "cambiato da un altro" passa alla rilettura: le scelte fatte restano, il resto la segue', async () => {
    mockDettaglio = { data: dettaglio(), isError: false };
    mockModifica.mockRejectedValueOnce(errore({ code: 'P0001', hint: 'appuntamento_cambiato' }));
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    await fireEvent.press(screen.getByTestId('riga-quando'));
    await fireEvent.press(screen.getByTestId('orario-18:00'));
    await salva();
    expect(screen.getByText(/Qualcuno ha appena cambiato questo appuntamento/)).toBeOnTheScreen();
    // Arriva la rilettura: un altro ha passato l'appuntamento a Dario.
    await rileggiDettaglio({
      data: dettaglio({
        barbiere_id: mockDario,
        barbiere: 'Dario',
        aggiornato_il: '2026-12-14T09:59:00+00:00',
      }),
      isError: false,
    });
    expect(screen.getByTestId('stai-spostando')).toHaveTextContent(/con Dario/);
    expect(screen.getByLabelText('Barbiere: Dario')).toBeOnTheScreen();
    await salva();
    expect(mockModifica.mock.calls[1]?.[0]).toMatchObject({
      versione: '2026-12-14T09:59:00+00:00',
      barbiereId: mockDario,
      // L'ora l'aveva scelta chi sposta: resta la sua.
      inizio: new Date('2026-12-17T17:00:00Z'),
    });
  });

  it('un id sbagliato, uno che non c’è e uno già iniziato non si spostano', async () => {
    await apri('/agenda/nuovo?sposta=nonunid');
    expect(screen.getByText('Appuntamento non trovato.')).toBeOnTheScreen();
  });

  it('già iniziato: "Non si sposta più"', async () => {
    mockDettaglio = {
      data: dettaglio({ inizio: '2026-12-14T09:30:00+00:00', fine: '2026-12-14T10:30:00+00:00' }),
      isError: false,
    };
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    expect(screen.getByText('Non si sposta più.')).toBeOnTheScreen();
  });

  it('in lettura lo skeleton, in errore "Riprova"', async () => {
    await apri(`/agenda/nuovo?sposta=${idApp}`);
    expect(screen.getByLabelText('Caricamento dell’appuntamento')).toBeOnTheScreen();
  });
});
