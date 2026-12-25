import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import {
  destinazione,
  distanza,
  ElencoRiordinabile,
  scostamento,
  sposta,
} from '@/components/elenco-riordinabile';
import { RigaDiElenco } from '@/components/riga';
import { Testo } from '@/components/testo';

describe('conti dell’ordine', () => {
  it('sposta una voce e le altre scorrono', () => {
    expect(sposta(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(sposta(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('fuori dai limiti o sul posto non cambia niente (e non modifica l’originale)', () => {
    const voci = ['a', 'b', 'c'];
    expect(sposta(voci, 1, 1)).toEqual(voci);
    expect(sposta(voci, -1, 0)).toEqual(voci);
    expect(sposta(voci, 0, 3)).toEqual(voci);
    expect(sposta(voci, 0, 2)).not.toBe(voci);
    expect(voci).toEqual(['a', 'b', 'c']);
  });

  it('la voce trascinata cade dove arriva il suo centro, anche con righe di altezze diverse', () => {
    const altezze = [60, 60, 90, 60];
    // Ferma: resta al suo posto.
    expect(destinazione(altezze, 8, 1, 0)).toBe(1);
    // Giù di poco meno di metà della riga dopo: resta; oltre la metà: passa sotto.
    expect(destinazione(altezze, 8, 0, 30)).toBe(0);
    expect(destinazione(altezze, 8, 0, 40)).toBe(1);
    // Fino in fondo e oltre: ultima posizione; sopra la prima: prima.
    expect(destinazione(altezze, 8, 0, 1000)).toBe(3);
    expect(destinazione(altezze, 8, 3, -1000)).toBe(0);
    // Elenco vuoto o indice assurdo: nessun salto.
    expect(destinazione([], 8, 0, 50)).toBe(0);
    expect(destinazione(altezze, 8, 7, 50)).toBe(7);
  });

  it('le righe tra partenza e arrivo fanno posto della misura della voce trascinata', () => {
    const altezze = [60, 60, 90, 60];
    // La prima scende in terza posizione: seconda e terza salgono di 68.
    expect([0, 1, 2, 3].map((i) => scostamento(altezze, 8, 0, 2, i))).toEqual([0, -68, -68, 0]);
    // La terza (alta 90) sale in prima: prima e seconda scendono di 98.
    expect([0, 1, 2, 3].map((i) => scostamento(altezze, 8, 2, 0, i))).toEqual([98, 98, 0, 0]);
    // Nessuna sollevata: nessuno si muove.
    expect(scostamento(altezze, 8, -1, 2, 1)).toBe(0);
  });

  it('al rilascio la voce scivola di quanto misurano le righe che scavalca', () => {
    const altezze = [60, 60, 90, 60];
    expect(distanza(altezze, 8, 0, 2)).toBe(68 + 98);
    expect(distanza(altezze, 8, 3, 1)).toBe(-(68 + 98));
    expect(distanza(altezze, 8, 1, 1)).toBe(0);
    expect(distanza(altezze, 8, -1, 2)).toBe(0);
  });
});

type Servizio = { id: string; nome: string };
const servizi: Servizio[] = [
  { id: '1', nome: 'Taglio' },
  { id: '2', nome: 'Barba' },
  { id: '3', nome: 'Sfumatura' },
];

function ElencoDiProva({ onRiordina }: { onRiordina?: (voci: Servizio[]) => void }) {
  const [voci, setVoci] = useState(servizi);
  return (
    <GestureHandlerRootView>
      <ElencoRiordinabile
        voci={voci}
        chiave={(s) => s.id}
        nome={(s) => s.nome}
        disegna={(s) => <Testo stile="riga">{s.nome}</Testo>}
        onRiordina={(nuove) => {
          setVoci(nuove);
          onRiordina?.(nuove);
        }}
      />
    </GestureHandlerRootView>
  );
}

const ordine = () => screen.getAllByText(/^(Taglio|Barba|Sfumatura)$/).map((t) => t.props.children);

describe('ElencoRiordinabile sul telefono', () => {
  it('la maniglia è regolabile per lo screen reader: dice la posizione e sposta di un posto', async () => {
    await render(<ElencoDiProva />);
    const maniglia = screen.getByLabelText('Sposta Taglio');
    expect(maniglia.props.accessibilityRole).toBe('adjustable');
    expect(maniglia.props.accessibilityValue).toEqual({ text: '1 di 3' });
    await fireEvent(maniglia, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(ordine()).toEqual(['Barba', 'Taglio', 'Sfumatura']);
    expect(screen.getByLabelText('Sposta Taglio').props.accessibilityValue).toEqual({
      text: '2 di 3',
    });
  });

  it('su Android e iPhone annuncia la posizione nuova', async () => {
    const annuncia = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render(<ElencoDiProva />);
    await fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(annuncia).toHaveBeenCalledWith('Taglio: 2 di 3');
    annuncia.mockRestore();
  });

  it('senza trascinare: un tocco sulla maniglia apre "Sposta su" e "Sposta giù", un altro li chiude', async () => {
    await render(<ElencoDiProva />);
    const tocca = (indice: number) =>
      act(() =>
        fireGestureHandler(getByGestureTestId(`tocca-${indice}`), [
          { state: State.BEGAN },
          { state: State.ACTIVE },
          { state: State.END },
        ]),
      );
    expect(screen.queryByRole('button', { name: 'Sposta giù Taglio' })).toBeNull();
    await tocca(0);
    expect(screen.getByRole('button', { name: 'Sposta su Taglio' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta giù Taglio' }));
    expect(ordine()).toEqual(['Barba', 'Taglio', 'Sfumatura']);
    // I pulsanti seguono la voce: si può spostare ancora senza ritoccare la maniglia.
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta giù Taglio' }));
    expect(ordine()).toEqual(['Barba', 'Sfumatura', 'Taglio']);
    expect(screen.getByRole('button', { name: 'Sposta giù Taglio' })).toBeDisabled();
    // Una riga alla volta.
    await tocca(0);
    expect(screen.queryByRole('button', { name: 'Sposta su Taglio' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sposta giù Barba' })).toBeEnabled();
    await tocca(0);
    expect(screen.queryByRole('button', { name: 'Sposta giù Barba' })).toBeNull();
  });

  it('un tocco lento, che prende la riga senza trascinarla, vale come un tocco', async () => {
    const onRiordina = jest.fn();
    await render(<ElencoDiProva onRiordina={onRiordina} />);
    await act(() =>
      fireGestureHandler(getByGestureTestId('trascina-1'), [
        { state: State.BEGAN, translationY: 0 },
        { state: State.ACTIVE, translationY: 0 },
        { state: State.END, translationY: 2 },
      ]),
    );
    expect(await screen.findByRole('button', { name: 'Sposta su Barba' })).toBeEnabled();
    expect(onRiordina).not.toHaveBeenCalled();
  });

  it('trascinata e lasciata più giù, la voce cambia posto (righe misurate)', async () => {
    const onRiordina = jest.fn();
    await render(<ElencoDiProva onRiordina={onRiordina} />);
    for (const i of [0, 1, 2]) {
      await fireEvent(screen.getByTestId(`riga-riordinabile-${i}`), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 60 } },
      });
    }
    await act(() =>
      fireGestureHandler(getByGestureTestId('trascina-0'), [
        { state: State.BEGAN, translationY: 0 },
        { state: State.ACTIVE, translationY: 0 },
        { translationY: 70 },
        { state: State.END, translationY: 70 },
      ]),
    );
    // La riga scivola al suo posto (animazione sul thread dell'interfaccia), poi arriva l'ordine.
    await act(async () => {
      await new Promise((fine) => setTimeout(fine, 400));
    });
    expect(onRiordina).toHaveBeenCalledWith([servizi[1], servizi[0], servizi[2]]);
    expect(ordine()).toEqual(['Barba', 'Taglio', 'Sfumatura']);
    // 0.3.0-P29: lo scostamento non si azzera (non arriverebbe insieme al nuovo ordine), lo annulla
    // il `top` della riga: da ferme la somma è zero.
    const riga = (i: number) => screen.getByTestId(`riga-riordinabile-${i}`);
    const posto = (i: number) => [
      StyleSheet.flatten(riga(i).props.style).top,
      riga(i).props.jestAnimatedStyle.value.transform[0].translateY,
    ];
    expect(posto(0)).toEqual([68, -68]);
    expect(posto(1)).toEqual([-68, 68]);
  });

  it('lasciata quasi al suo posto, l’ordine non cambia', async () => {
    const onRiordina = jest.fn();
    await render(<ElencoDiProva onRiordina={onRiordina} />);
    for (const i of [0, 1, 2]) {
      await fireEvent(screen.getByTestId(`riga-riordinabile-${i}`), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 60 } },
      });
    }
    await act(() =>
      fireGestureHandler(getByGestureTestId('trascina-1'), [
        { state: State.BEGAN, translationY: 0 },
        { state: State.ACTIVE, translationY: 0 },
        { translationY: 20 },
        { state: State.END, translationY: 20 },
      ]),
    );
    expect(onRiordina).not.toHaveBeenCalled();
    expect(ordine()).toEqual(['Taglio', 'Barba', 'Sfumatura']);
  });

  it('la prima non sale e l’ultima non scende', async () => {
    const onRiordina = jest.fn();
    await render(<ElencoDiProva onRiordina={onRiordina} />);
    await fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
      nativeEvent: { actionName: 'decrement' },
    });
    await fireEvent(screen.getByLabelText('Sposta Sfumatura'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(onRiordina).not.toHaveBeenCalled();
  });

  it('il trascinamento parte dopo una pressione breve, per non rubare lo scorrimento', async () => {
    await render(<ElencoDiProva />);
    const gesto = getByGestureTestId('trascina-0') as unknown as {
      config: { enabled: boolean; activateAfterLongPress: number };
    };
    expect(gesto.config.enabled).toBe(true);
    expect(gesto.config.activateAfterLongPress).toBeGreaterThan(0);
  });

  it('disattivato (salvataggio in corso): niente trascinamento né spostamenti', async () => {
    const onRiordina = jest.fn();
    await render(
      <GestureHandlerRootView>
        <ElencoRiordinabile
          voci={servizi}
          chiave={(s) => s.id}
          nome={(s) => s.nome}
          disegna={(s) => <Testo>{s.nome}</Testo>}
          onRiordina={onRiordina}
          disattivato
        />
      </GestureHandlerRootView>,
    );
    await fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(onRiordina).not.toHaveBeenCalled();
    expect(
      (getByGestureTestId('trascina-0') as unknown as { config: { enabled: boolean } }).config
        .enabled,
    ).toBe(false);
  });
});

describe('ElencoRiordinabile sul sito', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
  afterEach(() => jest.restoreAllMocks());

  it('pulsanti "Sposta su" e "Sposta giù" con il nome della voce, spenti ai due capi', async () => {
    await render(<ElencoDiProva />);
    expect(screen.getByLabelText('Sposta su Taglio')).toBeDisabled();
    expect(screen.getByLabelText('Sposta giù Sfumatura')).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Sposta su Sfumatura'));
    expect(ordine()).toEqual(['Taglio', 'Sfumatura', 'Barba']);
    await fireEvent.press(screen.getByLabelText('Sposta giù Taglio'));
    expect(ordine()).toEqual(['Sfumatura', 'Taglio', 'Barba']);
    // Lo screen reader del computer legge la posizione nuova dalla regione "live".
    expect(screen.getByText('Taglio: 2 di 3')).toBeTruthy();
    expect(screen.queryByLabelText('Sposta Taglio')).toBeNull();
  });
});

describe('finestra strettissima (sito con lo zoom al 200%, prova 0.3.0, P7)', () => {
  const vera = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: vera, screen: vera }));

  it.each([
    [195, 'column'],
    [390, 'row'],
  ] as const)('a %d punti i comandi stanno in %s', async (width, direzione) => {
    Dimensions.set({ window: { ...vera, width, fontScale: 1 }, screen: { ...vera, width } });
    await render(<ElencoDiProva />);
    expect(screen.getByTestId('riga-riordinabile-0')).toHaveStyle({ flexDirection: direzione });
  });

  it('la riga di elenco mette l’icona sopra il testo, senza freccia', async () => {
    Dimensions.set({ window: { ...vera, width: 195 }, screen: { ...vera, width: 195 } });
    await render(
      <RigaDiElenco testID="riga" titolo="Barbieri" icona="profilo" onPress={() => {}} />,
    );
    expect(screen.getByTestId('riga')).toHaveStyle({ flexDirection: 'column' });
    expect(screen.getByRole('button', { name: 'Barbieri' })).toBeOnTheScreen();
  });
});
