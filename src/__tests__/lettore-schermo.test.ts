// Lo screen reader: sui telefoni si chiede al sistema; sul sito React Native Web risponde sempre
// `true`, quindi lì vale `false` senza chiedere.
import { act, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';

import { useLettoreSchermo } from '@/lib/lettore-schermo';

describe('useLettoreSchermo', () => {
  const originale = Platform.OS;
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originale, configurable: true });
    jest.restoreAllMocks();
  });

  it('sul telefono vale null finché il sistema non risponde', async () => {
    jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockReturnValue(new Promise<boolean>(() => {}));
    const { result } = await renderHook(() => useLettoreSchermo());
    expect(result.current).toBeNull();
  });

  it('sul telefono legge il sistema', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const { result } = await renderHook(() => useLettoreSchermo());
    await act(async () => {});
    expect(result.current).toBe(true);
  });

  it('se il sistema non risponde vale false', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockRejectedValue(new Error('no'));
    const { result } = await renderHook(() => useLettoreSchermo());
    await act(async () => {});
    expect(result.current).toBe(false);
  });

  it('sul sito vale false subito e non chiede a React Native Web', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const spia = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    spia.mockClear();
    const { result } = await renderHook(() => useLettoreSchermo());
    expect(result.current).toBe(false);
    await act(async () => {});
    expect(result.current).toBe(false);
    expect(spia).not.toHaveBeenCalled();
  });
});
