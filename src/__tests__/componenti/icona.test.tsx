import { render, screen } from '@testing-library/react-native';

import { Icona, icone, type NomeIcona } from '@/components/icona';
import { tema } from '@/theme';

describe('Icona', () => {
  it.each(Object.keys(icone) as NomeIcona[])('disegna "%s"', async (nome) => {
    await render(<Icona nome={nome} etichetta={nome} />);
    expect(screen.getByLabelText(nome)).toBeOnTheScreen();
  });

  it('senza scritta accanto ha un nome per lo screen reader', async () => {
    await render(<Icona nome="telefono" etichetta="Chiama il salone" />);
    const icona = screen.getByRole('image', { name: 'Chiama il salone' });
    expect(icona).toBeOnTheScreen();
  });

  it('decorativa: lo screen reader la salta', async () => {
    await render(<Icona nome="forbici" decorativa />);
    expect(screen.queryByRole('image')).toBeNull();
    const icona = screen.getByTestId('icona-forbici', { includeHiddenElements: true });
    expect(icona.props.accessibilityElementsHidden).toBe(true);
    expect(icona.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('misure e colore dai token', async () => {
    await render(
      <>
        <Icona nome="home" misura="menu" peso="fill" colore="oro" etichetta="Home" />
        <Icona nome="mappa" misura="tessera" etichetta="Mappa" />
      </>,
    );
    const home = screen.getByTestId('phosphor-react-native-house-fill', {
      includeHiddenElements: true,
    });
    expect(home.props.width).toBe(tema.misura.iconaMenu);
    expect(home.props.color).toBe(tema.colori.oro);
    const mappa = screen.getByTestId('phosphor-react-native-map-pin-regular', {
      includeHiddenElements: true,
    });
    expect(mappa.props.width).toBe(tema.misura.iconaTessera);
    expect(mappa.props.color).toBe(tema.colori.testo);
  });

  it("il tipo vieta un'icona senza nome e non decorativa", () => {
    // @ts-expect-error manca etichetta o decorativa
    const senzaNome = <Icona nome="home" />;
    expect(senzaNome).toBeTruthy();
  });
});
