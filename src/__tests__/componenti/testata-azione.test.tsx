import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Testata } from '@/components/testata';
import { tema } from '@/theme';

describe('Testata', () => {
  it('ha la freccia "Indietro" e l’etichetta della schermata', async () => {
    const indietro = jest.fn();
    await render(<Testata etichetta="Nuovo account" onIndietro={indietro} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));

    expect(indietro).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Nuovo account')).toBeOnTheScreen();
  });

  it('l’etichetta non si taglia: con il testo ingrandito va sotto la freccia (0.5.0-P5)', async () => {
    const vera = Dimensions.get('window');
    try {
      Dimensions.set({ window: { ...vera, width: 390, fontScale: 1 }, screen: vera });
      await render(<Testata etichetta="Nuovo appuntamento" onIndietro={() => {}} />);
      expect(screen.getByText('Nuovo appuntamento').props.numberOfLines).toBeUndefined();
      expect(screen.getByTestId('testata')).toHaveStyle({ flexWrap: 'nowrap' });
      await act(async () =>
        Dimensions.set({ window: { ...vera, width: 320, fontScale: 2 }, screen: vera }),
      );
      expect(screen.getByTestId('testata')).toHaveStyle({ flexWrap: 'wrap' });
    } finally {
      await act(async () => Dimensions.set({ window: vera, screen: vera }));
    }
  });
});

describe('AzioneTesto', () => {
  it('è un pulsante con il suo nome, alto almeno quanto l’area da toccare', async () => {
    const tocco = jest.fn();
    await render(<AzioneTesto titolo="Password dimenticata?" onPress={tocco} />);
    const azione = screen.getByRole('button', { name: 'Password dimenticata?' });

    await fireEvent.press(azione);

    expect(tocco).toHaveBeenCalledTimes(1);
    expect(azione).toHaveStyle({ minHeight: tema.misura.areaToccabileMinima });
  });

  it('con un’etichetta più lunga la dice allo screen reader', async () => {
    await render(
      <AzioneTesto
        titolo="Invia di nuovo"
        etichetta="Invia di nuovo il codice"
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Invia di nuovo il codice' })).toBeOnTheScreen();
  });

  it('disattivata non risponde', async () => {
    const tocco = jest.fn();
    await render(<AzioneTesto titolo="Invia di nuovo" onPress={tocco} disattivata />);

    await fireEvent.press(screen.getByRole('button', { name: 'Invia di nuovo' }));

    expect(tocco).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Invia di nuovo' })).toBeDisabled();
  });
});
