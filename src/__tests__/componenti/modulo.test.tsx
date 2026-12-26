import { render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

const metriche = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

describe('SchermataModulo', () => {
  it('contenuto e pulsante in basso, sopra la barra di sistema', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metriche}>
        <SchermataModulo piede={<Pulsante titolo="Crea account" onPress={() => {}} />}>
          <Testo>Campi</Testo>
        </SchermataModulo>
      </SafeAreaProvider>,
    );
    expect(screen.getByText('Campi')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crea account' })).toBeTruthy();
    expect(screen.getByTestId('modulo-piede')).toHaveStyle({
      paddingBottom: metriche.insets.bottom + tema.spazio.s,
    });
  });

  it('senza piede non lascia spazio vuoto in basso', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metriche}>
        <SchermataModulo>
          <Testo>Campi</Testo>
        </SchermataModulo>
      </SafeAreaProvider>,
    );
    expect(screen.queryByTestId('modulo-piede')).toBeNull();
  });

  it('con il menu sotto, il pulsante sta sopra il menu', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metriche}>
        <SchermataModulo spazioInFondo={120} piede={<Pulsante titolo="Salva" onPress={() => {}} />}>
          <Testo>Campi</Testo>
        </SchermataModulo>
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId('modulo-piede')).toHaveStyle({ paddingBottom: 120 + tema.spazio.s });
  });

  it('quando compare un avviso in fondo ci porta, e di nuovo se lo stesso avviso torna', async () => {
    const inFondo = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => {});
    const pagina = (avviso: string | null) => (
      <SafeAreaProvider initialMetrics={metriche}>
        <SchermataModulo inFondoQuando={avviso}>
          <Testo>Campi</Testo>
        </SchermataModulo>
      </SafeAreaProvider>
    );
    const { rerender } = await render(pagina(null));
    expect(inFondo).not.toHaveBeenCalled();
    await rerender(pagina('Senza rete'));
    await rerender(pagina('Senza rete'));
    expect(inFondo).toHaveBeenCalledTimes(1);
    await rerender(pagina(null));
    await rerender(pagina('Senza rete'));
    expect(inFondo).toHaveBeenCalledTimes(2);
  });
});
