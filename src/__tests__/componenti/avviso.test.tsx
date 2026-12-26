import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { altezzaRiga, tema } from '@/theme';

describe('AvvisoInLinea', () => {
  afterEach(() => jest.restoreAllMocks());

  it('errore: è un avviso, letto subito, su fondo di pericolo', async () => {
    await render(<AvvisoInLinea>Codice sbagliato, riprova</AvvisoInLinea>);
    const avviso = screen.getByRole('alert', { name: 'Codice sbagliato, riprova' });
    expect(avviso.props.accessibilityLiveRegion).toBe('assertive');
    expect(avviso).toHaveStyle({ backgroundColor: tema.colori.pericoloSfondo });
  });

  it('informazione: letta quando lo screen reader è libero', async () => {
    await render(<AvvisoInLinea tipo="informazione">Ti abbiamo mandato un codice</AvvisoInLinea>);
    const avviso = screen.getByLabelText('Ti abbiamo mandato un codice');
    expect(avviso.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('su iPhone lo annuncia quando compare e quando cambia', async () => {
    const annuncia = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    const { rerender } = await render(<AvvisoInLinea>Primo</AvvisoInLinea>);
    expect(annuncia).toHaveBeenCalledWith('Primo');
    await rerender(<AvvisoInLinea>Secondo</AvvisoInLinea>);
    expect(annuncia).toHaveBeenLastCalledWith('Secondo');
  });

  it("l'icona sta al centro della prima riga del testo, anche se è più alta della riga", async () => {
    await render(
      <AvvisoInLinea>Connessione assente o lenta. Controlla la rete e riprova</AvvisoInLinea>,
    );
    expect(screen.getByTestId('icona-errore', { includeHiddenElements: true })).toHaveStyle({
      // Nei test il testo di sistema è al 200%: la prima riga è alta il doppio.
      height: 2 * altezzaRiga('secondario'),
      justifyContent: 'center',
    });
  });
});
