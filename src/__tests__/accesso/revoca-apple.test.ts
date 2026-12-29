import type { Session } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';

import { accediConProvider } from '@/lib/accesso/azioni';
import { consegnaAlRitorno, consegnaCodiceApple, segnaPartenza } from '@/lib/accesso/revoca-apple';
import type { ClientSupabase } from '@/lib/supabase';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('expo-linking', () => ({ createURL: () => 'galluccioparrucchieri://accesso' }));

const conChiave = { provider_refresh_token: 'r.123' } as Session;
const attesa = { origine: 'browser', valore: 'r.123' };

function client(sessione: Session | null = conChiave) {
  const rpc = jest.fn(async (): Promise<{ error: unknown }> => ({ error: null }));
  const auth = {
    signInWithOAuth: jest.fn(async () => ({ data: { url: 'https://apple' }, error: null })),
    exchangeCodeForSession: jest.fn(async () => ({ data: { session: sessione }, error: null })),
  };
  return { sb: { rpc, auth } as unknown as ClientSupabase, rpc, auth };
}

beforeEach(() => {
  jest.useFakeTimers();
  const archivio = new Map<string, string>();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => archivio.get(k) ?? null,
      setItem: (k: string, v: string) => void archivio.set(k, v),
      removeItem: (k: string) => void archivio.delete(k),
    },
  });
  jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({
    type: 'success',
    url: 'galluccioparrucchieri://accesso?code=abc',
  } as never);
});
afterEach(() => {
  jest.useRealTimers();
  delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
});

describe('dal browser di sistema (Android)', () => {
  it('con Apple consegna la chiave di rinnovo', async () => {
    const { sb, rpc } = client();
    expect(await accediConProvider('apple', sb)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('consegna_accesso_apple', attesa);
  });

  it('con Google, o se Auth non restituisce la chiave, non consegna niente e si entra lo stesso', async () => {
    const google = client();
    expect(await accediConProvider('google', google.sb)).toEqual({ ok: true });
    expect(google.rpc).not.toHaveBeenCalled();
    const senza = client({ provider_refresh_token: null } as Session);
    expect(await accediConProvider('apple', senza.sb)).toEqual({ ok: true });
    expect(senza.rpc).not.toHaveBeenCalled();
  });

  it('se lo scambio non riesce lo dice e non consegna', async () => {
    const { sb, rpc, auth } = client();
    auth.exchangeCodeForSession.mockResolvedValueOnce({ data: {}, error: { code: 'x' } } as never);
    expect((await accediConProvider('apple', sb)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('sul sito', () => {
  it('consegna al ritorno da Apple, fuori dall’evento e una volta sola', () => {
    const { sb, rpc } = client();
    segnaPartenza('apple');
    // Prima arrivano eventi senza chiave: il segno resta.
    consegnaAlRitorno(sb, null);
    consegnaAlRitorno(sb, {} as Session);
    consegnaAlRitorno(sb, conChiave);
    expect(rpc).not.toHaveBeenCalled();
    consegnaAlRitorno(sb, conChiave);
    jest.runAllTimers();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('consegna_accesso_apple', attesa);
  });

  it('la chiave di Google non parte, nemmeno dopo una prova con Apple lasciata a metà', () => {
    const { sb, rpc } = client();
    segnaPartenza('apple');
    segnaPartenza('google');
    consegnaAlRitorno(sb, conChiave);
    jest.runAllTimers();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('con l’archivio del browser bloccato non si rompe niente', () => {
    const { sb, rpc } = client();
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      get: () => {
        throw new Error('SecurityError');
      },
    });
    segnaPartenza('apple');
    consegnaAlRitorno(sb, conChiave);
    jest.runAllTimers();
    expect(rpc).not.toHaveBeenCalled();
  });
});

it('se la rete cade riprova una volta sola, poi lascia perdere senza errori', async () => {
  const { sb, rpc } = client();
  rpc.mockRejectedValueOnce(new TypeError('Network request failed'));
  rpc.mockResolvedValueOnce({ error: { message: 'giù' } });
  consegnaCodiceApple(sb, 'c.1');
  await jest.advanceTimersByTimeAsync(10_000);
  expect(rpc).toHaveBeenCalledTimes(2);
  consegnaCodiceApple(sb, null);
  expect(rpc).toHaveBeenCalledTimes(2);
});
