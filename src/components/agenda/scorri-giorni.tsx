// Scorrimento orizzontale tra i giorni (telefono in verticale): la griglia segue il dito sul thread
// UI (Reanimated) e, oltre la soglia o con un colpo deciso, si passa al giorno prima o dopo. Si
// disegna solo il giorno visibile: il vicino arriva dalla cache (preletto da `useAgenda`).
// Lo scorrimento in verticale della griglia resta della ScrollView: il gesto parte solo se il dito
// va di lato più che in giù.
import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { tema } from '@/theme';

/** Distanza in punti oltre la quale il gesto cambia giorno. */
const soglia = 80;
/** Velocità (punti al secondo) di un colpo deciso. */
const velocita = 600;
const ritorno = {
  duration: tema.movimento.rapido,
  easing: Easing.bezier(...tema.movimento.curva),
};
/** Il dito deve andare di lato di tanto prima che il gesto parta (prima resta lo scorrimento). */
const avvio = 16;

export function ScorriGiorni({
  children,
  onCambia,
  attivo,
}: {
  children: ReactNode;
  /** -1 il giorno prima, +1 il giorno dopo. */
  onCambia: (verso: -1 | 1) => void;
  attivo: boolean;
}) {
  const riduciMovimento = useReducedMotion();
  const spostato = useSharedValue(0);

  const gesto = Gesture.Pan()
    .enabled(attivo)
    .withTestId('scorri-giorni')
    .activeOffsetX([-avvio, avvio])
    .failOffsetY([-avvio, avvio])
    .onUpdate((e) => {
      // Con "riduci movimento" la griglia resta ferma: cambia solo il giorno a fine gesto.
      if (!riduciMovimento) spostato.set(e.translationX * 0.5);
    })
    .onEnd((e) => {
      const lontano = Math.abs(e.translationX) > soglia;
      const deciso = Math.abs(e.velocityX) > velocita;
      if (lontano || deciso) scheduleOnRN(onCambia, e.translationX < 0 ? 1 : -1);
      spostato.set(withTiming(0, ritorno));
    })
    .onFinalize(() => {
      if (spostato.get() !== 0) spostato.set(withTiming(0, ritorno));
    });

  const stile = useAnimatedStyle(() => ({ transform: [{ translateX: spostato.get() }] }));
  return (
    <GestureDetector gesture={gesto}>
      <Animated.View style={stile}>{children}</Animated.View>
    </GestureDetector>
  );
}

/**
 * La striscia dei sette giorni: trascinandola di lato si passa alla settimana prima o dopo. Se le
 * tessere non ci stanno tutte (telefoni stretti, testo grande) prima scorre, e la settimana cambia
 * solo con un gesto che parte già dal bordo.
 */
export function ScorriSettimana({
  children,
  onCambia,
}: {
  children: ReactNode;
  /** -1 la settimana prima, +1 la settimana dopo. */
  onCambia: (verso: -1 | 1) => void;
}) {
  const riduciMovimento = useReducedMotion();
  const spostato = useSharedValue(0);
  // Dove sta la striscia: posizione, larghezza in vista e larghezza di tutte le tessere.
  const posizione = useSharedValue(0);
  const vista = useSharedValue(0);
  const tutta = useSharedValue(0);
  /** All'inizio del gesto: si può andare indietro, avanti. */
  const alBordo = useSharedValue({ prima: false, dopo: false });

  const striscia = Gesture.Native();
  const gesto = Gesture.Pan()
    .withTestId('scorri-settimana')
    .activeOffsetX([-avvio, avvio])
    .failOffsetY([-avvio, avvio])
    .simultaneousWithExternalGesture(striscia)
    .onStart(() => {
      alBordo.set({
        prima: posizione.get() <= 1,
        dopo: posizione.get() + vista.get() >= tutta.get() - 1,
      });
    })
    .onUpdate((e) => {
      const libero = e.translationX > 0 ? alBordo.get().prima : alBordo.get().dopo;
      if (!riduciMovimento) spostato.set(libero ? e.translationX * 0.5 : 0);
    })
    .onEnd((e) => {
      const libero = e.translationX > 0 ? alBordo.get().prima : alBordo.get().dopo;
      const basta = Math.abs(e.translationX) > soglia || Math.abs(e.velocityX) > velocita;
      if (libero && basta) scheduleOnRN(onCambia, e.translationX < 0 ? 1 : -1);
    })
    .onFinalize(() => {
      if (spostato.get() !== 0) spostato.set(withTiming(0, ritorno));
    });

  const stile = useAnimatedStyle(() => ({ transform: [{ translateX: spostato.get() }] }));
  return (
    <GestureDetector gesture={gesto}>
      <Animated.View style={stile}>
        <GestureDetector gesture={striscia}>
          <ScrollView
            testID="agenda-striscia"
            horizontal
            bounces={false}
            overScrollMode="never"
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => posizione.set(e.nativeEvent.contentOffset.x)}
            onLayout={(e) => vista.set(e.nativeEvent.layout.width)}
            onContentSizeChange={(larga) => tutta.set(larga)}
            style={{ marginHorizontal: -tema.spazio.margineSchermata }}
            contentContainerStyle={{
              paddingHorizontal: tema.spazio.margineSchermata,
              gap: tema.spazio.xs,
              flexGrow: 1,
            }}
          >
            {children}
          </ScrollView>
        </GestureDetector>
      </Animated.View>
    </GestureDetector>
  );
}
