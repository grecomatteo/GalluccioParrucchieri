// "I nostri lavori" e la foto intera con il database finto: filtri, pagine, errori, foto tolta.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import LavoroIntero from '@/app/lavori/[id]';
import Lavori from '@/app/lavori/index';
import { creaClientDati } from '@/lib/dati/client';
import { supabase } from '@/lib/supabase';

const mockParametri: { id?: string } = {};
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => mockParametri,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: null, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const ID = '1a000001-0000-4000-8000-000000000001';
const ANDREA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const riga = (id: string, altro: Record<string, unknown> = {}) => ({
  id,
  file: 'lavori/a.webp',
  copertina: null,
  larghezza: 1000,
  altezza: 1000,
  categoria: 'Sfumature',
  barbiere_id: ANDREA,
  barbiere: 'Andrea',
  creato_il: '2026-12-12T10:00:00Z',
  ...altro,
});
const pagina = (lavori: unknown[], dopo: unknown = null) => ({
  lavori,
  dopo,
  categorie: [
    { id: 'c1', nome: 'Sfumature' },
    { id: 'c2', nome: 'Barba' },
  ],
  barbieri: [
    { id: ANDREA, nome: 'Andrea' },
    { id: 'b2', nome: 'Dario' },
  ],
});

type Argomenti = { categoria?: string; barbiere?: string; dopo?: unknown };
const elenco = jest.fn<Promise<{ data: unknown; error: unknown }>, [Argomenti]>();
const singolo = jest.fn<Promise<{ data: unknown; error: unknown }>, []>();
beforeEach(() => {
  jest.clearAllMocks();
  delete mockParametri.id;
  elenco.mockImplementation(async () => ({ data: pagina([riga(ID)]), error: null }));
  singolo.mockImplementation(async () => ({ data: null, error: null }));
  jest.mocked(supabase).mockReturnValue({
    rpc: (nome: string, argomenti: Argomenti) =>
      nome === 'elenco_lavori' ? elenco(argomenti) : new Promise(() => undefined),
    from: (tabella: string) => {
      const tipi = Promise.resolve({ data: [{ id: 'c2', nome: 'Barba' }], error: null });
      const c = {
        select: () => c,
        eq: () => (tabella === 'categorie' ? tipi : c),
        limit: () => c,
        maybeSingle: singolo,
      };
      return c;
    },
  } as never);
});

const monta = (pagina: React.ReactElement) => {
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } });
  return render(<QueryClientProvider client={client}>{pagina}</QueryClientProvider>);
};
const scorri = (y: number) =>
  fireEvent.scroll(screen.getByTestId('lavori-scorre'), {
    nativeEvent: {
      contentOffset: { x: 0, y },
      layoutMeasurement: { width: 390, height: 800 },
      contentSize: { width: 390, height: 9000 },
    },
  });
const misura = (altezza: number) =>
  fireEvent(screen.getByTestId('griglia-lavori'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 200, width: 350, height: altezza } },
  });

describe('elenco', () => {
  it('sagome, poi le foto con il loro nome; un tocco apre la foto', async () => {
    // La risposta aspetta: su una macchina lenta arriverebbe prima di guardare le sagome.
    let arriva: (v: { data: unknown; error: null }) => void = () => undefined;
    elenco.mockImplementation(() => new Promise((r) => (arriva = r)));
    await monta(<Lavori />);
    expect(screen.getByTestId('attesa-lavori')).toBeOnTheScreen();
    await act(async () => arriva({ data: pagina([riga(ID)]), error: null }));
    const foto = await screen.findByRole('link', { name: /Sfumature, Andrea/ });
    await fireEvent.press(foto);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/lavori/[id]', params: { id: ID } });
  });

  it('il filtro per barbiere cambia le foto e il pulsante; "Tutti i barbieri" lo toglie', async () => {
    await monta(<Lavori />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Andrea' }));
    await waitFor(() => expect(elenco).toHaveBeenLastCalledWith({ barbiere: ANDREA }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Prenota con Andrea' }));
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/prenota',
      params: { barbiere: ANDREA },
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Tutti i barbieri' }));
    expect(screen.getByRole('button', { name: 'Prenota un taglio' })).toBeOnTheScreen();
  });

  it('cambiando filtro durante la lettura restano i filtri e vince l’ultimo', async () => {
    await monta(<Lavori />);
    await screen.findByTestId(`lavoro-${ID}`);
    let lenta: (v: { data: unknown; error: null }) => void = () => undefined;
    elenco.mockImplementationOnce(() => new Promise((r) => (lenta = r)));
    await fireEvent.press(screen.getByRole('radio', { name: 'Sfumature' }));
    expect(screen.getByTestId('attesa-lavori')).toBeOnTheScreen();
    elenco.mockImplementationOnce(async () => ({ data: pagina([riga('barba')]), error: null }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Barba' }));
    expect(await screen.findByTestId('lavoro-barba')).toBeOnTheScreen();
    await act(async () => lenta({ data: pagina([riga('vecchia')]), error: null }));
    expect(screen.queryByTestId('lavoro-vecchia')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Barba' })).toBeChecked();
  });

  it('vicino al fondo chiede le altre una volta; un errore aspetta "Riprova"', async () => {
    elenco.mockImplementation(async ({ dopo }) =>
      dopo
        ? { data: null, error: new Error('rete') }
        : { data: pagina([riga(ID)], { t: 1 }), error: null },
    );
    await monta(<Lavori />);
    await screen.findByTestId(`lavoro-${ID}`);
    expect(elenco).toHaveBeenCalledTimes(1);
    await misura(6000);
    expect(elenco).toHaveBeenCalledTimes(1);
    await scorri(5000);
    expect(await screen.findByTestId('errore-altri-lavori')).toBeOnTheScreen();
    await scorri(5400);
    expect(elenco).toHaveBeenCalledTimes(2);
    expect(elenco).toHaveBeenLastCalledWith({ dopo: { t: 1 } });
    elenco.mockImplementation(async () => ({ data: pagina([riga('due')]), error: null }));
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    await waitFor(() => expect(screen.queryByTestId('errore-altri-lavori')).toBeNull());
    await scorri(0);
    expect(await screen.findByTestId('lavoro-due')).toBeOnTheScreen();
  });

  it('di tante foto disegna solo quelle in vista', async () => {
    const tante = Array.from({ length: 200 }, (_, n) => riga(`f${n}`));
    elenco.mockImplementation(async () => ({ data: pagina(tante), error: null }));
    await monta(<Lavori />);
    await screen.findByTestId('lavoro-f0');
    await misura(17000);
    expect(screen.getAllByRole('link').length).toBeLessThan(40);
    await scorri(8000);
    expect(screen.queryByTestId('lavoro-f0')).toBeNull();
    expect(screen.getAllByRole('link').length).toBeLessThan(50);
  });

  it('errore con "Riprova"; senza foto lo dice', async () => {
    elenco.mockImplementationOnce(async () => ({ data: null, error: new Error('rete') }));
    await monta(<Lavori />);
    await screen.findByTestId('errore-lavori');
    elenco.mockImplementation(async () => ({
      data: { lavori: [], dopo: null, categorie: [], barbieri: [] },
      error: null,
    }));
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByText('Le prime foto arrivano presto.')).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('un filtro rimasto senza foto si può togliere', async () => {
    elenco.mockImplementation(async ({ categoria }) => ({
      data: categoria
        ? { lavori: [], dopo: null, categorie: [], barbieri: [] }
        : pagina([riga(ID)]),
      error: null,
    }));
    await monta(<Lavori />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Barba' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Vedi tutti' }));
    expect(await screen.findByTestId(`lavoro-${ID}`)).toBeOnTheScreen();
  });
});

describe('foto intera', () => {
  const intera = (altro: Record<string, unknown> = {}) => ({
    data: {
      ...riga(ID),
      categoria_id: 'c2',
      barbieri: { id: ANDREA, nome: 'Andrea', attivo: true },
      ...altro,
    },
    error: null,
  });

  it('dice tipo e barbiere e porta a prenotare con lui', async () => {
    mockParametri.id = ID;
    singolo.mockImplementation(async () => intera());
    await monta(<LavoroIntero />);
    expect(await screen.findByRole('image', { name: /Barba, Andrea/ })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Prenota con Andrea' }));
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/prenota',
      params: { barbiere: ANDREA },
    });
  });

  it('un barbiere che non c’è più non si propone', async () => {
    mockParametri.id = ID;
    singolo.mockImplementation(async () =>
      intera({ barbieri: { id: ANDREA, nome: 'Andrea', attivo: false } }),
    );
    await monta(<LavoroIntero />);
    expect(await screen.findByRole('button', { name: 'Prenota un taglio' })).toBeOnTheScreen();
    expect(screen.queryByText(/Andrea/)).toBeNull();
  });

  it('una foto tolta non si trova più', async () => {
    mockParametri.id = ID;
    await monta(<LavoroIntero />);
    expect(await screen.findByText('Questa foto non c’è più.')).toBeOnTheScreen();
  });

  it('una foto scoperta come tolta sparisce anche dall’elenco già letto', async () => {
    mockParametri.id = ID;
    elenco.mockImplementation(async () => ({
      data: pagina([riga(ID), riga('altra')]),
      error: null,
    }));
    let rispondi: (v: { data: null; error: null }) => void = () => undefined;
    singolo.mockImplementation(() => new Promise((r) => (rispondi = r)));
    const client = creaClientDati();
    const con = (figli: React.ReactElement) => (
      <QueryClientProvider client={client}>{figli}</QueryClientProvider>
    );
    const { rerender } = await render(con(<Lavori />));
    await screen.findByTestId(`lavoro-${ID}`);
    await rerender(
      con(
        <>
          <Lavori />
          <LavoroIntero />
        </>,
      ),
    );
    await act(async () => rispondi({ data: null, error: null }));
    expect(await screen.findByText('Questa foto non c’è più.')).toBeOnTheScreen();
    expect(screen.queryByTestId(`lavoro-${ID}`)).toBeNull();
    expect(screen.getByTestId('lavoro-altra')).toBeOnTheScreen();
  });

  it('un id inventato non chiede niente al database', async () => {
    mockParametri.id = '1 or 1=1';
    await monta(<LavoroIntero />);
    expect(screen.getByText('Questa foto non c’è più.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Vedi le altre' }));
    expect(router.back).toHaveBeenCalled();
    expect(elenco).not.toHaveBeenCalled();
  });

  it('senza rete propone di riprovare', async () => {
    mockParametri.id = ID;
    singolo.mockImplementationOnce(async () => ({ data: null, error: new Error('rete') }));
    singolo.mockImplementationOnce(async () => intera());
    await monta(<LavoroIntero />);
    await screen.findByTestId('errore-lavoro');
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByTestId('lavoro')).toBeOnTheScreen();
  });
});
