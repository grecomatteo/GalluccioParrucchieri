// Gruppo di scelte esclusive (servizi, barbieri, giorni, orari): un `radiogroup` con un nome, così
// lo screen reader dice in che gruppo è la scelta invece di una fila di pulsanti senza contesto.
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export type PropsGruppoScelte = {
  /** "Servizio", "Barbiere", "Giorno", "Orario". */
  nome: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function GruppoScelte({ nome, children, style, testID }: PropsGruppoScelte) {
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={nome} style={style}>
      {children}
    </View>
  );
}
