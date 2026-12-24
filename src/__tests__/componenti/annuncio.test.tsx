// VoiceOver non legge da solo una scritta che cambia: la si annuncia a mano, una volta sola.
import { renderHook } from '@testing-library/react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import type { ComponentProps, ReactNode } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';

const annuncia = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');

beforeEach(() => annuncia.mockReset());
afterEach(() => jest.restoreAllMocks());

type Prova = { testo: string | null };

describe('useAnnuncioSuIphone', () => {
  it('tace sul primo testo, legge i cambi in coda e non ripete lo stesso', async () => {
    const { rerender } = await renderHook(({ testo }: Prova) => useAnnuncioSuIphone(testo), {
      initialProps: { testo: null } as Prova,
    });
    await rerender({ testo: '6 appuntamenti' });
    expect(annuncia).not.toHaveBeenCalled();
    await rerender({ testo: '4 appuntamenti' });
    expect(annuncia).toHaveBeenCalledWith('4 appuntamenti', { queue: true });
    // Ricarica e torna uguale: non è cambiato niente per chi ascolta.
    await rerender({ testo: null });
    await rerender({ testo: '4 appuntamenti' });
    expect(annuncia).toHaveBeenCalledTimes(1);
  });

  it('con appenaCompare legge anche il primo', async () => {
    await renderHook(() => useAnnuncioSuIphone('Nessun posto libero', { appenaCompare: true }));
    expect(annuncia).toHaveBeenCalledTimes(1);
  });

  it('una schermata sotto un’altra sta zitta', async () => {
    const sotto = { isFocused: () => false } as ComponentProps<
      typeof NavigationContext.Provider
    >['value'];
    await renderHook(() => useAnnuncioSuIphone('Nessun posto libero', { appenaCompare: true }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <NavigationContext.Provider value={sotto}>{children}</NavigationContext.Provider>
      ),
    });
    expect(annuncia).not.toHaveBeenCalled();
  });

  it('su Android e sul sito non fa niente: ci pensa la zona viva', async () => {
    const sistema = Platform.OS;
    for (const os of ['android', 'web'] as const) {
      Platform.OS = os;
      await renderHook(() => useAnnuncioSuIphone('Nessun posto libero', { appenaCompare: true }));
    }
    Platform.OS = sistema;
    expect(annuncia).not.toHaveBeenCalled();
  });
});
