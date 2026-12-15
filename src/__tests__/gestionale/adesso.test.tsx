// L'orologio dell'agenda: `useOggiNelSalone` passa al giorno nuovo a mezzanotte (nel fuso del
// salone, non del telefono) con l'agenda aperta, al minuto o al ritorno in primo piano, e non
// ridisegna negli altri minuti.
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useOggiNelSalone } from '@/lib/gestionale/adesso';

// AppState.addEventListener è una funzione finta del preset condivisa dal file (vedi
// navigazione/dati.test.tsx): a ogni test si riparte da una che restituisce `remove`.
beforeEach(() => {
  jest
    .mocked(AppState.addEventListener)
    .mockReset()
    .mockImplementation(() => ({ remove: jest.fn() }) as never);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useOggiNelSalone', () => {
  it('a mezzanotte di Roma passa al giorno dopo, entro un minuto', async () => {
    // 23:59:30 a Roma (22:59:30 in UTC): per il fuso del computer è già un altro orario.
    jest.useFakeTimers({ now: new Date('2026-12-10T22:59:30Z') });
    let disegni = 0;
    const { result } = await renderHook(() => {
      disegni += 1;
      return useOggiNelSalone('Europe/Rome', true);
    });
    expect(result.current).toBe('2026-12-10');
    const prima = disegni;
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(result.current).toBe('2026-12-11');
    // Un ridisegno per il giorno nuovo, poi niente nei minuti dopo.
    expect(disegni).toBe(prima + 1);
    await act(async () => {
      jest.advanceTimersByTime(5 * 60_000);
    });
    expect(disegni).toBe(prima + 1);
  });

  it('con la schermata non attiva resta fermo', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-10T22:59:30Z') });
    const { result } = await renderHook(() => useOggiNelSalone('Europe/Rome', false));
    await act(async () => {
      jest.advanceTimersByTime(2 * 60_000);
    });
    expect(result.current).toBe('2026-12-10');
  });

  it('tornata attiva dopo la mezzanotte passa subito al giorno nuovo', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-10T22:59:30Z') });
    const { result, rerender } = await renderHook(
      ({ attiva }: { attiva: boolean }) => useOggiNelSalone('Europe/Rome', attiva),
      { initialProps: { attiva: false } },
    );
    await act(async () => {
      jest.advanceTimersByTime(2 * 60_000);
    });
    expect(result.current).toBe('2026-12-10');
    await rerender({ attiva: true });
    expect(result.current).toBe('2026-12-11');
  });

  it('al ritorno in primo piano dopo la notte si rilegge subito', async () => {
    let ascolta: ((s: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_tipo, f) => {
      ascolta = f as (s: AppStateStatus) => void;
      return { remove: jest.fn() };
    });
    jest.useFakeTimers({ now: new Date('2026-12-10T21:00:00Z') });
    const { result } = await renderHook(() => useOggiNelSalone('Europe/Rome', true));
    expect(result.current).toBe('2026-12-10');
    // L'app torna davanti alle 8 del mattino: i timer del telefono erano fermi in background.
    jest.setSystemTime(new Date('2026-12-11T07:00:00Z'));
    await act(async () => {
      ascolta?.('active');
    });
    expect(result.current).toBe('2026-12-11');
  });

  it('senza fuso non sa che giorno è', async () => {
    const { result } = await renderHook(() => useOggiNelSalone(undefined, true));
    expect(result.current).toBeNull();
  });
});
