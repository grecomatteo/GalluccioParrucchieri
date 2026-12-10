import { fireEvent, render, screen } from '@testing-library/react-native';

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
