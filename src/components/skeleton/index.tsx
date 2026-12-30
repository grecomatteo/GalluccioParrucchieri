// Skeleton: la sagoma del contenuto che sta arrivando, in `superficie`, con una pulsazione lenta.
// Con "riduci movimento" la sagoma resta ferma.
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { tema } from '@/theme';

/** Una pulsazione dura tre volte il passaggio lento: abbastanza calma da non distrarre. */
export const durataPulsazione = tema.movimento.lento * 3;
const opacitaMinima = 0.45;

/**
 * Il colore delle sagome quando nessuno lo dice. Chi disegna un fondo `superficie` (il pannello)
 * lo cambia per tutto il suo contenuto: una sagoma del colore del fondo non si vede (0.3.0-P15).
 */
export const ColoreSkeleton = createContext<'superficie' | 'superficieAlta'>('superficie');

export type PropsSkeleton = {
  larghezza?: DimensionValue;
  altezza: DimensionValue;
  /** Raggio del contenuto che sostituisce, oppure `cerchio` per avatar e simili. */
  raggio?: keyof typeof tema.raggio | 'cerchio';
  /** Senza, dipende dal fondo (`ColoreSkeleton`). `suOroSecondario` sulle schermate con il fondo oro (la conferma della prenotazione). */
  colore?: 'superficie' | 'superficieAlta' | 'suOroSecondario';
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({
  larghezza = '100%',
  altezza,
  raggio = 'controllo',
  colore,
  style,
}: PropsSkeleton) {
  const coloreDelFondo = useContext(ColoreSkeleton);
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
          backgroundColor: tema.colori[colore ?? coloreDelFondo],
          borderRadius: raggio === 'cerchio' ? tema.raggio.pillola : tema.raggio[raggio],
        },
        riduciMovimento ? null : stileAnimato,
        style,
      ]}
    />
  );
}

/** La sagoma di un titolo di pagina che dipende dai dati ("Marco Rossi"): alta quanto una sua riga. */
export function SkeletonTitolo({
  livello = 'm',
  larghezza = '60%',
  colore,
}: Pick<PropsSkeleton, 'larghezza' | 'colore'> & { livello?: 'm' | 'l' }) {
  const { stile } = livello === 'l' ? tema.testo.titoloL : tema.testo.titoloM;
  return (
    <Skeleton larghezza={larghezza} altezza={stile.lineHeight ?? tema.spazio.xxl} colore={colore} />
  );
}

/** La sagoma di `FilaPillole`. */
export function SkeletonPillole({ quante = 4 }: { quante?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: tema.spazio.xs, overflow: 'hidden' }}>
      {Array.from({ length: quante }, (_, i) => (
        <Skeleton
          key={i}
          larghezza={tema.misura.areaToccabileMinima * 1.8}
          altezza={tema.misura.areaToccabileMinima}
          style={{ flexShrink: 0 }}
        />
      ))}
    </View>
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
