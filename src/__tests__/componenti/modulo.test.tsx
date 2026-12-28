import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, ScrollView } from 'react-native';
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

  it('il campo attivo sta sopra tutto il piede, anche quando cresce per un avviso', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metriche}>
        <SchermataModulo piede={<Pulsante titolo="Accedi" onPress={() => {}} />}>
          <Testo>Campi</Testo>
        </SchermataModulo>
      </SafeAreaProvider>,
    );
    const spazio = () => {
      let nodo: ReturnType<typeof screen.getByText> | null = screen.getByText('Campi');
      while (nodo && nodo.props.bottomOffset === undefined) nodo = nodo.parent;
      return nodo?.props.bottomOffset;
    };
    expect(spazio()).toBe(tema.misura.pulsantePrincipale + tema.spazio.xl);
    const dentro = screen.getByTestId('modulo-piede').children[0] as never;
    await fireEvent(dentro, 'layout', { nativeEvent: { layout: { height: 190 } } });
    expect(spazio()).toBe(190 + tema.spazio.xl);
  });

  describe('schermo basso', () => {
    const prima = { window: Dimensions.get('window'), screen: Dimensions.get('screen') };
    afterEach(() => act(() => Dimensions.set(prima)));
    const disegna = async (width: number, height: number, fontScale: number, daVedere?: number) => {
      Dimensions.set({ ...prima, window: { width, height, scale: 2, fontScale } });
      await render(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width, height },
            insets: { top: 20, left: 0, right: 0, bottom: 0 },
          }}
        >
          <SchermataModulo
            spazioInFondo={110}
            daVedere={daVedere}
            piede={<Pulsante titolo="Conferma la giornata" onPress={() => {}} />}
          >
            <Testo>Chi è venuto</Testo>
          </SchermataModulo>
        </SafeAreaProvider>,
      );
    };

    it.each([
      ['telefono in orizzontale', 844, 390, 1],
      ['telefono piccolo con il testo al 200%', 320, 568, 2],
    ])('%s: il pulsante scorre in fondo al contenuto', async (_, larghezza, altezza, scala) => {
      await disegna(larghezza, altezza, scala);
      expect(screen.queryByTestId('modulo-piede')).toBeNull();
      expect(screen.getByTestId('modulo-piede-scorre')).toBeTruthy();
      expect(screen.getAllByRole('button', { name: 'Conferma la giornata' })).toHaveLength(1);
    });

    it.each([
      ['telefono piccolo', 320, 568, 1],
      ['telefono con il testo al 200%', 390, 844, 2],
    ])('%s: resta fisso', async (_, larghezza, altezza, scala) => {
      await disegna(larghezza, altezza, scala);
      expect(screen.getByTestId('modulo-piede')).toBeTruthy();
      expect(screen.queryByTestId('modulo-piede-scorre')).toBeNull();
    });

    it('scorre se la prima cosa da vedere finirebbe sotto il pulsante, altrimenti no', async () => {
      // 568 meno 20 di barra di stato, 110 di menu e il pulsante: restano meno di 380 punti.
      await disegna(320, 568, 1, 380);
      expect(screen.getByTestId('modulo-piede-scorre')).toBeTruthy();
      await screen.unmount();
      await disegna(390, 844, 1, 380);
      expect(screen.getByTestId('modulo-piede')).toBeTruthy();
    });

    it('il messaggio dell’invio sta sopra il pulsante; se il piede scorre la pagina ci va', async () => {
      const inFondo = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => {});
      const pagina = (messaggio: string | null) => (
        <SafeAreaProvider initialMetrics={metriche}>
          <SchermataModulo
            messaggio={messaggio ? <Testo>{messaggio}</Testo> : null}
            piede={<Pulsante titolo="Accedi" onPress={() => {}} />}
          >
            <Testo>Campi</Testo>
          </SchermataModulo>
        </SafeAreaProvider>
      );
      await act(() =>
        Dimensions.set({ ...prima, window: { width: 390, height: 844, scale: 2, fontScale: 1 } }),
      );
      const { rerender } = await render(pagina('Password sbagliata'));
      expect(
        within(screen.getByTestId('modulo-piede')).getByText('Password sbagliata'),
      ).toBeTruthy();
      expect(inFondo).not.toHaveBeenCalled();
      await rerender(pagina(null));
      await act(() =>
        Dimensions.set({ ...prima, window: { width: 844, height: 300, scale: 2, fontScale: 1 } }),
      );
      expect(inFondo).not.toHaveBeenCalled();
      await rerender(pagina('Password sbagliata'));
      expect(screen.getByTestId('modulo-piede-scorre')).toBeTruthy();
      expect(inFondo).toHaveBeenCalledTimes(1);
      inFondo.mockRestore();
    });

    it('conta l’altezza vera del pulsante, con quello che ha sopra', async () => {
      await disegna(320, 568, 1);
      const dentro = screen.getByTestId('modulo-piede').children[0] as unknown as Parameters<
        typeof fireEvent
      >[0];
      await fireEvent(dentro, 'layout', { nativeEvent: { layout: { height: 190 } } });
      const scorre = screen.getByTestId('modulo-piede-scorre');
      // La stessa altezza, misurata lì: non torna fisso.
      await fireEvent(scorre, 'layout', { nativeEvent: { layout: { height: 190 } } });
      expect(screen.getByTestId('modulo-piede-scorre')).toBeTruthy();
    });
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
