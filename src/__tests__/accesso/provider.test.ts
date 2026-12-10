import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import { createElement, type ReactNode } from 'react';

import {
  chiaveProvider,
  leggiProvider,
  nessunProvider,
  providerDaMostrare,
  providerDalleImpostazioni,
  precaricaProvider,
  useProvider,
} from '@/lib/accesso/provider';
import { creaClientDati } from '@/lib/dati';

const url = 'https://api.esempio.it';
const chiave = 'chiave-pubblicabile';

function risposta(corpo: unknown, stato = 200): Response {
  return {
    ok: stato >= 200 && stato < 300,
    status: stato,
    json: async () => corpo,
  } as Response;
}

describe('providerDalleImpostazioni', () => {
  it('legge Apple e Google dalle impostazioni di Auth', () => {
    expect(
      providerDalleImpostazioni({ external: { apple: true, google: true, email: true } }),
    ).toEqual({
      apple: true,
      google: true,
    });
  });

  it('nessun provider acceso: solo email', () => {
    expect(providerDalleImpostazioni({ external: { apple: false, google: false } })).toEqual(
      nessunProvider,
    );
  });

  it('accende un provider solo con true, non con valori di altro tipo', () => {
    expect(providerDalleImpostazioni({ external: { apple: 'true', google: 1 } })).toEqual(
      nessunProvider,
    );
  });

  it('senza "external", o con un "external" strano, nessun provider', () => {
    expect(providerDalleImpostazioni({})).toEqual(nessunProvider);
    expect(providerDalleImpostazioni({ external: null })).toEqual(nessunProvider);
    expect(providerDalleImpostazioni({ external: 'apple' })).toEqual(nessunProvider);
  });

  it('una risposta che non è un oggetto è un errore', () => {
    expect(() => providerDalleImpostazioni(null)).toThrow();
    expect(() => providerDalleImpostazioni('ok')).toThrow();
  });
});

describe('providerDaMostrare', () => {
  it('su iPhone, con il solo Google acceso, non mostra Google (linea guida 4.8)', () => {
    const avviso = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(providerDaMostrare({ apple: false, google: true }, 'ios')).toEqual(nessunProvider);
    expect(avviso).toHaveBeenCalledTimes(1);
    avviso.mockRestore();
  });

  it('su iPhone con Apple e Google li mostra tutti e due', () => {
    expect(providerDaMostrare({ apple: true, google: true }, 'ios')).toEqual({
      apple: true,
      google: true,
    });
  });

  it('su Android e sul sito il solo Google si mostra', () => {
    expect(providerDaMostrare({ apple: false, google: true }, 'android').google).toBe(true);
    expect(providerDaMostrare({ apple: false, google: true }, 'web').google).toBe(true);
  });

  it('il solo Apple si mostra ovunque', () => {
    expect(providerDaMostrare({ apple: true, google: false }, 'ios').apple).toBe(true);
    expect(providerDaMostrare({ apple: true, google: false }, 'android').apple).toBe(true);
  });
});

describe('leggiProvider', () => {
  afterEach(() => jest.useRealTimers());

  it('chiama /auth/v1/settings con la chiave pubblicabile, anche con la barra finale', async () => {
    const richiesta = jest.fn().mockResolvedValue(risposta({ external: { google: true } }));

    const provider = await leggiProvider({ url: `${url}/`, chiave, richiesta });

    expect(provider).toEqual({ apple: false, google: true });
    expect(richiesta).toHaveBeenCalledWith(
      `${url}/auth/v1/settings`,
      expect.objectContaining({ headers: { apikey: chiave } }),
    );
  });

  it('senza backend configurato è un errore, senza chiamate', async () => {
    const richiesta = jest.fn();
    await expect(leggiProvider({ url: '', chiave, richiesta })).rejects.toThrow();
    await expect(leggiProvider({ url, chiave: '', richiesta })).rejects.toThrow();
    expect(richiesta).not.toHaveBeenCalled();
  });

  it('rete assente: errore (il benvenuto mostra solo l’email)', async () => {
    const richiesta = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(leggiProvider({ url, chiave, richiesta })).rejects.toThrow('Network');
  });

  it('risposta del server con errore: errore', async () => {
    const richiesta = jest.fn().mockResolvedValue(risposta({ message: 'no' }, 503));
    await expect(leggiProvider({ url, chiave, richiesta })).rejects.toThrow('503');
  });

  it('risposta che non è JSON: errore', async () => {
    const richiesta = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(leggiProvider({ url, chiave, richiesta })).rejects.toThrow(SyntaxError);
  });

  it('risposta lenta: si abbandona dopo il tempo massimo', async () => {
    jest.useFakeTimers();
    let segnale: AbortSignal | undefined;
    const richiesta = jest.fn(
      (_indirizzo: RequestInfo | URL, opzioni?: RequestInit) =>
        new Promise<Response>((_risolvi, rifiuta) => {
          segnale = opzioni?.signal ?? undefined;
          segnale?.addEventListener('abort', () => rifiuta(new Error('interrotta')));
        }),
    );

    const lettura = leggiProvider({ url, chiave, richiesta, tempoMassimo: 4000 });
    jest.advanceTimersByTime(3999);
    expect(segnale?.aborted).toBe(false);
    jest.advanceTimersByTime(1);

    await expect(lettura).rejects.toThrow('interrotta');
    expect(segnale?.aborted).toBe(true);
  });

  it('una risposta in tempo non lascia il timer acceso', async () => {
    jest.useFakeTimers();
    const richiesta = jest.fn().mockResolvedValue(risposta({ external: { apple: true } }));

    await leggiProvider({ url, chiave, richiesta });

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('useProvider', () => {
  const originale = global.fetch;
  let client: QueryClient;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = url;
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = chiave;
    client = creaClientDati();
  });

  afterEach(() => {
    global.fetch = originale;
    client.clear();
  });

  function usa() {
    return renderHook(() => useProvider(), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    });
  }

  it('in lettura finché il server non risponde, poi i provider accesi', async () => {
    // La risposta arriva solo quando lo decide il test: con una promessa già risolta
    // la lettura poteva finire prima del primo controllo (test instabile in CI).
    let rispondi: (valore: Response) => void = () => {};
    global.fetch = jest.fn().mockReturnValue(
      new Promise<Response>((risolvi) => {
        rispondi = risolvi;
      }),
    );

    const { result } = await usa();

    expect(result.current.inLettura).toBe(true);
    rispondi(risposta({ external: { apple: true, google: true } }));
    await waitFor(() => expect(result.current.inLettura).toBe(false));
    expect(result.current.provider).toEqual({ apple: true, google: true });
  });

  it('se la lettura fallisce anche al secondo tentativo: solo email, senza restare in lettura', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));

    const { result } = await usa();

    await waitFor(() => expect(result.current.inLettura).toBe(false), { timeout: 5000 });
    expect(result.current.provider).toEqual(nessunProvider);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('una lettura anticipata viene usata dal benvenuto senza chiamare di nuovo', async () => {
    global.fetch = jest.fn().mockResolvedValue(risposta({ external: { google: true } }));
    precaricaProvider(client);
    await waitFor(() => expect(client.getQueryData(chiaveProvider)).toBeDefined());

    const { result } = await usa();

    expect(result.current.inLettura).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
