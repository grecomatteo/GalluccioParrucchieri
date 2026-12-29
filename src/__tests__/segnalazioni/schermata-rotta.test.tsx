// Con il navigatore vero: se la schermata che si apre si rompe, si segnala quella e non la precedente.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, Slot, Stack } from 'expo-router';
import { act, renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { ErroreApp } from '@/components/errore-app';
import { dimenticaSegnalazioni } from '@/lib/segnalazioni';
import { SeguiSchermata } from '@/lib/segnalazioni/segui-schermata';

const richiesta = jest.fn();
beforeEach(() => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://api.prova';
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'pubblica';
  dimenticaSegnalazioni();
  richiesta.mockReset().mockResolvedValue({ ok: true });
  global.fetch = richiesta;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  jest.restoreAllMocks();
});

function Rotta(): never {
  throw new TypeError('rotta apposta');
}

it.each([
  ['/carta', '/carta'],
  ['/lavori/7', '/lavori/[id]'],
])('aprendo %s che si rompe', async (indirizzo, schermata) => {
  await renderRouter(
    {
      _layout: {
        default: () => (
          <>
            <SeguiSchermata />
            <Stack />
          </>
        ),
        ErrorBoundary: ({ retry }: { retry: () => Promise<void> }) => <ErroreApp retry={retry} />,
      },
      termini: () => <Text>Termini</Text>,
      '(cliente)/_layout': () => <Slot />,
      '(cliente)/carta': Rotta,
      'lavori/_layout': () => <Slot />,
      'lavori/[id]': Rotta,
    } as unknown as Parameters<typeof renderRouter>[0],
    { initialUrl: '/termini' },
  );
  expect(screen.getByText('Termini')).toBeOnTheScreen();
  await act(async () => router.push(indirizzo as never));
  await fireEvent.press(await screen.findByRole('button', { name: 'Segnala il problema' }));
  await waitFor(() => expect(richiesta).toHaveBeenCalledTimes(1));
  expect(JSON.parse(richiesta.mock.calls[0][1].body)).toMatchObject({
    codice: 'schermata_rotta',
    schermata,
  });
});
