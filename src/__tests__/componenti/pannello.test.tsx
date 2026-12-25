import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { KeyboardEvents } from 'react-native-keyboard-controller';
import * as ReactNative from 'react-native';
import type { ReactElement } from 'react';
import { getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PannelloDalBasso } from '@/components/pannello';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { MarginiLaterali } from '@/components/zona-sicura';
import { tema } from '@/theme';

jest.mock('react-native-reanimated', () => {
  const vero = jest.requireActual('react-native-reanimated');
  return {
    ...vero,
    __esModule: true,
    default: vero.default,
    useReducedMotion: jest.fn(() => false),
  };
});
// Lo scorrevole finto dà al pannello uno `scrollTo` da controllare.
const mockScrollTo = jest.fn();
jest.mock('react-native-keyboard-controller', () => {
  const React = jest.requireActual('react');
  const { ScrollView } = jest.requireActual('react-native');
  function Finto({ ref, ...props }: { ref?: unknown }) {
    React.useImperativeHandle(ref, () => ({ scrollTo: mockScrollTo }));
    return React.createElement(ScrollView, props);
  }
  return {
    ...jest.requireActual('react-native-keyboard-controller/jest'),
    KeyboardAwareScrollView: Finto,
  };
});
const riduciMovimento = jest.mocked(Reanimated.useReducedMotion);

const metriche = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const conMargini = (figlio: ReactElement) => (
  <SafeAreaProvider initialMetrics={metriche}>{figlio}</SafeAreaProvider>
);

function Pannello({ visibile, onChiudi = () => {} }: { visibile: boolean; onChiudi?: () => void }) {
  return conMargini(
    <PannelloDalBasso visibile={visibile} onChiudi={onChiudi} titolo="Spostare?">
      <Testo>Contenuto</Testo>
    </PannelloDalBasso>,
  );
}

describe('PannelloDalBasso', () => {
  beforeEach(() => riduciMovimento.mockReturnValue(false));

  // 0.3.0-P15: le sagome erano dello stesso colore del pannello e l'attesa sembrava un vuoto.
  it('le sagome del caricamento si distinguono dal fondo del pannello', async () => {
    await render(
      conMargini(
        <PannelloDalBasso visibile onChiudi={() => {}}>
          <Skeleton altezza={10} />
        </PannelloDalBasso>,
      ),
    );
    expect(screen.getByTestId('pannello')).toHaveStyle({
      backgroundColor: tema.colori.superficie,
    });
    expect(screen.getByTestId('skeleton', { includeHiddenElements: true })).toHaveStyle({
      backgroundColor: tema.colori.superficieAlta,
    });
  });

  it('mai più alto dello schermo sotto la barra di stato; col telefono girato fuori dalla tacca', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 844, height: 390 },
          insets: { top: 0, left: 47, right: 47, bottom: 21 },
        }}
      >
        {/* Come nell'app: dentro i margini laterali presi alla radice. */}
        <MarginiLaterali>
          <PannelloDalBasso visibile onChiudi={() => {}} titolo="Spostare?">
            <Testo>Contenuto</Testo>
          </PannelloDalBasso>
        </MarginiLaterali>
      </SafeAreaProvider>,
    );
    // I margini stanno dentro la zona che scorre: un contenuto ai bordi non viene tagliato.
    expect(
      Object.assign(
        {},
        ...[screen.getByTestId('pannello-contenuto').props.contentContainerStyle].flat(),
      ),
    ).toMatchObject({
      paddingLeft: 47 + tema.spazio.margineSchermata,
      paddingRight: 47 + tema.spazio.margineSchermata,
    });
    // L'altezza massima viene dalla finestra (nei test quella finta di React Native) meno il
    // margine in alto.
    const { height } = ReactNative.Dimensions.get('window');
    expect(screen.getByTestId('pannello')).toHaveStyle({ maxHeight: height });
  });

  it('se il contenuto non ci sta scorre, e trascinare non chiude più', async () => {
    await render(<Pannello visibile />);
    const zona = screen.getByTestId('pannello-contenuto');
    expect(zona.props.scrollEnabled).toBe(false);
    await act(async () => {
      fireEvent(zona, 'layout', {
        nativeEvent: { layout: { height: 300, width: 390, x: 0, y: 0 } },
      });
      fireEvent(zona, 'contentSizeChange', 390, 900);
    });
    expect(screen.getByTestId('pannello-contenuto').props.scrollEnabled).toBe(true);
  });

  // 0.3.0-P19: nel browser e nei test la tastiera del telefono non c'è. Qui si controlla che il
  // contenuto stia nello scorrevole che la segue, nel modo che fa salire anche il pannello.
  it('il contenuto segue la tastiera, e i pulsanti si toccano senza chiuderla prima', async () => {
    await render(<Pannello visibile />);
    expect(screen.getByTestId('pannello-contenuto').props).toMatchObject({
      mode: 'layout',
      keyboardShouldPersistTaps: 'handled',
    });
    expect(screen.getByTestId('pannello-contenuto').props.bottomOffset).toBeGreaterThan(
      tema.misura.pulsantePrincipale,
    );
  });

  // Su iPhone il campo restava coperto fino alla prima lettera: a tastiera aperta si misura e si scorre.
  it.each([
    ['coperto', 700, true],
    ['già in vista', 100, false],
  ])('a tastiera aperta, con il campo %s', async (_nome, y, scorre) => {
    const { height } = ReactNative.Dimensions.get('window');
    const campo = {
      measureInWindow: (f: (...m: number[]) => void) => f(16, (y * height) / 844, 358, 52),
    };
    const attivo = jest
      .spyOn(ReactNative.TextInput.State, 'currentlyFocusedInput')
      .mockReturnValue(campo as never);
    const ascolta = jest.mocked(KeyboardEvents.addListener);
    ascolta.mockClear();
    try {
      await render(<Pannello visibile />);
      const zona = screen.getByTestId('pannello-contenuto');
      mockScrollTo.mockClear();
      const aperta = ascolta.mock.calls.find(([nome]) => nome === 'keyboardDidShow')?.[1];
      await act(async () => aperta?.({ height: height * 0.4 } as never));
      expect(mockScrollTo).toHaveBeenCalledTimes(scorre ? 1 : 0);
      // Il contenuto si allunga dopo: si ricontrolla.
      await fireEvent(zona, 'contentSizeChange', 390, 900);
      expect(mockScrollTo).toHaveBeenCalledTimes(scorre ? 2 : 0);
    } finally {
      attivo.mockRestore();
    }
  });

  // Sul sito `currentlyFocusedInput` non esiste: senza tastiera aperta non si chiama (0.3.0-P31).
  it('senza tastiera aperta non cerca il campo, anche se il contenuto si allunga', async () => {
    const attivo = jest.spyOn(ReactNative.TextInput.State, 'currentlyFocusedInput');
    try {
      await render(<Pannello visibile />);
      await fireEvent(screen.getByTestId('pannello-contenuto'), 'contentSizeChange', 390, 900);
      expect(attivo).not.toHaveBeenCalled();
    } finally {
      attivo.mockRestore();
    }
  });

  it('pieno: alto quanto si può, qualunque sia il contenuto', async () => {
    await render(
      conMargini(
        <PannelloDalBasso visibile pieno onChiudi={() => {}}>
          <Testo>Contenuto</Testo>
        </PannelloDalBasso>,
      ),
    );
    const { height } = ReactNative.Dimensions.get('window');
    expect(screen.getByTestId('pannello')).toHaveStyle({ height: height - metriche.insets.top });
  });

  it('aperto: titolo, contenuto, raggio in alto e margine sopra la barra di sistema', async () => {
    await render(<Pannello visibile />);
    expect(screen.getByRole('header', { name: 'Spostare?' })).toBeTruthy();
    expect(screen.getByText('Contenuto')).toBeTruthy();
    const pannello = screen.getByTestId('pannello');
    expect(pannello).toHaveStyle({
      borderTopLeftRadius: tema.raggio.pannello,
      borderTopRightRadius: tema.raggio.pannello,
      backgroundColor: tema.colori.superficie,
      paddingBottom: metriche.insets.bottom + tema.spazio.l,
    });
    expect(pannello.props.accessibilityViewIsModal).toBe(true);
  });

  it('prima di conoscere la sua altezza è invisibile, così non compare già al suo posto', async () => {
    await render(<Pannello visibile />);
    // Con altezza 0 lo spostamento sarebbe 0: senza opacità 0 si vedrebbe per qualche fotogramma
    // prima di salire. La salita vera è provata nel browser (handoff/tappa-1/REVISIONE-design-system.md).
    expect(screen.getByTestId('pannello')).toHaveStyle({ opacity: 0 });
  });

  it('chiuso: non mostra niente', async () => {
    await render(<Pannello visibile={false} />);
    expect(screen.queryByText('Contenuto')).toBeNull();
  });

  it('il velo è scuro e lo chiude; ha un nome per lo screen reader', async () => {
    const chiudi = jest.fn();
    await render(<Pannello visibile onChiudi={chiudi} />);
    // Nei test il velo resta all'opacità di partenza (0): l'animazione di Reanimated non aggiorna
    // le props che legge Testing Library, quindi si cerca anche tra gli elementi nascosti.
    const velo = screen.getByRole('button', { name: 'Chiudi', includeHiddenElements: true });
    expect(velo).toHaveStyle({ backgroundColor: tema.colori.velo });
    await fireEvent.press(velo);
    expect(chiudi).toHaveBeenCalledTimes(1);
  });

  it('si chiude con il gesto "indietro" di VoiceOver', async () => {
    const chiudi = jest.fn();
    await render(<Pannello visibile onChiudi={chiudi} />);
    await fireEvent(screen.getByTestId('pannello'), 'accessibilityEscape');
    expect(chiudi).toHaveBeenCalledTimes(1);
  });

  it("resta montato durante l'animazione di chiusura, poi sparisce", async () => {
    jest.useFakeTimers();
    try {
      const { rerender } = await render(<Pannello visibile />);
      await rerender(<Pannello visibile={false} />);
      expect(screen.getByText('Contenuto')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(tema.movimento.rapido * 4);
      });
      expect(screen.queryByText('Contenuto')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('onChiuso arriva solo a chiusura finita, non a metà animazione', async () => {
    jest.useFakeTimers();
    try {
      const chiuso = jest.fn();
      const elemento = (visibile: boolean) =>
        conMargini(
          <PannelloDalBasso visibile={visibile} onChiudi={() => {}} onChiuso={chiuso}>
            <Testo>Contenuto</Testo>
          </PannelloDalBasso>,
        );
      const { rerender } = await render(elemento(true));
      await rerender(elemento(false));
      expect(chiuso).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(tema.movimento.rapido * 4);
      });
      expect(chiuso).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('riaperto subito dopo la chiusura torna visibile', async () => {
    const { rerender } = await render(<Pannello visibile={false} />);
    await rerender(<Pannello visibile />);
    expect(screen.getByText('Contenuto')).toBeTruthy();
  });

  it('su schermo largo è una finestra centrata da 480, senza maniglia, che non si trascina', async () => {
    // La finestra di un computer: si cambia come la cambierebbe il sistema.
    const prima = ReactNative.Dimensions.get('window');
    const finestra = { width: 1280, height: 800, scale: 2, fontScale: 1 };
    ReactNative.Dimensions.set({ window: finestra, screen: finestra });
    try {
      await render(<Pannello visibile />);
      expect(screen.getByTestId('pannello')).toHaveStyle({
        maxWidth: tema.misura.finestra,
        borderRadius: tema.raggio.pannello,
        maxHeight: 800 - tema.spazio.xl * 2,
      });
      expect(JSON.stringify(screen.getByTestId('pannello').props.style)).not.toContain(
        'translateY',
      );
      expect(getByGestureTestId('pannello-trascina').config.enabled).toBe(false);
      // Il velo lo chiude come sul telefono.
      expect(screen.getByTestId('pannello-velo', { includeHiddenElements: true })).toBeTruthy();
    } finally {
      ReactNative.Dimensions.set({ window: prima, screen: prima });
    }
  });

  it('con "riduci movimento" non scorre: compare in dissolvenza', async () => {
    riduciMovimento.mockReturnValue(true);
    await render(<Pannello visibile />);
    const stile = screen.getByTestId('pannello').props.style;
    expect(JSON.stringify(stile)).not.toContain('translateY');
  });
});

// Lo stile che Reanimated ha calcolato (i tipi dicono quelli del sito, dove non prende argomenti).
const stileAnimato = () =>
  (Reanimated.getAnimatedStyle as unknown as (c: unknown) => unknown)(
    screen.getByTestId('pannello'),
  );

describe('PannelloDalBasso non chiudibile (azione in corso)', () => {
  beforeEach(() => riduciMovimento.mockReturnValue(false));

  // Nei test gli eventi di Gesture Handler non arrivano ai worklet di Reanimated: si chiamano
  // direttamente le funzioni del gesto (sul telefono girano sul thread dell'interfaccia).
  function trascinaGiu(dy: number) {
    const gesto = getByGestureTestId('pannello-trascina') as unknown as {
      handlers: Record<
        'onUpdate' | 'onEnd',
        (e: { translationY: number; velocityY: number }) => void
      >;
    };
    gesto.handlers.onUpdate({ translationY: dy, velocityY: 0 });
    gesto.handlers.onEnd({ translationY: dy, velocityY: 0 });
  }

  it('velo, tasto indietro, gesto di VoiceOver e trascinamento non lo chiudono', async () => {
    const chiudi = jest.fn();
    await render(
      conMargini(
        <PannelloDalBasso visibile chiudibile={false} onChiudi={chiudi} titolo="Disdici?">
          <Testo>Contenuto</Testo>
        </PannelloDalBasso>,
      ),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Chiudi', includeHiddenElements: true }),
    );
    await fireEvent(screen.getByTestId('pannello'), 'accessibilityEscape');
    // Il tasto indietro di Android arriva al Modal che contiene il pannello.
    let modale = screen.getByTestId('pannello').parent;
    while (modale && typeof modale.props.onRequestClose !== 'function') modale = modale.parent;
    await act(async () => modale?.props.onRequestClose());
    expect(modale).toBeTruthy();
    // Il gesto è spento; anche un trascinamento già partito non lo chiude.
    expect(getByGestureTestId('pannello-trascina').config.enabled).toBe(false);
    await act(async () => trascinaGiu(1000));
    expect(chiudi).not.toHaveBeenCalled();
  });

  it('trascinato giù ma tenuto aperto: torna al suo posto, non resta fermo a metà', async () => {
    jest.useFakeTimers();
    try {
      const chiudi = jest.fn();
      const { rerender } = await render(
        conMargini(
          <PannelloDalBasso visibile onChiudi={chiudi} titolo="Disdici?">
            <Testo>Contenuto</Testo>
          </PannelloDalBasso>,
        ),
      );
      await fireEvent(screen.getByTestId('pannello'), 'layout', {
        nativeEvent: { layout: { height: 300, width: 390, x: 0, y: 0 } },
      });
      await act(async () => {
        jest.advanceTimersByTime(tema.movimento.normale * 4);
      });
      // Durante la disdetta il pannello diventa non chiudibile mentre il dito lo tiene giù.
      await act(async () => {
        const gesto = getByGestureTestId('pannello-trascina') as unknown as {
          handlers: { onUpdate: (e: { translationY: number }) => void };
        };
        gesto.handlers.onUpdate({ translationY: 250 });
        jest.advanceTimersByTime(50);
      });
      expect(stileAnimato()).toMatchObject({
        transform: [{ translateY: 250 }],
      });
      await rerender(
        conMargini(
          <PannelloDalBasso visibile chiudibile={false} onChiudi={chiudi} titolo="Disdici?">
            <Testo>Contenuto</Testo>
          </PannelloDalBasso>,
        ),
      );
      await act(async () => {
        trascinaGiu(250);
        jest.advanceTimersByTime(10);
      });
      await act(async () => {
        jest.advanceTimersByTime(tema.movimento.rapido * 4);
      });
      expect(chiudi).not.toHaveBeenCalled();
      expect(stileAnimato()).toMatchObject({
        transform: [{ translateY: 0 }],
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
