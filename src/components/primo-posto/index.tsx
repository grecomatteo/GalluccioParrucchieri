// Primo posto libero: card con il filo oro, il lampo e "Prendilo", che porta alla conferma con un
// tocco (DESIGN.md, componente "Primo posto libero").
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona } from '@/components/icona';
import { Pillola } from '@/components/pillola';
import { Etichetta, Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsPrimoPosto = {
  /** "Luigi · domani alle 9:30". */
  testo: string;
  onPrendilo: () => void;
  /** "Prendilo" per lo screen reader con il contesto ("Prendilo: Luigi, domani alle 9:30"). */
  etichettaAzione?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function PrimoPosto({ testo, onPrendilo, etichettaAzione, style, testID }: PropsPrimoPosto) {
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.s,
          padding: tema.spazio.m,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderColor: tema.colori.oro,
          backgroundColor: tema.colori.superficie,
        },
        style,
      ]}
    >
      <Icona nome="primoPosto" colore="oro" decorativa />
      <View style={{ flex: 1, gap: tema.spazio.xxs }} accessible>
        <Etichetta colore="oro">Primo posto libero</Etichetta>
        <Testo stile="riga">{testo}</Testo>
      </View>
      <Pillola
        titolo="Prendilo"
        variante="principale"
        onPress={onPrendilo}
        etichetta={etichettaAzione ?? `Prendilo: ${testo}`}
      />
    </View>
  );
}
