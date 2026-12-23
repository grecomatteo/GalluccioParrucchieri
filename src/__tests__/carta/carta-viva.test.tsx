import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Profiler, useState } from 'react';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';

import { CartaViva, type PropsCartaViva } from '@/components/carta-fedelta/carta-viva';

const nascosti = { includeHiddenElements: true } as const;
const base = {
  larghezza: 350,
  nome: 'Marco Rossi',
  numero: 482,
  timbri: 8,
  totale: 10,
  premio: { sconto: 20, testo: 'su un prodotto a scelta tra quelli in salone' },
} as const;

jest.mock('react-native-reanimated', () => {
  const vero = jest.requireActual('react-native-reanimated');
  return {
    ...vero,
    __esModule: true,
    default: vero.default,
    useReducedMotion: jest.fn(() => false),
  };
});
const riduciMovimento = jest.mocked(Reanimated.useReducedMotion);
type Stile = { opacity: number; transform: object[] };
const stileAnimato = Reanimated.getAnimatedStyle as unknown as (c: unknown) => Stile;

const ridisegni = jest.fn();

function Prova(props: Partial<PropsCartaViva>) {
  const [lato, setLato] = useState<'fronte' | 'retro'>('fronte');
  return (
    <GestureHandlerRootView>
      <Profiler id="carta" onRender={ridisegni}>
        <CartaViva {...base} lato={lato} onGira={setLato} {...props} />
      </Profiler>
    </GestureHandlerRootView>
  );
}

const avanti = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const stile = (id: string) => stileAnimato(screen.getByTestId(id, nascosti));
const opacita = () => [stile('faccia-fronte').opacity, stile('faccia-retro').opacity];
const pulsante = () => screen.getByRole('button');

// Nei test gli eventi di Gesture Handler non arrivano ai worklet di Reanimated: si chiamano
// direttamente le funzioni del gesto (sul telefono girano sul thread dell'interfaccia).
type Evento = { x: number; y: number; translationX: number; translationY: number };
const gesto = () =>
  getByGestureTestId('carta-trascina') as unknown as {
    config: Record<string, unknown>;
    handlers: Record<'onBegin' | 'onUpdate' | 'onEnd' | 'onFinalize', (e: Evento) => void>;
  };
const evento = (dx: number, dy: number) => ({
  x: 175 + dx,
  y: 118 + dy,
  translationX: dx,
  translationY: dy,
});
const trascina = (dx: number, dy: number) =>
  act(async () => {
    gesto().handlers.onBegin(evento(0, 0));
    gesto().handlers.onUpdate(evento(dx, dy));
  });
const lascia = (dx: number, dy: number) =>
  act(async () => {
    gesto().handlers.onEnd(evento(dx, dy));
    gesto().handlers.onFinalize(evento(dx, dy));
  });

beforeEach(() => {
  jest.useFakeTimers();
  ridisegni.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('girare la carta', () => {
  it('un tocco la gira e un altro la riporta: l’opacità passa da un lato all’altro', async () => {
    await render(<Prova />);
    expect(opacita()).toEqual([1, 0]);
    await fireEvent.press(pulsante());
    await avanti(2000);
    expect(opacita()).toEqual([0, 1]);
    await fireEvent.press(pulsante());
    await avanti(2000);
    expect(opacita()).toEqual([1, 0]);
  });

  it('lo screen reader ha un pulsante solo, che dice il lato e l’azione', async () => {
    await render(<Prova />);
    expect(pulsante()).toHaveAccessibleName(
      'Carta fedeltà, 8 timbri su 10. Mancano 2 timbri allo sconto.',
    );
    expect(pulsante().props.accessibilityActions).toEqual([
      { name: 'gira', label: 'Gira la carta' },
    ]);
    await fireEvent(pulsante(), 'accessibilityAction', { nativeEvent: { actionName: 'gira' } });
    expect(pulsante()).toHaveAccessibleName(
      'Retro della carta. Mancano 2 timbri allo sconto. 20% di sconto su un prodotto a scelta tra quelli in salone.',
    );
    expect(screen.queryByText('Marco Rossi')).toBeNull();
    expect(screen.queryByText('Timbri allo sconto')).toBeNull();
  });

  it('il QR si legge solo con il retro in vista e non sparisce a metà del giro', async () => {
    await render(<Prova timbri={10} retro={<Text>QR</Text>} />);
    expect(screen.queryByText('QR')).toBeNull();
    await fireEvent.press(pulsante());
    expect(screen.getByText('QR')).toBeTruthy();
    await fireEvent.press(pulsante());
    expect(screen.queryByText('QR')).toBeNull();
    expect(screen.getByText('QR', nascosti)).toBeTruthy();
  });

  it('un tocco che si alza lontano non la gira; Invio, spazio e un dito fermo sì', async () => {
    const onGira = jest.fn();
    await render(<Prova onGira={onGira} />);
    const punto = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });
    await fireEvent(pulsante(), 'pressIn', punto(100, 100));
    await fireEvent(pulsante(), 'press', punto(102, 160));
    expect(onGira).not.toHaveBeenCalled();
    await fireEvent(pulsante(), 'pressIn', punto(100, 100));
    await fireEvent(pulsante(), 'press', punto(103, 104));
    expect(onGira).toHaveBeenCalledTimes(1);
    // La tastiera del sito manda gli stessi eventi, senza coordinate.
    await fireEvent(pulsante(), 'pressIn', { nativeEvent: { key: 'Enter' } });
    await fireEvent(pulsante(), 'press', { nativeEvent: { key: 'Enter' } });
    expect(onGira).toHaveBeenCalledTimes(2);
  });

  it('chi la usa la può riportare sul fronte', async () => {
    const { rerender } = await render(<Prova lato="retro" />);
    await avanti(2000);
    expect(opacita()).toEqual([0, 1]);
    await rerender(<Prova lato="fronte" />);
    await avanti(2000);
    expect(opacita()).toEqual([1, 0]);
  });
});

describe('trascinare la carta', () => {
  it('parte in orizzontale dopo 8 punti e lascia lo scorrimento a chi va in verticale', async () => {
    await render(<Prova />);
    expect(gesto().config).toMatchObject({
      activeOffsetXStart: -8,
      activeOffsetXEnd: 8,
      failOffsetYStart: -8,
      failOffsetYEnd: 8,
    });
  });

  it('se il dito va in verticale si inclina appena toccata e torna dritta, senza spostarsi', async () => {
    await render(<Prova />);
    const ferma = stile('faccia-fronte').transform;
    await act(async () => gesto().handlers.onBegin(evento(80, 40)));
    await avanti(300);
    expect(stile('faccia-fronte').transform).not.toEqual(ferma);
    // Il gesto fallisce: arriva solo la fine.
    await act(async () => gesto().handlers.onFinalize(evento(80, 60)));
    await avanti(4000);
    expect(stile('faccia-fronte').transform).toEqual(ferma);
  });

  it('torna dritta quando la si lascia e React non ridisegna mai', async () => {
    await render(<Prova />);
    const ferma = stile('faccia-fronte').transform;
    ridisegni.mockClear();
    await trascina(90, 40);
    await avanti(1000);
    const [, sposta] = stile('faccia-fronte').transform as { translateX?: number }[];
    // 120 · tanh(90 / 120), come il prototipo.
    expect(sposta?.translateX).toBeCloseTo(76.2, 0);
    await lascia(90, 40);
    await avanti(4000);
    expect(stile('faccia-fronte').transform).toEqual(ferma);
    expect(ridisegni).not.toHaveBeenCalled();
  });
});

describe('il clic che il browser manda dopo un trascinamento', () => {
  it('non gira la carta; un tocco dopo sì', async () => {
    await render(<Prova />);
    await trascina(90, 0);
    await lascia(90, 0);
    await fireEvent.press(pulsante());
    await avanti(2000);
    expect(opacita()).toEqual([1, 0]);
    await fireEvent.press(pulsante());
    await avanti(2000);
    expect(opacita()).toEqual([0, 1]);
  });
});

describe('timbri nuovi', () => {
  const opacitaNuovi = () =>
    screen.getAllByTestId('timbro-nuovo', nascosti).map((t) => stileAnimato(t).opacity);

  it('battono uno dopo l’altro, al più tre, e la carta ha un contraccolpo', async () => {
    await render(<Prova timbri={8} nuovi={6} />);
    const ferma = stile('faccia-fronte').transform;
    expect(opacitaNuovi()).toEqual([0, 0, 0]);
    // 400 ms di attesa, poi un timbro ogni 250: il primo ha toccato la carta, il terzo non è partito.
    await avanti(800);
    const [primo, , terzo] = opacitaNuovi();
    expect(primo).toBe(1);
    expect(terzo).toBe(0);
    expect(stile('faccia-fronte').transform).not.toEqual(ferma);
    await avanti(5000);
    expect(opacitaNuovi()).toEqual([1, 1, 1]);
    expect(stile('faccia-fronte').transform).toEqual(ferma);
  });

  it('un timbro che arriva a schermata aperta batte anche se il precedente ha già finito', async () => {
    const { rerender } = await render(<Prova timbri={8} nuovi={1} />);
    await avanti(3000);
    expect(opacitaNuovi()).toEqual([1]);
    await rerender(<Prova timbri={9} nuovi={1} />);
    expect(opacitaNuovi()).toEqual([0]);
    await avanti(3000);
    expect(opacitaNuovi()).toEqual([1]);
  });

  it('se i timbri sono meno dei nuovi batte solo quelli che ci sono', async () => {
    await render(<Prova timbri={1} nuovi={3} />);
    expect(screen.getAllByTestId('timbro-nuovo', nascosti)).toHaveLength(1);
  });
});

describe('riduci movimento', () => {
  beforeEach(() => {
    riduciMovimento.mockReturnValue(true);
  });
  afterEach(() => {
    riduciMovimento.mockReturnValue(false);
  });

  it('niente inclinazione, dissolvenza al posto del giro, timbri già posati', async () => {
    await render(<Prova nuovi={2} />);
    expect(screen.queryAllByTestId('timbro-nuovo', nascosti)).toHaveLength(0);
    const ferma = stile('faccia-fronte').transform;
    expect(gesto().config.enabled).toBe(false);
    await fireEvent.press(pulsante());
    await avanti(125);
    const [fronte, retro] = opacita() as number[];
    expect(fronte).toBeGreaterThan(0);
    expect(retro).toBeGreaterThan(0);
    expect(stile('faccia-fronte').transform).toEqual(ferma);
    await avanti(1000);
    expect(opacita()).toEqual([0, 1]);
  });
});
