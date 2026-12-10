import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { BarraAlta } from '@/components/barra-alta';
import type { VoceMenu } from '@/components/barra-menu';
import { Icona } from '@/components/icona';
import { tema } from '@/theme';

jest.mock('@/components/icona', () => {
  const vero = jest.requireActual('@/components/icona');
  return { ...vero, Icona: jest.fn(vero.Icona) };
});

const voci: VoceMenu<'home' | 'prenota' | 'carta' | 'profilo'>[] = [
  { chiave: 'home', nome: 'Home', icona: 'home' },
  { chiave: 'prenota', nome: 'Prenota', icona: 'prenota' },
  { chiave: 'carta', nome: 'Carta', icona: 'carta' },
  { chiave: 'profilo', nome: 'Profilo', icona: 'profilo' },
];

async function mostra(props: Partial<Parameters<typeof BarraAlta>[0]> = {}) {
  const seleziona = jest.fn();
  const marchio = jest.fn();
  await render(
    <BarraAlta
      voci={voci}
      attiva="home"
      onSeleziona={seleziona}
      marchio={<Text>Galluccio</Text>}
      etichettaMarchio="Galluccio, vai alla Home"
      onMarchio={marchio}
      {...props}
    />,
  );
  return { seleziona, marchio };
}

describe('BarraAlta', () => {
  it('quattro voci con il nome; quella attiva è selezionata, con fondo e icona piena', async () => {
    await mostra({ attiva: 'carta' });

    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: 'Carta' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Home' })).not.toBeSelected();
    expect(screen.getByTestId('barra-alta-carta')).toHaveStyle({
      backgroundColor: tema.colori.superficie,
    });
    const pesi = jest.mocked(Icona).mock.calls.map(([props]) => props.peso);
    expect(pesi.slice(-4)).toEqual(['regular', 'regular', 'fill', 'regular']);
    expect(screen.getByText('Carta')).toHaveStyle({ color: tema.colori.testo });
    expect(screen.getByText('Prenota')).toHaveStyle({ color: tema.colori.testoSecondario });
  });

  it('toccare una voce dice quale; il marchio porta alla Home', async () => {
    const { seleziona, marchio } = await mostra();

    await fireEvent.press(screen.getByRole('tab', { name: 'Profilo' }));
    await fireEvent.press(screen.getByRole('link', { name: /vai alla Home/ }));

    expect(seleziona).toHaveBeenCalledWith('profilo');
    expect(marchio).toHaveBeenCalled();
  });

  it("mostra l'azione dopo le voci", async () => {
    await mostra({
      azione: (
        <Pressable accessibilityRole="button">
          <Text>Accedi</Text>
        </Pressable>
      ),
    });

    expect(screen.getByRole('button', { name: 'Accedi' })).toBeOnTheScreen();
  });

  it("l'azione sta fuori dal gruppo delle schede", async () => {
    await mostra({
      azione: (
        <Pressable accessibilityRole="button" testID="azione">
          <Text>Accedi</Text>
        </Pressable>
      ),
    });

    const schede = screen.getByTestId('barra-alta-voci');
    expect(schede).toHaveProp('accessibilityRole', 'tablist');
    expect(schede).not.toContainElement(screen.getByTestId('azione'));
  });

  it('lascia spazio ai margini di sistema', async () => {
    await mostra({ margini: { top: 24, left: 10, right: 12 } });

    expect(screen.getByTestId('barra-alta')).toHaveStyle({
      paddingTop: 24,
      paddingLeft: 10 + tema.spazio.xxl,
      paddingRight: 12 + tema.spazio.xxl,
    });
  });

  it('è alta almeno quanto il token e ogni voce ha l’area toccabile minima', async () => {
    await mostra();

    expect(screen.getByTestId('barra-alta')).toHaveStyle({ minHeight: tema.misura.barraAlta });
    expect(screen.getByTestId('barra-alta-home')).toHaveStyle({
      minHeight: tema.misura.areaToccabileMinima,
    });
  });
});
