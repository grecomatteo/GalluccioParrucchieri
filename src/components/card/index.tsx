// Il riquadro dell'app: fondo `superficie`, filo, angoli e spazio dentro sempre uguali. Con `onPress`
// si tocca tutto e fa quello che fanno le altre card che si toccano (premuta, sotto il mouse, nome
// per lo screen reader). Chi la usa decide solo cosa c'è dentro e come si dispone (`style`), mai
// fondo, filo o raggio: se manca un aspetto, si aggiunge qui.
import type { ReactNode } from 'react';
import {
  Pressable,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

const fili = {
  normale: tema.colori.bordo,
  /** Adesso conta questa: il primo posto libero, un avviso in partenza. */
  oro: tema.colori.oro,
  /** Spuntata, in un elenco di riquadri tra cui si sceglie. */
  scelta: tema.colori.bordoForte,
  pericolo: tema.colori.pericolo,
} as const;

export type AspettoCard = {
  filo?: keyof typeof fili;
  /** `card` per un riquadro a sé; `riga` se ce ne sono molti uno sotto l'altro o affiancati. */
  forma?: 'card' | 'riga';
  /** Spazio dentro: `normale` 16, `ampio` 20, `stretto` 12; `righe` se dentro ci sono righe col loro. */
  spazio?: 'normale' | 'ampio' | 'stretto' | 'righe';
};

const spazi = {
  normale: { padding: tema.spazio.m, gap: tema.spazio.xxs },
  ampio: { padding: tema.spazio.l, gap: tema.spazio.xxs },
  stretto: { padding: tema.spazio.s, gap: tema.spazio.xxs },
  righe: { paddingHorizontal: tema.spazio.m, paddingVertical: tema.spazio.xxs },
} as const;

type Toccabile = {
  onPress: () => void;
  /** Letta tutta insieme dallo screen reader. */
  etichetta: string;
};
type Ferma = { onPress?: undefined; etichetta?: string };

export type PropsCard = AspettoCard &
  Omit<ViewProps, 'style' | 'children'> & {
    children: ReactNode;
    /** Solo la disposizione di ciò che c'è dentro (direzione, `gap`) e il posto della card. */
    style?: StyleProp<ViewStyle>;
  } & (Toccabile | Ferma);

export function Card({
  filo = 'normale',
  forma = 'card',
  spazio = 'normale',
  onPress,
  etichetta,
  style,
  children,
  ...props
}: PropsCard) {
  const stile: ViewStyle = {
    ...spazi[spazio],
    borderRadius: tema.raggio[forma],
    borderWidth: 1,
    borderColor: fili[filo],
    backgroundColor: tema.colori.superficie,
  };
  if (!onPress) {
    return (
      <View
        {...props}
        {...(etichetta !== undefined && { accessible: true, accessibilityLabel: etichetta })}
        style={[stile, style]}
      >
        {children}
      </View>
    );
  }
  return (
    <Pressable
      {...props}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      style={(stato: StatoPressione) => [
        stile,
        stato.hovered && { backgroundColor: tema.colori.superficieAlta },
        stato.pressed && { opacity: tema.opacita.premuto },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}
