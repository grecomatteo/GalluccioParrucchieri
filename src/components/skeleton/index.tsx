// Skeleton: la sagoma del contenuto che sta arrivando, in `superficie`, con una pulsazione lenta.
// Con "riduci movimento" la sagoma resta ferma.
import type { ReactNode } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useEffect } from 'react';

import { tema } from '@/theme';

/** Una pulsazione dura tre volte il passaggio lento: abbastanza calma da non distrarre. */
export const durataPulsazione = tema.movimento.lento * 3;
const opacitaMinima = 0.45;

export type PropsSkeleton = {
  larghezza?: DimensionValue;
  altezza: DimensionValue;
  /** Raggio del contenuto che sostituisce, oppure `cerchio` per avatar e simili. */
  raggio?: keyof typeof tema.raggio | 'cerchio';
  /** `suOroSecondario` sulle schermate con il fondo oro (la conferma della prenotazione). */
  colore?: 'superficie' | 'superficieAlta' | 'suOroSecondario';
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({
  larghezza = '100%',
  altezza,
  raggio = 'controllo',
  colore = 'superficie',
  style,
}: PropsSkeleton) {
  const riduciMovimento = useReducedMotion();
  const opacita = useSharedValue(1);

  useEffect(() => {
    if (riduciMovimento) return;
    opacita.value = withRepeat(
      withTiming(opacitaMinima, {
        duration: durataPulsazione,
        easing: Easing.bezier(...tema.movimento.curva),
      }),
      -1,
      true,
    );
  }, [opacita, riduciMovimento]);

  const stileAnimato = useAnimatedStyle(() => ({ opacity: opacita.value }));

  return (
    <Animated.View
      testID="skeleton"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        {
          width: larghezza,
          height: altezza,
          backgroundColor: tema.colori[colore],
          borderRadius: raggio === 'cerchio' ? tema.raggio.pillola : tema.raggio[raggio],
        },
        riduciMovimento ? null : stileAnimato,
        style,
      ]}
    />
  );
}

/**
 * Contiene gli skeleton di una sezione e dice allo screen reader che sta caricando,
 * una volta sola per tutta la sezione.
 */
export function GruppoSkeleton({
  etichetta = 'Caricamento',
  children,
  style,
}: {
  etichetta?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessible
      accessibilityLabel={etichetta}
      accessibilityRole="progressbar"
      aria-busy
      style={style}
    >
      {children}
    </View>
  );
}
