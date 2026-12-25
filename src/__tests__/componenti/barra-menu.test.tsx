import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet } from 'react-native';

import { BarraMenu, useMargineBarraMenu, type VoceMenu } from '@/components/barra-menu';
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

  it('solo icone: niente scritte, piena quella attiva; i nomi li legge lo screen reader', async () => {
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
    const pesi = jest.mocked(Icona).mock.calls.map(([props]) => props.peso);
    expect(pesi.slice(-4)).toEqual(['fill', 'regular', 'regular', 'regular']);
    for (const { nome } of voci) {
      expect(screen.queryByText(nome)).toBeNull();
      expect(screen.getByRole('tab', { name: nome })).toBeOnTheScreen();
    }
  });

  it('toccare una voce dice quale', async () => {
    const seleziona = jest.fn();
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={seleziona} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Prenota' }));
    expect(seleziona).toHaveBeenCalledWith('prenota');
  });

  it('pillola galleggiante: ombra, alta almeno 62; ogni voce almeno 44', async () => {
    await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
    const barra = screen.getByTestId('barra-menu');
    expect(StyleSheet.flatten(barra.props.style)).toMatchObject({
      borderRadius: tema.raggio.pillola,
      minHeight: tema.misura.barraMenu,
      boxShadow: tema.ombra.sospeso,
    });
    for (const voce of screen.getAllByRole('tab')) {
      expect(StyleSheet.flatten(voce.props.style).minHeight).toBeGreaterThanOrEqual(
        tema.misura.areaToccabileMinima,
      );
    }
  });

  describe('finestra strettissima (sito con lo zoom al 200%)', () => {
    const vera = Dimensions.get('window');
    const finestra = (width: number, fontScale: number) =>
      Dimensions.set({ window: { ...vera, width, fontScale }, screen: { ...vera, width } });
    afterEach(() => Dimensions.set({ window: vera, screen: vera }));

    it('sotto i 240 punti ogni voce resta larga almeno 44', async () => {
      finestra(195, 1);
      const { result } = await renderHook(() => useMargineBarraMenu());
      await render(<BarraMenu voci={voci} attiva="home" onSeleziona={() => {}} />);
      const { paddingHorizontal } = StyleSheet.flatten(
        screen.getByTestId('barra-menu').props.style,
      );
      const perVoce = (195 - 2 * (result.current + paddingHorizontal)) / voci.length;
      expect(perVoce).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
    });
  });
});
