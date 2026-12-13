// La schermata dell'agenda con il router vero: giorno e barbiere nell'indirizzo, frecce, "Oggi",
// striscia dei giorni, pillole dei barbieri, colonne affiancate su schermo largo, caricamento,
// errore, giorno chiuso, dati non aggiornati.
import { Slot } from 'expo-router';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as Agenda from '@/app/(gestionale)/agenda/index';
import { daJsonAgenda, type Agenda as DatiAgenda } from '@/lib/gestionale';
import type { Fascia } from '@/theme';

type Lettura = {
  data?: DatiAgenda;
  isError: boolean;
  refetch: jest.Mock;
};

const mockRichieste: unknown[] = [];
let mockLettura: (dal: string) => Lettura = () => ({ isError: false, refetch: jest.fn() });
let mockSoloLettura = false;
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useAgenda: (r: { dal: string } | null) => {
    mockRichieste.push(r);
    return r ? mockLettura(r.dal) : { isError: false, refetch: jest.fn() };
  },
  useSoloLettura: () => mockSoloLettura,
}));
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  // Giovedì 10 dicembre 2026, 11:40 a Roma.
  adessoServer: () => new Date('2026-12-10T10:40:00Z'),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => ({ stato: 'staff', ruolo: { proprietario: false, barbiereId: 'b2' } }),
}));
const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

function app(id: string, barbiere: string, inizio: string, fine: string, cliente: string) {
  return {
    id,
    barbiere_id: barbiere,
    servizio_id: 's1',
    servizio: 'Taglio',
    inizio,
    fine,
    stato: 'prenotato',
    cliente,
    tipo_cliente: 'app',
    fuori_orario: false,
    serie_id: null,
  };
}

function agendaDel(dal: string, chiuso = false) {
  return daJsonAgenda({
    dal,
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    barbieri: [
      { id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true },
      { id: 'b2', nome: 'Dario', foto_percorso: null, ordine: 2, attivo: true },
    ],
    appuntamenti: chiuso
      ? []
      : [
          app('a1', 'b1', `${dal}T09:00:00Z`, `${dal}T09:30:00Z`, 'Luca B.'),
          app('a2', 'b2', `${dal}T10:30:00Z`, `${dal}T11:00:00Z`, 'Paolo G.'),
        ],
    fasce: chiuso
      ? []
      : [
          { barbiere_id: 'b1', giorno: dal, inizio: '09:00:00', fine: '13:00:00' },
          { barbiere_id: 'b2', giorno: dal, inizio: '09:00:00', fine: '19:00:00' },
        ],
    chiusure: [],
    liberi: [{ barbiere_id: 'b1', inizio: `${dal}T14:00:00Z` }],
  });
}

// Come nel layout di base dell'app: i gesti (scorrimento tra i giorni) vogliono la radice.
function Radice() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Slot />
    </GestureHandlerRootView>
  );
}

const rotte = {
  _layout: Radice,
  '(gestionale)/agenda/_layout': LayoutAgenda,
  '(gestionale)/agenda/index': Agenda,
};

beforeEach(() => {
  mockFascia.mockReturnValue('compatta');
  mockSoloLettura = false;
  mockRichieste.length = 0;
  mockLettura = (dal) => ({ data: agendaDel(dal), isError: false, refetch: jest.fn() });
});

describe('agenda, vista Giorno', () => {
  it('si apre su oggi nel fuso del salone, con il mio barbiere', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByText('Oggi · Giovedì 10 dicembre')).toBeOnTheScreen();
    expect(screen.getByText('2 appuntamenti')).toBeOnTheScreen();
    expect(mockRichieste).toContainEqual({ dal: '2026-12-10' });
    // Sul telefono una colonna sola: quella del barbiere che usa l'app.
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a1')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Dario' })).toBeChecked();
    // Oggi: la linea dell'ora e il blocco in corso.
    expect(screen.getByLabelText('Adesso, 11:40')).toBeTruthy();
    expect(screen.getByLabelText('Paolo G., Taglio, dall’11:30 alle 12:00, in corso')).toBeTruthy();
  });

  it('la pillola di un altro barbiere cambia colonna e indirizzo', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Luigi' }));
    expect(screen).toHaveSearchParams({ barbiere: 'b1' });
    expect(screen.getByTestId('blocco-a1')).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a2')).toBeNull();
  });

  it('frecce, striscia dei giorni e "Oggi" cambiano il giorno nell indirizzo', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('button', { name: 'Giorno dopo' }));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-11' });
    expect(screen.getByText('Venerdì 11 dicembre')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Lunedì 7 dicembre' }));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-07' });

    await fireEvent.press(screen.getByTestId('agenda-oggi'));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-10' });
    expect(screen.queryByTestId('agenda-oggi')).toBeNull();
  });

  it('un giorno scritto male nell indirizzo apre oggi, senza chiederlo al server', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?giorno=2026-02-31' });
    expect(mockRichieste).not.toContainEqual({ dal: '2026-02-31' });
    expect(screen.getByText('Oggi · Giovedì 10 dicembre')).toBeOnTheScreen();
  });

  it('su schermo largo una colonna per barbiere con "libero alle"', async () => {
    mockFascia.mockReturnValue('larga');
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByTestId('blocco-a1')).toBeOnTheScreen();
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
    expect(screen.getByText('1 oggi · libero alle 15:00')).toBeOnTheScreen();
    expect(screen.queryByRole('radiogroup', { name: 'Barbiere' })).toBeNull();
  });

  it('mentre legge mostra lo skeleton, mai la griglia di un altro giorno', async () => {
    // Il segnaposto della lettura di ieri non vale per oggi.
    mockLettura = () => ({ data: agendaDel('2026-12-09'), isError: false, refetch: jest.fn() });
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByLabelText("Caricamento dell'agenda")).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a1')).toBeNull();
  });

  it('errore di lettura: "Riprova" rilegge', async () => {
    const refetch = jest.fn();
    mockLettura = () => ({ isError: true, refetch });
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('giorno senza orari né appuntamenti: il salone è chiuso', async () => {
    mockLettura = (dal) => ({ data: agendaDel(dal, true), isError: false, refetch: jest.fn() });
    await renderRouter(rotte, { initialUrl: '/agenda?giorno=2026-12-13' });
    expect(screen.getByTestId('agenda-chiuso')).toBeOnTheScreen();
    expect(screen.getByText('0 appuntamenti')).toBeOnTheScreen();
  });

  it('senza rete: dati vecchi con l avviso', async () => {
    mockSoloLettura = true;
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByText(/Dati non aggiornati/)).toBeOnTheScreen();
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
  });
});
