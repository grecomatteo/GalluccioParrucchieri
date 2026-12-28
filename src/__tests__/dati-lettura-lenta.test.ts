// Una lettura che non finisce: dopo 5 secondi la rotella smette e l'avviso può comparire.
import { act, renderHook } from '@testing-library/react-native';

import { attesaLettura, useAggiornamento, useLetturaLenta } from '@/lib/dati/lettura-lenta';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const passano = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

describe('useLetturaLenta', () => {
  it('diventa vera dopo 5 secondi e torna falsa appena la lettura finisce', async () => {
    const { result, rerender } = await renderHook(
      ({ legge }: { legge: boolean }) => useLetturaLenta(legge),
      { initialProps: { legge: true } },
    );
    await passano(attesaLettura - 1);
    expect(result.current).toBe(false);
    await passano(1);
    expect(result.current).toBe(true);
    await rerender({ legge: false });
    expect(result.current).toBe(false);
    // La lettura dopo riparte da capo.
    await rerender({ legge: true });
    expect(result.current).toBe(false);
  });

  it('una lettura veloce non la accende mai', async () => {
    const { result, rerender } = await renderHook(
      ({ legge }: { legge: boolean }) => useLetturaLenta(legge),
      { initialProps: { legge: true } },
    );
    await passano(1000);
    await rerender({ legge: false });
    await passano(attesaLettura * 2);
    expect(result.current).toBe(false);
  });
});

describe('useAggiornamento', () => {
  it('la rotella si ferma quando finiscono tutte, anche se una fallisce', async () => {
    const prima = Promise.withResolvers<void>();
    const seconda = Promise.withResolvers<void>();
    const { result } = await renderHook(() =>
      useAggiornamento(() => [prima.promise, seconda.promise]),
    );
    await act(async () => result.current.onAggiorna());
    expect(result.current.inCorso).toBe(true);
    await act(async () => prima.reject(new Error('rete')));
    expect(result.current.inCorso).toBe(true);
    await act(async () => seconda.resolve());
    expect(result.current.inCorso).toBe(false);
  });

  it('non gira più di 5 secondi, e si può trascinare di nuovo', async () => {
    const rileggi = jest.fn(() => [new Promise<void>(() => {})]);
    const { result } = await renderHook(() => useAggiornamento(rileggi));
    await act(async () => result.current.onAggiorna());
    await passano(attesaLettura);
    expect(result.current.inCorso).toBe(false);
    await act(async () => result.current.onAggiorna());
    expect(result.current.inCorso).toBe(true);
    expect(rileggi).toHaveBeenCalledTimes(2);
  });
});
