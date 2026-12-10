import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import { creaClientDati } from '@/lib/dati/client';
import { useProssimoAppuntamento } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

function sessioneDi(id: string | null) {
  jest.mocked(useSessione).mockReturnValue({
    sessione: id ? ({ user: { id } } as never) : null,
    caricamento: false,
    configurato: true,
  });
}

describe('useProssimoAppuntamento', () => {
  const clienti: ReturnType<typeof creaClientDati>[] = [];
  afterEach(() => {
    clienti.splice(0).forEach((c) => c.clear());
    jest.useRealTimers();
  });

  function contenitore() {
    const client = creaClientDati();
    client.setDefaultOptions({ queries: { retry: false } });
    clienti.push(client);
    return function Contenitore({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
  }

  it('per il visitatore non legge nulla', async () => {
    sessioneDi(null);
    const finto = clientFinto({});
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { result } = await renderHook(() => useProssimoAppuntamento(), {
      wrapper: contenitore(),
    });
    expect(result.current.fetchStatus).toBe('idle');
    expect(finto.chiamate).toHaveLength(0);
  });

  it("quando l'appuntamento finisce rilegge da solo", async () => {
    jest.useFakeTimers({ now: new Date('2026-12-10T16:59:00Z') });
    sessioneDi('u1');
    let letture = 0;
    const finto = clientFinto({
      appuntamenti: () => {
        letture += 1;
        return {
          data:
            letture === 1
              ? [
                  {
                    id: 'a',
                    periodo: '["2026-12-10 16:30:00+00","2026-12-10 17:00:00+00")',
                    prezzo_centesimi: 1800,
                    servizi: { nome: 'Taglio' },
                    barbieri: { nome: 'Luigi' },
                  },
                ]
              : [],
          error: null,
        };
      },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { result } = await renderHook(() => useProssimoAppuntamento(), {
      wrapper: contenitore(),
    });
    await waitFor(() => expect(result.current.data?.id).toBe('a'));

    await act(async () => {
      jest.advanceTimersByTime(62_000);
    });
    await waitFor(() => expect(result.current.data).toBeNull());
    expect(letture).toBe(2);
  });

  it('un appuntamento tra più di 24,8 giorni non fa rileggere subito', async () => {
    // setTimeout oltre 2^31 - 1 ms scatterebbe subito e rileggerebbe in continuazione.
    jest.useFakeTimers({ now: new Date('2026-12-10T10:00:00Z') });
    sessioneDi('u1');
    let letture = 0;
    const finto = clientFinto({
      appuntamenti: () => {
        letture += 1;
        return {
          data: [
            {
              id: 'lontano',
              periodo: '["2027-01-20 10:00:00+00","2027-01-20 10:30:00+00")',
              prezzo_centesimi: 1800,
              servizi: { nome: 'Taglio' },
              barbieri: { nome: 'Luigi' },
            },
          ],
          error: null,
        };
      },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { result } = await renderHook(() => useProssimoAppuntamento(), {
      wrapper: contenitore(),
    });
    await waitFor(() => expect(result.current.data?.id).toBe('lontano'));
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(letture).toBe(1);
  });
});
