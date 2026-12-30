import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import MioAvviso from '@/app/i-tuoi-avvisi/[id]';
import MieiAvvisi from '@/app/i-tuoi-avvisi/index';
import ScelteAvvisi from '@/app/i-tuoi-avvisi/scelte';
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
  Link: ({ children }: { children: unknown }) => children,
  navigazione: { setParams: jest.fn() },
  useNavigation: () => jest.requireMock('expo-router').navigazione,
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
  adessoServer: () => mockAdesso,
}));
let mockAdesso = new Date('2026-12-09T10:00:00Z');

// Rifiutato dal server: non si riprova, quindi l'errore arriva subito.
const rifiuto = { code: '42501', message: 'giù' };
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
  mockAdesso = new Date('2026-12-09T10:00:00Z');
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
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Novità dal salone, 1 da leggere' }),
    );
    expect(screen.getByTestId('campanella-punto')).toBeOnTheScreen();
    expect(router.navigate).toHaveBeenCalledWith('/i-tuoi-avvisi');
  });

  it('se la lettura non riesce resta, senza punto', async () => {
    prepara({ 'rpc:miei_avvisi': { data: null, error: rifiuto } });
    await mostra(<Campanella />);
    await waitFor(() => expect(letture()).toBe(1));
    expect(screen.getByRole('button', { name: 'Novità dal salone' })).toBeOnTheScreen();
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
    prepara({ 'rpc:segna_avvisi_letti': { data: null, error: rifiuto } });
    await mostra(<MieiAvvisi />);
    await waitFor(() => expect(segnati()).toHaveLength(1));
    await act(async () => undefined);
    expect(segnati()).toHaveLength(1);
    expect(screen.getByText('Titolo 1')).toBeOnTheScreen();
  });

  it.each([
    [false, 'Qui trovi le offerte e gli auguri del salone, se vuoi riceverli.'],
    [true, 'Ancora nessuna novità. Qui trovi le offerte e gli auguri del salone.'],
  ])('vuoto, con le offerte accese = %s', async (consensoPromozioni, testo) => {
    righe = [];
    mockProfilo.mockReturnValue({ data: { consensoPromozioni }, isError: false });
    await mostra(<MieiAvvisi />);
    expect(await screen.findByText(testo)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('scegli-avvisi'));
    expect(router.push).toHaveBeenCalledWith('/i-tuoi-avvisi/scelte');
  });

  it('un errore si può riprovare', async () => {
    prepara({ 'rpc:miei_avvisi': { data: null, error: rifiuto } });
    await mostra(<MieiAvvisi />);
    expect(await screen.findByTestId('errore-avvisi')).toBeOnTheScreen();
  });

  it('a chi entra dopo sullo stesso telefono non si vedono gli avvisi di prima', async () => {
    const vista = await mostra(<MieiAvvisi />);
    await screen.findByText('Titolo 1');
    await vista.unmount();
    prepara({ 'rpc:miei_avvisi': () => ({ data: { avvisi: [avviso(B)] }, error: null }) });
    jest.mocked(useSessione).mockReturnValue({
      sessione: { user: { id: 'u2' } },
      caricamento: false,
      configurato: true,
    } as never);
    await mostra(<MieiAvvisi />);
    expect(screen.queryByText('Titolo 1')).toBeNull();
    expect(await screen.findByText('Titolo 2')).toBeOnTheScreen();
  });

  it('una rilettura fallita lascia in vista gli avvisi', async () => {
    await mostra(<MieiAvvisi />);
    await waitFor(() => expect(segnati()).toHaveLength(1));
    prepara({ 'rpc:miei_avvisi': { data: null, error: rifiuto } });
    await act(async () => cache.invalidateQueries());
    await waitFor(() => expect(letture()).toBe(1));
    expect(screen.getByText('Titolo 1')).toBeOnTheScreen();
    expect(screen.queryByTestId('errore-avvisi')).toBeNull();
  });

  it('se segnare non riesce la campanella resta accesa', async () => {
    prepara({ 'rpc:segna_avvisi_letti': { data: null, error: rifiuto } });
    await mostra(
      <>
        <Campanella />
        <MieiAvvisi />
      </>,
    );
    await waitFor(() => expect(segnati()).toHaveLength(1));
    await act(async () => undefined);
    expect(screen.getByTestId('campanella-punto')).toBeOnTheScreen();
  });

  it('una lettura partita prima di "segna letti" non riaccende la campanella', async () => {
    // "Segna letti" e la seconda lettura restano in sospeso finché il test non le libera.
    const letture: ((v: unknown) => void)[] = [];
    let segnato: (v: unknown) => void = () => undefined;
    const vecchia = { data: { avvisi: righe }, error: null };
    const rpc = jest.fn((nome: string) => {
      if (nome === 'segna_avvisi_letti') return new Promise((r) => (segnato = r));
      if (letture.length === 0) {
        letture.push(() => undefined);
        return Promise.resolve(vecchia);
      }
      return new Promise((r) => letture.push(r));
    });
    jest.mocked(supabase).mockReturnValue({ rpc } as never);
    await mostra(
      <>
        <Campanella />
        <MieiAvvisi />
      </>,
    );
    await screen.findByTestId('campanella-punto');
    await act(async () => void cache.invalidateQueries());
    await waitFor(() => expect(letture).toHaveLength(2));
    await act(async () => segnato({ data: null, error: null }));
    // Annullata, e rifatta dopo.
    await waitFor(() => expect(letture).toHaveLength(3));
    // TanStack Query avvisa le schermate un attimo dopo aver cambiato la cache.
    await waitFor(() => expect(screen.queryByTestId('campanella-punto')).toBeNull());
    await act(async () => {
      letture[1]?.(vecchia);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId('campanella-punto')).toBeNull();
  });

  it('lo sconto scade sullo schermo aperto quando nel salone passa mezzanotte', async () => {
    jest.useFakeTimers();
    try {
      mockAdesso = new Date('2026-12-09T22:59:30Z');
      righe = [avviso(A, { sconto_percento: 15, sconto_fino_al: '2026-12-09' })];
      await mostra(<MieiAvvisi />);
      await act(async () => jest.advanceTimersByTimeAsync(100));
      expect(screen.getByText('15% di sconto, fino al 9 dicembre')).toBeOnTheScreen();
      mockAdesso = new Date('2026-12-09T23:00:01Z');
      await act(async () => jest.advanceTimersByTimeAsync(61_000));
      expect(screen.getByText('Sconto scaduto')).toBeOnTheScreen();
      expect(screen.getByText('Ieri')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('lo screen reader non sente punti doppi', async () => {
    righe = [avviso(A, { titolo: 'Buon Natale!', testo: 'Ti aspettiamo.' })];
    await mostra(<MieiAvvisi />);
    expect(
      await screen.findByLabelText('Nuovo. Buon Natale! Ti aspettiamo. Oggi.'),
    ).toBeOnTheScreen();
  });

  it('il parametro del dettaglio, tornando qui, si toglie dall’indirizzo', async () => {
    await mostra(<MieiAvvisi />); // `id` è A, come dopo un `replace` dal dettaglio
    expect(jest.requireMock('expo-router').navigazione.setParams).toHaveBeenCalledWith({
      id: undefined,
    });
  });
});

describe('scelte', () => {
  it('mostra gli interruttori degli avvisi e la freccia torna indietro', async () => {
    mockProfilo.mockReturnValue({
      data: { consensoPromozioni: true, consensoAbitudini: false },
      isError: false,
    });
    await mostra(<ScelteAvvisi />);
    expect(screen.getByTestId('consenso')).toBeOnTheScreen();
    expect(screen.getByTestId('consenso-abitudini')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));
    expect(router.back).toHaveBeenCalled();
  });

  it('un profilo che non si legge offre "Riprova"', async () => {
    const refetch = jest.fn();
    mockProfilo.mockReturnValue({ data: undefined, isError: true, refetch });
    await mostra(<ScelteAvvisi />);
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('dettaglio', () => {
  it('mostra lo sconto valido e il pulsante scelto dal salone', async () => {
    righe = [avviso(A, { azione: 'prenota', sconto_percento: 15, sconto_fino_al: '2026-12-09' })];
    await mostra(<MioAvviso />);
    expect(await screen.findByText('15%')).toBeOnTheScreen();
    expect(
      screen.getByText('Mostra questa pagina in salone entro il 9 dicembre.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Prenota' }));
    expect(router.dismissTo).toHaveBeenCalledWith('/prenota');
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
    expect(await screen.findByText(/Non c’è più, o non è tra le tue/)).toBeOnTheScreen();
    // Appena letto: non si rilegge, e non gira a vuoto.
    await act(async () => undefined);
    expect(letture()).toBe(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Vedi le altre novità' }));
    expect(segnati()).toEqual([]);
  });

  it('aperto da una notifica con la cache vecchia rilegge una volta e lo trova', async () => {
    await mostra(<Campanella />);
    await screen.findByRole('button', { name: 'Novità dal salone, 1 da leggere' });
    righe = [avviso(ALTRUI), ...righe];
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: ALTRUI });
    await screen.unmount();
    await mostra(<MioAvviso />);
    expect(await screen.findByText('Testo 3')).toBeOnTheScreen();
    expect(letture()).toBe(2);
  });

  it('se anche rileggendo non c’è, si ferma', async () => {
    const vista = await mostra(<Campanella />);
    await screen.findByRole('button', { name: 'Novità dal salone, 1 da leggere' });
    await vista.unmount();
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: ALTRUI });
    await mostra(<MioAvviso />);
    expect(await screen.findByText(/Non c’è più, o non è tra le tue/)).toBeOnTheScreen();
    await act(async () => undefined);
    expect(letture()).toBe(2);
  });

  it('fuori vista non segna letto niente', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    await mostra(<MioAvviso />);
    expect(await screen.findByText('Testo 1')).toBeOnTheScreen();
    expect(segnati()).toEqual([]);
  });

  it('segna solo l’avviso aperto; una rilettura fallita lo lascia in vista', async () => {
    righe = [avviso(A), avviso(B)];
    await mostra(
      <>
        <Campanella />
        <MioAvviso />
      </>,
    );
    await waitFor(() => expect(segnati()).toEqual([{ ids: [A] }]));
    expect(
      await screen.findByRole('button', { name: 'Novità dal salone, 1 da leggere' }),
    ).toBeOnTheScreen();
    prepara({ 'rpc:miei_avvisi': { data: null, error: rifiuto } });
    await act(async () => cache.invalidateQueries());
    expect(screen.getByText('Testo 1')).toBeOnTheScreen();
  });

  it('"Guarda la vetrina" apre la vetrina', async () => {
    righe = [avviso(A, { azione: 'vetrina' })];
    await mostra(<MioAvviso />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Guarda la vetrina' }));
    expect(router.navigate).toHaveBeenCalledWith('/vetrina');
  });

  it('un indirizzo rovinato torna all’elenco', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '../x' });
    await mostra(<MioAvviso />);
    expect(router.dismissTo).toHaveBeenCalledWith('/i-tuoi-avvisi');
  });
});
