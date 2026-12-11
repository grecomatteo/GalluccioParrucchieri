// Avanzamento a passi: tre trattini sotto la testata; in oro quelli fino al passo aperto compreso.
// Lo screen reader lo salta: "Passo 2 di 3" lo dice già la testata.
import { View } from 'react-native';

import { tema } from '@/theme';

export type PropsAvanzamento = {
  /** Da 1. */
  passo: number;
  totale: number;
};

export function AvanzamentoPassi({ passo, totale }: PropsAvanzamento) {
  return (
    <View
      testID="avanzamento-passi"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ flexDirection: 'row', gap: tema.spazio.xs }}
    >
      {Array.from({ length: totale }, (_, i) => (
        <View
          key={i}
          testID={i < passo ? 'trattino-fatto' : 'trattino-da-fare'}
          style={{
            flex: 1,
            height: tema.spazio.xxs,
            borderRadius: tema.raggio.pillola,
            backgroundColor: i < passo ? tema.colori.oro : tema.colori.bordo,
          }}
        />
      ))}
    </View>
  );
}
