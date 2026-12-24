import { act, renderHook } from '@testing-library/react-native';

import { useAttesaLunga } from '@/components/attesa-lunga';

// 0.3.0-P21
describe('useAttesaLunga', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('dice che è lunga solo dopo qualche secondo, e riparte da capo a ogni invio', async () => {
    const { result, rerender } = await renderHook(
      ({ inCorso }: { inCorso: boolean }) => useAttesaLunga(inCorso),
      { initialProps: { inCorso: true } },
    );
    await act(async () => jest.advanceTimersByTime(3_900));
    expect(result.current).toBe(false);
    await act(async () => jest.advanceTimersByTime(200));
    expect(result.current).toBe(true);

    await rerender({ inCorso: false });
    expect(result.current).toBe(false);
    await rerender({ inCorso: true });
    expect(result.current).toBe(false);
  });
});
