import { render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LayoutSviluppo from '@/app/(sviluppo)/_layout';
import Catalogo from '@/app/(sviluppo)/catalogo';

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`vai a ${href}`}</Text>;
  },
  Stack: () => {
    const { Text } = jest.requireActual('react-native');
    return <Text>pagine di sviluppo</Text>;
  },
}));

describe('pagine di sviluppo', () => {
  const sviluppo = __DEV__;
  afterEach(() => {
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = sviluppo;
  });

  it('in sviluppo il catalogo si apre', async () => {
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = true;
    await render(<LayoutSviluppo />);
    expect(screen.getByText('pagine di sviluppo')).toBeOnTheScreen();
  });

  it('nelle build di produzione e nel sito esportato rimanda alla Home', async () => {
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
    await render(<LayoutSviluppo />);
    expect(screen.getByText('vai a /')).toBeOnTheScreen();
    expect(screen.queryByText('pagine di sviluppo')).toBeNull();
  });

  it('il catalogo mostra ogni componente', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        {/* Come nell'app (src/app/_layout.tsx): l'elenco riordinabile usa i gesti. */}
        <GestureHandlerRootView>
          <Catalogo />
        </GestureHandlerRootView>
      </SafeAreaProvider>,
    );
    expect(screen.getByRole('header', { name: 'Catalogo.' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button').length).toBeGreaterThanOrEqual(6);
    expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText('Carico il prossimo appuntamento')).toBeOnTheScreen();
  });
});
