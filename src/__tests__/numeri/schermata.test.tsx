// "Numeri" con il router vero, la cache vera e il database finto.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Dimensions, StyleSheet } from 'react-native';

import * as Pagina from '@/app/(gestionale)/salone/numeri';
import { Testo } from '@/components/testo';
import { azzeraStatoRete, chiaviGestionale } from '@/lib/gestionale';

import { rispostaNumeri } from '@/aiuti-test/numeri';

type Risposta = { data: unknown; error: unknown };
type Richiesta = { periodo: string; giorno: string };

const mockRpc = jest.fn<Promise<Risposta>, [string, Richiesta]>();
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  supabase: () => ({ rpc: (nome: string, p: Richiesta) => mockRpc(nome, p) }),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
// Sabato 26 dicembre 2026, 11:30 a Roma.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-26T10:30:00Z'),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
let mockProprietario = true;
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => ({ stato: 'staff', ruolo: { proprietario: mockProprietario, barbiereId: 'b1' } }),
}));

let campi: Record<string, unknown>;
let client: QueryClient;
const mesi = Array.from({ length: 12 }, (_, i) => ({ mese: i + 1, appuntamenti: 1, prima: 0 }));
const risposta = (p: Richiesta): Risposta => ({
  data: rispostaNumeri({
    ...(p.periodo === 'anno' && { per_giorno: null, per_mese: mesi }),
    ...campi,
  }),
  error: null,
});

beforeEach(() => {
  azzeraStatoRete();
  mockProprietario = true;
  campi = {};
  mockRpc.mockReset().mockImplementation(async (_nome, p) => risposta(p));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => client.clear());

const apri = () =>
  renderRouter(
    {
      _layout: () => (
        <QueryClientProvider client={client}>
          <Slot />
        </QueryClientProvider>
      ),
      'salone/numeri': Pagina.default,
      'agenda/fine-giornata': () => <Testo>Chi è venuto</Testo>,
      index: () => <Testo>Altrove</Testo>,
      salone: () => <Testo>Altrove</Testo>,
    },
    { initialUrl: '/salone/numeri' },
  );
const richieste = () => mockRpc.mock.calls.map(([, p]) => `${p.periodo} ${p.giorno}`);
const premi = (id: string) => fireEvent.press(screen.getByTestId(id));

it('mostra le quattro tessere, le barre e con che cosa si confronta', async () => {
  await apri();
  expect(await screen.findByLabelText('42 appuntamenti, 12 in più')).toBeOnTheScreen();
  expect(screen.getByLabelText('5 clienti nuovi, 1 in meno')).toBeOnTheScreen();
  expect(screen.getByLabelText('2 non venuti, 5% su 37, Come prima')).toBeOnTheScreen();
  expect(screen.getByLabelText('3 carte completate, 1 sconto usato, 3 in più')).toBeOnTheScreen();
  expect(screen.getByTestId('numeri-confronto')).toHaveTextContent(
    'Confronto con la settimana prima, fino alla stessa ora.',
  );
  // Ogni barra si legge da sola.
  expect(screen.getByLabelText('Sabato, 15 appuntamenti')).toBeOnTheScreen();
  expect(screen.getByLabelText('Altri, 17 appuntamenti')).toBeOnTheScreen();
  expect(screen.queryByText('Barba')).toBeNull();
  expect(screen.getByText(/gli incassi non sono/)).toBeOnTheScreen();
  expect(richieste()).toEqual(['settimana 2026-12-21']);
});

it('non dice quanto ha lavorato ognuno, nemmeno se la risposta lo portasse (art. 4)', async () => {
  campi = { per_barbiere: [{ barbiere_id: 'b2', nome: 'Dario', appuntamenti: 1, prima: 12 }] };
  await apri();
  await screen.findByTestId('numeri-appuntamenti');
  expect(screen.queryByText('Per barbiere')).toBeNull();
  expect(screen.queryByText('Dario')).toBeNull();
});

it.each([
  // Due tessere per riga su un telefono piccolo spezzavano "1.748" e "Appuntamenti".
  [320, 'column'],
  [390, 'row'],
] as const)('larga %d le tessere vanno in %s', async (width, flexDirection) => {
  const vera = Dimensions.get('window');
  Dimensions.set({ window: { ...vera, width, fontScale: 1 }, screen: vera });
  try {
    await apri();
    const tessera = await screen.findByTestId('numeri-appuntamenti');
    const cella = tessera.parent;
    expect(cella?.parent).toHaveStyle({ flexDirection });
    // Una sotto l'altra ogni tessera è alta quanto serve: con `flex: 1` l'ultima riga si tagliava.
    expect(StyleSheet.flatten(cella?.props.style)?.flex).toBe(
      flexDirection === 'row' ? 1 : undefined,
    );
  } finally {
    await act(async () => Dimensions.set({ window: vera, screen: vera }));
  }
});

it('porta alla fine giornata finché c’è da confermare', async () => {
  await apri();
  await screen.findByText('4 appuntamenti da confermare');
  await premi('numeri-da-confermare');
  expect(await screen.findByText('Chi è venuto')).toBeOnTheScreen();
});

it('non va oltre oggi né prima del primo appuntamento', async () => {
  campi = { primo_giorno: '2026-12-16' };
  await apri();
  await screen.findByTestId('numeri-appuntamenti');
  expect(screen.getByTestId('numeri-dopo')).toBeDisabled();
  await premi('numeri-prima');
  await screen.findByTestId('numeri-appuntamenti');
  expect(screen.getByTestId('numeri-periodo')).toHaveTextContent('14 – 20 dicembre');
  expect(screen.getByTestId('numeri-prima')).toBeDisabled();
  expect(screen.getByTestId('numeri-dopo')).toBeEnabled();
});

it('frecce veloci: vince l’ultimo periodo e mai i numeri di un altro sotto il suo titolo', async () => {
  await apri();
  await screen.findByTestId('numeri-appuntamenti');
  const inAttesa = new Map<string, (r: Risposta) => void>();
  mockRpc.mockImplementation((_n, p) => new Promise((ok) => inAttesa.set(p.giorno, ok)));
  await premi('numeri-prima');
  await premi('numeri-prima');
  expect(screen.getByTestId('numeri-periodo')).toHaveTextContent('7 – 13 dicembre');
  expect(screen.queryByTestId('numeri-appuntamenti')).toBeNull();
  const con = (appuntamenti: number): Risposta => ({
    data: rispostaNumeri({
      totali: { ...(rispostaNumeri().totali as object), appuntamenti },
    }),
    error: null,
  });
  await act(async () => inAttesa.get('2026-12-07')?.(con(7)));
  await act(async () => inAttesa.get('2026-12-14')?.(con(14)));
  expect(await screen.findByTestId('numeri-appuntamenti')).toHaveTextContent(/^7A/);
});

it('l’anno sul telefono è a barre, una per mese, e tiene il periodo scelto', async () => {
  await apri();
  await screen.findByTestId('numeri-appuntamenti');
  await premi('numeri-prima');
  await premi('segmento-anno');
  expect(await screen.findByLabelText('Dicembre, 1 appuntamento')).toBeOnTheScreen();
  expect(screen.getByTestId('numeri-periodo')).toHaveTextContent('2026');
  expect(richieste().at(-1)).toBe('anno 2026-01-01');
  expect(screen.getByText('Per mese')).toBeOnTheScreen();
});

it('i primi tre mesi avvisa sui clienti nuovi, dopo no', async () => {
  campi = { primo_giorno: '2026-11-02' };
  await apri();
  expect(await screen.findByText(/primi tre mesi con l’app/)).toBeOnTheScreen();
});

it('un periodo vuoto lo dice, senza grafici a zero', async () => {
  const zero = Object.fromEntries(
    Object.keys(rispostaNumeri().totali as object).map((k) => [k, 0]),
  );
  campi = { totali: zero, confronto: null, per_servizio: [], primo_giorno: null };
  await apri();
  expect(await screen.findByText('Nessun appuntamento in questo periodo.')).toBeOnTheScreen();
  expect(screen.getByLabelText('0 non venuti')).toBeOnTheScreen();
  expect(screen.queryByTestId('numeri-colonne')).toBeNull();
  expect(screen.getByTestId('numeri-prima')).toBeDisabled();
});

it('se non si legge offre "Riprova"', async () => {
  mockRpc.mockImplementation(async () => ({ data: null, error: { code: 'P0001', hint: 'boh' } }));
  await apri();
  await screen.findByTestId('numeri-errore');
  mockRpc.mockImplementation(async (_n, p) => risposta(p));
  await fireEvent.press(screen.getByText('Riprova'));
  expect(await screen.findByTestId('numeri-appuntamenti')).toBeOnTheScreen();
});

it('si rilegge quando cambia l’agenda, e una rilettura fallita tiene i numeri di prima', async () => {
  await apri();
  await screen.findByTestId('numeri-appuntamenti');
  mockRpc.mockImplementation(async () => ({ data: null, error: { code: 'P0001' } }));
  await act(() => client.invalidateQueries({ queryKey: chiaviGestionale.agende('u1') }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
  expect(await screen.findByText(/Dati non aggiornati/)).toBeOnTheScreen();
  expect(screen.getByTestId('numeri-appuntamenti')).toBeOnTheScreen();
});

it('il barbiere non li vede e non parte nessuna richiesta', async () => {
  mockProprietario = false;
  await apri();
  expect(screen.queryByTestId('numeri')).toBeNull();
  expect(mockRpc).not.toHaveBeenCalled();
});
