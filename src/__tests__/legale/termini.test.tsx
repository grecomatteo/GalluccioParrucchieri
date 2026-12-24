import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import Termini from '@/app/termini';
import { creaClientDati } from '@/lib/dati/client';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  useCanGoBack: () => true,
  Stack: { Screen: () => null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

let client: QueryClient;
async function apri(impostazioni: Esito) {
  jest.mocked(supabase).mockReturnValue(clientFinto({ impostazioni_salone: impostazioni }).client);
  client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  await render(
    <QueryClientProvider client={client}>
      <Termini />
    </QueryClientProvider>,
  );
}
afterEach(() => client.clear());

describe('termini: carta fedeltà', () => {
  it('timbri e sconto sono quelli scelti dal salone', async () => {
    await apri({
      data: { carta_timbri: 8, carta_sconto_percento: 11, carta_premio_testo: 'su un prodotto' },
      error: null,
    });
    expect(
      await screen.findByText(/Con 8 timbri hai l’11% di sconto su un prodotto\./),
    ).toBeTruthy();
  });

  it('se non si leggono la sezione resta, senza numeri', async () => {
    await apri({ data: null, error: { message: 'rete' } });
    expect(await screen.findByText(/è scritto sulla carta/)).toBeTruthy();
    expect(screen.getByText(/i nuovi tagli non danno timbri finché non lo usi/)).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});
