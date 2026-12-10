import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Icona } from '@/components/icona';
import { PulsanteAccesso } from '@/components/pulsante-accesso';
import { tema } from '@/theme';

const busta = <Icona nome="email" misura="tessera" colore="suOro" decorativa />;

describe('PulsanteAccesso', () => {
  it.each(['marchi', 'oro'] as const)(
    '%s: quadrato di 76, nome per lo screen reader',
    async (fondo) => {
      await render(
        <PulsanteAccesso etichetta="Continua con l'email" fondo={fondo} onPress={() => {}}>
          {busta}
        </PulsanteAccesso>,
      );
      const pulsante = screen.getByRole('button', { name: "Continua con l'email" });
      expect(StyleSheet.flatten(pulsante.props.style)).toMatchObject({
        width: tema.misura.pulsanteAccesso,
        height: tema.misura.pulsanteAccesso,
        backgroundColor: fondo === 'oro' ? tema.colori.oro : tema.colori.fondoMarchi,
      });
    },
  );

  it('il fondo dei marchi è bianco puro, come chiedono Apple e Google', () => {
    expect(tema.colori.fondoMarchi).toBe('#FFFFFF');
  });

  it("in caricamento: non risponde, mostra l'attesa e lo dice", async () => {
    const tocco = jest.fn();
    await render(
      <PulsanteAccesso etichetta="Continua con Apple" fondo="marchi" onPress={tocco} inCaricamento>
        {busta}
      </PulsanteAccesso>,
    );
    const pulsante = screen.getByRole('button', { name: 'Continua con Apple' });
    expect(pulsante.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(screen.getByTestId('pulsante-accesso-in-caricamento')).toBeTruthy();
    await fireEvent.press(pulsante);
    expect(tocco).not.toHaveBeenCalled();
  });

  it('risponde al tocco', async () => {
    const tocco = jest.fn();
    await render(
      <PulsanteAccesso etichetta="Continua con Google" fondo="marchi" onPress={tocco}>
        {busta}
      </PulsanteAccesso>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Continua con Google' }));
    expect(tocco).toHaveBeenCalledTimes(1);
  });
});
