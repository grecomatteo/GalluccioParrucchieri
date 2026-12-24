import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet } from 'react-native';

import {
  BarraMenu,
  scalaMassimaNomeVoce,
  useMargineBarraMenu,
  type VoceMenu,
} from '@/components/barra-menu';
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

describe('BarraMenu', () => {
  it('quattro schede con nome; quella attiva è selezionata', async () => {
    await render(<BarraMenu voci={voci} attiva="carta" onSeleziona={() => {}} />);
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: 'Carta' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Home' })).not.toBeSelected();
    // VoiceOver dice già "scheda, 1 di 4": niente suggerimento che lo ripeta.
    expect(screen.getByRole('tab', { name: 'Home' }).props.accessibilityHint).toBeUndefined();
  });

  it('su Android la posizione arriva come suggerimento, perché TalkBack non la dice', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(<BarraMenu voci={voci} attiva="carta" onSeleziona={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Home' }).props.accessibilityHint).toBe('1 di 4');
    jest.restoreAllMocks();
  });

  it("la voce attiva ha l'icona piena e il nome chiaro, le altre no", async () => {
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
    const pesi = jest.mocked(Icona).mock.calls.map(([props]) => props.peso);
    expect(pesi.slice(-4)).toEqual(['fill', 'regular', 'regular', 'regular']);
    expect(screen.getByText('Home')).toHaveStyle({ color: tema.colori.testo });
    expect(screen.getByText('Profilo')).toHaveStyle({ color: tema.colori.testoSecondario });
  });

  it('toccare una voce dice quale', async () => {
    const seleziona = jest.fn();
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={seleziona} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Prenota' }));
    expect(seleziona).toHaveBeenCalledWith('prenota');
  });

  it('pillola galleggiante: raggio 28, ombra, alta almeno 70; ogni voce almeno 44', async () => {
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
    const barra = screen.getByTestId('barra-menu');
    expect(StyleSheet.flatten(barra.props.style)).toMatchObject({
      borderRadius: tema.raggio.pannello,
      minHeight: tema.misura.barraMenu,
      boxShadow: tema.ombra.sospeso,
    });
    for (const voce of screen.getAllByRole('tab')) {
      expect(StyleSheet.flatten(voce.props.style).minHeight).toBeGreaterThanOrEqual(
        tema.misura.areaToccabileMinima,
      );
    }
  });

  it('il nome della voce cresce con il sistema fino al 150%, poi resta su una riga', async () => {
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
    const nome = screen.getByText('Prenota');
    expect(nome.props.maxFontSizeMultiplier).toBe(scalaMassimaNomeVoce);
    expect(nome.props.numberOfLines).toBe(1);
  });

  describe('quando i nomi non stanno in riga (prova 0.3.0, P7)', () => {
    const vera = Dimensions.get('window');
    const finestra = (width: number, fontScale: number) =>
      Dimensions.set({ window: { ...vera, width, fontScale }, screen: { ...vera, width } });
    afterEach(() => Dimensions.set({ window: vera, screen: vera }));

    it.each([
      ['sito con lo zoom al 200%', 195, 1, false],
      ['telefono stretto con il testo al massimo', 320, 3.1, false],
      ['telefono di 360 con il testo al massimo', 360, 3.1, true],
      ['telefono di 280 a testo normale', 280, 1, true],
    ])('%s', async (_caso, larghezza, scala, visibili) => {
      finestra(larghezza, scala);
      await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
      expect(screen.queryAllByText('Prenota')).toHaveLength(visibili ? 1 : 0);
      // Lo screen reader legge comunque ogni voce.
      expect(screen.getByRole('tab', { name: 'Prenota' })).toBeOnTheScreen();
    });

    it('sotto i 240 punti ogni voce resta larga almeno 44', async () => {
      finestra(195, 1);
      const { result } = await renderHook(() => useMargineBarraMenu());
      await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
      const { paddingHorizontal, borderWidth } = StyleSheet.flatten(
        screen.getByTestId('barra-menu').props.style,
      );
      const perVoce = (195 - 2 * (result.current + paddingHorizontal + borderWidth)) / voci.length;
      expect(perVoce).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
    });
  });
});
