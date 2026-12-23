// Avvisi su Telegram, i tempi della schermata (revisione finale della tappa 3): la pagina smette di
// rileggersi quando la chat è collegata o quando il link scade (14 minuti). Con i timer finti di
// Jest, in un file a parte: il client dei dati e React restano legati ai timer finti anche dopo il
// test, e i test con i timer veri dello stesso file non vedrebbero più la pagina.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import AvvisiTelegram from '@/app/(gestionale)/salone/avvisi';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete } from '@/lib/gestionale';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useNavigation: () => ({ isFocused: jest.fn(() => true) }),
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u-luigi', email: 'luigi@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const codice = 'ab'.repeat(16);
const bot = 'GalluccioAllarmiBot';
const clienti: QueryClient[] = [];

function backend(stati: unknown[]) {
  let lettura = 0;
  const finto = clientFinto({
    'rpc:avvisi_telegram': (() => ({
      data: stati[Math.min(lettura++, stati.length - 1)],
      error: null,
    })) as never,
    'rpc:collega_avvisi_telegram': { data: { bot, codice }, error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

async function apri() {
  const client = creaClientDati();
  clienti.push(client);
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(
    <QueryClientProvider client={client}>
      <AvvisiTelegram />
    </QueryClientProvider>,
  );
}

// Fa passare il tempo dentro act: niente findBy con i timer finti, che aprirebbe un secondo act.
async function avanza(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

const rpc = (finto: ReturnType<typeof backend>, nome: string) =>
  finto.chiamate.filter((c) => c.tabella === `rpc:${nome}`).length;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  azzeraStatoRete();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: true, barbiereId: null },
  } as StatoRuolo);
});
afterEach(() => {
  for (const c of clienti.splice(0)) c.clear();
  jest.useRealTimers();
});

describe('schermata Avvisi su Telegram, tempi', () => {
  it('collegata la chat, la pagina smette di rileggersi', async () => {
    const finto = backend([
      { bot, collegato_il: null },
      { bot, collegato_il: '2026-12-15T13:00:00Z' },
    ]);
    await apri();
    await avanza(10);
    await fireEvent.press(screen.getByTestId('collega-telegram'));
    await avanza(3500);
    expect(screen.getByTestId('avvisi-collegati')).toBeTruthy();
    const letture = rpc(finto, 'avvisi_telegram');
    await avanza(30_000);
    expect(rpc(finto, 'avvisi_telegram')).toBe(letture);
  });

  it('dopo 14 minuti senza collegamento smette di rileggersi e dice che il link è scaduto', async () => {
    const finto = backend([{ bot, collegato_il: null }]);
    await apri();
    await avanza(10);
    await fireEvent.press(screen.getByTestId('collega-telegram'));
    await avanza(14 * 60 * 1000 + 100);
    expect(screen.getByText(/Il link per Telegram è scaduto/)).toBeTruthy();
    expect(screen.getByText('Collega Telegram')).toBeTruthy();
    const letture = rpc(finto, 'avvisi_telegram');
    await avanza(60_000);
    expect(rpc(finto, 'avvisi_telegram')).toBe(letture);
    // Collega di nuovo: codice nuovo, l'avviso dello scaduto sparisce.
    await fireEvent.press(screen.getByTestId('collega-telegram'));
    await avanza(10);
    expect(rpc(finto, 'collega_avvisi_telegram')).toBe(2);
    expect(screen.queryByText(/Il link per Telegram è scaduto/)).toBeNull();
  });
});
