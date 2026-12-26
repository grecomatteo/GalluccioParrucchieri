import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import MioAvviso from '@/app/i-tuoi-avvisi/[id]';
import MieiAvvisi from '@/app/i-tuoi-avvisi/index';
import { Campanella } from '@/components/miei-avvisi/campanella';
import { creaClientDati } from '@/lib/dati/client';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    dismissTo: jest.fn(),
    canDismiss: jest.fn(() => true),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: jest.fn(() => true),
  useFocusEffect: (effetto: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effetto, [effetto]),
  useRouter: () => jest.requireMock('expo-router').router,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
const mockProfilo = jest.fn();
jest.mock('@/lib/profilo', () => ({
  ...jest.requireActual('@/lib/profilo'),
  useProfilo: () => mockProfilo(),
}));
// L'ora del server, 9 dicembre 2026: quella del telefono non conta.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-09T10:00:00Z'),
}));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ALTRUI = '33333333-3333-4333-8333-333333333333';
const avviso = (id: string, p: Record<string, unknown> = {}) => ({
  id,
  tipo: 'avviso',
  titolo: `Titolo ${id[0]}`,
  testo: `Testo ${id[0]}`,
  azione: null,
  sconto_percento: null,
  sconto_fino_al: null,
  creato_il: '2026-12-09T09:00:00+00:00',
  letto: false,
  ...p,
});

let righe: unknown[] = [];
let cache: QueryClient;
let chiamate: ReturnType<typeof clientFinto>['chiamate'];
function prepara(altro: Record<string, Risposta> = {}) {
  const finto = clientFinto({
    'rpc:miei_avvisi': () => ({ data: { avvisi: righe }, error: null }),
    'rpc:segna_avvisi_letti': { data: null, error: null },
    ...altro,
  });
  chiamate = finto.chiamate;
  jest.mocked(supabase).mockReturnValue(finto.client);
}
const segnati = () =>
  chiamate.filter((c) => c.tabella === 'rpc:segna_avvisi_letti').map((c) => c.argomenti[0]);
const letture = () => chiamate.filter((c) => c.tabella === 'rpc:miei_avvisi').length;
const mostra = (e: ReactElement) =>
  render(<QueryClientProvider client={cache}>{e}</QueryClientProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  cache = creaClientDati();
  cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retry: false } });
  righe = [avviso(A), avviso(B, { letto: true, creato_il: '2026-12-08T09:00:00+00:00' })];
  jest.mocked(useIsFocused).mockReturnValue(true);
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: A });
  jest.mocked(useSessione).mockReturnValue({
    sessione: { user: { id: 'u1' } },
    caricamento: false,
    configurato: true,
  } as never);
  mockProfilo.mockReturnValue({ data: { consensoPromozioni: true }, isError: false });
  prepara();
});
afterEach(() => cache.clear());

describe('campanella', () => {
  it('dice quanti sono da leggere e porta all’elenco', async () => {
    await mostra(<Campanella />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Avvisi, 1 da leggere' }));
    expect(screen.getByTestId('campanella-punto')).toBeOnTheScreen();
    expect(router.navigate).toHaveBeenCalledWith('/i-tuoi-avvisi');
  });

  it('se la lettura non riesce resta, senza punto', async () => {
    prepara({ 'rpc:miei_avvisi': { data: null, error: new Error('giù') } });
    await mostra(<Campanella />);
    await waitFor(() => expect(letture()).toBe(1));
    expect(screen.getByRole('button', { name: 'Avvisi' })).toBeOnTheScreen();
    expect(screen.queryByTestId('campanella-punto')).toBeNull();
  });
});

describe('elenco', () => {
  it('segna letti quelli mostrati, spegne la campanella e tiene segnati i nuovi', async () => {
    await mostra(
      <>
        <Campanella />
        <MieiAvvisi />
      </>,
    );
    expect(await screen.findByTestId(`nuovo-${A}`)).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('campanella-punto')).toBeNull());
    expect(segnati()).toEqual([{ ids: [A] }]);
    expect(screen.getByTestId(`nuovo-${A}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`nuovo-${B}`)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Nuovo\. Titolo 1/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/i-tuoi-avvisi/[id]',
      params: { id: A },
    });
  });

  it('un avviso arrivato dopo si segna solo quando compare', async () => {
    await mostra(<MieiAvvisi />);
    await waitFor(() => expect(segnati()).toEqual([{ ids: [A] }]));
    righe = [avviso(ALTRUI), avviso(A, { letto: true })];
    expect(segnati()).toHaveLength(1);
    await act(async () => cache.invalidateQueries());
    expect(await screen.findByTestId(`nuovo-${ALTRUI}`)).toBeOnTheScreen();
    await waitFor(() => expect(segnati()).toEqual([{ ids: [A] }, { ids: [ALTRUI] }]));
  });

  it('sotto un dettaglio non segna niente: nessuno lo sta guardando', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    await mostra(<MieiAvvisi />);
    expect(await screen.findByText('Titolo 1')).toBeOnTheScreen();
    expect(segnati()).toEqual([]);
  });

  it('se segnare non riesce non insiste e non dà errore', async () => {
    prepara({ 'rpc:segna_avvisi_letti': { data: null, error: new Error('giù') } });
    await mostra(<MieiAvvisi />);
    await waitFor(() => expect(segnati()).toHaveLength(1));
    await act(async () => undefined);
    expect(segnati()).toHaveLength(1);
    expect(screen.getByText('Titolo 1')).toBeOnTheScreen();
  });

  it.each([
    [false, 'Qui trovi offerte e sorprese del salone, se vuoi riceverle.'],
    [true, 'Ancora nessun avviso.'],
  ])('vuoto, con le offerte accese = %s', async (consensoPromozioni, testo) => {
    righe = [];
    mockProfilo.mockReturnValue({ data: { consensoPromozioni }, isError: false });
    await mostra(<MieiAvvisi />);
    expect(await screen.findByText(testo)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('scegli-avvisi'));
    expect(router.push).toHaveBeenCalledWith('/profilo/notifiche');
  });

  it('un errore si può riprovare', async () => {
    prepara({ 'rpc:miei_avvisi': { data: null, error: new Error('giù') } });
    await mostra(<MieiAvvisi />);
    expect(await screen.findByTestId('errore-avvisi')).toBeOnTheScreen();
  });

  it('dopo l’uscita gli avvisi di prima non si vedono', async () => {
    await mostra(<MieiAvvisi />);
    await screen.findByText('Titolo 1');
    jest
      .mocked(useSessione)
      .mockReturnValue({ sessione: null, caricamento: false, configurato: true } as never);
    await screen.unmount();
    await mostra(<MieiAvvisi />);
    expect(screen.queryByText('Titolo 1')).toBeNull();
  });
});

describe('dettaglio', () => {
  it('mostra lo sconto valido e il pulsante scelto dal salone', async () => {
    righe = [avviso(A, { azione: 'prenota', sconto_percento: 15, sconto_fino_al: '2026-12-09' })];
    await mostra(<MioAvviso />);
    expect(await screen.findByText('15%')).toBeOnTheScreen();
    expect(
      screen.getByText('Mostra questo avviso in salone entro il 9 dicembre.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Prenota' }));
    expect(router.navigate).toHaveBeenCalledWith('/prenota');
    expect(segnati()).toEqual([{ ids: [A] }]);
  });

  it('uno sconto scaduto per il server non si mostra come valido', async () => {
    righe = [avviso(A, { sconto_percento: 15, sconto_fino_al: '2026-12-08' })];
    await mostra(<MioAvviso />);
    expect(
      await screen.findByText('Lo sconto del 15% valeva fino all’8 dicembre.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('sconto-valido')).toBeNull();
  });

  it('un avviso di un altro account non c’è, e non si segna', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: ALTRUI });
    await mostra(<MioAvviso />);
    expect(await screen.findByText(/Questo avviso non c’è più/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'I tuoi avvisi' }));
    expect(segnati()).toEqual([]);
  });

  it('aperto da una notifica con la cache vecchia rilegge una volta e lo trova', async () => {
    await mostra(<Campanella />);
    await screen.findByRole('button', { name: 'Avvisi, 1 da leggere' });
    righe = [avviso(ALTRUI), ...righe];
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: ALTRUI });
    await screen.unmount();
    await mostra(<MioAvviso />);
    expect(await screen.findByText('Testo 3')).toBeOnTheScreen();
    expect(letture()).toBe(2);
  });

  it('un indirizzo rovinato torna all’elenco', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '../x' });
    await mostra(<MioAvviso />);
    expect(router.replace).toHaveBeenCalledWith('/i-tuoi-avvisi');
  });
});
