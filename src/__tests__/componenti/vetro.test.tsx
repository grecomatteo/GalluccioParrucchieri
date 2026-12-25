// Il vetro della barra del menu: quale materiale si usa su ogni telefono.
import { render, screen } from '@testing-library/react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform } from 'react-native';

import { Vetro } from '@/components/vetro';
import { tema } from '@/theme';

jest.mock('expo-glass-effect', () => ({
  ...jest.requireActual('expo-glass-effect'),
  isLiquidGlassAvailable: jest.fn(),
  isGlassEffectAPIAvailable: jest.fn(),
}));

const nascosti = { includeHiddenElements: true };

describe('Vetro', () => {
  it.each([
    ['iOS 26: il Liquid Glass del sistema', 'ios', true, true, 'vetro-liquido'],
    ["beta di iOS 26 senza l'API: l'app si chiuderebbe", 'ios', true, false, 'vetro-pieno'],
    ['iPhone precedenti', 'ios', false, false, 'vetro-pieno'],
    ['Android', 'android', false, false, 'vetro-pieno'],
  ] as const)('%s', async (_caso, sistema, vetro, api, atteso) => {
    jest.replaceProperty(Platform, 'OS', sistema);
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(vetro);
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(api);
    await render(<Vetro />);
    const altro = atteso === 'vetro-pieno' ? 'vetro-liquido' : 'vetro-pieno';
    expect(screen.getByTestId(atteso, nascosti)).toBeTruthy();
    expect(screen.queryByTestId(altro, nascosti)).toBeNull();
  });

  it('il fondo pieno ha il colore delle card, mai trasparente', async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(false);
    await render(<Vetro />);
    expect(screen.getByTestId('vetro-pieno', nascosti)).toHaveStyle({
      backgroundColor: tema.colori.superficie,
    });
  });

  it('non prende tocchi e lo screen reader lo salta', async () => {
    await render(<Vetro />);
    expect(screen.queryByTestId('vetro')).toBeNull();
    expect(screen.getByTestId('vetro', nascosti).props.pointerEvents).toBe('none');
  });
});
