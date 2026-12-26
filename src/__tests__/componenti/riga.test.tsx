import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { RigaDiElenco } from '@/components/riga';
import { tema } from '@/theme';

const vera = Dimensions.get('window');
const finestra = (width: number, fontScale: number) =>
  Dimensions.set({ window: { ...vera, width, fontScale }, screen: vera });
afterEach(() => Dimensions.set({ window: vera, screen: vera }));

describe('RigaDiElenco', () => {
  it.each([
    [375, 1, 'row'],
    [375, 2, 'row'],
    // Le dimensioni di accessibilità di iPhone: accanto all'icona "Informativa" si spezzava.
    [375, 3.1, 'column'],
    [195, 1, 'column'],
  ] as const)('larga %d con il testo a %d volte: %s', async (larghezza, scala, verso) => {
    finestra(larghezza, scala);
    await render(<RigaDiElenco testID="riga" titolo="Informativa" icona="data" />);
    expect(screen.getByTestId('riga')).toHaveStyle({ flexDirection: verso });
  });

  it('nome, riga sotto e valore a cifre fisse, letti insieme dallo screen reader', async () => {
    await render(<RigaDiElenco titolo="Marco Rossi" sottotitolo="12 tagli" valore="17:30" />);
    expect(screen.getByLabelText('Marco Rossi, 12 tagli, 17:30')).toBeTruthy();
    expect(screen.getByText('Marco Rossi')).toHaveStyle(tema.testo.riga.stile);
    expect(screen.getByText('12 tagli')).toHaveStyle({ color: tema.colori.testoSecondario });
    expect(screen.getByText('17:30')).toHaveStyle({ fontVariant: ['tabular-nums'] });
  });

  it('senza azione non è un pulsante e non ha la freccia', async () => {
    await render(<RigaDiElenco titolo="Privacy" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('icona-avanti', { includeHiddenElements: true })).toBeNull();
  });

  it('un’azione che non apre una pagina non ha la freccia', async () => {
    await render(<RigaDiElenco titolo="Esci" onPress={() => {}} freccia={false} />);
    expect(screen.getByRole('button', { name: 'Esci' })).toBeOnTheScreen();
    expect(screen.queryByTestId('icona-avanti', { includeHiddenElements: true })).toBeNull();
  });

  it('il marchio occupa lo stesso posto di un’icona: i testi restano in colonna', async () => {
    await render(<RigaDiElenco titolo="WhatsApp" marchio="whatsapp" onPress={() => {}} />);
    const marchio = screen.getByTestId('marchio-whatsapp', { includeHiddenElements: true });
    const { width } = StyleSheet.flatten(marchio.props.style);
    const { margin } = StyleSheet.flatten(marchio.parent?.props.style);
    expect(width + margin * 2).toBe(tema.misura.icona);
  });

  it('con azione: pulsante con freccia decorativa, area toccabile di almeno 44', async () => {
    const tocco = jest.fn();
    await render(<RigaDiElenco titolo="Notifiche" onPress={tocco} />);
    const riga = screen.getByRole('button', { name: 'Notifiche' });
    expect(StyleSheet.flatten(riga.props.style).minHeight).toBeGreaterThanOrEqual(
      tema.misura.areaToccabileMinima,
    );
    expect(screen.getByTestId('icona-avanti', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(riga);
    expect(tocco).toHaveBeenCalledTimes(1);
  });

  it('separatore sotto, tranne se si chiede di toglierlo (ultima riga)', async () => {
    await render(
      <>
        <RigaDiElenco testID="prima" titolo="Uno" />
        <RigaDiElenco testID="ultima" titolo="Due" separatore={false} />
      </>,
    );
    expect(screen.getByTestId('prima')).toHaveStyle({
      borderBottomWidth: 1,
      borderBottomColor: tema.colori.bordo,
    });
    expect(screen.getByTestId('ultima')).toHaveStyle({ borderBottomWidth: 0 });
  });

  it('il nome per lo screen reader si può dare per intero', async () => {
    await render(<RigaDiElenco titolo="Luigi" valore="8" etichetta="Luigi, 8 appuntamenti oggi" />);
    expect(screen.getByLabelText('Luigi, 8 appuntamenti oggi')).toBeTruthy();
  });

  it('con il testo grande il nome va a capo invece di tagliarsi', async () => {
    await render(<RigaDiElenco titolo="Un nome molto lungo che non sta in una riga" />);
    expect(screen.getByText(/Un nome molto lungo/).props.numberOfLines).toBeUndefined();
  });
});
