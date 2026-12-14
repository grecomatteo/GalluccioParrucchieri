// Scorrimento orizzontale tra i giorni (telefono in verticale): la griglia segue il dito sul thread
// UI (Reanimated) e, oltre la soglia o con un colpo deciso, si passa al giorno prima o dopo. Si
// disegna solo il giorno visibile: il vicino arriva dalla cache (preletto da `useAgenda`).
// Lo scorrimento in verticale della griglia resta della ScrollView: il gesto parte solo se il dito
// va di lato più che in giù.
import type { ReactNode } from 'react';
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
