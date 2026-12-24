import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { Etichetta, Testo, Titolo } from '@/components/testo';
import { tema, useFinestra } from '@/theme';

jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useFinestra: jest.fn(() => ({ larghezza: null, scalaTesto: 1 })),
}));

describe('Testo', () => {
  it('usa lo stile corpo e il colore del testo di base', async () => {
    await render(<Testo>Ciao</Testo>);
    expect(screen.getByText('Ciao')).toHaveStyle({
      ...tema.testo.corpo.stile,
      color: tema.colori.testo,
    });
  });

  it('lo stile secondario è grigio, a meno che si chieda un altro colore', async () => {
    await render(
      <>
        <Testo stile="secondario">Sotto</Testo>
        <Testo stile="secondario" colore="pericolo">
          Rosso
        </Testo>
      </>,
    );
    expect(screen.getByText('Sotto')).toHaveStyle({ color: tema.colori.testoSecondario });
    expect(screen.getByText('Rosso')).toHaveStyle({ color: tema.colori.pericolo });
  });

  it('cifre fisse per orari e prezzi', async () => {
    await render(<Testo cifreFisse>17:30</Testo>);
    expect(screen.getByText('17:30')).toHaveStyle({ fontVariant: ['tabular-nums'] });
  });

  it('il testo normale cresce con il sistema senza tetto, e non si taglia', async () => {
    await render(<Testo>Una frase lunga</Testo>);
    const testo = screen.getByText('Una frase lunga');
    expect(testo.props.maxFontSizeMultiplier).toBeUndefined();
    expect(testo.props.numberOfLines).toBeUndefined();
    expect(testo.props.allowFontScaling).not.toBe(false);
  });
});

describe('Etichetta', () => {
  it('è maiuscola con textTransform, ma il testo resta scritto normale', async () => {
    await render(<Etichetta>Prossimo appuntamento</Etichetta>);
    const etichetta = screen.getByText('Prossimo appuntamento');
    expect(etichetta).toHaveStyle({
      textTransform: 'uppercase',
      color: tema.colori.testoSecondario,
    });
  });
});

describe('Titolo', () => {
  it("è un'intestazione letta per intero, con il punto finale in oro", async () => {
    await render(<Titolo>Cosa facciamo?</Titolo>);
    const titolo = screen.getByRole('header', { name: 'Cosa facciamo?' });
    expect(titolo).toHaveStyle({ ...tema.testo.titoloM.stile, color: tema.colori.testo });
    expect(screen.getByText('?')).toHaveStyle({ color: tema.colori.oro });
  });

  it('sul fondo oro (colore suOro) anche il punto finale è scuro', async () => {
    await render(<Titolo colore="suOro">Ci vediamo giovedì.</Titolo>);
    expect(screen.getByRole('header', { name: 'Ci vediamo giovedì.' })).toHaveStyle({
      color: tema.colori.suOro,
    });
    expect(screen.getByText('.')).toHaveStyle({ color: tema.colori.suOro });
  });

  it('senza punto finale non aggiunge niente', async () => {
    await render(<Titolo livello="s">I barbieri</Titolo>);
    expect(screen.getByRole('header', { name: 'I barbieri' })).toBeOnTheScreen();
    expect(screen.queryByText('.')).toBeNull();
  });

  it('i titoli grandi hanno il tetto alla crescita, quello di sezione no', async () => {
    await render(
      <>
        <Titolo livello="xl">Ci vediamo giovedì.</Titolo>
        <Titolo livello="s">Orari</Titolo>
      </>,
    );
    expect(
      screen.getByRole('header', { name: 'Ci vediamo giovedì.' }).props.maxFontSizeMultiplier,
    ).toBe(1.3);
    expect(
      screen.getByRole('header', { name: 'Orari' }).props.maxFontSizeMultiplier,
    ).toBeUndefined();
  });

  it('su Android lascia spazio sopra agli accenti delle maiuscole ("È")', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'android', configurable: true });
    try {
      await render(<Titolo livello="l">È ora.</Titolo>);
      const stile = StyleSheet.flatten(screen.getByRole('header', { name: 'È ora.' }).props.style);
      const { fontSize = 0, lineHeight = 0 } = tema.testo.titoloL.stile;
      expect(stile.paddingTop).toBe(Math.ceil(fontSize - lineHeight));
      expect(stile.marginTop).toBe(-Math.ceil(fontSize - lineHeight));
    } finally {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }
  });

  it('su iPhone non serve', async () => {
    await render(<Titolo livello="l">È ora.</Titolo>);
    const stile = StyleSheet.flatten(screen.getByRole('header', { name: 'È ora.' }).props.style);
    expect(stile.paddingTop).toBeUndefined();
  });
});

describe('Titolo su schermi stretti e con il testo ingrandito', () => {
  const finestra = (larghezza: number, scalaTesto = 1) =>
    jest.mocked(useFinestra).mockReturnValue({ larghezza, scalaTesto });

  afterEach(() => jest.mocked(useFinestra).mockReturnValue({ larghezza: null, scalaTesto: 1 }));

  it('a 390 punti "Prenota in tre tocchi." resta alla misura del tema', async () => {
    finestra(390);
    await render(<Titolo livello="xl">Prenota in tre tocchi.</Titolo>);
    expect(screen.getByRole('header')).toHaveStyle({
      fontSize: tema.testo.titoloXl.stile.fontSize,
    });
  });

  it('a 320 punti si rimpicciolisce perché "PRENOTA" stia nella riga', async () => {
    finestra(320);
    await render(<Titolo livello="xl">Prenota in tre tocchi.</Titolo>);
    const { fontSize, lineHeight } = StyleSheet.flatten(screen.getByRole('header').props.style);
    const disponibile = 320 - 2 * tema.spazio.margineSchermata;
    expect(fontSize).toBeLessThan(tema.testo.titoloXl.stile.fontSize ?? 0);
    expect('PRENOTA'.length * 0.6 * fontSize).toBeLessThanOrEqual(disponibile);
    // L'interlinea scende in proporzione: le righe non si sovrappongono.
    expect(lineHeight / fontSize).toBeCloseTo(
      (tema.testo.titoloXl.stile.lineHeight ?? 0) / (tema.testo.titoloXl.stile.fontSize ?? 1),
      1,
    );
  });

  it('un nome lungo nel saluto non esce dallo schermo', async () => {
    finestra(390);
    await render(<Titolo livello="l">Ciao, Massimiliano</Titolo>);
    const { fontSize } = StyleSheet.flatten(screen.getByRole('header').props.style);
    expect('MASSIMILIANO'.length * 0.6 * fontSize).toBeLessThanOrEqual(390 - 40);
  });

  it('su telefono tiene conto del testo ingrandito, fino al tetto del titolo', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
    try {
      finestra(390, 2);
      await render(<Titolo livello="xl">Prenota in tre tocchi.</Titolo>);
      const { fontSize } = StyleSheet.flatten(screen.getByRole('header').props.style);
      const tetto = tema.testo.titoloXl.scalaMassima ?? 1;
      expect('PRENOTA'.length * 0.6 * fontSize * tetto).toBeLessThanOrEqual(390 - 40);
    } finally {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }
  });
});

it.each([
  [195, 0],
  [390, tema.testo.etichetta.stile.letterSpacing],
])(
  'etichetta a %d punti: con lo zoom al 200%% niente spaziatura larga',
  async (larghezza, atteso) => {
    jest.mocked(useFinestra).mockReturnValue({ larghezza, scalaTesto: 1 });
    await render(<Etichetta>Prossimo appuntamento</Etichetta>);
    expect(screen.getByText('Prossimo appuntamento')).toHaveStyle({ letterSpacing: atteso });
    jest.mocked(useFinestra).mockReturnValue({ larghezza: null, scalaTesto: 1 });
  },
);
