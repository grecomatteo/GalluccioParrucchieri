import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import Disiscrizione, { generateMetadata } from '@/app/disiscrizione';
import { gettoneDaFrammento } from '@/lib/consensi/disiscrizione';
import { clientDati } from '@/lib/dati/client';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  Stack: { Screen: () => null },
  useIsFocused: () => true,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const { router } = jest.requireMock('expo-router');
const gettone = '7b1f0f5e-3c1d-4a86-9d6f-2f6f3f1c9a10';
const os = Platform.OS;
const finestra = globalThis as { window?: { location?: unknown } };
const luogoVero = finestra.window?.location;

function imposta(frammento: string) {
  Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
  Object.defineProperty(finestra.window, 'location', {
    value: { hash: frammento },
    configurable: true,
    writable: true,
  });
}
afterEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
  Object.defineProperty(finestra.window, 'location', {
    value: luogoVero,
    configurable: true,
    writable: true,
  });
});

async function apri(frammento = `#g=${gettone}`, risposta?: Risposta) {
  imposta(frammento);
  const finto = clientFinto({
    'rpc:disiscrivi': risposta ?? { data: { fatto: true }, error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  await render(<Disiscrizione />);
  return finto;
}
const pulsante = (name: string) => screen.getByRole('button', { name });

describe('gettone dal collegamento', () => {
  it.each([
    ['intero', `#g=${gettone}`, gettone],
    ['in maiuscolo', `#g=${gettone.toUpperCase()}`, gettone],
    ['con altro dietro', `#g=${gettone}&utm=x`, gettone],
    ['tagliato a metà', '#g=7b1f0f5e-3c1d', null],
    ['vuoto', '#g=', null],
    ['assente', '', null],
    ['malevolo', '#g=<script>alert(1)</script>', null],
  ])('%s', (_caso, frammento, atteso) => {
    expect(gettoneDaFrammento(frammento)).toBe(atteso);
  });
});

describe('pagina "Non riceverne più" (T5-05)', () => {
  it('aprirla non chiama il server: i filtri antispam aprono i collegamenti da soli', async () => {
    const finto = await apri();
    expect(pulsante('Non riceverne più')).toBeEnabled();
    expect(finto.chiamate).toEqual([]);
    expect(supabase).not.toHaveBeenCalled();
  });

  it('un tocco smette, lo dice e fa rileggere il profilo di chi è collegato', async () => {
    const rileggi = jest.spyOn(clientDati, 'invalidateQueries');
    const finto = await apri();
    await fireEvent.press(pulsante('Non riceverne più'));
    expect(await screen.findByText(/Non riceverai più offerte e sorprese, nemmeno sul telefono/));
    expect(finto.chiamate).toEqual([
      { tabella: 'rpc:disiscrivi', metodo: 'rpc', argomenti: [{ gettone }] },
    ]);
    expect(rileggi).toHaveBeenCalledWith({ queryKey: ['profilo'] });
    await fireEvent.press(pulsante('Vai alla Home'));
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('due tocchi veloci fanno una sola richiesta', async () => {
    const finto = await apri();
    const bottone = pulsante('Non riceverne più');
    await act(async () => {
      fireEvent.press(bottone);
      fireEvent.press(bottone);
    });
    await screen.findByText('Fatto.');
    expect(finto.chiamate).toHaveLength(1);
  });

  it('senza rete non finge: dice come farlo dal profilo e offre di riprovare', async () => {
    let giri = 0;
    await apri(undefined, () => {
      giri += 1;
      return giri === 1
        ? { data: null, error: new TypeError('Failed to fetch') }
        : { data: { fatto: true }, error: null };
    });
    await fireEvent.press(pulsante('Non riceverne più'));
    expect(await screen.findByText(/Connessione assente.*Puoi farlo anche dal profilo/));
    expect(screen.queryByText('Fatto.')).toBeNull();
    await fireEvent.press(pulsante('Riprova'));
    expect(await screen.findByText('Fatto.')).toBeOnTheScreen();
  });

  it('con un collegamento incompleto spiega come fare e porta alle notifiche', async () => {
    const finto = await apri('#g=7b1f');
    await waitFor(() => expect(screen.getByText('Collegamento incompleto.')).toBeOnTheScreen());
    await fireEvent.press(pulsante('Apri le notifiche'));
    expect(router.replace).toHaveBeenCalledWith('/profilo/notifiche');
    expect(finto.chiamate).toEqual([]);
  });

  it('resta fuori dai motori di ricerca', () => {
    expect(generateMetadata()).toMatchObject({ robots: { index: false, follow: false } });
  });
});
