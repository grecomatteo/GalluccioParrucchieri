// Riaprire l'app dopo più di un'ora senza rete (prova della 0.4.0, P8): il token è scaduto, il rinnovo
// non riesce, ma il cliente è ancora dentro. Il client Supabase è quello vero, la rete è finta.
import { act, render, screen, waitFor } from '@testing-library/react-native';
import type { Session } from '@supabase/supabase-js';
import * as mockReact from 'react';
import { Text } from 'react-native';

import { secondiRinnovo, secondiRinnovoLento } from '@/lib/rinnovo-sessione';

const mockArchivio = new Map<string, string>();
jest.mock('@/lib/archivio-sessione', () => ({
  archivioSessione: () => ({
    getItem: async (k: string) => mockArchivio.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockArchivio.set(k, v),
    removeItem: async (k: string) => void mockArchivio.delete(k),
  }),
}));

const chiave = 'sb-salone-auth-token';
const salvata = (scadeTra: number) =>
  ({
    access_token: 'vecchio',
    refresh_token: 'rinnovo',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + scadeTra,
    user: { id: 'anna' },
  }) as Session;
const json = (stato: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), {
    status: stato,
    headers: { 'content-type': 'application/json' },
  });

let rete: jest.Mock;
const veraFetch = globalThis.fetch;
type Moduli = {
  supabase: typeof import('@/lib/supabase');
  sessione: typeof import('@/lib/sessione');
};
let moduli: Moduli;

beforeEach(() => {
  jest.useFakeTimers();
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://salone.esempio.it';
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'chiave';
  mockArchivio.clear();
  mockArchivio.set(chiave, JSON.stringify(salvata(-60)));
  rete = jest.fn();
  globalThis.fetch = rete;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.isolateModules(() => {
    // Un client nuovo a ogni prova, con lo stesso React della pagina.
    jest.doMock('react', () => mockReact);
    moduli = {
      supabase: jest.requireActual('@/lib/supabase'),
      sessione: jest.requireActual('@/lib/sessione'),
    };
  });
});
afterEach(async () => {
  await moduli.supabase.supabase().auth.stopAutoRefresh();
  globalThis.fetch = veraFetch;
  jest.useRealTimers();
});

const chiE = async () => {
  const { SessioneProvider, useSessione } = moduli.sessione;
  function Chi() {
    const { sessione, caricamento } = useSessione();
    return <Text>{caricamento ? 'attesa' : (sessione?.user.id ?? 'nessuno')}</Text>;
  }
  await render(
    <SessioneProvider>
      <Chi />
    </SessioneProvider>,
  );
};
const avanti = (secondi: number) =>
  act(async () => void (await jest.advanceTimersByTimeAsync(secondi * 1000)));

describe('riaprire con il token scaduto', () => {
  it('senza rete: il cliente resta dentro, subito, e la lettura dice che manca la rete', async () => {
    rete.mockRejectedValue(new TypeError('Network request failed'));
    await chiE();
    await avanti(0.1);
    expect(screen.getByText('anna')).toBeOnTheScreen();
    const lettura = moduli.supabase.supabase().rpc('mia_carta');
    const esito = Promise.resolve(lettura);
    await avanti(secondiRinnovo + 1);
    expect((await esito).error?.message).toContain('TempoScaduto');
    // Mai una lettura come da visitatore.
    expect(rete.mock.calls.every(([u]) => String(u).includes('/auth/v1/token'))).toBe(true);
    // Anche quando supabase-js si arrende, dopo mezzo minuto, non esce nessuno.
    await avanti(60);
    expect(screen.getByText('anna')).toBeOnTheScreen();
    expect(mockArchivio.has(chiave)).toBe(true);
  });

  it('server guasto (503): lo stesso', async () => {
    rete.mockImplementation(async () => json(503, {}));
    await chiE();
    await avanti(0.1);
    expect(screen.getByText('anna')).toBeOnTheScreen();
  });

  it(`server muto: si aspetta ${secondiRinnovo} secondi, non di più`, async () => {
    rete.mockImplementation(() => new Promise(() => {}));
    await chiE();
    await avanti(secondiRinnovo - 1);
    expect(screen.getByText('attesa')).toBeOnTheScreen();
    await avanti(1.5);
    expect(screen.getByText('anna')).toBeOnTheScreen();
    // I tentativi dopo sanno già che il server è muto: non aspettano altri 8 secondi ciascuno.
    const esito = Promise.resolve(moduli.supabase.supabase().rpc('mia_carta'));
    await avanti(secondiRinnovoLento + 0.1);
    expect((await esito).error?.message).toContain('TempoScaduto');
  });

  it('la rete torna: arriva il token nuovo', async () => {
    rete.mockRejectedValueOnce(new TypeError('Network request failed'));
    rete.mockImplementation(async () =>
      json(200, { ...salvata(3600), access_token: 'nuovo', refresh_token: 'rinnovo-2' }),
    );
    await chiE();
    await avanti(2);
    expect(screen.getByText('anna')).toBeOnTheScreen();
    const { data } = await moduli.supabase.supabase().auth.getSession();
    expect(data.session?.access_token).toBe('nuovo');
  });

  it('il server rifiuta il rinnovo (sessione chiusa altrove): si esce davvero', async () => {
    rete.mockImplementation(async () =>
      json(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }),
    );
    await chiE();
    await avanti(1);
    await waitFor(() => expect(screen.getByText('nessuno')).toBeOnTheScreen());
    expect(mockArchivio.has(chiave)).toBe(false);
  });

  it.each([
    ['niente di salvato', null],
    ['un salvataggio rovinato', '{"access_token":'],
    ['un salvataggio senza utente', JSON.stringify({ ...salvata(-60), user: null })],
  ])('%s: visitatore, senza attese', async (_, testo) => {
    mockArchivio.clear();
    if (testo) mockArchivio.set(chiave, testo);
    rete.mockRejectedValue(new TypeError('Network request failed'));
    await chiE();
    await avanti(1);
    expect(screen.getByText('nessuno')).toBeOnTheScreen();
  });

  it('con il token buono non si chiede niente al server', async () => {
    mockArchivio.set(chiave, JSON.stringify(salvata(3600)));
    await chiE();
    await avanti(0.1);
    expect(screen.getByText('anna')).toBeOnTheScreen();
    expect(rete).not.toHaveBeenCalled();
  });
});
