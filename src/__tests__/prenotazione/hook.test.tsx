import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import { creaClientDati } from '@/lib/dati/client';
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
    expect(finto.chiamate[1]?.argomenti[0]).toMatchObject({ dal: aggiungiGiorni(oggi, 14) });
    // Oggi + 20 giorni: un terzo blocco (oggi + 28) andrebbe oltre.
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(orariDellePagine(result.current.data?.pages)).toHaveLength(2);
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
