// Il vetro della barra del menu: quale materiale si usa su ogni telefono.
import { render, screen } from '@testing-library/react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, Text } from 'react-native';

import { SottoIlVetro, Vetro } from '@/components/vetro';
import { tema } from '@/theme';

jest.mock('expo-glass-effect', () => ({
  ...jest.requireActual('expo-glass-effect'),
  isLiquidGlassAvailable: jest.fn(() => false),
  isGlassEffectAPIAvailable: jest.fn(() => false),
}));

const nascosti = { includeHiddenElements: true };
const c = (id: string) => screen.queryByTestId(id, nascosti) !== null;
const materiali = () => ['vetro-liquido', 'vetro-sfocato', 'vetro-pieno'].filter(c);

function android(versione: number) {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(versione);
}

function scheda(aperta = 'home') {
  return render(
    <>
      <SottoIlVetro chiave="home">
        <Text>Contenuto</Text>
      </SottoIlVetro>
      <Vetro sopra={aperta} />
    </>,
  );
}

describe('Vetro', () => {
  it('iOS 26: il Liquid Glass del sistema', async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(true);
    await scheda();
    expect(materiali()).toEqual(['vetro-liquido']);
  });

  it("una beta di iOS 26 senza l'API non lo usa: l'app si chiuderebbe", async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(false);
    await scheda();
    expect(materiali()).toEqual(['vetro-sfocato']);
  });

  it('iPhone precedenti: sfocatura del sistema', async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(false);
    await scheda();
    expect(materiali()).toEqual(['vetro-sfocato']);
  });

  it('Android da 12: sfoca la scheda aperta', async () => {
    android(31);
    await scheda();
    expect(materiali()).toEqual(['vetro-sfocato']);
  });

  it('Android da 12, scheda non ancora montata: fondo pieno, mai un buco', async () => {
    android(36);
    await scheda('carta');
    expect(materiali()).toEqual(['vetro-pieno']);
  });

  it('Android fino a 11: fondo pieno, senza sfocatura', async () => {
    android(30);
    await scheda();
    expect(materiali()).toEqual(['vetro-pieno']);
    expect(screen.getByTestId('vetro-pieno', nascosti)).toHaveStyle({
      backgroundColor: tema.colori.superficie,
    });
    expect(screen.getByText('Contenuto')).toBeOnTheScreen();
  });

  it('non prende tocchi e lo screen reader lo salta', async () => {
    await scheda();
    expect(screen.queryByTestId('vetro')).toBeNull();
    expect(screen.getByTestId('vetro', nascosti).props.pointerEvents).toBe('none');
  });
});
