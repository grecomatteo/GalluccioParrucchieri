// `useAdessoAl`: l'ora di adesso in uno stato, che cambia da sola al prossimo istante che conta e
// subito se gli istanti cambiano e uno è già passato (appuntamento spostato da un altro).
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { useAdessoAl } from '@/lib/appuntamenti';

beforeEach(() => {
  jest
    .mocked(AppState.addEventListener)
    .mockReset()
    .mockImplementation(() => ({ remove: jest.fn() }) as never);
});

afterEach(() => {
  jest.useRealTimers();
});

it('al limite passa all’ora nuova, una volta sola', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-10T09:00:00Z') });
  const limite = new Date('2026-12-10T09:30:00Z');
  const { result } = await renderHook(() => useAdessoAl([limite]));
  expect(result.current.toISOString()).toBe('2026-12-10T09:00:00.000Z');
  await act(async () => {
    jest.advanceTimersByTime(30 * 60_000 + 100);
  });
  expect(result.current.getTime()).toBeGreaterThan(limite.getTime());
});

it('istanti cambiati e già passati: si aggiorna subito, senza aspettare il timer vecchio', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-10T09:00:00Z') });
  const { result, rerender } = await renderHook(
    ({ istanti }: { istanti: Date[] }) => useAdessoAl(istanti),
    { initialProps: { istanti: [new Date('2026-12-10T14:00:00Z')] } },
  );
  // Tre ore dopo, senza nessun timer scattato (l'app era ferma), arriva lo spostamento alle 11.
  jest.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  await rerender({
    istanti: [new Date('2026-12-10T11:00:00Z'), new Date('2026-12-10T11:30:00Z')],
  });
  await act(async () => {
    jest.advanceTimersByTime(100);
  });
  expect(result.current.getTime()).toBeGreaterThanOrEqual(Date.parse('2026-12-10T12:00:00Z'));
});
