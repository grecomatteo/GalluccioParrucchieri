import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { Casella } from '@/components/casella';
import { Interruttore } from '@/components/interruttore';
import { tema } from '@/theme';
import { contrasto } from '@/theme/conversioni';

describe('Casella', () => {
  it('spenta: quadrato vuoto con il filo; lo screen reader la legge non selezionata', async () => {
    await render(
      <Casella etichetta="Accetto la privacy" selezionata={false} onCambia={() => {}} />,
    );
    const casella = screen.getByRole('checkbox', { name: 'Accetto la privacy' });
    expect(casella).not.toBeChecked();
    expect(screen.getByTestId('casella-quadrato')).toHaveStyle({
      borderColor: tema.colori.bordoForte,
      backgroundColor: 'transparent',
    });
  });

  it('spuntata: quadrato oro con la spunta scura', async () => {
    await render(<Casella etichetta="Accetto" selezionata onCambia={() => {}} />);
    expect(screen.getByRole('checkbox', { name: 'Accetto' })).toBeChecked();
    expect(screen.getByTestId('casella-quadrato')).toHaveStyle({
      backgroundColor: tema.colori.oro,
    });
    expect(screen.getByTestId('icona-spunta', { includeHiddenElements: true })).toBeTruthy();
  });

  it('tutta la riga si tocca, alta almeno 44, e dice il nuovo valore', async () => {
    const cambia = jest.fn();
    await render(<Casella etichetta="Accetto" selezionata={false} onCambia={cambia} />);
    const casella = screen.getByRole('checkbox', { name: 'Accetto' });
    expect(StyleSheet.flatten(casella.props.style).minHeight).toBeGreaterThanOrEqual(
      tema.misura.areaToccabileMinima,
    );
    await fireEvent.press(casella);
    expect(cambia).toHaveBeenCalledWith(true);
  });

  it('disattivata: non risponde e lo dice', async () => {
    const cambia = jest.fn();
    await render(<Casella etichetta="Accetto" selezionata={false} onCambia={cambia} disattivata />);
    const casella = screen.getByRole('checkbox', { name: 'Accetto' });
    expect(casella).toBeDisabled();
    await fireEvent.press(casella);
    expect(cambia).not.toHaveBeenCalled();
  });
});

describe('Interruttore', () => {
  it.each([
    [2, 'row'],
    // Accanto alla levetta "appuntamenti" si spezzava.
    [3.1, 'column'],
  ] as const)('con il testo a %d volte va in %s', async (fontScale, flexDirection) => {
    const vera = Dimensions.get('window');
    Dimensions.set({ window: { ...vera, width: 375, fontScale }, screen: vera });
    await render(
      <Interruttore testID="riga" etichetta="Appuntamenti" acceso onCambia={() => {}} />,
    );
    expect(screen.getByTestId('riga')).toHaveStyle({ flexDirection });
    await act(async () => Dimensions.set({ window: vera, screen: vera }));
  });

  it('un solo elemento per lo screen reader, con scritta, descrizione e stato', async () => {
    await render(
      <Interruttore
        etichetta="Promemoria"
        descrizione="Il giorno prima"
        acceso
        onCambia={() => {}}
      />,
    );
    const riga = screen.getByRole('switch', { name: 'Promemoria, Il giorno prima' });
    expect(riga).toBeChecked();
    expect(screen.getAllByRole('switch')).toHaveLength(1);
  });

  it('spento, il binario si vede: bordo-forte, almeno 3:1 sul fondo', async () => {
    await render(<Interruttore etichetta="Promemoria" acceso={false} onCambia={() => {}} />);
    const levetta = screen.getByTestId('interruttore-levetta', { includeHiddenElements: true });
    expect(levetta.props.tintColor ?? levetta.props.trackColor?.false).toBe(tema.colori.bordoForte);
    expect(contrasto(tema.colori.bordoForte, tema.colori.sfondo)).toBeGreaterThanOrEqual(3);
  });

  it('acceso in oro', async () => {
    await render(<Interruttore etichetta="Promemoria" acceso onCambia={() => {}} />);
    const levetta = screen.getByTestId('interruttore-levetta', { includeHiddenElements: true });
    expect(levetta.props.onTintColor ?? levetta.props.trackColor?.true).toBe(tema.colori.oro);
  });

  it('toccando la riga o la levetta cambia valore', async () => {
    const cambia = jest.fn();
    await render(<Interruttore etichetta="Promemoria" acceso={false} onCambia={cambia} />);
    await fireEvent.press(screen.getByRole('switch', { name: 'Promemoria' }));
    expect(cambia).toHaveBeenLastCalledWith(true);
    await fireEvent(
      screen.getByTestId('interruttore-levetta', { includeHiddenElements: true }),
      'valueChange',
      true,
    );
    expect(cambia).toHaveBeenCalledTimes(2);
  });

  it('disattivato: non risponde', async () => {
    const cambia = jest.fn();
    await render(
      <Interruttore etichetta="Promemoria" acceso={false} onCambia={cambia} disattivato />,
    );
    const riga = screen.getByRole('switch', { name: 'Promemoria' });
    expect(riga).toBeDisabled();
    expect(StyleSheet.flatten(riga.props.style).opacity).toBeLessThan(1);
    await fireEvent.press(riga);
    expect(cambia).not.toHaveBeenCalled();
  });
});
