// Primo posto libero: card con il filo oro, il lampo e "Prendilo", che porta alla conferma con un
// tocco (DESIGN.md, componente "Primo posto libero"). Con il testo grande la pillola va sotto.
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Card } from '@/components/card';
import { Pillola } from '@/components/pillola';
import { Testo } from '@/components/testo';
import { nomeIntero } from '@/lib/nome-intero';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

export type PropsPrimoPosto = {
  /** "Luigi". */
  barbiere: string;
  /** "domani alle 9:30". */
  quando: string;
  onPrendilo: () => void;
  inCaricamento?: boolean;
  disattivato?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function PrimoPosto({
  barbiere,
  quando,
  onPrendilo,
  inCaricamento,
  disattivato,
  style,
  testID,
}: PropsPrimoPosto) {
  const inColonna = useInColonna();
  return (
    <Card
      testID={testID}
      filo="oro"
      forma="riga"
      style={[
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'stretch' : 'center',
          gap: tema.spazio.s,
        },
        style,
      ]}
    >
      <View style={{ flex: inColonna ? undefined : 1, gap: tema.spazio.xxs }} accessible>
        <Testo stile="secondario">Primo posto libero</Testo>
        <Testo stile="riga">{`${nomeIntero(barbiere)}, ${quando}`}</Testo>
      </View>
      <Pillola
        titolo="Prendilo"
        variante="principale"
        onPress={onPrendilo}
        inCaricamento={inCaricamento}
        disattivata={disattivato}
        etichetta={`Prendilo: ${barbiere}, ${quando}`}
      />
    </Card>
  );
}
