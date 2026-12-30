// Un'azione con la sola icona, dove il segno è universale (indietro, avanti, telefona, campanella):
// 44 × 44, nome per lo screen reader obbligatorio. Spenta resta al suo posto, così l'altra freccia
// non si sposta sotto il dito.
import type { ReactNode } from 'react';
import {
  Pressable,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export type PropsPulsanteIcona = {
  icona: NomeIcona;
  etichetta: string;
  onPress: () => void;
  /** `nudo` solo l'icona; `contorno` in un cerchio col filo; `pieno` in un cerchio `superficie`. */
  aspetto?: 'nudo' | 'contorno' | 'pieno';
  spento?: boolean;
  /** Un segno sopra l'icona (il punto della campanella). */
  children?: ReactNode;
  /** Solo il posto (margini). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const lato = tema.misura.areaToccabileMinima;

const aspetti = {
  nudo: { borderRadius: tema.raggio.controllo },
  contorno: {
    borderRadius: tema.raggio.pillola,
    borderWidth: 1,
    borderColor: tema.colori.bordoForte,
  },
  pieno: {
    borderRadius: tema.raggio.pillola,
    borderWidth: 1,
    borderColor: tema.colori.bordo,
    backgroundColor: tema.colori.superficie,
  },
} as const;

export function PulsanteIcona({
  icona,
  etichetta,
  onPress,
  aspetto = 'nudo',
  spento = false,
  children,
  style,
  testID,
}: PropsPulsanteIcona) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={spento}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={spento}
      style={(stato: StatoPressione) => [
        { width: lato, height: lato, alignItems: 'center', justifyContent: 'center' },
        aspetti[aspetto],
        stato.hovered && !spento && { backgroundColor: tema.colori.superficieAlta },
        stato.pressed && !spento && { opacity: tema.opacita.premuto },
        spento && { opacity: tema.opacita.disattivato },
        style,
      ]}
    >
      <Icona nome={icona} decorativa />
      {children}
    </Pressable>
  );
}
