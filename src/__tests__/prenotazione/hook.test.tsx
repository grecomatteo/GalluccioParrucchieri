import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import { riprovaSeServe, useSposta } from '@/lib/appuntamenti';
import { dimenticaEsitiMostrati, mostraInPrimoPiano } from '@/lib/notifiche/tipi';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraOrologio, registraOraServer } from '@/lib/orologio';
import {
  aggiungiGiorni,
  dataLocale,
  orariDellePagine,
  useOrariLiberi,
  usePrenota,
} from '@/lib/prenotazione';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const regole = { fuso: 'Europe/Rome', giorniPrenotabili: 20, oreLimiteModifica: 3 };

function contenitore() {
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  function Contenitore({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { client, Contenitore };
}

beforeEach(() => {
  jest.mocked(useSessione).mockReturnValue({
    sessione: { user: { id: 'u1' } } as never,
    caricamento: false,
    configurato: true,
  });
});

describe('useOrariLiberi', () => {
  it('legge a blocchi di 14 giorni e si ferma ai giorni prenotabili', async () => {
    jest.useFakeTimers({
      now: new Date('2026-12-10T10:00:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    });
    const finto = clientFinto({
      'rpc:orari_liberi': (r) => ({
        data: [
          {
            barbiere_id: 'b1',
            inizio: r.valori?.dal ? '2026-12-25T09:00:00Z' : '2026-12-11T09:00:00Z',
          },
        ],
        error: null,
      }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(
      () => useOrariLiberi({ servizio: 's1', barbiere: 'b1' }, regole),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ servizio: 's1', barbiere: 'b1', giorni: 14 });
    expect(result.current.hasNextPage).toBe(true);
    await act(() => result.current.fetchNextPage());
    const oggi = dataLocale(new Date(), regole.fuso);
    // Il secondo blocco si sovrappone di un giorno al primo: uno scarto d'orologio non perde giorni.
    expect(finto.chiamate[1]?.argomenti[0]).toMatchObject({ dal: aggiungiGiorni(oggi, 13) });
    // Oggi + 20 giorni: un terzo blocco (oggi + 26) andrebbe oltre.
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(orariDellePagine(result.current.data?.pages)).toHaveLength(2);
  });

  it('conta i giorni con l’ora del server, non con quella del telefono', async () => {
    const tre = 3 * 24 * 3600 * 1000;
    registraOraServer(new Date(Date.now() - tre).toUTCString());
    try {
      const finto = clientFinto({ 'rpc:orari_liberi': { data: [], error: null } });
      jest.mocked(supabase).mockReturnValue(finto.client);
      const { Contenitore } = contenitore();
      const { result } = await renderHook(
        () => useOrariLiberi({ servizio: 's1', barbiere: null }, regole),
        { wrapper: Contenitore },
      );
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      await act(() => result.current.fetchNextPage());
      const oggiServer = dataLocale(new Date(Date.now() - tre), regole.fuso);
      expect(finto.chiamate[1]?.argomenti[0]).toMatchObject({
        dal: aggiungiGiorni(oggiServer, 13),
      });
    } finally {
      azzeraOrologio();
    }
  });

  it('un blocco rifiutato dal server chiude la lettura senza errore', async () => {
    const finto = clientFinto({
      'rpc:orari_liberi': (r) =>
        r.valori?.dal
          ? { data: null, error: { code: 'P0001', hint: 'parametri_non_validi' } }
          : { data: [{ barbiere_id: 'b1', inizio: '2026-12-11T09:00:00Z' }], error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(
      () => useOrariLiberi({ servizio: 's1', barbiere: 'b1' }, regole),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // Il risultato di fetchNextPage: l'hook non si ridisegna per proprietà mai lette prima.
    const dopo = await act(() => result.current.fetchNextPage());
    expect(dopo.hasNextPage).toBe(false);
    expect(dopo.isError).toBe(false);
    expect(orariDellePagine(dopo.data?.pages)).toHaveLength(1);
  });

  it('gli orari hanno l’account nella chiave: due account non condividono la voce', async () => {
    const finto = clientFinto({ 'rpc:orari_liberi': { data: [], error: null } });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    await renderHook(() => useOrariLiberi({ servizio: 's1', barbiere: null }, regole), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(finto.chiamate).toHaveLength(1));
    jest.mocked(useSessione).mockReturnValue({
      sessione: { user: { id: 'u2' } } as never,
      caricamento: false,
      configurato: true,
    });
    await renderHook(() => useOrariLiberi({ servizio: 's1', barbiere: null }, regole), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(finto.chiamate).toHaveLength(2));
    const chiavi = client
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey[2]);
    expect(chiavi).toEqual(expect.arrayContaining(['u1', 'u2']));
  });

  it('senza regole o senza scelta non legge nulla', async () => {
    const finto = clientFinto({});
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    await renderHook(() => useOrariLiberi(null, regole), { wrapper: Contenitore });
    await renderHook(() => useOrariLiberi({ servizio: 's', barbiere: null }, undefined), {
      wrapper: Contenitore,
    });
    expect(finto.chiamate).toHaveLength(0);
  });
});

describe('usePrenota', () => {
  it('dopo la prenotazione rilegge appuntamenti (Home compresa) e orari', async () => {
    const finto = clientFinto({ appuntamenti: { data: { id: 'a1' }, error: null } });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    const invalida = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => usePrenota(), { wrapper: Contenitore });
    let esito: unknown;
    await act(async () => {
      esito = await result.current.mutateAsync({
        servizio: 's1',
        inizio: new Date('2026-12-15T09:00:00Z'),
        barbieri: ['b1'],
      });
    });
    expect(esito).toEqual({ id: 'a1', barbiere: 'b1' });
    expect(invalida).toHaveBeenCalledWith({ queryKey: ['appuntamenti'] });
    expect(invalida).toHaveBeenCalledWith({ queryKey: ['prenotazione'] });
  });
});

describe('esito della prenotazione: cache e notifica', () => {
  const NUOVO = 'c0000000-0000-4000-8000-000000000011';
  const VECCHIO = 'c0000000-0000-4000-8000-000000000012';
  beforeEach(() => dimenticaEsitiMostrati());

  const perCache = {
    servizio: { id: 's1', nome: 'Sfumatura', durataMinuti: 40, prezzoCentesimi: 2200 },
    nomiBarbieri: new Map([['b1', 'Luigi']]),
    oreLimite: 3,
  };

  // L'hook da solo (la schermata può essere già smontata): il nuovo appuntamento entra nella cache
  // con i dati della richiesta, ma la notifica non si zittisce, perché l'esito nessuno l'ha visto
  // (lo fa la callback di `mutate` del passo 2, provata in schermate.test.tsx).
  it('prenotare: nuovo appuntamento nella cache, la notifica di conferma resta', async () => {
    jest
      .mocked(supabase)
      .mockReturnValue(clientFinto({ appuntamenti: { data: { id: NUOVO }, error: null } }).client);
    const { client, Contenitore } = contenitore();
    client.setQueryData(['appuntamenti', 'miei', 'u1'], []);
    const { result } = await renderHook(() => usePrenota(), { wrapper: Contenitore });
    await act(async () => {
      await result.current.mutateAsync({
        servizio: 's1',
        inizio: new Date('2026-12-15T09:00:00Z'),
        barbieri: ['b1'],
        perCache,
      });
    });
    expect(client.getQueryData(['appuntamenti', 'miei', 'u1'])).toEqual([
      expect.objectContaining({
        id: NUOVO,
        stato: 'prenotato',
        fine: new Date('2026-12-15T09:40:00Z'),
        prezzoCentesimi: 2200,
        barbiere: { id: 'b1', nome: 'Luigi', attivo: true },
        modificabileFino: new Date('2026-12-15T06:00:00Z'),
      }),
    ]);
    expect(mostraInPrimoPiano({ tipo: 'confermata', appuntamento_id: NUOVO })).toBe(true);
  });

  it('spostare: nuovo nella cache, vecchio segnato spostato, la notifica resta', async () => {
    jest
      .mocked(supabase)
      .mockReturnValue(
        clientFinto({ 'rpc:sposta_appuntamento': { data: NUOVO, error: null } }).client,
      );
    const { client, Contenitore } = contenitore();
    client.setQueryData(
      ['appuntamenti', 'miei', 'u1'],
      [{ id: VECCHIO, stato: 'prenotato', motivo: null, modificabileFino: new Date() }],
    );
    const { result } = await renderHook(() => useSposta(), { wrapper: Contenitore });
    await act(async () => {
      await result.current.mutateAsync({
        id: VECCHIO,
        inizio: new Date('2026-12-15T09:00:00Z'),
        barbieri: ['b1'],
        perCache,
      });
    });
    expect(client.getQueryData(['appuntamenti', 'miei', 'u1'])).toEqual([
      expect.objectContaining({ id: VECCHIO, stato: 'annullato', motivo: 'spostato' }),
      expect.objectContaining({ id: NUOVO, sostituisceId: VECCHIO, spostato: true }),
    ]);
    expect(mostraInPrimoPiano({ tipo: 'spostata', appuntamento_id: NUOVO })).toBe(true);
  });
});

describe('useSposta', () => {
  it('toglie le letture che ignoravano il vecchio appuntamento e rilegge il resto', async () => {
    const finto = clientFinto({
      'rpc:sposta_appuntamento': { data: 'nuovo', error: null },
      'rpc:orari_liberi': { data: [], error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    client.setQueryData(['prenotazione', 'orari', 'u1', 's1', 'b1', 'vecchio'], { pages: [] });
    client.setQueryData(['prenotazione', 'orari', 'u1', 's1', 'b1', ''], { pages: [] });
    const { result } = await renderHook(() => useSposta(), { wrapper: Contenitore });
    await act(async () => {
      await result.current.mutateAsync({
        id: 'vecchio',
        inizio: new Date('2026-12-15T09:00:00Z'),
        barbieri: ['b1'],
      });
    });
    expect(
      client.getQueryData(['prenotazione', 'orari', 'u1', 's1', 'b1', 'vecchio']),
    ).toBeUndefined();
    expect(client.getQueryData(['prenotazione', 'orari', 'u1', 's1', 'b1', ''])).toBeDefined();
  });
});

// 0.3.0-P24: tornata la rete, gli orari si rileggono mentre lo spostamento parte.
it('spostando, una lettura degli orari ancora in corso si ferma', async () => {
  let segnale: AbortSignal | undefined;
  const finto = clientFinto({ 'rpc:sposta_appuntamento': { data: 'nuovo', error: null } });
  jest.mocked(supabase).mockReturnValue(finto.client);
  const { client, Contenitore } = contenitore();
  void client
    .fetchQuery({
      queryKey: ['prenotazione', 'orari', 'u1', 's1', 'b1', 'vecchio'],
      queryFn: ({ signal }) => {
        segnale = signal;
        return new Promise(() => undefined);
      },
    })
    .catch(() => undefined);
  const { result } = await renderHook(() => useSposta(), { wrapper: Contenitore });
  await act(async () => {
    await result.current.mutateAsync({
      id: 'vecchio',
      inizio: new Date('2026-12-15T09:00:00Z'),
      barbieri: ['b1'],
    });
  });
  expect(segnale?.aborted).toBe(true);
});

// 0.3.0-P21: senza rete l'avviso arrivava dopo 40 secondi (20 per l'invio, 20 per la verifica).
describe('tempo massimo di un cambio', () => {
  it('invio e verifica che non rispondono: errore di rete dopo 15 secondi in tutto', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const appesa = Object.assign(new Promise(() => undefined), { abortSignal: () => appesa });
    const chiamate: string[] = [];
    jest.mocked(supabase).mockReturnValue({
      rpc: (nome: string) => {
        chiamate.push(nome);
        return appesa;
      },
    } as never);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(() => useSposta(), { wrapper: Contenitore });
    const esito = jest.fn();
    await act(async () => {
      result.current
        .mutateAsync({ id: 'vecchio', inizio: new Date('2026-12-15T09:00:00Z'), barbieri: ['b1'] })
        .catch((e: Error) => esito(e.name));
    });
    await act(async () => jest.advanceTimersByTimeAsync(10_000));
    expect(chiamate).toEqual(['sposta_appuntamento', 'miei_appuntamenti']);
    expect(esito).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTimeAsync(5_000));
    expect(esito).toHaveBeenCalledWith('TempoScaduto');
    jest.useRealTimers();
  });
});

describe('nuovi tentativi', () => {
  it('solo per rete e server occupato, mai per un rifiuto del database', () => {
    expect(riprovaSeServe(0, { message: 'TypeError: Network request failed' })).toBe(true);
    expect(riprovaSeServe(2, { message: 'TypeError: Network request failed' })).toBe(false);
    expect(riprovaSeServe(0, { code: 'P0001', hint: 'non_trovato' })).toBe(false);
    expect(riprovaSeServe(0, { code: '42501' })).toBe(false);
    expect(riprovaSeServe(0, null)).toBe(true);
  });
});
