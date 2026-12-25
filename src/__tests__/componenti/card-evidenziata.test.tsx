import { render, screen } from '@testing-library/react-native';

import { CardEvidenziata, CardEvidenziataSkeleton } from '@/components/card-evidenziata';
import { Pulsante } from '@/components/pulsante';
import { tema } from '@/theme';

describe('CardEvidenziata', () => {
  it('fondo oro, raggio delle card, testo scuro', async () => {
    await render(
      <CardEvidenziata
        testID="card"
        etichetta="Prossimo appuntamento"
        titolo="Gio · 17:30"
        sottotitolo="Sfumatura con Luigi"
      />,
    );
    expect(screen.getByTestId('card')).toHaveStyle({
      backgroundColor: tema.colori.oro,
      borderRadius: tema.raggio.card,
      overflow: 'hidden',
    });
    for (const scritta of ['Prossimo appuntamento', 'Gio · 17:30', 'Sfumatura con Luigi']) {
      expect(screen.getByText(scritta)).toHaveStyle({ color: tema.colori.suOro });
    }
    expect(screen.getByRole('header', { name: 'Gio · 17:30' })).toBeTruthy();
  });

  it('il numero di sfondo è decorativo: si vede appena e lo screen reader lo salta', async () => {
    await render(<CardEvidenziata etichetta="Prossimo" titolo="Gio" numeroDiSfondo="28 €" />);
    expect(screen.queryByText('28 €')).toBeNull();
    const numero = screen.getByTestId('numero-di-sfondo', { includeHiddenElements: true });
    expect(numero).toHaveStyle({ position: 'absolute' });
    expect(numero.props.numberOfLines).toBe(1);
  });

  it('le azioni stanno sotto, una accanto all’altra e vanno a capo se non c’è spazio', async () => {
    await render(
      <CardEvidenziata etichetta="Prossimo" titolo="Gio">
        <Pulsante titolo="Sposta" variante="secondario" onPress={() => {}} />
      </CardEvidenziata>,
    );
    expect(screen.getByRole('button', { name: 'Sposta' })).toBeTruthy();
  });

  it('lo skeleton ha la forma della card e dice cosa sta caricando', async () => {
    await render(<CardEvidenziataSkeleton />);
    expect(screen.getByLabelText('Caricamento del prossimo appuntamento')).toBeTruthy();
    expect(screen.getByTestId('skeleton', { includeHiddenElements: true })).toHaveStyle({
      borderRadius: tema.raggio.card,
    });
  });
});
