// Freccia per passare al giorno, alla settimana o al periodo prima e dopo (agenda, numeri del
// salone). Spenta resta al suo posto: l'altra non si sposta sotto il dito.
import { Pressable } from 'react-native';

import { Icona } from '@/components/icona';
import { tema } from '@/theme';

export type PropsFreccia = {
  icona: 'indietro' | 'avanti';
  etichetta: string;
  onPress: () => void;
  spenta?: boolean;
  testID?: string;
};

export function Freccia({ icona, etichetta, onPress, spenta = false, testID }: PropsFreccia) {
  return (
    <Pressable
      onPress={onPress}
      disabled={spenta}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={spenta}
      testID={testID}
      style={({ pressed }) => ({
        width: tema.misura.areaToccabileMinima,
        height: tema.misura.areaToccabileMinima,
        borderRadius: tema.raggio.controllo,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: spenta ? tema.opacita.disattivato : pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} decorativa />
    </Pressable>
  );
}
