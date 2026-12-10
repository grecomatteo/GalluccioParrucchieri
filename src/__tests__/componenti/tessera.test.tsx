import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { TesseraIcona } from '@/components/tessera';
import { tema } from '@/theme';

describe('TesseraIcona', () => {
  it('quadrato con icona piena da 30 e nome per lo screen reader', async () => {
    const tocco = jest.fn();
    await render(<TesseraIcona icona="telefono" etichetta="Chiama il salone" onPress={tocco} />);
    const tessera = screen.getByRole('button', { name: 'Chiama il salone' });
    expect(StyleSheet.flatten(tessera.props.style)).toMatchObject({
      minWidth: tema.misura.tesseraIcona,
      minHeight: tema.misura.tesseraIcona,
      backgroundColor: tema.colori.superficie,
    });
    expect(screen.getByTestId('icona-telefono', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(tessera);
    expect(tocco).toHaveBeenCalledTimes(1);
  });

  it('il tipo vieta una tessera senza nome', () => {
    // @ts-expect-error: senza scritta il nome per lo screen reader è obbligatorio
    const senzaNome = <TesseraIcona icona="mappa" onPress={() => {}} />;
    expect(senzaNome).toBeTruthy();
  });
});
